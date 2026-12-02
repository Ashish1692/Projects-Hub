SketchFlow local libraries — v1.1.1

This folder is self-contained for both supported launch methods:

1. HTTP (recommended): `python -m http.server 8080`
   Uses sql-wasm.js + sql-wasm.wasm.
2. Direct `file://`: open index.html in Edge/Chrome.
   Uses the bundled sql-asm-memory-growth.js engine because browsers block local WASM fetches. The fixed-heap asm build is intentionally not included.

Sketch mode loads local Rough.js, perfect-freehand-compatible strokes, Lucide icons, and WOFF2 fonts. Mind & Flow loads local Inter and Roboto Mono fonts. CDN addresses in the mode HTML are last-resort fallbacks only when a packaged local file is missing.

See OFFLINE-ASSETS-v1.1.1.txt for the asset inventory and ../THIRD_PARTY_NOTICES.md for licenses.
