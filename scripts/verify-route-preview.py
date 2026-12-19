"""Smoke-test a loopback, credential-free synthetic Route preview with Playwright."""
from pathlib import Path
from urllib.parse import urlsplit
import sys, os

from playwright.sync_api import sync_playwright


def verify(page, origin, folder):
    def button(name):
        return page.get_by_role("button", name=name, exact=True).first

    def capture(name):
        page.wait_for_timeout(450)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.evaluate("document.documentElement.scrollHeight <= innerHeight + 1")
        page.screenshot(path=folder / (name + ".png"))

    def load(scenario):
        page.goto(origin + "/route?scenario=" + scenario, wait_until="domcontentloaded")
        page.locator(".leaflet-container").wait_for()
        assert page.locator("main header small").first.text_content() == "Demo"
        page.wait_for_timeout(700)

    load("")
    assert page.locator("aside a").last.get_attribute("href") == "/book?productId=00000000-0000-4000-8000-000000000001"
    assert page.locator("aside a").first.get_attribute("href").startswith("https://www.google.com/maps/dir/")
    capture("initial")
    button("Fit full route").click()
    capture("fit")
    for marker in page.locator(".leaflet-marker-icon[aria-label]").all():
        box = marker.bounding_box()
        canvas = page.locator(".leaflet-container").bounding_box()
        for axis, dimension in [("x", "width"), ("y", "height")]:
            assert canvas[axis] <= box[axis] <= canvas[axis] + canvas[dimension] - box[dimension]

    handle = page.locator("aside > button")
    rect = handle.bounding_box()
    x, y = rect["x"] + rect["width"]/2, rect["y"] + 18
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x, y-60, steps=6)
    page.mouse.up()
    assert handle.get_attribute("aria-expanded") == "true"
    capture("expanded")
    page.locator("aside li button").nth(1).click()
    page.locator("#stop-heading + img").evaluate("img => img.decode()")
    assert page.locator("#stop-heading").text_content() == "Riverside"
    assert page.locator("aside section a").get_attribute("href").startswith("/explore/")
    capture("detail")
    for lang in ["it", "es", "de", "en"]:
        page.locator("select").first.select_option(lang)
        assert page.locator("#stop-heading").is_visible()
        assert page.locator(".leaflet-marker-icon[aria-pressed=true]").count() == 1
        capture("detail-"+lang)
    page.keyboard.press("Escape")
    page.keyboard.press("Escape")
    assert handle.get_attribute("aria-expanded") == "false"
    button("Find van").click()
    assert button("Find van").get_attribute("aria-pressed") == "true"
    page.wait_for_timeout(450)
    page.mouse.move(130, 345)
    page.mouse.down()
    page.mouse.move(190, 395, steps=8)
    page.mouse.up()
    assert button("Find van").get_attribute("aria-pressed") == "false"
    button("Fit full route").click()
    capture("compact")
    page.locator(".leaflet-marker-icon[aria-label]").first.click()
    page.locator("#stop-heading").wait_for()
    button("Fit full route").click()
    button("Find me").click()
    page.get_by_text("Location access is off.", exact=False).wait_for()
    page.keyboard.press("Escape")
    page.context.grant_permissions(["geolocation"], origin=origin)
    page.context.set_geolocation({"latitude":42.0701, "longitude":19.51, "accuracy":10})
    button("Find me").click()
    page.locator("#route-panel a").first.wait_for()
    page.keyboard.press("Escape")
    button("Fit full route").click()
    for width, height in [(320,568),(375,667),(390,844),(430,932),(844,390),(768,1024),(1440,900)]:
        page.set_viewport_size({"width":width,"height":height})
        capture(str(width))
    page.set_viewport_size({"width":390,"height":844})
    for scenario, label in {"active":"Estimated van arrival", "auto":"Estimated van arrival", "unverified":"Service unconfirmed","stale":"Last known position",
                            "none":"No service scheduled today.","summer":"Hop on hop off",
                            "full":"Fully booked","completed":"No more departures today",
                            "error":"Timetable unavailable","inactive":"Off service"}.items():
        load(scenario)
        body = page.locator("main").inner_text()
        assert label in body, (scenario,body)
        assert ("Estimated" in body) == (scenario in ("active","auto"))
        if scenario=="auto":
            assert "Service unconfirmed" in body and "Tour in progress" not in body
        assert page.locator("[data-van-icon][data-stale]").count() == int(scenario == "stale")
        assert page.locator("aside [role=group] button").count() == (6 if scenario=="summer" else 4)
        capture(scenario)


if __name__ == "__main__":
    origin = "http://127.0.0.1:" + str(int(sys.argv[1]))
    folder = Path(sys.argv[2])
    folder.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(proxy={"server":os.environ["HTTPS_PROXY"],"bypass":"127.0.0.1"} if os.getenv("HTTPS_PROXY") else None,executable_path=playwright.chromium.executable_path)
        page = browser.new_page(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True,
                                permissions=[], service_workers="block")
        page.set_default_timeout(9000)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type=="error" else None)
        page.on("request", lambda req: errors.append("unexpected request") if
                req.method != "GET" or urlsplit(req.url).hostname not in ("127.0.0.1","tile.openstreetmap.org",None) else None)
        verify(page, origin, folder)
        assert not errors, errors[:2]
        print("Chrome",browser.version,"passed")
