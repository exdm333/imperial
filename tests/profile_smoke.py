"""Exercise the private profile and photo editor with python -m tests.profile_smoke."""

import secrets
import shutil
from io import BytesIO

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from tests.smoke import read_intro_lessons, sign_in, test_server


def check_profile(page, base, name, role, percent):
    expect(page).to_have_url(base + "profile")
    expect(page.locator("#profile-name")).to_have_text(name or role)
    expect(page.locator(".account-info strong")).to_have_text(name or role)
    assert page.evaluate("!('login' in accountProfile.user)")
    expect(page.locator("#profile-role")).to_have_text(role)
    assert page.locator("#profile-role").is_visible() == bool(name)
    expect(page.locator("#login-count, #session-count")).to_have_count(0)
    expect(page.locator("#member-since")).not_to_have_text("—")
    expect(page.locator("#last-login")).not_to_have_text("—")
    expect(page.locator("#profile-error")).to_be_hidden()
    expect(page.locator("[data-progress-reset]")).to_have_count(0)
    expect(page.locator(".profile-ring")).to_have_attribute("aria-valuenow", str(percent))
    expect(page.locator(".study-days > li")).to_have_count(14)
    expect(page.locator("#module-results .result-row")).to_have_count(
        page.evaluate("SITE.modules.length")
    )
    assert page.locator(".profile-card").evaluate_all("""cards => cards.every(card => {
        const {left, right} = card.getBoundingClientRect();
        return left >= 0 && right <= innerWidth && card.scrollWidth <= card.clientWidth;
    })""")


def check_image(container):
    image = container.locator("[data-slot=avatar-image]")
    expect(image).to_be_visible()
    image.evaluate("img => img.decode()")
    return image.get_attribute("src")


def check_camera(page):
    profile = page.locator("#profile-photo")
    profile.hover()
    expect(profile.locator(".photo-overlay")).to_have_css("opacity", "1")
    editor = page.locator("#photo-editor")
    capture = editor.locator("#photo-capture")
    for take_photo in (False, True):
        profile.click()
        editor.get_by_role("button", name="Сделать фото").click()
        expect(capture).to_be_enabled()
        track = page.locator("#photo-video").evaluate_handle(
            "video => video.srcObject.getVideoTracks()[0]"
        )
        if take_photo:
            capture.click()
            expect(editor.locator("#photo-preview")).to_be_visible()
            editor.get_by_role("button", name="Сохранить").click()
            check_image(profile)
        else:
            page.keyboard.press("Escape")
        expect(editor).to_be_hidden()
        expect(profile).to_be_focused()
        assert track.evaluate("track => track.readyState") == "ended"

    page.evaluate("""() => {
        navigator.mediaDevices.getUserMedia = async () => {
            throw new DOMException('Denied', 'NotAllowedError');
        };
    }""")
    profile.click()
    editor.locator("#photo-camera").click()
    expect(editor.locator("#photo-error")).to_contain_text("Разрешите доступ")
    expect(editor.locator("#photo-upload")).to_be_visible()
    editor.locator("#photo-close").click()


def check_photo(page, admin, base):
    profile = page.locator("#profile-photo")
    header = page.locator(".account summary")
    editor = page.get_by_role("dialog", name="Фото профиля")
    expect(editor).to_be_hidden()
    profile.click()
    with page.expect_file_chooser() as camera:
        editor.get_by_role("button", name="Сделать фото").click()
    assert camera.value.element.get_attribute("capture") == "user"
    camera.value.set_files([])
    with page.expect_file_chooser() as picker:
        editor.get_by_role("button", name="Загрузить фото").click()
    assert picker.value.element.get_attribute("capture") is None
    picker.value.set_files({"name": "invalid.txt", "mimeType": "text/plain", "buffer": b"invalid"})
    expect(page.locator("#photo-error")).to_be_visible()
    expect(page.locator("#photo-save")).to_be_hidden()

    photo = BytesIO()
    Image.new("RGB", (160, 120), "#ba983e").save(photo, format="PNG")
    page.locator("#photo-file").set_input_files(
        {
            "name": "portrait" * 8 + ".png",
            "mimeType": "image/png",
            "buffer": photo.getvalue(),
        }
    )
    expect(page.locator("#photo-error")).to_be_hidden()
    expect(page.locator("#photo-preview")).to_be_visible()
    assert editor.evaluate("box => box.scrollWidth <= box.clientWidth")
    expect(profile.locator("[data-slot=avatar-image]")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth") <= page.viewport_size["width"]
    page.locator("#photo-save").click()
    src = check_image(profile)
    assert check_image(header) == src
    page.reload()
    assert check_image(header) == check_image(profile) == src
    admin.goto(base + "admin#users")
    expect(admin.locator('#sidebar a[href="/profile"]')).to_have_count(0)
    worker = admin.locator("#records .person").filter(has_text="worker")
    assert check_image(worker) == src

    dialog = page.get_by_role("alertdialog")
    profile.click()
    page.locator("#photo-remove").click()
    expect(dialog).to_be_visible()
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    assert check_image(profile) == src
    page.locator("#photo-remove").click()
    dialog.locator("[data-slot=alert-dialog-action]").click()
    expect(profile.locator("[data-slot=avatar-image]")).to_have_count(0)
    expect(header.locator("[data-slot=avatar-image]")).to_have_count(0)
    expect(header.locator("[data-slot=avatar-fallback]")).to_have_text("МП")
    page.reload()
    expect(profile.locator("[data-slot=avatar-image]")).to_have_count(0)
    expect(profile.locator("[data-slot=avatar-fallback]")).to_be_visible()
    profile.click()
    expect(page.locator("#photo-remove")).to_be_hidden()


def pass_first_quiz(page, base):
    page.goto(base + "pages/auth-test.html")
    for text in (
        "Выберу свой Ozon ID",
        "На экране Ozon ID выбрать",
        "Сообщить руководителю время",
        "Запросить у второго владельца",
    ):
        page.locator(".quiz-option", has_text=text).click()
    page.locator(".quiz-range input").fill("2")
    for key in range(4):
        for side in ("left", "right"):
            page.locator(f'[data-side="{side}"][data-key="{key}"]').click()
    for position in range(1, 5):
        row = page.locator(f'.quiz-order [data-pos="{position}"]')
        index = row.evaluate("el => Array.from(el.parentElement.children).indexOf(el)")
        for _ in range(index + 1 - position):
            row.locator('[data-dir="-1"]').click()
    for word in ("свои", "всех сотрудников", "Завершить", "логин"):
        page.locator(".quiz-pool").get_by_text(word, exact=True).click()
    for row, answer in zip(
        page.locator(".quiz-tf").all(), ("false", "false", "true", "true"), strict=True
    ):
        row.locator(f'input[value="{answer}"] + span').click()
    # The server randomly chooses two dialogues and shuffles their options.
    for group, task in zip(
        page.locator(".game fieldset").all(), page.evaluate("accountProfile.games[0]"), strict=True
    ):
        reply = next(choice["label"] for choice in task["options"] if choice["right"])
        group.get_by_role("button", name=reply, exact=True).click()
    with page.expect_response(base + "api/progress") as saved:
        page.locator(".quiz-submit").click()
    assert saved.value.ok
    expect(page.locator(".quiz-score")).to_have_text("9 из 9")
    assert page.evaluate("Imperial.progress.isDone('auth-test')")


def run(browser, base, login, password):
    admin = browser.new_page()
    worker = browser.new_page(
        viewport={"width": 320, "height": 740}, is_mobile=True, has_touch=True
    )
    errors = []
    for page in (admin, worker):
        page.set_default_timeout(10000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("response", lambda r: errors.append((r.status, r.url)) if r.status >= 400 else None)
    worker.goto(base + "profile")
    expect(worker).to_have_url(base + "login")
    sign_in(admin, base, login, password, "")
    worker_password = secrets.token_urlsafe(20)
    created = admin.request.post(
        base + "api/admin/users",
        headers={"X-Requested-With": "fetch"},
        data={"name": "Мария Петрова", "login": "worker", "password": worker_password},
    )
    assert created.status == 201
    admin.locator(".cabinet-link").click()
    check_profile(admin, base, None, "Администратор", 0)
    check_camera(admin)

    sign_in(worker, base, "worker", worker_password, "")
    worker.emulate_media(reduced_motion="reduce")
    read_intro_lessons(worker, base)
    pass_first_quiz(worker, base)
    worker.goto(base)
    percent, next_url = worker.evaluate(
        "[Imperial.progress.overall().percent, Imperial.url(Imperial.progress.next().slug)]"
    )
    assert percent > 0
    worker.locator(".account summary").click()
    worker.locator(".account").get_by_role("link", name="Личный кабинет").click()
    check_profile(worker, base, "Мария Петрова", "Сотрудник", percent)
    expect(worker.locator("#module-results .complete")).to_contain_text(["9 / 9"])
    expect(worker.locator(".study-days .studied").first).to_be_visible()
    assert worker.locator("#next-link").evaluate("a => a.href") == next_url
    check_photo(worker, admin, base)
    assert not errors, errors


if __name__ == "__main__":
    with test_server() as (base, login, password), sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=shutil.which("chromium"),
            args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
        )
        run(browser, base, login, password)
        browser.close()
