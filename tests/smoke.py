"""Проверка сайта в чистом профиле Chromium. Запуск из корня: python3 tests/smoke.py."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import shutil
from threading import Thread

from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_codes(page):
    field = page.locator('[data-barcode-input]')
    for kind, value, expected in [
        ('code128', 'A-001', 'A-001'),
        ('code39', 'PVZ-4', 'PVZ-4'),
        ('ean8', '9638507', '96385074'),
        ('ean13', '400638133393', '4006381333931'),
        ('upca', '03600029145', '036000291452'),
        ('qr', 'Пункт №1', 'Пункт №1'),
    ]:
        page.locator(f'[name=barcode-format][value="{kind}"] + span').click()
        field.fill(value)
        page.wait_for_selector('.barcode-paper svg')
        assert page.locator('.barcode-value').inner_text() == expected, kind
    page.locator('[name=barcode-format][value=ean13] + span').click()
    field.fill('4006381333939\n4006381333931')
    page.wait_for_selector('.barcode-paper svg')
    assert page.locator('.barcode-card.is-error').count() == 1


def check_site(browser, base):
    context = browser.new_context(viewport={'width': 320, 'height': 740},
                                  is_mobile=True, has_touch=True, reduced_motion='reduce')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)
    page.goto(base)
    page.wait_for_function('!!navigator.serviceWorker.controller')
    assert page.evaluate('Imperial.progress.isLocked(Imperial.lessons[1].slug)')
    assert page.evaluate('!performance.getEntriesByType("resource").some(r => r.name.endsWith(".html"))')
    page.evaluate('Imperial.openSearch()')
    assert page.locator('.search-results a').count()
    assert not page.evaluate('performance.getEntriesByType("resource").some(r => r.initiatorType === "fetch")')
    page.keyboard.press('Escape')

    # Открываем все уроки только в одноразовом профиле теста.
    page.evaluate("""() => {
      for (const l of Imperial.lessons) {
        if (l.type === 'quiz') Imperial.progress.saveQuiz(l.slug, 9, 9, true, SITE.passPercent);
        else Imperial.progress.markDone(l.slug);
      }
    }""")
    pages = page.evaluate('[...Imperial.all.map(p => p.slug), SITE.certificate.slug]')
    assert len(set(pages)) == len(pages)
    context.set_offline(True)
    games = questions = missions = 0
    for slug in ['', *pages]:
        url = base + (f'pages/{slug}.html' if slug else '')
        response = page.goto(url)
        assert response.from_service_worker and page.url == url, slug
        assert page.evaluate('!!window.Imperial && !Imperial.locked'), slug
        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), slug
        assert page.evaluate("""() => [...document.querySelectorAll('[data-shift]')].every(
          el => el.textContent && el.textContent === SITE.shift[el.dataset.shift]) &&
          [...document.querySelectorAll('[data-answer-shift]')].every(
          el => el.dataset.answer && el.dataset.answer === SITE.shift[el.dataset.answerShift])"""), slug
        if page.evaluate('Imperial.current?.module && Imperial.current.type !== "quiz"'):
            page.locator('#mission [data-stage]').wait_for(timeout=5000)
            page.locator('.mission-art img').evaluate('el => el.decode()')
            missions += 1
        if page.evaluate('Imperial.current?.type === "quiz"'):
            num = page.locator('.quiz-q').count()
            assert num and page.locator('[data-quiz-goal]').inner_text(), slug
            questions += num
            assert page.locator('[data-type=game]').count() == page.locator('.game').count(), slug
            games += page.locator('.game').count()
            page.locator('.quiz-submit').click()
            assert page.locator('.is-missing').count(), slug
        if slug == 'barcode_generator':
            check_codes(page)
        if slug == 'certificate':
            page.locator('.cert-form input').fill('Ш' * 29 + ' ' + 'Ш' * 30)
            assert not page.locator('.cert-name.is-empty').count()
            pdf = page.pdf(prefer_css_page_size=True, print_background=True)
            assert len(re.findall(rb'/Type\s*/Page\b', pdf)) == 1, 'PDF должен занимать один лист'
    page.evaluate("Imperial.openSearch('', SITE.shift.arrival)")
    page.wait_for_selector('.search-results a')
    assert not errors, errors
    print(f'Офлайн открыто страниц — {len(pages) + 1}, игровых уроков — {missions}, '
          f'вопросов — {questions}, мини-игр в тестах — {games}.')
    context.close()


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
                check_site(browser, f'http://127.0.0.1:{server.server_port}/')
                browser.close()
        finally:
            server.shutdown()
