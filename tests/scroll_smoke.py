"""Check the reading bar in Chromium without a backend: python -m tests.scroll_smoke."""

import shutil

from playwright.sync_api import sync_playwright


def check_scroll(page):
    page.set_content("""<!doctype html><body style="height:3000px">
        <header class="topbar"><div class="scroll-progress"></div></header>""")
    for sheet in ("base", "layout", "animations"):
        page.add_style_tag(path=f"styles/{sheet}.css")

    # Read the painted scale, including any CSS transition, on the first frame after a jump.
    page.evaluate("""() => {
        const bar = document.querySelector('.scroll-progress');
        window.scale = () => new DOMMatrix(getComputedStyle(bar).transform).a;
        window.jump = top => new Promise(resolve => {
            addEventListener('scroll', () => requestAnimationFrame(() => resolve(scale())), {once:true});
            scrollTo({top, behavior:'instant'});
        });
        scrollTo({top:1200, behavior:'instant'});
    }""")
    page.add_script_tag(path="scripts/scroll.js")
    assert page.evaluate("scale()") == 0.5
    assert 0.5 < page.evaluate("jump(2400)") < 1
    page.wait_for_function("scale() === 1")
    assert 0 < page.evaluate("jump(0)") < 1
    # Interrupt the return to the top, then change the content height without scrolling.
    page.evaluate("jump(1200)")
    page.wait_for_function("scale() === 0.5")
    page.evaluate("document.body.style.height = '5400px'")
    page.wait_for_function("scale() === 0.25")
    page.set_viewport_size({"width": 390, "height": 400})
    page.wait_for_function("scale() === 0.24")
    page.emulate_media(reduced_motion="reduce")
    assert page.evaluate("jump(0)") == 0
    assert page.evaluate("jump(5000)") == 1
    page.evaluate("document.body.style.height = '100px'")
    page.wait_for_function("document.documentElement.scrollHeight === innerHeight && scale() === 0")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        page = browser.new_page(viewport={"width": 1200, "height": 600})
        page.set_default_timeout(3000)
        check_scroll(page)
        browser.close()
