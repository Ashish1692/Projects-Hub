# Changelog

## 1.1.1 — 1 December 2026

Large Excalidraw import and memory-safety hotfix.

### SQLite engine

- Removed the fixed-heap `sql-asm.js` fallback completely.
- HTTP continues to prefer the memory-growing `sql-wasm.wasm` engine.
- `file://` and blocked-WASM environments now use Daymark's `sql-asm-memory-growth.js` build before any CDN fallback.

### Image-heavy Sketch storage

- Schema v4 adds `sketch_files` and `workspace_sketch_files`.
- Excalidraw `files` entries are extracted from `sketch_payload`, stored once by `file_id`, and associated with workspaces through the mapping table.
- Duplicate workspaces reuse the same binary records instead of copying base64 data.
- Loading a Sketch reconstructs the standard Excalidraw `files` map, so the native canvas and downloaded `.excalidraw` format are unchanged.
- Removed full-canvas mirroring in the legacy `payload` column. It now stores a tiny split-storage reference instead of a second copy of an image-heavy Sketch or MindFlow payload.
- Embedded Sketchboard no longer keeps a second image copy in its private IndexedDB; standalone Sketchboard behaviour is unchanged.
- Shell export no longer serializes, parses and serializes the same scene again.
- Activity rows continue to contain only short action metadata, never canvas payloads.

### Migration and recovery

- Existing v1.1.0 databases are migrated in place: embedded image files are externalized, the compact scene remains in `sketch_payload`, and the old duplicate `payload` is replaced by a small reference.
- Migration processes one workspace at a time to avoid loading every large payload into JavaScript simultaneously.
- Import/save OOM and allocation errors are caught. The canvas remains open in memory and a dialog offers **Download current Sketch** or **Keep working**.
- Mode switching, folder selection, backup and export no longer continue after a failed canvas capture.
- `.excalidraw` files of 20 MB or more show a size warning before decoding; read/parse failures are handled without replacing the current canvas.

### Verification

- Microsoft Edge imported real image-bearing `.excalidraw` JSON files of approximately 1, 10, 30 and 50 MB on both `http://localhost` and `file://` with every non-local request blocked.
- For both launch methods, the 50 MB test then saved, reloaded, switched to Mind & Flow and back, created a SQLite backup, and exported `db.js` without `Aborted(OOM)`.
- Tests verify image externalization, file-ID deduplication, compact canvas JSON, small legacy references, v1.1.0 database migration and unchanged MindFlow behaviour.

## 1.1.0 — 1 December 2026

Shared editor foundation and dual-canvas workspaces.

### One workspace, two native canvases

- Every workspace now owns both `sketch_payload` and `mindflow_payload` in one SQLite `boards` row.
- Switching **Sketch** ↔ **Mind & Flow** stays inside the same workspace instead of opening a different document.
- Create, duplicate, rename and delete operate on the whole workspace and both canvases together.
- Workspace cards visibly identify the paired canvases, and the create dialog chooses only the starting mode because both modes are always present.

### Safe v1.0.x migration

- Schema v3 adds `sketch_payload`, `mindflow_payload` and `active_mode` without dropping or renaming legacy columns.
- A v1.0 Sketch row keeps its original `payload` byte-for-byte as `sketch_payload` and receives a blank Mind & Flow companion.
- A v1.0 MindFlow row keeps its original `payload` byte-for-byte as `mindflow_payload` and receives a blank Sketch companion.
- Legacy `mode` and `payload` continue to mirror the active canvas for backwards-compatible exports and diagnostics.

### Shared editor UI foundation

- Added `css/editor-foundation.css`, consumed by both native editors after their mode-specific CSS.
- Unified actual editor toolbars, buttons, separators, panels, property controls, menus, dialogs, focus states, shadows, radii, responsive widths and light/dark surface tokens.
- Added `js/editor-foundation.js` for the common shell-theme contract and iframe-safe visual initialization.
- Sketchboard retains freehand drawing, shapes, arrows, frames, images, library and Excalidraw compatibility.
- MindFlow retains mind maps, rich nodes, connectors, auto-layout, UML/flow shapes, containers, themes and export tools.

### Verification

- Microsoft Edge passed with all CDN/network requests blocked on both `file://` and `http://localhost`.
- The Edge test writes independent Sketch and Mind & Flow snapshots, switches modes, and verifies both remain in the same workspace ID.
- Node regression tests verify v1.0 Sketch migration, v1.0 MindFlow migration, companion-canvas creation and independent dual-payload round trips.
- The v1.0.2 boot-screen `[hidden]` fix, iframe watchdog, error forwarding, LocalDB candidate fallbacks, working-folder behaviour and backup/import paths remain intact.

## 1.0.2 — 1 December 2026

Sketch editor loading and fully-offline hotfix.

### Root cause fixed

- The shell correctly received the Sketch iframe's ready message, but `.boot-screen { display: grid }` overrode the browser's `[hidden]` rule. The editor was rendered underneath an overlay that could never disappear. `.boot-screen[hidden] { display: none }` now makes the shell reveal the editor.

### Offline editor

- Bundled Rough.js, the freehand-stroke API, the Lucide icons used by Sketchboard, and local WOFF2 fonts under `lib/`.
- Replaced Sketchboard's top-level ES-module CDN imports with local classic scripts. This also avoids `file://` module/CORS failures.
- Local assets are used first; CDN addresses remain only as last-resort fallbacks when a packaged local file is missing.
- Added the local `sql-asm.js` database engine. Direct `file://` startup is now fully offline instead of depending on a CDN when local WASM fetches are blocked.
- Mind & Flow now uses bundled Inter and Roboto Mono fonts.

### Bridge and recovery

- The shell/iframe handshake uses `event.source === iframe.contentWindow` and does not depend on origin strings, so opaque `file://` origins work.
- Sketch and Mind & Flow forward `window.onerror` and `unhandledrejection` details to the shell.
- The recovery screen now includes **Show error details** and **Switch to Mind & Flow**.
- Added an independent shell watchdog in `index.html`. It exposes recovery controls after 15 seconds even if `app.js` or its primary timeout path is disrupted.
- Sketchboard initialization is guarded. Invalid saved JSON opens a blank canvas rather than preventing the editor from starting.
- Added versioned URLs and no-cache metadata so Edge does not keep running the older shell or mode files after an upgrade.

### Verification

- Automated Microsoft Edge tests passed with every non-local request blocked for both `http://localhost` and `file://`.
- The tests assert that the Sketch canvas and toolbar are visible, invalid JSON falls back to a blank canvas, iframe errors reach the details panel, Mind & Flow recovery works, and a no-ready iframe triggers the shell watchdog.

## 1.0.1 — 30 November 2026

Startup reliability hotfix.

### Fixed

- A remembered working-folder handle can no longer leave SketchFlow indefinitely on “Preparing your visual workspace”. Startup only calls the non-prompting `queryPermission()` check, bounds it with a timeout, and reads the folder only when permission is already `granted`. `prompt` and `denied` states start from browser/`db.js` data and show **Reconnect folder**.
- Opening from `file://` now skips the local WASM fetch that browsers commonly block and tries sql.js from cdnjs, then jsDelivr. HTTP startup still prefers the bundled `lib/` engine; every script and engine attempt has a timeout and falls through to the next source.
- `db.js` is no longer a parser-blocking script in `index.html`. It loads as an optional, timed startup candidate.
- Corrupt, empty, oversized or incompatible database candidates are skipped individually. SketchFlow tries the next-newest candidate and finally an empty migrated database instead of hanging.
- IndexedDB open/read/write operations, folder permission checks, folder reads, overall database startup and the editor iframe ready handshake are bounded.

### Added

- A visible startup recovery screen with **Retry**, **Open without folder**, and **Reset local cache** actions.
- An editor bridge timeout with a useful error when Sketchboard or MindFlow does not send its ready signal.
- Startup diagnostics and eight regression scenarios covering HTTP, `file://`, local-to-CDN engine fallback, an already-granted connected folder, prompt/denied/hanging folder permissions, corrupt folder data, and hanging folder reads.

### Data safety

- **Open without folder** bypasses the remembered folder for one launch; it does not forget or modify the folder.
- **Reset local cache** clears the browser snapshot, preferences and remembered folder handle only. It does not delete `sketchflow.sqlite`, `db.js` or backups in the working folder.
