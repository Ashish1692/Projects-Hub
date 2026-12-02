"""Large Excalidraw regression test for SketchFlow 1.1.1.

Creates real .excalidraw JSON files near 1, 10, 30 and 50 MB with four embedded
SVG images. Microsoft Edge imports each file with every non-local request blocked,
saves to SQLite, verifies image externalization/deduplication, and exercises reload,
mode switching, backup download and db.js export on both HTTP and file://.
"""
from pathlib import Path
from contextlib import contextmanager
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
import base64, json, os, tempfile
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EDGE = "/usr/bin/microsoft-edge"
PORT = 8778
SIZES_MB = (1, 10, 30, 50)

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

@contextmanager
def server():
    old = os.getcwd(); os.chdir(ROOT)
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), Quiet)
    thread = Thread(target=httpd.serve_forever, daemon=True); thread.start()
    try: yield
    finally: httpd.shutdown(); thread.join(timeout=3); os.chdir(old)

def make_scene(path: Path, target_mb: int):
    target = target_mb * 1024 * 1024
    base_scene = {
        "type": "excalidraw", "version": 2, "source": "large-regression",
        "elements": [], "appState": {"viewBackgroundColor": "#ffffff"}, "files": {}
    }
    # Build valid SVG data URLs. Comments carry the bulk without changing the image.
    per_source = max(512, int((target * 0.75) / 4))
    for i in range(4):
        fid = f"large-{target_mb}mb-image-{i}"
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="#{i+2}{i+2}{i+2}"/><!--' + ('A' * per_source) + '--></svg>'
        data = 'data:image/svg+xml;base64,' + base64.b64encode(svg.encode()).decode()
        base_scene["files"][fid] = {"id": fid, "mimeType": "image/svg+xml", "dataURL": data, "created": 1}
        base_scene["elements"].append({
            "id": f"image-element-{i}", "type": "image", "x": i * 120, "y": 0,
            "width": 100, "height": 100, "angle": 0, "strokeColor": "#1e1e1e",
            "backgroundColor": "transparent", "fillStyle": "solid", "strokeWidth": 1,
            "strokeStyle": "solid", "roughness": 0, "opacity": 100, "groupIds": [],
            "frameId": None, "roundness": None, "seed": i + 1, "version": 1,
            "versionNonce": i + 2, "fileId": fid, "status": "saved", "scale": [1, 1]
        })
    path.write_text(json.dumps(base_scene, separators=(',', ':')))
    return path.stat().st_size

def allow_local(route):
    url = route.request.url
    if url.startswith((f"http://127.0.0.1:{PORT}/", "file://")): route.continue_()
    else: route.abort()

def sql(page, statement):
    return page.evaluate("sql => window.SF.Store.val(sql)", statement)

def wait_externalized(page, expected_prefix):
    page.wait_for_function("prefix => window.SF && SF.Store && SF.Store.val(\"SELECT count(*) FROM sketch_files WHERE file_id LIKE '\" + prefix + \"%'\") === 4", arg=expected_prefix, timeout=120000)
    page.evaluate("() => SF.Store.save()")
    assert sql(page, "SELECT count(*) FROM workspace_sketch_files") == 4
    assert sql(page, "SELECT length(payload) FROM boards LIMIT 1") < 256
    assert sql(page, "SELECT length(sketch_payload) FROM boards LIMIT 1") < 200000

def run_launch(browser, url, label, scenes, download_dir):
    context = browser.new_context(accept_downloads=True)
    page = context.new_page(); page.route("**/*", allow_local)
    page.on("dialog", lambda d: d.accept())
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(url, wait_until="domcontentloaded", timeout=30000)
    page.locator("#boot-screen").wait_for(state="hidden", timeout=60000)
    frame = page.frame_locator("#mode-frame")
    frame.locator("#fileInput").wait_for(state="attached", timeout=30000)

    for mb, file in scenes:
        frame.locator("#fileInput").set_input_files(str(file))
        wait_externalized(page, f"large-{mb}mb-")
        assert not page.locator("#save-error-dialog").is_visible()
        print(f"PASS {label}: imported and saved {mb} MB Excalidraw")

    # Reload from SQLite and verify the externalized files are reconstructed for Sketch.
    page.reload(wait_until="domcontentloaded", timeout=60000)
    page.locator("#boot-screen").wait_for(state="hidden", timeout=120000)
    assert sql(page, "SELECT count(*) FROM sketch_files") == 4
    assert page.evaluate("() => JSON.parse(SF.Workspaces.payload(SF.Workspaces.ensureSeed(),'sketch')).files && Object.keys(JSON.parse(SF.Workspaces.payload(SF.Workspaces.ensureSeed(),'sketch')).files).length") == 4

    # MindFlow remains independent and switching back keeps the large Sketch.
    page.locator('[data-mode="mindflow"]').click()
    page.locator("#boot-screen").wait_for(state="visible", timeout=10000)
    page.locator("#boot-screen").wait_for(state="hidden", timeout=60000)
    page.frame_locator("#mode-frame").locator("#svg").wait_for(state="visible", timeout=30000)
    page.locator('[data-mode="sketch"]').click()
    page.locator("#boot-screen").wait_for(state="visible", timeout=10000)
    page.locator("#boot-screen").wait_for(state="hidden", timeout=120000)
    assert sql(page, "SELECT count(*) FROM sketch_files") == 4

    # Manual backup and db.js export must complete with the 50 MB image set.
    with page.expect_download(timeout=120000) as info:
        page.evaluate("() => SF.Store.createBackup('large-regression')")
    backup = info.value; backup.save_as(str(download_dir / f"{label}-large.sqlite"))
    with page.expect_download(timeout=120000) as info:
        page.evaluate("() => SF.Store.downloadDbJs()")
    dbjs = info.value; dbjs.save_as(str(download_dir / f"{label}-db.js"))
    assert (download_dir / f"{label}-large.sqlite").stat().st_size > 40 * 1024 * 1024
    assert (download_dir / f"{label}-db.js").stat().st_size > 50 * 1024 * 1024
    assert not any('Aborted(OOM)' in e for e in errors)
    print(f"PASS {label}: reload, mode switch, backup and db.js export")
    context.close()

def main():
    with tempfile.TemporaryDirectory(prefix='sketchflow-large-') as tmp:
        tmp = Path(tmp); scenes = []
        for mb in SIZES_MB:
            path = tmp / f"large-{mb}mb.excalidraw"
            actual = make_scene(path, mb)
            scenes.append((mb, path)); print(f"generated {path.name}: {actual / 1048576:.1f} MB")
        with server(), sync_playwright() as p:
            browser = p.chromium.launch(headless=True, executable_path=EDGE, args=["--no-sandbox", "--disable-background-networking", "--allow-file-access-from-files"])
            run_launch(browser, f"http://127.0.0.1:{PORT}/index.html", "http", scenes, tmp)
            run_launch(browser, f"file://{ROOT / 'index.html'}", "file", scenes, tmp)
            browser.close()

if __name__ == '__main__': main()
