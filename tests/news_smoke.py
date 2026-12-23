"""Run with python -m tests.news_smoke against an isolated PostgreSQL schema."""

import secrets
import shutil

from playwright.sync_api import expect, sync_playwright

from tests.smoke import check_fields, sign_in, test_server


def check_pin(page):
    pin = page.locator(".news-pin")
    expect(pin).to_have_text("Закреплено")
    expect(pin.locator("svg")).to_be_visible()
    assert pin.evaluate("""el => {
        const badge = getComputedStyle(el);
        const icon = getComputedStyle(el.querySelector('svg'));
        return badge.color !== badge.backgroundColor && icon.stroke === badge.color &&
            el.scrollWidth <= el.clientWidth && el.offsetHeight < 28;
    }""")


def check_news(browser, base, login, password):
    admin = browser.new_page(reduced_motion="reduce")
    context = browser.new_context(viewport={"width": 320, "height": 780}, reduced_motion="reduce")
    member = context.new_page()
    other = context.new_page()
    errors = []
    for page in (admin, member, other):
        page.set_default_timeout(10000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("response", lambda r: errors.append((r.url, r.status)) if r.status >= 400 else None)
    member.goto(base + "news")
    expect(member).to_have_url(base + "login")
    sign_in(admin, base, login, password, "")
    credentials = {"login": "member", "password": secrets.token_urlsafe(16)}
    assert admin.request.post(
        base + "api/admin/users",
        headers={"X-Requested-With": "fetch"},
        data={**credentials, "name": "Алексей"},
    ).ok
    sign_in(member, base, credentials["login"], credentials["password"], "")
    expect(member.locator(".course-nav [data-news-count]")).to_be_hidden()
    member.locator('.course-nav a[href="/news"]').click()
    expect(member.locator("#news-feed")).to_contain_text("Новостей пока нет")
    assert member.locator(".news-empty > svg").evaluate("""icon => {
        const rect = icon.getBoundingClientRect();
        return Math.abs(rect.x + rect.width / 2 - innerWidth / 2) < 1;
    }""")
    assert not member.locator('a[href="/admin#news"]').count()

    admin.goto(base + "admin")
    admin.locator('nav a[href="#news"]').click()
    admin.locator('a[href="#news/new"]').click()
    admin.locator('#news-editor [name="title"]').fill("График выдачи в выходные")
    body = "В субботу открываемся в 10:00.\nПодробности на https://example.org/.\n<b>Без HTML</b>"
    admin.locator('#news-editor [name="body"]').fill(body)
    admin.locator('#news-editor [name="pinned"]').check()
    check_pin(admin)
    expect(admin.locator("#news-sample .news-copy")).to_have_text(body)
    check_fields(admin)
    admin.get_by_role("button", name="Сохранить черновик").click()
    expect(admin.locator(".news-item")).to_contain_text("Черновик")
    member.reload()
    expect(member.locator("#news-feed")).to_contain_text("Новостей пока нет")
    admin.locator(".news-item").click()
    admin.get_by_role("button", name="Опубликовать").click()
    expect(admin.locator(".news-item")).to_contain_text("Опубликовано")

    member.goto(base)
    count = member.locator(".course-nav [data-news-count]")
    expect(count).to_have_text("1")
    expect(count).to_be_in_viewport(ratio=1)
    member.locator(".account summary").click()
    expect(member.locator(".account-panel [data-news-count]")).to_have_text("1")
    member.locator('.account-panel a[href="/news"]').click()
    expect(member.locator("#news-feed h2")).to_have_text("График выдачи в выходные")
    check_pin(member)
    member.locator("[data-theme-toggle]").click()
    expect(member.locator("html")).to_have_attribute("data-theme", "light")
    check_pin(member)
    expect(member.locator(".news-copy")).to_have_text(body)
    expect(member.locator(".news-copy a")).to_have_attribute("href", "https://example.org/")
    assert not member.locator(".news-copy b").count()
    assert member.evaluate("document.documentElement.scrollWidth <= innerWidth")
    expect(member.locator("[data-slot=breadcrumb-page]")).to_have_text("Новости")
    expect(member.locator(".news-heading [data-news-count]")).to_be_hidden()
    assert member.request.get(base + "api/news/unread").json()["unread_news"] == 0
    assert admin.request.get(base + "api/news/unread").json()["unread_news"] == 1

    admin.set_viewport_size({"width": 320, "height": 780})
    check_pin(admin)
    expect(admin.locator('#actions a[href="#news/new"] svg')).to_be_visible()
    assert admin.evaluate("document.documentElement.scrollWidth <= innerWidth")
    admin.locator(".news-item").click()
    admin.locator('#news-editor [name="title"]').fill("Новый график")
    check_fields(admin)
    assert admin.evaluate("document.documentElement.scrollWidth <= innerWidth")
    admin.get_by_role("button", name="Сохранить изменения").click()
    expect(admin.locator(".news-item")).to_contain_text("Новый график")
    member.reload()
    expect(member.locator("#news-feed h2")).to_have_text("Новый график")
    admin.locator(".news-item").click()
    admin.get_by_role("button", name="Снять с публикации").click()
    admin.locator('[data-slot="alert-dialog-action"]').click()
    expect(admin.locator(".news-item")).to_contain_text("Черновик")
    member.reload()
    expect(member.locator("#news-feed")).to_contain_text("Новостей пока нет")
    admin.locator(".news-item").click()
    admin.locator("#news-delete").click()
    admin.locator('[data-slot="alert-dialog-action"]').click()
    expect(admin.locator("#view")).to_contain_text("Новостей пока нет")

    # A long article and a second one below the fold must stay unread until scrolled.
    for title, text in [("Далее", "Короткий текст"), ("Начало", "Строка\n" * 100)]:
        assert admin.request.post(
            base + "api/admin/news",
            headers={"X-Requested-With": "fetch"},
            data={"title": title, "body": text, "published": True},
        ).ok
    member.goto(base + "pages/intro.html")
    expect(member.locator(".news-bell [data-news-count]")).to_have_text("2")
    assert member.evaluate("document.documentElement.scrollWidth <= innerWidth")
    member.locator(".news-bell").click()
    expect(member.locator(".news-dot")).to_have_count(2)
    member.wait_for_timeout(1100)
    counter = member.locator(".news-heading [data-news-count]")
    expect(counter).to_have_text("2")
    # Reading only the first item updates both tabs, including the off-screen marker.
    other.goto(base + "news")
    expect(other.locator(".news-dot")).to_have_count(2)
    member.bring_to_front()
    member.locator(".news-article").first.evaluate(
        "article => article.scrollIntoView({block:'end', behavior:'instant'})"
    )
    expect(counter).to_have_text("1")
    expect(other.locator(".news-heading [data-news-count]")).to_have_text("1")
    expect(other.locator(".news-article").first.locator(".news-dot")).to_have_count(0)
    expect(other.locator(".news-article").last.locator(".news-dot")).to_have_count(1)

    # A read on another device is detected on the next count refresh, without a broadcast.
    last = member.request.get(base + "api/news").json()["items"][-1]
    assert member.request.post(
        base + "api/news/read",
        headers={"X-Requested-With": "fetch"},
        data={
            "account": member.evaluate("accountProfile.user.id"),
            "items": [{"id": last["id"], "published_at": last["published_at"]}],
        },
    ).ok
    member.evaluate("ImperialUI.refreshNews()")
    expect(counter).to_be_hidden()
    expect(member.locator(".news-dot")).to_have_count(0)
    member.goto(base)
    expect(count).to_be_hidden()
    assert not errors, errors


if __name__ == "__main__":
    with test_server() as (base, login, password), sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        try:
            check_news(browser, base, login, password)
        finally:
            browser.close()
