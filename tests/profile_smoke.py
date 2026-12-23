"""Exercise the private profile and photo editor with python -m tests.profile_smoke."""

import secrets
import shutil
from io import BytesIO

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from tests.smoke import sign_in, test_server


def check_profile(page, base, login, role, percent):
    expect(page).to_have_url(base + "profile")
    expect(page.locator("#profile-login")).to_have_text(login)
    expect(page.locator("#profile-role")).to_have_text(role)
    expect(page.locator("#login-count")).to_have_text("1")
    expect(page.locator("#session-count")).to_have_text("1")
    expect(page.locator("#profile-error")).to_be_hidden()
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


def check_photo(page, admin, base):
    profile = page.locator("#profile-photo")
    header = page.locator(".account summary")
    file = page.locator("#photo-file")
    file.set_input_files({"name": "invalid.txt", "mimeType": "text/plain", "buffer": b"invalid"})
    expect(page.locator("#photo-error")).to_be_visible()
    expect(page.locator("#photo-save")).to_be_hidden()

    photo = BytesIO()
    Image.new("RGB", (160, 120), "#ba983e").save(photo, format="PNG")
    file.set_input_files(
        {
            "name": "portrait" * 8 + ".png",
            "mimeType": "image/png",
            "buffer": photo.getvalue(),
        }
    )
    expect(page.locator("#photo-error")).to_be_hidden()
    expect(page.locator("#photo-preview")).to_be_visible()
    expect(profile.locator("[data-slot=avatar-image]")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth") <= page.viewport_size["width"]
    page.locator("#photo-save").click()
    src = check_image(profile)
    assert check_image(header) == src
    page.reload()
    assert check_image(header) == check_image(profile) == src
    admin.goto(base + "admin#users")
    worker = admin.locator("#records .person").filter(has_text="worker")
    assert check_image(worker) == src

    dialog = page.get_by_role("alertdialog")
    page.locator("#photo-remove").click()
    expect(dialog).to_be_visible()
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    assert check_image(profile) == src
    page.locator("#photo-remove").click()
    dialog.locator("[data-slot=alert-dialog-action]").click()
    expect(profile.locator("[data-slot=avatar-image]")).to_have_count(0)
    expect(header.locator("[data-slot=avatar-image]")).to_have_count(0)
    expect(header.locator("[data-slot=avatar-fallback]")).to_have_text("WO")
    page.reload()
    expect(profile.locator("[data-slot=avatar-image]")).to_have_count(0)
    expect(profile.locator("[data-slot=avatar-fallback]")).to_be_visible()
    expect(page.locator("#photo-remove")).to_be_hidden()


def run(browser, base, login, password):
    admin = browser.new_page()
    worker = browser.new_page(
        viewport={"width": 320, "height": 740}, is_mobile=True, has_touch=True
    )
    errors = []
    for page in (admin, worker):
        page.set_default_timeout(10000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
    worker.goto(base + "profile")
    expect(worker).to_have_url(base + "login")
    sign_in(admin, base, login, password, "admin")
    worker_password = secrets.token_urlsafe(20)
    created = admin.request.post(
        base + "api/admin/users",
        headers={"X-Requested-With": "fetch"},
        data={"login": "worker", "password": worker_password},
    )
    assert created.status == 201
    admin.locator('#sidebar a[href="/profile"]').click()
    check_profile(admin, base, login, "Администратор", 0)

    sign_in(worker, base, "worker", worker_password, "")
    # Complete the first lessons and a quiz in the disposable worker account.
    percent, next_url = worker.evaluate("""async () => {
        const {lessons, progress, url} = Imperial;
        for (const lesson of lessons) {
            if (lesson.type === 'quiz') {
                progress.saveQuiz(lesson.slug, 9, 9, true, SITE.passPercent);
                break;
            }
            progress.markDone(lesson.slug);
        }
        await accountStorage.flush();
        return [progress.overall().percent, url(progress.next().slug)];
    }""")
    assert percent > 0
    worker.locator(".account summary").click()
    worker.locator(".account").get_by_role("link", name="Личный кабинет").click()
    check_profile(worker, base, "worker", "Сотрудник", percent)
    expect(worker.locator("#module-results .complete")).to_contain_text(["9 / 9"])
    expect(worker.locator(".study-days .studied").first).to_be_visible()
    assert worker.locator("#next-link").evaluate("a => a.href") == next_url
    check_photo(worker, admin, base)
    assert not errors, errors


if __name__ == "__main__":
    with test_server() as (base, login, password), sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        run(browser, base, login, password)
        browser.close()
