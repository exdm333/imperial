"""Portable parts of the Imperial Makefile. Requires only the Python standard library."""

import os
import re
import shutil
import subprocess
import sys
import tempfile
import textwrap
import time
from pathlib import Path

COMPOSE = ["docker", "compose"]
DB = [*COMPOSE, "exec", "-T", "db"]
DATABASE = ["-U", "imperial", "-d", "imperial"]
BACKUPS = Path(os.getenv("BACKUP_DIR") or "~/imperial-backups").expanduser().resolve()


def help_table():
    width = max(48, min(94, shutil.get_terminal_size().columns - 1))
    desc_width = width - 22

    def rule(left, center, right):
        print(left + "─" * 17 + center + "─" * (desc_width + 2) + right)

    def row(command, description):
        for line in textwrap.wrap(description, desc_width):
            print(f"│ {command:<15} │ {line:<{desc_width}} │")
            command = ""

    print("\n  IMPERIAL ACADEMY   /   http://127.0.0.1:3000\n")
    rule("┌", "┬", "┐")
    row("Команда", "Действие")
    for line in Path("Makefile").read_text(encoding="utf-8").splitlines():
        if line.startswith("##@ "):
            rule("├", "┴", "┤")
            print(f"│ {line[4:].upper():<{width - 4}} │")
            rule("├", "┬", "┤")
        elif match := re.match(r"^([\w-]+):.*?## (.+)", line):
            row("make " + match[1], match[2])
    rule("└", "┴", "┘")
    print()
    for title, example in [
        ("Первый запуск", "make init → заполнить .env → make up"),
        ("Журналы", "make logs SERVICE=web TAIL=50"),
        ("Копии", 'make backup BACKUP_DIR="путь к каталогу"'),
        ("Восстановление", 'make restore FILE="путь к файлу.dump" CONFIRM=restore'),
    ]:
        print(
            textwrap.fill(
                example,
                width,
                initial_indent=f"  {title:<17}",
                subsequent_indent=" " * 19,
            )
        )


def init():
    template = Path(".env.example").read_bytes()
    try:
        fd = os.open(".env", os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        print(".env уже существует, настройки сохранены.")
        return
    with os.fdopen(fd, "wb") as target:
        target.write(template)
    print(
        "Задайте ADMIN_LOGIN, ADMIN_PASSWORD (от 12 символов) и POSTGRES_PASSWORD в .env."
    )


def logs():
    tail = os.getenv("TAIL") or "100"
    service = os.getenv("SERVICE")
    if service and service not in ("web", "db", "redis"):
        sys.exit("Укажите SERVICE=web, db или redis.")
    if tail != "all" and not re.fullmatch("[0-9]+", tail):
        sys.exit("TAIL должен быть целым числом от 0 или all.")
    args = [*COMPOSE, "logs", "--tail", tail]
    if sys.argv[1] == "logs":
        args.append("--follow")
    if service:
        args.append(service)
    subprocess.run(args, check=True)


def validate(dump):
    dump.seek(0)
    subprocess.run([*DB, "pg_restore", "--file=/dev/null"], stdin=dump, check=True)
    dump.seek(0)


def backup():
    BACKUPS.mkdir(mode=0o700, parents=True, exist_ok=True)
    prefix = time.strftime("imperial-%Y%m%d-%H%M%SZ-", time.gmtime())
    with tempfile.NamedTemporaryFile(dir=BACKUPS, prefix=prefix, delete=False) as dump:
        path = Path(dump.name)
        try:
            subprocess.run([*DB, "pg_dump", *DATABASE, "-Fc"], stdout=dump, check=True)
            validate(dump)
        except BaseException:
            dump.close()
            path.unlink(missing_ok=True)
            raise
    saved = path.with_suffix(".dump")
    path.rename(saved)
    print(f"Копия сохранена в {saved}", flush=True)


def backups():
    files = sorted(BACKUPS.glob("imperial-*.dump"), reverse=True)
    if not files:
        print(f"Копий в {BACKUPS} пока нет.")
    for path in files:
        print(path)


def restore():
    path = Path(os.getenv("FILE") or "").expanduser()
    if os.getenv("CONFIRM") != "restore" or not path.is_file():
        sys.exit(
            'Для замены данных выполните make restore FILE="путь к копии.dump" CONFIRM=restore'
        )
    with path.open("rb") as dump:
        validate(dump)
        listing = subprocess.check_output([*DB, "pg_restore", "--list"], stdin=dump)
        tables = set(re.findall(rb" TABLE DATA public (\w+) ", listing))
        if (
            not {b"account_values", b"cms_documents", b"login_sessions", b"users"}
            <= tables
        ):
            sys.exit("В копии отсутствуют обязательные таблицы IMPERIAL.")
        dump.seek(0)
        subprocess.run([*COMPOSE, "stop", "web"], check=True)
        backup()
        subprocess.run(
            [
                *DB,
                "pg_restore",
                *DATABASE,
                "--clean",
                "--if-exists",
                "--single-transaction",
                "--no-owner",
                "--no-acl",
            ],
            stdin=dump,
            check=True,
        )
    revoke = "UPDATE login_sessions SET revoked_at = now() WHERE revoked_at IS NULL AND expires_at > now()"
    subprocess.run(
        [*DB, "psql", *DATABASE, "-v", "ON_ERROR_STOP=1", "-c", revoke], check=True
    )
    subprocess.run([*COMPOSE, "up", "-d", "--no-build", "--wait", "web"], check=True)


def update():
    # Use the same line-ending rules and credentials as Windows for a shared checkout.
    git = "git"
    if re.match(r"^/mnt/[a-z]/", str(Path.cwd())) and shutil.which("git.exe"):
        git = "git.exe"
    if subprocess.check_output([git, "branch", "--show-current"]).strip() != b"main":
        sys.exit("Для обновления нужна ветка main.")
    if subprocess.check_output([git, "status", "--porcelain"]):
        sys.exit("Сначала сохраните локальные изменения и новые файлы в Git.")
    subprocess.run([git, "fetch", "origin", "main"], check=True)
    head = subprocess.check_output([git, "rev-parse", "FETCH_HEAD"]).decode().strip()
    if subprocess.run(
        [git, "merge-base", "--is-ancestor", "HEAD", head], check=False
    ).returncode:
        sys.exit("Есть локальные коммиты. Проверьте git log перед обновлением.")
    backup()
    subprocess.run(
        [git, "merge", "--ff-only", "--no-overwrite-ignore", head], check=True
    )


if __name__ == "__main__":
    commands = {
        "help": help_table,
        "init": init,
        "logs": logs,
        "tail": logs,
        "backup": backup,
        "backups": backups,
        "restore": restore,
        "update": update,
    }
    try:
        commands[sys.argv[1]]()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
    except OSError as error:
        sys.exit(str(error))
    except KeyboardInterrupt:
        sys.exit(130)
