"""Run from the root with python -m tests.smoke. Uses an isolated schema and a real browser."""

import json
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import time
from contextlib import contextmanager
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema

from backend.db import engine
from backend.state import AccountValue


@contextmanager
def test_server():
    schema = "smoke_" + secrets.token_hex(10)
    password = secrets.token_urlsafe(24)
    with engine.begin() as conn:
        conn.execute(CreateSchema(schema))
    try:
        # Keep the application and its new connections entirely in the test schema.
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            base = f"http://127.0.0.1:{sock.getsockname()[1]}/"
            server = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "backend.main:app",
                    "--fd",
                    str(sock.fileno()),
                    "--no-access-log",
                ],
                pass_fds=(sock.fileno(),),
                env={
                    **os.environ,
                    "PGOPTIONS": "-c search_path=" + schema,
                    "COOKIE_SECURE": "false",
                    "ADMIN_LOGIN": "qa_" + schema,
                    "ADMIN_PASSWORD": password,
                },
            )
        try:
            for _ in range(100):
                if server.poll() is not None:
                    raise RuntimeError("FastAPI stopped")
                try:
                    with urlopen(base + "health", timeout=1) as r:
                        assert r.status == 200
                        break
                except OSError:
                    time.sleep(0.15)
            else:
                raise TimeoutError("FastAPI startup")
            yield base, "qa_" + schema, password
        finally:
            server.terminate()
            server.wait(timeout=15)
    finally:
        with engine.begin() as conn:
            conn.execute(DropSchema(schema, cascade=True))


def seed_progress(page, admin_login):
    """Prepare a fixture only inside the disposable schema created by test_server."""
    if not re.fullmatch(r"qa_smoke_[0-9a-f]{20}", admin_login):
        raise ValueError("Expected a smoke test account")
    schema = admin_login.removeprefix("qa_")
    user_id = page.evaluate("accountProfile.user.id")
    lessons = page.evaluate("SITE.modules.flatMap(module => module.lessons)")
    now = int(time.time() * 1000)
    progress = {
        "done": {lesson["slug"]: now for lesson in lessons},
        "quiz": {
            lesson["slug"]: {"score": 9, "total": 9, "passed": True, "at": now}
            for lesson in lessons
            if lesson.get("type") == "quiz"
        },
    }
    with Session(engine.execution_options(schema_translate_map={None: schema})) as db:
        db.merge(AccountValue(user_id=user_id, key="imperial-progress", value=json.dumps(progress)))
        db.commit()


def read_intro_lessons(page, base):
    for slug in ("intro", "turbo_auth", "turbo_sessions"):
        page.goto(base + f"pages/{slug}.html")
        page.evaluate(
            "window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})"
        )
        page.wait_for_function("() => Imperial.progress.isDone(Imperial.current.slug)")


def check_fields(page):
    # An explicit empty title suppresses the browser's hover hint without disabling validation.
    assert not page.locator(':is(input,textarea):required:not([title=""])').count(), page.url
    # A card can clip an oversized field even when the page itself fits.
    overflow = page.locator(
        "[data-slot=input], [data-slot=input-group], [data-slot=input-group-control], textarea, select"
    ).evaluate_all("""fields => fields.filter(field => {
        const rect = field.getBoundingClientRect();
        if (!rect.width || getComputedStyle(field).visibility === 'hidden') return false;
        const parent = field.parentElement.getBoundingClientRect();
        return rect.left < Math.max(parent.left, 0) - 1 ||
            rect.right > Math.min(parent.right, innerWidth) + 1;
    }).map(field => field.id || field.name || field.className || field.tagName)""")
    assert not overflow, (page.url, overflow)


def check_controls(page):
    transparent = "rgba(0, 0, 0, 0)"
    for selector in ("#editor [name=title]", "#fragments textarea", "#fragments select"):
        field = page.locator(selector).first
        page.mouse.move(0, 0)
        expect(field).to_have_css("border-color", transparent)
        field.hover()
        expect(field).not_to_have_css("border-color", transparent)
        page.mouse.move(0, 0)
        expect(field).to_have_css("border-color", transparent)
        field.focus()
        expect(field).not_to_have_css("border-color", transparent)
        field.blur()
        expect(field).to_have_css("border-color", transparent)
    expect(page.locator("html")).to_have_css("scrollbar-width", "none")
    menu = page.locator(".ed-menu")
    expect(menu).to_have_css("scrollbar-width", "none")
    menu.hover()
    page.mouse.wheel(0, 150)
    expect(menu).not_to_have_js_property("scrollTop", 0)


def sign_in(page, base, login, password, destination):
    page.goto(base)
    assert page.url == base + "login"
    assert not page.locator("[data-slot=card-footer]").count()
    page.locator("#login").fill(login)
    page.locator("#password").fill(password)
    check_fields(page)
    assert page.locator("#password").evaluate(
        "el => el.getBoundingClientRect().right <= document.querySelector('#toggle').getBoundingClientRect().left"
    )
    page.locator(".submit").click()
    page.wait_for_url(base + destination)
    page.wait_for_load_state("load")


def check_admin_entry(page, base):
    assert page.locator(".course-overview").is_visible()
    assert page.request.get(base + "login", max_redirects=0).headers["location"] == "/"
    page.locator(".account summary").click()
    page.locator('.account-panel a[href="/admin"]').click()
    page.wait_for_selector("#create")
    assert page.locator("h1").inner_text() == "Пользователи"
    assert not page.locator('a[href="/profile"], a[href="#overview"], .metrics').count()
    assert "Сессий" not in page.locator("#records").inner_text()
    assert page.locator("#admin-avatar [data-slot=avatar-fallback]").is_visible()
    theme = page.locator("[data-theme-toggle]")
    assert page.locator("html").get_attribute("data-theme") == "dark"
    with page.expect_response(base + "api/state") as changed:
        theme.click()
    assert changed.value.ok
    page.goto(base)
    assert page.locator("html").get_attribute("data-theme") == "light"
    assert not page.locator(".logo svg, .logo img").count()
    page.locator('[aria-controls="hub-tests"]').click()
    assert page.locator("#hub-tests .step-link").first.is_visible()
    page.locator('[aria-controls="hub-modules"]').click()
    page.locator("[data-expand]").click()
    assert not page.locator(".course-module:not([open])").count()
    page.reload()
    assert page.locator("html").get_attribute("data-theme") == "light"
    page.goto(base + "pages/intro.html")
    assert page.locator("html").get_attribute("data-theme") == "light"
    with page.expect_response(base + "api/state") as changed:
        theme.click()
    assert changed.value.ok
    page.locator('[data-slot=breadcrumb-link][href="/#module-introduction"]').click()
    page.wait_for_url(base + "#module-introduction")
    assert page.locator("#module-introduction[open]").is_visible()
    page.locator("[data-slot=page-history] > button").click()
    assert page.locator('[data-slot=history-link][href="/pages/intro.html"]').is_visible()
    page.locator('[data-slot=history-link][href="/admin#users"]').click()
    page.wait_for_url(base + "admin#users")
    assert page.locator("html").get_attribute("data-theme") == "dark"


def setup_admin(browser, base, admin, password, worker_password):
    page = browser.new_page()
    page.set_default_timeout(12000)
    sign_in(page, base, admin, password, "")
    check_admin_entry(page, base)
    page.locator("#create").click()
    page.locator("dialog#account-dialog input[name=name]").fill("Мария Соколова")
    page.locator("dialog#account-dialog input[name=login]").fill("worker")
    page.locator("dialog#account-dialog input[name=password]").fill(worker_password)
    check_fields(page)
    with page.expect_response(base + "api/admin/users") as created:
        page.locator("dialog#account-dialog button[type=submit]").click()
    assert created.value.status == 201
    page.locator('#records tr:has-text("Мария Соколова")').click()
    page.locator("#rename").click()
    field = page.locator("dialog#account-dialog input[name=name]")
    expect(field).to_have_value("Мария Соколова")
    field.fill("Мария Петрова")
    page.locator("dialog#account-dialog button[type=submit]").click()
    expect(page.locator("#records")).to_contain_text("Мария Петрова")
    page.locator('#sidebar nav [href="#pages"]').click()
    page.locator('[href="#pages/intro"]').click()
    check_controls(page)
    page.locator("#fragments textarea").first.fill("Урок для проверки")
    check_fields(page)
    with page.expect_response(
        lambda r: r.url.endswith("/pages/intro") and r.request.method == "PUT"
    ) as edited:
        page.locator("[form=editor]").click()
    assert edited.value.ok
    page.locator('#sidebar nav [href="#settings"]').click()
    page.locator("[name=name]").fill("Учебный центр")
    page.locator("[name=theme]").select_option("dark")
    page.locator("[name=login_heading]").fill("Вход в центр")
    page.locator("[name=nav_modules]").fill("Программа")
    page.locator("[name=start_label]").fill("Перейти к уроку")
    check_fields(page)
    with page.expect_response(
        lambda r: r.url.endswith("/settings") and r.request.method == "PUT"
    ) as saved:
        page.locator("[form=editor]").click()
    assert saved.value.ok
    return page


def check_codes(page):
    field = page.locator("[data-barcode-input]")
    for kind, value, expected in [
        ("code128", "A-001", "A-001"),
        ("code39", "PVZ-4", "PVZ-4"),
        ("ean8", "9638507", "96385074"),
        ("ean13", "400638133393", "4006381333931"),
        ("upca", "03600029145", "036000291452"),
        ("qr", "Пункт №1", "Пункт №1"),
    ]:
        page.locator(f'[name=barcode-format][value="{kind}"] + span').click()
        field.fill(value)
        page.wait_for_selector(".barcode-paper svg")
        assert page.locator(".barcode-value").inner_text() == expected, kind
    page.locator("[name=barcode-format][value=ean13] + span").click()
    field.fill("4006381333939\n4006381333931")
    page.wait_for_selector(".barcode-paper svg")
    assert page.locator(".barcode-card.is-error").count() == 1


def check_workbench(page):
    cards = page.locator(".work-tool")
    expect(cards).to_have_count(3)
    for card, slug in zip(
        cards.all(), ["shift_checklist", "pickup_trainer", "barcode_generator"], strict=True
    ):
        assert card.get_attribute("href") == f"pages/{slug}.html"
        card.locator("img").evaluate("img => img.decode()")
    before = page.evaluate("Imperial.progress.overall()")
    answers = page.locator("[data-practice-answers] button")
    for i, case in enumerate(page.evaluate("SITE.practice")):
        expect(page.locator("[data-practice-quote]")).to_contain_text(case["quote"])
        correct = case["answer"] - 1
        answers.nth(correct if i else (correct + 1) % len(case["replies"])).click()
        expect(answers.nth(correct)).to_have_class("correct")
        expect(page.locator("[data-practice-hint]")).to_contain_text(case["why"])
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator("[data-practice-next]").click()
    assert page.evaluate("Imperial.progress.overall()") == before


def check_site(browser, base, password, admin_login):
    context = browser.new_context(
        viewport={"width": 320, "height": 740},
        is_mobile=True,
        has_touch=True,
        reduced_motion="reduce",
    )
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
    page.set_default_timeout(12000)
    assert context.request.get(base + "api/me").status == 401
    assert context.request.get(base + "scripts/site-data.js").status == 401
    assert context.request.get(base + "pages/intro.html", max_redirects=0).status == 303
    assert context.request.post(base + "api/login", data={}).status == 403
    sign_in(page, base, "worker", password, "")
    assert page.title() == "Учебный центр"
    assert page.locator(".account summary [data-slot=avatar-fallback]").inner_text() == "МП"
    expect(page.locator(".account-info strong")).to_have_text("Мария Петрова")
    assert page.locator(".course-module [data-slot=badge]").first.is_visible()
    check_workbench(page)
    expect(page.locator("[data-progress-reset]")).to_have_count(0)
    expect(page.get_by_text("Сбросить прогресс")).to_have_count(0)
    assert page.evaluate("!('reset' in Imperial.progress)")
    page.locator("[data-expand]").click()
    # force=True skips Playwright's stability check on the aria-disabled link.
    page.locator(".course-module:has(.step-link[data-locked])").first.scroll_into_view_if_needed()
    page.locator(".step-link[data-locked]").first.click(force=True)
    alert = page.locator('[data-slot=alert][data-toast-id="lesson-locked"]')
    alert.locator("[data-slot=alert-title]").wait_for()
    alert.get_by_label("Закрыть уведомление").click()
    assert page.locator(".certificate-link").is_visible()
    assert page.locator(".course-nav").is_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.locator(".course-nav a").first.text_content() == "Программа"
    assert page.locator("[data-hub-continue] [data-label]").text_content() == "Перейти к уроку"
    assert page.evaluate("document.documentElement.dataset.theme") == "dark"
    assert context.request.get(base + "api/admin/users").status == 403
    assert context.request.get(base + "api/admin/logs").status == 403
    assert context.request.get(base + "panel/admin.js").status == 403
    assert context.request.get(base + ".env").status == 404
    assert context.request.get(base + "backend/catalog.json").status == 404
    assert page.evaluate("Imperial.progress.isLocked(Imperial.lessons[1].slug)")
    assert page.evaluate(
        '!performance.getEntriesByType("resource").some(r => r.name.endsWith(".html"))'
    )
    page.evaluate("Imperial.openSearch()")
    assert page.locator(".search-results a").count()
    assert not page.evaluate(
        'performance.getEntriesByType("resource").some(r => r.name.endsWith(".html"))'
    )
    page.locator(".search-close").click()

    page.locator("[data-hub-continue]").click()
    page.wait_for_url(base + "pages/intro.html")
    assert page.locator("article h1").inner_text() == "Урок для проверки"
    # Long queries must leave enough room for typing alongside the match controls.
    field = page.locator(".find-input")
    group = page.locator(".find-field")
    page.mouse.move(0, 0)
    idle_border = "rgba(0, 0, 0, 0)"
    expect(group).to_have_css("border-color", idle_border)
    field.fill("6" * 60)
    page.wait_for_selector(".find.is-empty")
    check_fields(page)
    assert field.evaluate(
        "el => el.clientWidth >= 180 && getComputedStyle(el).outlineStyle === 'none'"
    )
    expect(group).to_have_css("box-shadow", "none")
    expect(group).not_to_have_css("border-color", idle_border)
    page.locator("[data-find-scope=introduction]").click()
    page.wait_for_selector(".search-empty [data-scope-all]")
    check_fields(page)
    assert page.locator(".search-results").evaluate("el => el.scrollWidth <= el.clientWidth")
    page.locator(".search-close").click()
    page.locator("[data-find=clear]").click()
    page.locator("[data-slot=page-history] > button").click()
    assert page.locator('[data-slot=history-link][href="/#module-introduction"]').is_visible()
    assert not page.locator('[data-slot=history-link][href^="/admin"]').count()
    page.keyboard.press("Escape")
    # Click immediately on reaching the end, while completion is still being saved.
    next_url = page.locator(".pager-link--next").evaluate("a => a.href")
    page.evaluate("""() => {
        const send = window.fetch;
        window.fetch = async (url, opts) => {
            if (url === '/api/progress')
                await new Promise(resolve => setTimeout(resolve, 600));
            return send(url, opts);
        };
        window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});
        window.dispatchEvent(new Event('scroll'));
        document.querySelector('.pager-link--next').click();
    }""")
    page.wait_for_url(next_url)
    assert page.evaluate("!Imperial.locked")
    page.reload()
    assert page.evaluate("Imperial.progress.isDone('intro')")
    assert not page.evaluate('localStorage.getItem("imperial-progress")')
    assert page.evaluate("""async () => {
        const key = 'imperial-progress';
        const original = accountStorage.getItem(key);
        accountStorage.setItem(key, JSON.stringify({done:{}, quiz:{}}));
        if (accountStorage.getItem(key) !== original) return false;
        accountStorage.removeItem(key);
        await accountStorage.flush();
        return accountStorage.getItem(key) === original;
    }""")
    page.reload()
    assert page.evaluate("Imperial.progress.isDone('intro')")
    seed_progress(page, admin_login)
    pages = page.evaluate("[...Imperial.all.map(p => p.slug), SITE.certificate.slug]")
    assert len(set(pages)) == len(pages)
    page.evaluate("accountStorage.flush()")
    games = questions = 0
    for slug in ["", *pages]:
        url = base + (f"pages/{slug}.html" if slug else "")
        response = page.goto(url)
        assert (
            response.ok
            and response.headers["cache-control"].endswith("no-store")
            and page.url == url
        ), slug
        assert page.evaluate("!!window.Imperial && !Imperial.locked"), slug
        assert not page.locator("[data-progress-reset]").count(), slug
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), slug
        check_fields(page)
        assert not page.locator("button:not([data-slot])").count(), slug
        if slug:
            assert page.locator("[data-slot=breadcrumb-page][aria-current=page]").is_visible(), slug
        assert (
            page.evaluate("""() => [...document.querySelectorAll('[data-shift]')].every(
          el => el.textContent && el.textContent === SITE.shift[el.dataset.shift]) &&
          [...document.querySelectorAll('[data-answer-shift]')].every(
          el => el.dataset.answer && el.dataset.answer === SITE.shift[el.dataset.answerShift])""")
        ), slug
        if page.evaluate('Imperial.current?.type === "quiz"'):
            num = page.locator(".quiz-q").count()
            assert num and page.locator("[data-quiz-goal]").inner_text(), slug
            questions += num
            assert page.locator("[data-type=game]").count() == page.locator(".game").count(), slug
            games += page.locator(".game").count()
            if slug == "auth-test":
                page.locator(".quiz-option").first.click()
            page.locator(".quiz-submit").click()
            assert page.locator(".is-missing").count(), slug
        if slug == "barcode_generator":
            check_codes(page)
        if slug == "shift_checklist":
            box = page.locator(".checklist input").first
            box.check()
            page.locator(".checklist-reset").click()
            expect(box).not_to_be_checked()
            assert page.evaluate("Imperial.progress.overall().percent") == 100
        if slug == "certificate":
            page.locator(".cert-form input").fill("Ш" * 29 + " " + "Ш" * 30)
            page.locator(".cert-form input").blur()
            assert not page.locator(".cert-name.is-empty").count()
            pdf = page.pdf(prefer_css_page_size=True, print_background=True)
            assert len(re.findall(rb"/Type\s*/Page\b", pdf)) == 1, "PDF должен занимать один лист"
    page.evaluate("accountStorage.flush()")
    assert "Ш" + "ш" * 28 in context.request.get(base + "pages/certificate.html").text()
    assert "Ш" + "ш" * 28 not in context.request.get(base + "pages/intro.html").text()
    page.evaluate("Imperial.openSearch('', SITE.shift.arrival)")
    page.wait_for_selector(".search-results a")
    assert not errors, errors
    print(
        f"Открыто после входа страниц — {len(pages) + 1}, вопросов — {questions}, новых игр — {games}."
    )
    page.locator(".search-close").click()
    page.locator(".account summary").click()
    page.locator(".account-panel button").click()
    page.wait_for_url(base + "login")
    assert page.locator("form h2").inner_text() == "Вход в центр"
    page.locator(".submit").click()
    assert page.locator("form [role=alert][data-slot=alert]").is_visible()
    assert page.locator("#login[aria-invalid=true]:focus").count()
    expect(page.locator("#login")).to_have_css("box-shadow", "none")
    assert not page.evaluate('sessionStorage.getItem("imperial-pages")')
    page.locator("[data-theme-toggle]").click()
    page.reload()
    assert page.locator("html").get_attribute("data-theme") == "light"
    assert context.request.get(base + "api/me").status == 401
    page.emulate_media(forced_colors="active")
    page.locator("#password").focus()
    expect(page.locator(".password-field")).to_have_css("outline-style", "solid")
    context.close()


if __name__ == "__main__":
    with test_server() as (base, login, password), sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        worker_password = secrets.token_urlsafe(20)
        admin = setup_admin(browser, base, login, password, worker_password)
        check_site(browser, base, worker_password, login)
        users = admin.request.get(base + "api/admin/users").json()
        worker = next(row for row in users if row["login"] == "worker")
        assert {"completed", "session_count", "active_sessions"}.isdisjoint(worker)
        log = base + "api/admin/logs?user_id=" + str(worker["id"])
        answers = admin.request.get(log + "&action=quiz_answer").json()["items"]
        assert any(row["detail"] == "question-1" for row in answers)
        assert admin.request.get(log + "&action=lesson_locked").json()["items"]
        admin.goto(base + "admin#sessions")
        admin.locator('tr:has-text("worker")').first.click()
        assert "127.0.0.1" in admin.locator("dialog#account-dialog").inner_text()
        admin.get_by_text("Действия пользователя").click()
        admin.wait_for_url(base + "admin#logs/" + str(worker["id"]))
        admin.wait_for_selector(".logs tr[data-row]")
        expect(admin.locator("#filter")).to_have_value(str(worker["id"]))
        admin.locator('.bar.bottom a:has-text("Далее")').click()
        admin.wait_for_url("**?offset=50&until=*")
        admin.locator('.bar.bottom a:has-text("Назад")').click()
        admin.wait_for_url("**?offset=0&until=*")
        admin.locator("#category").select_option("learning")
        admin.wait_for_url("**?category=learning")
        admin.locator("#action").select_option("practice_answer")
        admin.wait_for_selector(".logs tr:has-text('Ответ в ситуации')")
        admin.locator(".logs tr[data-row]").first.click()
        expect(admin.locator("#account-dialog")).to_contain_text("Браузер")
        admin.locator("#account-dialog").press("Escape")
        admin.locator("#category").select_option("auth")
        admin.wait_for_selector(".logs tr:has-text('Вход в аккаунт')")
        admin.set_viewport_size({"width": 360, "height": 780})
        assert admin.evaluate("document.documentElement.scrollWidth <= innerWidth")
        browser.close()
