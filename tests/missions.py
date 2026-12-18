"""Прохождение всех игровых уроков в отдельном профиле. Запуск из корня: python3 tests/missions.py."""

from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import shutil
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from smoke import Handler


def check_lesson(page, slug):
    game = page.locator('#mission')
    game.locator('[data-stage="0"]').wait_for()
    steps = page.evaluate('Imperial.missions[Imperial.currentSlug].steps')
    assert steps, slug
    score = 0
    points = game.locator('[data-score]')
    expect(points).to_be_visible()
    expect(points).to_have_text('0 баллов', use_inner_text=True)

    # Открытие и прокрутка конспекта больше не должны засчитывать урок.
    page.locator('[data-notes]:visible').first.tap()
    page.locator('.doc-content').wait_for()
    page.evaluate("""async () => {
        scrollTo({top: document.body.scrollHeight, behavior: 'instant'});
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }""")
    page.locator('[data-play]:visible').first.tap()
    assert page.evaluate('Imperial.progress.next()?.slug') == slug, slug

    retried = False
    for index, step in enumerate(steps):
        if index == 1:
            page.reload()
        stage = game.locator(f'[data-stage="{index}"]')
        stage.wait_for()
        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), (slug, index)
        assert board_fits(page), (slug, index)
        missed = False
        board = game.locator('.mission-board')
        # Элементы перемешаны на экране. Индексы соответствуют исходному сценарию.
        kind = step['type']
        size = len(step['items'])
        if kind == 'match':
            for i in range(size):
                if i == 1 and size > 2 and slug == 'intro':
                    board.locator('[data-right="2"]').tap()
                    board.locator('[data-left="1"]').tap()
                    game.locator('.mission-feedback.is-wrong').wait_for()
                    game.locator('[data-notes]').tap()
                    page.locator('[data-play]').tap()
                    assert board.locator('button.is-hit').count() == 2
                    assert board.locator('svg path').count() == 1
                    missed = True
                board.locator(f'[data-left="{i}"]').tap()
                board.locator(f'[data-right="{i}"]').tap()
        else:
            if kind in ('choice', 'chat', 'shelf') and not retried:
                board.locator('[data-item="1"]').tap()
                game.locator('.mission-feedback.is-wrong').wait_for()
                assert page.evaluate('Imperial.progress.next()?.slug') == slug, (slug, index)
                retried = True
                missed = True
            count = {'choice': 1, 'chat': 1, 'shelf': 1, 'order': size,
                     'inspect': step.get('count')}[kind]
            for i in range(count):
                board.locator(f'[data-item="{i}"]').tap()
        game.locator('.mission-feedback.is-right').wait_for()
        score += 5 if missed else 10
        expect(points).to_have_text(f'{score} баллов', use_inner_text=True)
        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), (slug, index)
        if index + 1 < len(steps):
            assert page.evaluate('Imperial.progress.next()?.slug') == slug, (slug, index)
        game.locator('[data-continue]').tap()
    game.locator('.mission-complete').wait_for()
    assert game.locator('.icon').evaluate_all(
        'icons => icons.every(i => getComputedStyle(i).maskImage !== "none")'), slug
    assert page.evaluate('Imperial.progress.isDone(Imperial.currentSlug)'), slug
    if slug == 'intro':
        game.locator('[data-replay]').tap()
        game.locator('[data-stage="0"]').wait_for()
        expect(points).to_have_text('0 баллов', use_inner_text=True)
        assert page.evaluate('Imperial.progress.isDone(Imperial.currentSlug)')
    return len(steps)


def board_fits(page):
    # Точки для соединения пар выступают за край кнопки, проверяем границы самого текста.
    return page.evaluate("""() => [...document.querySelectorAll('.mission-board button')].every(b => {
        const bounds = b.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(b);
        const content = range.getBoundingClientRect();
        return bounds.height >= 44 && bounds.right <= document.documentElement.clientWidth &&
            content.left >= bounds.left - 1 && content.right <= bounds.right + 1;
    })""")


def run(browser, base):
    context = browser.new_context(viewport={'width': 320, 'height': 740}, has_touch=True,
                                  is_mobile=True, reduced_motion='reduce', service_workers='block')
    page = context.new_page()
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(base)
    lessons = page.evaluate('Imperial.lessons.map(l => [l.slug, l.type === "quiz"])')
    games = stages = 0
    for i, (slug, quiz) in enumerate(lessons):
        assert page.evaluate('Imperial.progress.next()?.slug') == slug, slug
        if quiz:
            # Отдельные тесты модуля имитируются только в этом временном профиле.
            page.evaluate('s => Imperial.progress.saveQuiz(s, 1, 1, true, SITE.passPercent)', slug)
            continue
        page.goto(f'{base}pages/{slug}.html')
        stages += check_lesson(page, slug)
        games += 1
        if i + 1 < len(lessons):
            assert not page.evaluate('s => Imperial.progress.isLocked(s)', lessons[i + 1][0]), slug
        assert not errors, (slug, errors)
    assert games and page.evaluate('Imperial.progress.overall().percent === 100')
    print(f'Пройдено игровых уроков — {games}, этапов — {stages}.')
    context.close()


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=root)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
                run(browser, f'http://127.0.0.1:{server.server_port}/')
                browser.close()
        finally:
            server.shutdown()
