#!/usr/bin/env python3
"""The installer pages in a real Chromium (headless): they load without JavaScript or module errors, and the
buttons reach their handlers.

No badge and no serial port are involved. navigator.serial.requestPort is replaced by a stub that records the
call and answers like a user who closes the port chooser, so the hardware test's run() starts and stops before
any connection. Nothing can be read, written or erased.

Also checks that a module with a missing export (the FLASH_SIZE bug) is detected: the page then reports a
module error and the button does nothing.
"""
import functools
import http.server
import os
import subprocess
import sys
import tempfile
import threading

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print("installer pages in Chromium: SKIPPED (Python package 'playwright' not installed; "
          "pip install playwright, then: playwright install chromium, or set CHROME=/path/to/chrome)")
    sys.exit(0)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME = os.environ.get("CHROME") or next((c for c in ("/usr/bin/google-chrome", "/usr/bin/chromium",
                                                         "/usr/bin/chromium-browser") if os.path.exists(c)), None)

STUB = """
window.__requestPortCalls = 0;
const fakeSerial = {
  requestPort: async (opts) => {
    window.__requestPortCalls++;
    window.__requestPortFilters = JSON.stringify(opts || null);
    throw new DOMException("No port selected by the user.", "NotFoundError");
  },
  getPorts: async () => [],
  addEventListener() {}, removeEventListener() {},
};
Object.defineProperty(Navigator.prototype, "serial", { get: () => fakeSerial, configurable: true });
"""

passed = 0


def ok(cond, what):
    global passed
    if not cond:
        raise SystemExit("FAILED: " + what)
    passed += 1


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def serve():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


# A port whose open() fails the way Chrome reports it, to check the diagnosis the page shows.
PORT_FAILS = """
window.__opens = 0; window.__writes = 0;
const failingPort = (name, message) => ({
  getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }),
  open: async () => { window.__opens++; throw new DOMException(message, name); },
  close: async () => {}, setSignals: async () => {}, readable: null,
  writable: { getWriter: () => ({ write: async () => { window.__writes++; }, releaseLock() {}, close: async () => {} }) },
});
window.__failWith = null;
const realStub = navigator.serial.requestPort;
navigator.serial.requestPort = async (opts) => {
  if (!window.__failWith) return realStub(opts);
  window.__requestPortCalls++;
  return failingPort(window.__failWith[0], window.__failWith[1]);
};
"""


def open_page(browser, url, route=None, user_agent=None):
    ctx = browser.new_context(**({"user_agent": user_agent} if user_agent else {}))
    ctx.add_init_script(STUB)
    ctx.add_init_script(PORT_FAILS)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
    # Missing files count as errors, except the favicon browsers ask for on their own.
    # firmware/manifest.json exists only after `make release`; the page handles its absence.
    page.on("response", lambda r: r.status >= 400 and not r.url.endswith(("/favicon.ico", "/firmware/manifest.json"))
            and errors.append(f"HTTP {r.status} {r.url}"))
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    if route:
        page.route(*route)
    page.goto(url, wait_until="load")
    page.wait_for_timeout(1000)  # module graph linked and evaluated
    return ctx, page, errors, requests


def main():
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}/"
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True,  # CHROME None: Playwright's own Chromium
                                    args=["--disable-background-networking", "--disable-sync", "--no-first-run"])

        # ---- hwtest.html: loads cleanly, and the button runs run()
        ctx, page, errors, requests = open_page(browser, base + "hwtest.html")
        ok(not errors, f"hwtest.html loads without JavaScript/module errors {errors}")
        mods = sorted({u[len(base):] for u in requests if u.endswith(".js")})
        for m in ["js/hwtest_page.js", "js/hwtest.js", "js/readonly.js", "js/flashio.js", "js/plan.js",
                  "js/limits.js", "js/md5.js", "js/version.js", "vendor/esptool-js/esptool.js"]:
            ok(m in mods, f"hwtest.html loaded {m}")
        ok(not any(m in mods for m in ["js/session.js", "js/installer.js"]),
           f"hwtest.html loads no installing module ({mods})")
        ok(page.is_enabled("#run"), "run button enabled (Web Serial present)")
        code_line = page.evaluate("document.getElementById('log').textContent")
        ok("md5-timeout-8000-settle-250-diag-1" in code_line and "MIXED" not in code_line, f"code ids shown, all equal ({code_line.strip()})")
        ok(page.is_hidden("#unsupported"), "no 'unsupported browser' note")
        page.evaluate("document.getElementById('log').textContent = 'stale'")
        page.click("#run")
        page.wait_for_function("window.__requestPortCalls > 0", timeout=5000)
        ok(page.evaluate("window.__requestPortCalls") == 1, "clicking the button calls run() -> requestPort once")
        ok("6790" in page.evaluate("window.__requestPortFilters") or "0x1a86" in page.evaluate("window.__requestPortFilters")
           or "6790" in page.evaluate("window.__requestPortFilters"), "port chooser filtered to the CH340 (0x1a86)")
        page.wait_for_function("!document.getElementById('run').disabled", timeout=5000)
        ok(page.evaluate("document.getElementById('log').textContent").startswith("Code: "), "run() started (log restarted with the code ids)")
        ok("No serial port was chosen" in page.inner_text("#result") and "not visible" in page.inner_text("#steps"),
           "closed chooser: 'no port chosen' with what to check, no connection attempt")
        ok("dialout" not in page.inner_text("#steps"), "closed chooser is not called a permission problem")
        ok(not errors, f"no errors after the click {errors}")
        ctx.close()

        # ---- a stale cached hwtest.js (different code id) is detected and the test refuses to start
        def stale(route):
            body = open(os.path.join(ROOT, "js", "hwtest.js"), encoding="utf8").read()
            route.fulfill(status=200, content_type="text/javascript",
                          body=body.replace('HWTEST_CODE_ID = "md5-timeout-8000-settle-250-diag-1"', 'HWTEST_CODE_ID = "older"'))
        ctx, page, errors, _ = open_page(browser, base + "hwtest.html", ("**/js/hwtest.js", stale))
        ok("MIXED VERSIONS" in page.evaluate("document.getElementById('log').textContent"), "mixed versions shown on load")
        page.click("#run")
        page.wait_for_timeout(300)
        ok(page.evaluate("window.__requestPortCalls") == 0 and "different versions" in page.inner_text("#result"),
           "mixed versions: no port requested, clear message")
        ctx.close()

        # ---- serial diagnostics on Linux: open() refused -> permission first, also 'port in use'; commands only shown
        LINUX = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"
        WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36"
        for ua, name, msg, want, forbid in [
            (LINUX, "NetworkError", "Failed to open serial port.", ["no permission", 'sudo usermod -aG dialout "$USER"',
             'sudo setfacl -m u:"$USER":rw /dev/ttyUSB0', "groups", "ttyACM0", "another program"], []),
            (LINUX, "InvalidStateError", "The port is already open.", ["already open in this browser"], ["dialout"]),
            (WIN, "NetworkError", "Failed to open serial port.", ["another program"], ["dialout", "setfacl"]),
        ]:
            ctx, page, errors, _ = open_page(browser, base + "hwtest.html", user_agent=ua)
            page.evaluate(f"window.__failWith = {[name, msg]!r}")
            page.click("#run")
            page.wait_for_function("!document.getElementById('run').disabled && !document.getElementById('result').hidden", timeout=8000)
            text = page.inner_text("#result") + "\n" + page.inner_text("#steps")
            for w in want:
                ok(w in text, f"{name} ({'Linux' if ua == LINUX else 'Windows'}): shows '{w}'")
            for f in forbid:
                ok(f not in text, f"{name} ({'Linux' if ua == LINUX else 'Windows'}): does not show '{f}'")
            ok(page.evaluate("window.__opens") == 1 and page.evaluate("window.__writes") == 0,
               f"{name}: one open attempt, nothing written to the port")
            if "dialout" in want[1:2] or 'sudo usermod -aG dialout "$USER"' in want:
                ok(page.locator("#steps li.cmd code").count() == 2, "the two commands are shown as copyable code")
            ctx.close()

        # ---- index.html: loads cleanly too
        ctx, page, errors, requests = open_page(browser, base + "index.html")
        ok(not errors, f"index.html loads without JavaScript/module errors {errors}")
        ok(any(u.endswith("js/installer.js") for u in requests), "index.html loaded installer.js")
        top = page.locator("#hwtest-top")
        ok(top.count() == 1 and top.is_visible() and top.inner_text().strip() == "Hardware Test (read-only)",
           "index.html: visible 'Hardware Test (read-only)' link at the top")
        ok(top.get_attribute("href") == "hwtest.html", "relative URL hwtest.html (works under http.server -d cpc-installer)")
        links = page.locator('a[href="hwtest.html"]')
        ok(links.count() >= 3 and all(links.nth(i).get_attribute("target") == "_blank" and
                                      "noopener" in links.nth(i).get_attribute("rel") for i in range(links.count())),
           "every hardware test link opens in a new tab (noopener)")
        with ctx.expect_page() as new_tab:
            top.click()
        tab = new_tab.value
        tab.wait_for_load_state("load")
        tab.wait_for_timeout(1000)
        ok(tab.url == base + "hwtest.html", f"new tab shows {tab.url}")
        ok(page.url == base + "index.html", "the installer stays open in its own tab")
        ok(tab.is_enabled("#run") and "md5-timeout" in tab.inner_text("#log"), "the hardware test in the new tab loaded")
        ok(not errors, f"no errors {errors}")
        ctx.close()

        # ---- Current Drawing Status: a snapshot written by cpc-core is shown read-only; damage is refused
        core = os.path.join(ROOT, "..", "cpc-core")
        with tempfile.TemporaryDirectory(prefix="cpc snap ") as tmp:
            exe = os.path.join(tmp, "make_snapshot")
            subprocess.run([os.environ.get("CC", "cc"), "-std=c99", "-O1", "-I", os.path.join(core, "include"),
                            os.path.join(ROOT, "test", "make_snapshot.c"), os.path.join(core, "src", "cpc_canvas.c"),
                            os.path.join(core, "src", "cpc_crypto.c"), "-o", exe], check=True)
            snap = os.path.join(tmp, "0x1234abcd_D2.cpcz")
            subprocess.run([exe, snap], check=True, capture_output=True)
            damaged = os.path.join(tmp, "damaged.cpcz")
            data = bytearray(open(snap, "rb").read())
            data[300] ^= 1
            open(damaged, "wb").write(data)
            ctx, page, errors, requests = open_page(browser, base + "index.html")
            ok(page.locator("#drawing-status h2").inner_text() == "Current Drawing Status", "section 'Current Drawing Status'")
            n_req = len(requests)
            page.set_input_files("#snap-file", snap)
            page.wait_for_selector("#snap-view:not([hidden])", timeout=5000)
            info = page.inner_text("#snap-info")
            ok("last SAVED drawing" in info and "D2" in info and "4242" in info and "42 drawn" in info,
               f"saved drawing shown with its status ({info.splitlines()[:4]})")
            w, h = page.evaluate("[document.getElementById('snap-canvas').width, document.getElementById('snap-canvas').height]")
            ok(w == 40 * 16 and h == 36 * 16, f"whole drawing drawn ({w}x{h})")
            px = page.evaluate("Array.from(document.getElementById('snap-canvas').getContext('2d').getImageData(39*16+8, 35*16+8, 1, 1).data)")
            ok(px[:3] == [0x12, 0x34, 0x56], f"last cell has its colour ({px})")
            ok(page.locator("#drawing-status input:not([type=file]), #drawing-status button").count() == 0,
               "no editing controls in the drawing view")
            ok(page.evaluate("window.__requestPortCalls") == 0 and len(requests) == n_req,
               "viewing a drawing touches no serial port and loads nothing")
            page.set_input_files("#snap-file", damaged)
            page.wait_for_timeout(300)
            ok("damaged" in page.inner_text("#snap-status") and page.is_hidden("#snap-view"), "a damaged file is refused")
            ok(not errors, f"no errors {errors}")
            ctx.close()

        # ---- the original bug, reproduced: limits.js without the FLASH_SIZE export
        def broken(route):
            body = open(os.path.join(ROOT, "js", "limits.js"), encoding="utf8").read()
            route.fulfill(status=200, content_type="text/javascript",
                          body=body.replace("export const FLASH_SIZE", "const FLASH_SIZE"))
        ctx, page, errors, _ = open_page(browser, base + "hwtest.html", ("**/js/limits.js", broken))
        ok(any("does not provide an export named 'FLASH_SIZE'" in e for e in errors),
           f"a missing export is reported as a module error ({errors})")
        page.click("#run")
        page.wait_for_timeout(500)
        ok(page.evaluate("window.__requestPortCalls") == 0, "with the module error the button does nothing (the reported symptom)")
        ctx.close()
        browser.close()
    srv.shutdown()
    print(f"installer pages in Chromium: all passed ({passed} checks)")


if __name__ == "__main__":
    sys.exit(main())
