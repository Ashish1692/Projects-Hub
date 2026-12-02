# SketchFlow

**Sketchboard at the core; MindFlow as a dedicated mode; a Daymark-style LocalDB underneath.**

Current version: **1.1.1**. See `CHANGELOG.md` for the large Excalidraw import and memory-safety hotfix.

SketchFlow is a local-first visual workspace that combines the supplied **Sketchboard** and **MindFlow** apps without removing either app's canvas features.

- **Sketch mode** retains Sketchboard's freehand canvas, shapes, text, images, arrows, frames, library, history, import/export and keyboard interactions.
- **Mind & Flow mode** retains MindFlow's mind maps, rich nodes, connectors, auto-layout, UML/flow shapes, containers, themes and exports.
- **Shared editor foundation** gives both native toolbars, panels, property controls, menus and dialogs the same tokens, sizing, surfaces, focus behaviour and responsive rules.
- **Workspace shell** adds workspace switching, search, duplicate/delete, naming, in-place mode switching, appearance and save status.
- **One LocalDB record per workspace** stores both the Sketch canvas and the Mind & Flow canvas while retaining Daymark's browser-cache + working-folder + `db.js` + backups pattern.

## Run

### Recommended: local web server (fully local/offline engine)

The included `lib/sql-wasm.js` and `lib/sql-wasm.wasm` work best over HTTP:

```bash
cd sketchflow
python -m http.server 8080
```

Open <http://localhost:8080> in current Chrome or Edge.

### Direct from the folder

You can also open `index.html` directly in Chrome or Edge. On `file://`, SketchFlow uses Daymark's bundled memory-growing `lib/sql-asm-memory-growth.js` engine because browsers normally block a local WASM fetch. The fixed-heap asm build is not included. The Sketch canvas, icons, freehand engine and fonts are packaged under `lib/`; no network connection is required. When served over HTTP, SketchFlow prefers the faster memory-growing WASM engine.

CDN URLs remain only as last-resort fallbacks if a packaged local vendor file is missing.

## First-use checklist

1. Open SketchFlow and create or edit a workspace.
2. Select the save-status pill in the top-right.
3. Choose **Choose folder** and select the SketchFlow folder itself.
4. After the next save, the folder contains:
   - `sketchflow.sqlite` — portable SQLite database;
   - `db.js` — startup snapshot that can be loaded from `file://`;
   - `backups/sketchflow-auto-YYYY-MM-DD.sqlite` — daily backup (the latest 14 are retained).
5. Use **Export SQLite** for a portable copy or **Create backup** for an immediate recovery point.

Folder sync uses the File System Access API and therefore requires Chrome, Edge or another Chromium browser. Without it, SketchFlow still saves to IndexedDB and supports downloaded SQLite exports/backups.

## How the modes work

The original canvases are kept in `modes/` and run in an isolated frame. They share `css/editor-foundation.css` and `js/editor-foundation.js`, but retain independent renderers and mode-specific tools. A host bridge:

- loads the selected canvas from the current SQLite workspace;
- listens for changes;
- requests a complete JSON snapshot (including Sketchboard image files);
- writes the snapshot to that workspace's Sketch or Mind & Flow column after a short debounce.

The isolation protects the original apps' CSS, keyboard shortcuts and rendering code from the workspace shell. The SQLite schema can therefore evolve independently from either canvas implementation.

## Architecture

```text
index.html                     app shell and script order
css/sketchflow.css             accessible responsive shell
css/editor-foundation.css      shared toolbar/panel/dialog visual system
js/store.js                    SQLite engine, migrations, IndexedDB,
                               folder sync, db.js, backup/import/export
js/model.js                    dual-canvas workspace repository and SQL
js/app.js                      workspace manager, mode bridge, storage UI
js/editor-foundation.js        shared editor theme and host contract
modes/sketchboard.html         supplied Sketchboard + host bridge
modes/mindflow.html            supplied MindFlow + host bridge
lib/rough.js                   local hand-drawn renderer
lib/perfect-freehand.js        local pressure-sensitive stroke engine
lib/lucide.js                  local toolbar icon subset
lib/fonts/                     local Sketch and Mind & Flow WOFF2 fonts
lib/sql-wasm.js                sql.js 1.10.3 engine
lib/sql-wasm.wasm              SQLite WebAssembly binary
lib/sql-asm-memory-growth.js   memory-growing SQLite engine for file:// launch
```

Classic shell scripts are intentionally loaded in order so the app works from a static folder. Both native canvases consume the same UI foundation while keeping their own data models, drawing engines and specialized tools.

## Database schema (v4)

### `boards`

| Column | Purpose |
|---|---|
| `id` | Stable UUID/text primary key |
| `title` | Workspace name |
| `sketch_payload` | Compact Sketchboard JSON snapshot; its `files` object is reconstructed on load |
| `mindflow_payload` | Complete MindFlow JSON snapshot |
| `active_mode` | Last mode used in the workspace |
| `mode` / `payload` | Active-mode marker and small split-storage reference; no large duplicate payload |

### `sketch_files` and `workspace_sketch_files`

Excalidraw embedded images are stored once in `sketch_files`, keyed by `file_id`. The mapping table associates those files with workspaces. Duplicating a workspace reuses the same file records; removing or replacing a Sketch cleans up orphaned files. On load, the standard Excalidraw `files` object is reconstructed before the scene is posted to Sketchboard.

Sketch imports at or above 20 MB show a size warning before decoding. If SQLite or the browser reports an allocation/OOM failure, SketchFlow catches it, leaves the live canvas untouched, and offers a direct `.excalidraw` download before the tab is closed.
| `created_at` / `updated_at` | ISO timestamps |
| `last_opened_at` | Recent-workspace ordering |

### `activity_log`

Records document creation and duplication. It is intentionally small and can support future recent-activity or recovery UI.

### `app_meta`

Stores `schema_version` and is reserved for future preferences/migration flags.

All SQL values are parameterised. Migrations are additive and idempotent. Every v1.0.x row becomes one v1.1 workspace, and schema v4 externalizes images from existing v1.1.0 Sketch payloads without deleting the workspace, title, canvas elements or MindFlow data.

## Persistence and recovery

- A change in either canvas triggers a host capture after about 650 ms.
- A database mutation triggers SQLite autosave after about 1.5 seconds.
- Each save writes a full SQLite snapshot to IndexedDB.
- When a working folder is connected, the same snapshot is written to `sketchflow.sqlite` and `db.js`.
- The first successful folder save each day writes an automatic backup; the newest 14 are kept.
- Import, restore and reset operations keep a one-level browser safety copy.
- Startup opens the newest valid copy among IndexedDB, `db.js` and an already-authorised folder.
- Startup never prompts for folder permission. A remembered folder in `prompt` or `denied` state is skipped, the editor opens from another valid copy, and the save pill shows **Reconnect folder**.
- Every startup source has a timeout. Corrupt/oversized snapshots are skipped independently instead of blocking the editor.

This is **last writer wins**, not real-time multi-user collaboration. When using a cloud-synced folder such as OneDrive, finish and save on one device before editing on another.

## Keyboard and accessibility

- `Ctrl/Cmd+S`: capture the active canvas and save the SQLite database now.
- `Esc`: close the workspace drawer.
- Each mode keeps its original shortcuts and help screen.
- The shell includes semantic buttons, visible focus rings, labelled controls, reduced-motion support, responsive layouts and light/dark appearance.

## Verification

Recommended smoke test:

1. Create one workspace.
2. Add shapes/text/images in its Sketch mode; switch mode and add nodes/connectors and auto-layout in Mind & Flow.
3. Switch modes twice and confirm both canvases restore inside the same workspace.
4. Reload and confirm both remain under one workspace card.
5. Connect a folder and verify `sketchflow.sqlite`, `db.js` and `backups/` appear.
6. Export SQLite, change a workspace, import the export and verify the earlier state returns.
7. Create a backup, change content, restore the backup, then use **Undo last replace**.
8. Open `sketchflow.sqlite` in DB Browser for SQLite and run `PRAGMA integrity_check;` (expected: `ok`).

Automated startup regression checks are included:

```bash
node tests/startup.test.js
python tests/edge-startup.test.py
python tests/large-excalidraw.test.py
```

The Node test covers database candidates, folder permission states, memory-growing engine fallback, v1.0/v1.1 migrations, image externalization and dual-payload round trips. The Edge integration test verifies both canvases, shared UI and friendly OOM recovery. The large-file test imports image-bearing Excalidraw files near 1, 10, 30 and 50 MB on both HTTP and `file://`, then reloads, switches modes, creates a backup and exports `db.js`.

## If startup cannot complete

SketchFlow replaces the spinner with three recovery actions:

- **Retry** reloads the normal startup path.
- **Open without folder** bypasses the remembered working folder for one launch. The handle remains available for a later user-initiated reconnect.
- **Reset local cache** clears browser-only data and the remembered folder handle. It does not delete `sketchflow.sqlite`, `db.js`, or anything under `backups/`.

The same recovery panel appears if a canvas mode does not send its ready message within 12 seconds; an independent watchdog in `index.html` enforces a second 15-second boundary.

## Current boundaries

- A normal installation is fully local. CDN fallbacks activate only if a packaged local vendor file has been removed or cannot be read.
- Image files are deduplicated inside SQLite, but SQLite persistence still exports a complete database snapshot. For very large collections, connect a working folder, keep backups, and avoid simultaneous editing from multiple tabs.
- Concurrent editing from multiple tabs/devices is not merged.

## Credits

SketchFlow retains the credits embedded in the supplied apps, including Excalidraw inspiration and file-format compatibility, Rough.js, perfect-freehand, Lucide, Google Fonts and sql.js. Sketchboard is unofficial and is not affiliated with or endorsed by Excalidraw.
