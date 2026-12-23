"""Run with python -m tests.editor_smoke. Uses an isolated schema and a real browser."""

import secrets
import shutil

from bs4 import BeautifulSoup
from playwright.sync_api import expect, sync_playwright

from tests.smoke import sign_in, test_server


def check_preview_access(browser, page, base):
    preview = base + "api/admin/pages/intro/preview"
    headers = {"X-Requested-With": "fetch"}
    payload = {"version": 1, "title": "Урок", "html": "<p>Черновик</p>"}
    assert page.request.post(preview, data=payload).status == 403
    account = {"login": "student", "password": secrets.token_urlsafe(24)}
    assert page.request.post(base + "api/admin/users", headers=headers, data=account).ok
    student = browser.new_context(extra_http_headers=headers)
    try:
        assert student.request.post(preview, data=payload).status == 401
        assert student.request.post(base + "api/login", data=account).ok
        assert student.request.post(preview, data=payload).status == 403
        assert student.request.get(base + "panel/preview.js").status == 403
    finally:
        student.close()


def check_editor(page, base):
    errors = []
    preview_requests = []

    def observe(request):
        if request.url.startswith("http") and request.frame.parent_frame:
            preview_requests.append(request.url)

    page.on("request", observe)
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
    preview = page.frame_locator(".ed-viewport[aria-busy=false] iframe.is-ready")
    expect(preview.locator("h1")).to_have_text("Обучение сотрудников")
    expect(preview.locator(".doc-content p b").first).to_have_text("Условия выдачи")
    expect(preview.locator(".callout").first).to_have_attribute("data-slot", "alert")
    assert preview.locator("body").evaluate(
        "() => origin === 'null' && !accountProfile.user.is_admin"
    )
    click("Просмотр")
    click("На телефоне")
    assert preview.locator("body").evaluate("() => innerWidth === 375")
    click("По ширине блока")
    assert preview.locator("body").evaluate("() => innerWidth > 375")
    preview.get_by_text("Памятка", exact=True).first.click()
    expect(preview.locator("h1")).to_have_text("Обучение сотрудников")
    lesson = save("intro")
    assert lesson.h1.text == "Обучение сотрудников"
    assert lesson.p.b.text == "Условия выдачи"
    assert lesson.select_one('a[href="https://example.org/"]').text == "Памятка"
    assert lesson.select_one(".quick-check") and lesson.select_one(".table-wrap")

    open_editor("auth-test")
    count = blocks.count()
    # This quiz is locked for the administrator. Check it as a learner with
    # a temporary progress record and verify a draft never gets published.
    quiz_url = base + "api/admin/pages/auth-test"
    original = page.request.get(quiz_url).json()
    expect(preview.locator("[data-game] .game")).to_be_visible()
    click("HTML")
    page.get_by_label("Название в меню").fill("Тестовая версия")
    source = page.locator("#source textarea")
    source.fill("""
        <h1>Тест: вход в систему</h1>
        <script>parent.document.title = "unexpected"</script>
        <img src="/assets/../pages/intro.html" onerror="alert(1)">
        <div class="quiz">
          <div class="quiz-q" data-answer="1">
            <p class="quiz-question">Черновик вопроса</p>
            <label class="quiz-option"><input><span>Да</span></label>
            <label class="quiz-option"><input><span>Нет</span></label>
          </div>
          <div class="quiz-q" data-type="input" data-answer="Москва">
            <p class="quiz-question">Город</p><input class="quiz-input">
          </div>
          <button class="quiz-submit">Проверить</button>
        </div>""")
    expect(preview.locator(".quiz-question").first).to_have_text("Черновик вопроса")
    expect(preview.locator("h1")).to_have_text("Тестовая версия")
    expect(preview.locator("[data-slot=breadcrumb-page]")).to_have_text("Тестовая версия")
    assert not preview.locator("body script, img[onerror], .doc-content img[src]").count()
    preview.locator(".quiz-option", has_text="Да").click()
    preview.locator(".quiz-input").fill("Москва")
    page.locator("[data-theme-toggle]").click()
    expect(preview.locator("html")).to_have_attribute("data-theme", "light")
    expect(preview.locator(".quiz-input")).to_have_value("Москва")
    preview.locator(".quiz-submit").click()
    expect(preview.locator(".quiz-score")).to_have_text("2 из 2")
    assert page.request.get(quiz_url).json() == original
    assert page.evaluate(
        "!JSON.parse(accountStorage.getItem('imperial-progress'))?.done?.['auth-test']"
    )
    click("Обновить предпросмотр")
    expect(preview.locator(".quiz-submit")).to_be_visible()
    page.get_by_label("Название в меню").fill(original["title"])
    source.fill(original["html"])
    click("Редактор")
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
    expect(preview.locator("[data-quiz-goal]")).to_contain_text("75%")
    expect(preview.locator(".quiz-question").first).to_have_text("Какие варианты подходят?")
    expect(preview.locator(".quiz-q")).to_have_count(count + 1)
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
    assert not preview_requests, preview_requests
    assert not errors, errors


if __name__ == "__main__":
    with test_server() as (base, admin, password), sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        try:
            page = browser.new_page()
            sign_in(page, base, admin, password, "")
            check_preview_access(browser, page, base)
            check_editor(page, base)
            print("Редактирование уроков и тестов проверено.")
        finally:
            browser.close()
