"""Run with python -m tests.editor_smoke. Uses an isolated schema and a real browser."""

import shutil

from bs4 import BeautifulSoup
from playwright.sync_api import expect, sync_playwright

from tests.smoke import sign_in, test_server


def check_editor(page, base):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(10000)

    def open_editor(slug):
        page.goto(base + "admin#pages/" + slug)
        page.locator(f'#editor a[href="/pages/{slug}.html"]').wait_for()

    def save(slug):
        url = base + "api/admin/pages/" + slug
        version = page.request.get(url).json()["version"]
        with page.expect_response(lambda r: r.url == url and r.request.method == "PUT") as saved:
            page.locator("[form=editor]").click()
        assert saved.value.ok
        result = page.request.get(url).json()
        assert result["version"] == version + 1
        return BeautifulSoup(result["html"], "html.parser")

    def click(title):
        page.get_by_role("button", name=title, exact=True).click()

    def insert(kind, what):
        page.locator(".ed-insert select").select_option(kind)
        click("Добавить " + what)

    open_editor("intro")
    blocks = page.locator(".ed-item")
    count = blocks.count()
    page.locator("#fragments textarea").first.fill("Обучение сотрудников")
    insert("paragraph", "блок")
    rich = page.locator('.ed-copy[contenteditable="true"]').first
    rich.fill("Условия выдачи")
    rich.select_text()
    click("Полужирный")
    insert("paragraph", "блок")
    rich.fill("Памятка")
    rich.select_text()
    click("Добавить ссылку")
    page.locator("#account-dialog input").fill("https://example.org/")
    page.locator('#account-dialog button[type="submit"]').click()
    click("Дублировать блок")
    assert blocks.count() == count + 3
    remove = page.locator(".ed-heading .ed-danger")
    confirmation = page.get_by_role("alertdialog", name="Удалить блок?")
    remove.click()
    confirmation.get_by_role("button", name="Отмена").click()
    assert blocks.count() == count + 3
    remove.click()
    confirmation.get_by_role("button", name="Удалить", exact=True).click()
    expect(blocks).to_have_count(count + 2)
    page.locator('#trail a[href="#pages"]').click()
    page.get_by_role("alertdialog").get_by_role("button", name="Вернуться").click()
    expect(page).to_have_url(base + "admin#pages/intro")
    expect(blocks).to_have_count(count + 2)
    click("Просмотр")
    assert "Обучение сотрудников" in page.locator(".ed-preview").inner_text()
    lesson = save("intro")
    assert lesson.h1.text == "Обучение сотрудников"
    assert lesson.p.b.text == "Условия выдачи"
    assert lesson.select_one('a[href="https://example.org/"]').text == "Памятка"
    assert lesson.select_one(".quick-check") and lesson.select_one(".table-wrap")

    open_editor("auth-test")
    count = blocks.count()
    click("Настройки теста")
    page.get_by_label("Проходной балл, %").fill("75")
    page.locator(".ed-item").first.click()
    page.get_by_label("Вопрос", exact=True).fill("На какой адрес отправить посылку?")
    click("Добавить вариант")
    page.get_by_label("Вариант 4", exact=True).fill("Адрес получателя")
    page.get_by_label("Правильный ответ 4").check()
    page.locator(".ed-active .ed-stack .ed-tools").last.locator("button").first.click()
    assert page.get_by_label("Правильный ответ 3").is_checked()
    page.locator(".ed-copy").last.fill("Сверьте получателя.")
    insert("multi", "вопрос")
    page.get_by_label("Вопрос", exact=True).fill("Какие варианты подходят?")
    page.locator(".ed-heading [title='Переместить выше']").click()
    page.set_viewport_size({"width": 360, "height": 780})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    quiz = save("auth-test")
    assert quiz.select_one(".quiz")["data-pass"] == "75"
    questions = quiz.select(".quiz-q")
    assert len(questions) == count + 1
    assert questions[0]["data-type"] == "multi"
    assert questions[1].select_one(".quiz-question").text == "На какой адрес отправить посылку?"
    assert questions[1]["data-answer"] == "3"
    assert questions[1].select(".quiz-option")[2].get_text(strip=True) == "Адрес получателя"
    assert questions[1].select_one(".quiz-explain").text == "Сверьте получателя."
    assert quiz.select_one(".quiz-gap") and quiz.select_one("[data-game]")

    # Open every kind of legacy question in the visual editor. Switching
    # between questions alone must not serialize or replace any markup.
    open_editor("final-test")
    source = page.locator("#source textarea")
    original = source.input_value()
    for i in range(blocks.count()):
        blocks.nth(i).click()
        assert "нестандартная разметка" not in page.locator(".ed-active").inner_text()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert source.input_value() == original

    # Each newly created template must also initialize in the learner's quiz engine.
    open_editor("auth-test")
    page.set_viewport_size({"width": 1280, "height": 800})
    before = blocks.count()
    types = page.locator(".ed-insert option").evaluate_all("opts => opts.map(o => o.value)")
    for kind in types:
        insert(kind, "вопрос")
    save("auth-test")
    page.goto(base + "pages/intro.html")
    page.evaluate("""() => {
        for (const lesson of Imperial.lessons.slice(0, 3)) Imperial.progress.markDone(lesson.slug);
        return accountStorage.flush();
    }""")
    page.goto(base + "pages/auth-test.html")
    page.locator(".quiz-submit").click()
    assert page.locator(".quiz-q").count() == before + len(types)
    assert page.locator(".is-missing").count()
    assert not errors, errors


if __name__ == "__main__":
    with test_server() as (base, admin, password), sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        try:
            page = browser.new_page()
            sign_in(page, base, admin, password, "admin")
            check_editor(page, base)
            print("Редактирование уроков и тестов проверено.")
        finally:
            browser.close()
