"""Microsoft Edge integration tests for SketchFlow v1.1.1.

Run from the app root while no other server uses port 8774:
    python tests/edge-startup.test.py

The test launches the installed Microsoft Edge binary, blocks every non-local request,
and verifies Sketch mode over HTTP and file://, invalid snapshot recovery, a missing
vendor diagnostic, and the independent iframe-ready watchdog.
"""
from pathlib import Path
from contextlib import contextmanager
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EDGE = "/usr/bin/microsoft-edge"
PORT = 8774

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

@contextmanager
def server():
    old = os.getcwd(); os.chdir(ROOT)
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), Quiet)
    thread = Thread(target=httpd.serve_forever, daemon=True); thread.start()
    try:
        yield
    finally:
        httpd.shutdown(); thread.join(timeout=3); os.chdir(old)

def allow_local(route):
    url = route.request.url
    if url.startswith((f"http://127.0.0.1:{PORT}/", "file://")):
        route.continue_()
    else:
        route.abort()

def assert_editor(page, url, label):
    page.goto(url, wait_until="domcontentloaded", timeout=30000)
    page.locator("#boot-screen").wait_for(state="hidden", timeout=30000)
    frame = page.frame_locator("#mode-frame")
    frame.locator("#canvas").wait_for(state="visible", timeout=15000)
    frame.locator("#toolbar").wait_for(state="visible", timeout=15000)
    assert page.locator("#boot-screen").get_attribute("data-phase") == "ready"
    assert frame.locator("[data-action='zoomIn']").count() == 1
    assert frame.locator("#toolbar").evaluate("el => getComputedStyle(el).borderRadius") == "11px"
    # Invalid persisted JSON is caught inside the iframe and replaced by a blank scene.
    page.evaluate("document.querySelector('#mode-frame').contentWindow.postMessage({type:'sketchflow:load',mode:'sketch',payload:'{broken json'},'*')")
    page.wait_for_timeout(300)
    assert page.locator("#boot-screen").is_hidden()
    print("PASS", label, "offline editor rendered and invalid snapshot recovered")

def assert_dual_canvas_workspace(page):
    workspace_id = page.evaluate("SF.Workspaces.ensureSeed().id")
    sketch = '{"type":"excalidraw","version":2,"source":"test","elements":[],"files":{},"sfState":{"style":{},"view":{"x":0,"y":0,"zoom":1},"theme":"light","grid":true,"smartGuides":true}}'
    page.evaluate("payload => document.querySelector('#mode-frame').contentWindow.postMessage({type:'sketchflow:load',mode:'sketch',payload},'*')", sketch)
    page.wait_for_timeout(400)
    page.locator('[data-mode="mindflow"]').click()
    page.locator("#boot-screen").wait_for(state="hidden", timeout=20000)
    page.frame_locator("#mode-frame").locator("#svg").wait_for(state="visible", timeout=10000)
    mind_frame = page.frame_locator("#mode-frame")
    assert mind_frame.locator(".bar").evaluate("el => getComputedStyle(el).borderRadius") == "11px"
    assert mind_frame.locator("#inspector").evaluate("el => getComputedStyle(el).width") == "304px"
    mind = '{"title":"Dual","nodes":[{"id":"m-unique","text":"Mind companion","x":0,"y":0,"shape":"pill","fill":"#6965DB","size":22,"bold":true}],"edges":[]}'
    page.evaluate("payload => document.querySelector('#mode-frame').contentWindow.postMessage({type:'sketchflow:load',mode:'mindflow',payload},'*')", mind)
    page.wait_for_timeout(600)
    page.locator('[data-mode="sketch"]').click()
    page.locator("#boot-screen").wait_for(state="hidden", timeout=20000)
    page.frame_locator("#mode-frame").locator("#canvas").wait_for(state="visible", timeout=10000)
    row = page.evaluate("id => SF.Workspaces.get(id)", workspace_id)
    assert row["id"] == workspace_id
    assert '"grid":true' in row["sketch_payload"]
    assert 'm-unique' in row["mindflow_payload"]
    assert page.evaluate("SF.Workspaces.list().length") == 1
    print("PASS one workspace retained independent Sketch and Mind & Flow payloads")

def assert_oom_recovery(page):
    page.evaluate("() => { SF.Workspaces.__savePayload = SF.Workspaces.savePayload; SF.Workspaces.savePayload = () => { throw new Error('Aborted(OOM)'); }; }")
    page.frame_locator("#mode-frame").locator("body").evaluate("() => window.parent.postMessage({type:'sketchflow:changed',mode:'sketch'},'*')")
    page.locator("#save-error-dialog").wait_for(state="visible", timeout=15000)
    assert "still open" in page.locator("#save-error-message").inner_text()
    assert page.locator("#download-unsaved-sketch").is_visible()
    page.evaluate("() => { SF.Workspaces.savePayload = SF.Workspaces.__savePayload; delete SF.Workspaces.__savePayload; }")
    page.locator("#keep-working").click()
    page.locator("#save-error-dialog").wait_for(state="hidden")
    print("PASS simulated sql.js OOM was caught and canvas stayed open")

def main():
    with server(), sync_playwright() as p:
        browser = p.chromium.launch(headless=True, executable_path=EDGE, args=["--no-sandbox", "--disable-background-networking", "--allow-file-access-from-files"])
        for label, url in [
            ("Edge HTTP", f"http://127.0.0.1:{PORT}/index.html"),
            ("Edge file", f"file://{ROOT / 'index.html'}"),
        ]:
            context = browser.new_context()
            page = context.new_page(); page.route("**/*", allow_local)
            assert_editor(page, url, label)
            if label == "Edge HTTP":
                assert_dual_canvas_workspace(page)
                assert_oom_recovery(page)
            context.close()

        # Dependency failure is forwarded from the iframe and exposes useful details.
        context = browser.new_context(); page = context.new_page()
        def fail_rough(route):
            if route.request.url.endswith('/lib/rough.js'): route.abort()
            else: allow_local(route)
        page.route("**/*", fail_rough)
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        page.locator("#boot-recovery").wait_for(state="visible", timeout=20000)
        assert "Sketch mode could not start" in page.locator("#boot-title").inner_text()
        page.locator("#show-error-details").click()
        assert "Rough.js did not load" in page.locator("#boot-error-details").inner_text()
        page.locator("#switch-mode-recovery").click()
        page.locator("#boot-screen").wait_for(state="hidden", timeout=20000)
        page.frame_locator("#mode-frame").locator("#svg").wait_for(state="visible", timeout=10000)
        print("PASS iframe error forwarding, details panel, and Mind & Flow recovery")
        context.close()

        # A document that never posts ready triggers the shell-owned watchdog.
        context = browser.new_context(); page = context.new_page()
        def no_ready(route):
            if 'modes/sketchboard.html' in route.request.url:
                route.fulfill(status=200, content_type='text/html', body='<!doctype html><title>No ready</title>')
            else: allow_local(route)
        page.route("**/*", no_ready)
        page.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        page.locator("#boot-recovery").wait_for(state="visible", timeout=22000)
        assert "did not respond" in page.locator("#boot-title").inner_text()
        assert page.locator("#switch-mode-recovery").is_visible()
        print("PASS shell-owned iframe timeout and recovery controls")
        context.close(); browser.close()

if __name__ == "__main__":
    main()
