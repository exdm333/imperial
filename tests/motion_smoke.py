"""Check transitions and interruption in Chromium with both motion preferences."""

import shutil
from itertools import pairwise

from playwright.sync_api import expect, sync_playwright

from tests.smoke import sign_in, test_server


def check_loop(model, reduced, sheet):
    canvas = model.locator("canvas")
    if reduced:
        expect(model.locator("img")).to_be_visible()
        expect(canvas).to_have_count(0)
        assert model.locator("img").evaluate("img => img.naturalWidth > 0")
        return
    expect(canvas).to_be_visible()
    # Observe two cycles without interacting with the replay targets. Both
    # scenes stop drawing during the rest between cycles.
    canvas.evaluate(
        """(canvas, sheet) => {
        const ctx = canvas.getContext('2d');
        const draw = ctx.drawImage;
        let last;
        ctx.drawImage = function (image, ...args) {
            draw.call(this, image, ...args);
            if (!image.src.endsWith(sheet)) return;
            const now = performance.now();
            if (now - last >= 2200) {
                canvas.repeated = true;
                delete this.drawImage;
            }
            last = now;
        };
    }""",
        sheet,
    )
    expect(canvas).to_have_js_property("repeated", True, timeout=15000)


def check_password_help(page, dismiss, password=""):
    page.locator("#login").fill("demo")
    page.locator("#password").fill(password)
    help_button = page.get_by_role("button", name="Забыл(-а) пароль?")
    help_button.press("Enter")
    dialog = page.get_by_role("alertdialog", name="Свяжитесь с администратором")
    expect(dialog).to_have_css("opacity", "1")
    expect(dialog.get_by_role("button", name="Понятно")).to_be_focused()
    page.keyboard.press(dismiss)
    expect(page.locator("dialog[role=alertdialog]")).to_have_count(0)
    expect(help_button).to_be_focused()
    expect(page.locator("#login")).to_have_value("demo")
    expect(page.locator("#password")).to_have_value(password)
    expect(page.locator("form [role=alert]")).to_be_hidden()
    assert not page.evaluate('performance.getEntriesByName(location.origin + "/api/login").length')


def check_login(page, base):
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "login")
    model = page.locator(".access-model")
    check_loop(model, True, "shackle.webp")
    assert not page.evaluate(
        'performance.getEntriesByName(location.origin + "/panel/shackle.webp").length'
    )
    expect(page.locator(".submit")).to_be_in_viewport()
    check_password_help(page, "Escape")
    position = page.locator("form").bounding_box()
    page.emulate_media(reduced_motion="no-preference")
    check_loop(model, False, "shackle.webp")
    check_password_help(page, "Enter", "sample")
    # Reverse halfway through the reveal without relying on real-time frame delivery.
    page.evaluate("""async () => {
        const button = document.querySelector('[data-theme-toggle]');
        button.click();
        const transition = document.activeViewTransition;
        await transition.ready;
        const wave = document.getAnimations().find(a => a.animationName === 'theme-reveal');
        wave.currentTime = wave.effect.getTiming().duration / 2;
        button.click();
        await transition.finished;
    }""")
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    assert page.evaluate("localStorage.getItem('imperial-login-theme')") == "dark"
    expect(page.locator("#password")).to_have_value("sample")
    assert position == page.locator("form").bounding_box()
    page.emulate_media(reduced_motion="reduce")
    check_loop(model, True, "shackle.webp")
    assert page.request.get(base + "assets/store/imperial.webp").status == 401


def check_store(page, reduced):
    check_loop(page.locator(".store-model"), reduced, "greeting.webp")
    loops = page.locator(".store-pin, .store-route path").evaluate_all("""nodes =>
        nodes.filter(node => node.getAnimations().some(animation =>
            animation.effect.getTiming().iterations === Infinity &&
            animation.playState === 'running'
        )).length""")
    assert loops == (0 if reduced else 2)
    assets = page.evaluate("""() => performance.getEntriesByType("resource")
        .filter(r => r.name.includes("/assets/store/")).map(r => r.name.split("/").pop())""")
    assert {"pin.webp", "imperial.webp"} <= set(assets)
    for sheet in ("greeting.webp", "door.webp"):
        assert (sheet in assets) == (not reduced)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    expect(page.locator("[data-hub-continue]")).to_be_in_viewport()


def check_academy(page, reduced):
    page.locator(".academy-link").click()
    stage = page.locator(".tour-stage.in-view")
    expect(stage).to_be_in_viewport()
    stage.locator("img").evaluate_all("imgs => Promise.all(imgs.map(img => img.decode()))")
    size = page.locator("#about").evaluate("el => el.offsetHeight")
    for tab, key, scene, link in [
        ("study", "ArrowRight", "training", "pages/pickup_trainer.html"),
        ("training", "End", "award", "pages/certificate.html"),
        ("award", "ArrowRight", "study", "#modules"),
    ]:
        page.locator(f"#{tab}-tab").press(key)
        active = page.locator(f"#{scene}-tab")
        expect(active).to_be_focused()
        expect(active).to_have_attribute("aria-selected", "true")
        expect(page.get_by_role("tabpanel").locator("a")).to_have_attribute("href", link)
        model = stage.locator(".tour-art.is-current")
        expect(model).to_have_attribute("data-scene", scene)
        expect(model).to_have_css("opacity", "1")
        moving = model.evaluate("""el => el.getAnimations({subtree:true})
            .some(a => a.effect.getTiming().iterations === Infinity)""")
        assert moving == (not reduced)
        assert page.locator("#about").evaluate("el => el.offsetHeight") == size
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.evaluate("scrollTo({top:0, behavior:'instant'})")
    expect(stage).to_have_count(0)


def check_motion(page, base, reduced):
    page.emulate_media(reduced_motion="reduce" if reduced else "no-preference")
    page.goto(base)
    page.wait_for_selector(".course-module")
    check_store(page, reduced)
    check_academy(page, reduced)
    # Inspect the animation before the browser paints. Don't rely on a timer
    # firing at a specific point between two frames on a busy test machine.
    animated = page.evaluate("""() => {
        const tabs = document.querySelectorAll('.course-switch button');
        tabs[1].click();
        const active = document.querySelector('#hub-tests').getAnimations().length;
        tabs[0].click();
        tabs[1].click();
        tabs[0].click();
        return active > 0;
    }""")
    assert animated == (not reduced)
    expect(page.locator("#hub-tests")).to_be_hidden()
    expect(page.locator("#hub-modules")).to_be_visible()
    page.wait_for_function("""() => {
        const pane = document.querySelector('#hub-modules');
        return !pane.parentElement.getAnimations({subtree:true}).length &&
            pane.offsetHeight === pane.parentElement.offsetHeight;
    }""")

    account = page.locator(".account summary")
    account.click()
    expect(page.locator(".account-panel")).to_have_css("opacity", "1")
    page.keyboard.press("Escape")
    expect(account).to_be_focused()
    expect(page.locator("details.account[open]")).to_have_count(0)

    page.locator("[data-progress-reset]").click()
    dialog = page.get_by_role("alertdialog")
    expect(dialog).to_have_css("opacity", "1")
    page.keyboard.press("Escape")
    expect(page.locator("dialog[role=alertdialog]")).to_have_count(0)
    expect(page.locator("[data-progress-reset]")).to_be_focused()

    page.goto(base + "pages/intro.html")
    page.locator(".toc-inline summary").click()
    link = page.locator(".toc-inline a").nth(1)
    link.click()
    page.wait_for_function("""() => {
        const y = document.querySelector(':target')?.getBoundingClientRect().top;
        const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
        return Math.abs(y - padding) < 3;
    }""")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    # Theme changes must not restart the arrival animation of the article.
    animated = page.evaluate("""async () => {
        document.querySelector('[data-theme-toggle]').click();
        const transition = document.activeViewTransition;
        if (!transition) return false;
        await transition.ready;
        const wave = document.getAnimations().some(a => a.animationName === 'theme-reveal');
        await transition.finished;
        return wave;
    }""")
    assert animated == (not reduced)
    assert not page.locator("html.theme-switching").count()
    assert page.locator(".doc-main").evaluate(
        "el => !el.getAnimations().length && getComputedStyle(el).opacity === '1'"
    )


def check_meter(page, base):
    page.set_viewport_size({"width": 320, "height": 780})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base)
    meter = page.get_by_role("progressbar", name="Ваш прогресс")
    meter.scroll_into_view_if_needed()
    expect(meter.locator(".ascent-stop")).to_have_count(page.evaluate("SITE.modules.length - 1"))
    # Simulate another tab updating progress, without writing the test data to the server.
    page.evaluate("""() => {
        window.updateCourse = n => {
            const key = 'imperial-progress';
            const done = Object.fromEntries(Imperial.lessons.slice(0, n).map(l => [l.slug, 1]));
            accountProfile.state[key] = JSON.stringify({done, quiz:{}});
            window.dispatchEvent(Object.assign(new Event('account-change'), {key}));
        };
        window.filled = () => 1 - Number(document.querySelector('.ascent-path').getAttribute('stroke-dashoffset'));
        updateCourse(0);
    }""")
    assert page.evaluate("filled()") == 0
    points = page.evaluate("""() => {
        const hiker = document.querySelector('.ascent-hiker');
        const positions = [];
        for (let i = 0; i <= Imperial.lessons.length; i++) {
            updateCourse(i);
            const {e, f} = hiker.transform.baseVal.getItem(0).matrix;
            positions.push([e, f, filled()]);
        }
        updateCourse(0);
        return positions;
    }""")
    for (x1, y1, ratio1), (x2, y2, ratio2) in pairwise(points):
        assert x1 < x2 and y1 > y2 and ratio1 < ratio2
    page.emulate_media(reduced_motion="no-preference")
    page.wait_for_selector(".ascent.is-visible")
    page.evaluate("updateCourse(Imperial.lessons.length)")
    expect(meter).to_have_attribute("aria-valuenow", "100")
    page.wait_for_function("() => filled() > 0.1")
    # Interrupt the climb. A reset should reverse from the current point without a jump.
    before, after = page.evaluate("""() => {
        const before = filled();
        updateCourse(0);
        return [before, filled()];
    }""")
    assert 0 < before == after < 1
    page.wait_for_function("() => filled() === 0")
    page.emulate_media(reduced_motion="reduce")
    assert page.evaluate("updateCourse(Imperial.lessons.length), filled()") == 1
    expect(page.locator("[data-hub-progress-text]")).to_have_text("100%")
    expect(meter.locator(".ascent-cheer")).to_have_css("opacity", "1")
    expect(meter.locator(".ascent-stop:not(.is-passed)")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


if __name__ == "__main__":
    with test_server() as (base, login, password), sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        page = browser.new_page(viewport={"width": 390, "height": 780})
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        check_login(page, base)
        sign_in(page, base, login, password, "")
        for reduced in (False, True):
            check_motion(page, base, reduced)
        check_meter(page, base)
        assert not errors, errors
        browser.close()
        print("Переходы, повторные действия и режим уменьшенного движения проверены.")
