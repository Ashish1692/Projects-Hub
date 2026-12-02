/* SketchFlow v1.0.1 startup regression tests. Run: node tests/startup.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const initSqlJsNode = require('../lib/sql-wasm.js');

function fakeIndexedDB(seed) {
  const kv = new Map(Object.entries(seed || {}));
  const objectStore = {
    get(key) {
      const r = {};
      setTimeout(() => { r.result = kv.get(key); r.onsuccess && r.onsuccess(); }, 0);
      return r;
    },
    put(value, key) { setTimeout(() => currentTx && currentTx.oncomplete && currentTx.oncomplete(), 0); kv.set(key, value); },
    delete(key) { setTimeout(() => currentTx && currentTx.oncomplete && currentTx.oncomplete(), 0); kv.delete(key); },
  };
  let currentTx = null;
  const db = {
    createObjectStore() {},
    transaction() { currentTx = { objectStore: () => objectStore }; return currentTx; },
  };
  return {
    kv,
    open() {
      const req = { result: db };
      setTimeout(() => { req.onupgradeneeded && req.onupgradeneeded(); req.onsuccess && req.onsuccess(); }, 0);
      return req;
    },
  };
}

function folderHandle(permission, bytes, options = {}) {
  let requestPermissionCalls = 0;
  return {
    name: 'SketchFlow data',
    queryPermission() {
      if (permission === 'hang') return new Promise(() => {});
      return Promise.resolve(permission);
    },
    requestPermission() { requestPermissionCalls++; return Promise.resolve('granted'); },
    get requestPermissionCalls() { return requestPermissionCalls; },
    async getFileHandle(name) {
      if (!bytes) { const e = new Error('missing'); e.name = 'NotFoundError'; throw e; }
      return { async getFile() { return { size: bytes.length, lastModified: options.lastModified || Date.now() + 5000, async arrayBuffer() { return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); } }; } };
    },
  };
}

async function makeSnapshot(SQL, title = 'Browser board', mode = 'sketch', payload = '{}') {
  const db = new SQL.Database();
  db.exec("CREATE TABLE boards(id TEXT PRIMARY KEY,title TEXT NOT NULL,mode TEXT NOT NULL,payload TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,updated_at TEXT NOT NULL,last_opened_at TEXT); CREATE TABLE app_meta(key TEXT PRIMARY KEY,value TEXT);");
  db.run('INSERT INTO boards VALUES(?,?,?,?,?,?,?)', ['browser-board', title, mode, payload, '2026-01-01', '2026-01-01', '2026-01-01']);
  return db.export();
}

async function makeV110Snapshot(SQL) {
  const db = new SQL.Database();
  db.exec(`CREATE TABLE app_meta(key TEXT PRIMARY KEY,value TEXT);
    INSERT INTO app_meta VALUES('schema_version','3');
    CREATE TABLE boards(id TEXT PRIMARY KEY,title TEXT NOT NULL,mode TEXT NOT NULL,payload TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,updated_at TEXT NOT NULL,last_opened_at TEXT,sketch_payload TEXT NOT NULL DEFAULT '',mindflow_payload TEXT NOT NULL DEFAULT '',active_mode TEXT NOT NULL DEFAULT 'sketch');
    CREATE TABLE activity_log(id INTEGER PRIMARY KEY AUTOINCREMENT,board_id TEXT,action TEXT,detail TEXT,created_at TEXT);`);
  const scene = JSON.stringify({type:'excalidraw',elements:[{id:'legacy-image',type:'image',fileId:'legacy-file'}],files:{'legacy-file':{id:'legacy-file',mimeType:'image/png',dataURL:'data:image/png;base64,AAAA',created:1}}});
  db.run('INSERT INTO boards VALUES(?,?,?,?,?,?,?,?,?,?)', ['v110','v1.1 workspace','sketch',scene,'2026-01-01','2026-01-01','2026-01-01',scene,'{"nodes":[],"edges":[]}','sketch']);
  return db.export();
}

async function loadStore({ protocol, permission, folderBytes, browserBytes, folderReadHang = false, engineScenario = 'ready' }) {
  const SQL = await initSqlJsNode({ locateFile: () => path.resolve(__dirname, '../lib/sql-wasm.wasm') });
  const handle = folderHandle(permission, folderBytes);
  if (folderReadHang) handle.getFileHandle = () => new Promise(() => {});
  const idb = fakeIndexedDB({
    snapshot: browserBytes ? { savedAt: '2026-01-01T00:00:00.000Z', bytes: browserBytes } : undefined,
    folderHandle: handle,
  });
  const loadedScripts = [];
  let window;
  const document = {
    head: { appendChild(node) {
      loadedScripts.push(node.src);
      if (node.src === 'db.js') return setTimeout(() => node.onload && node.onload(), 0);
      if (engineScenario === 'all-local-hang-fallback' && (node.src === 'lib/sql-wasm.js' || node.src === 'lib/sql-asm-memory-growth.js')) window.initSqlJs = () => new Promise(() => {});
      else window.initSqlJs = async () => SQL;
      setTimeout(() => node.onload && node.onload(), 0);
    } },
    body: { appendChild() {} },
    createElement() { return { remove() {}, click() {} }; },
    addEventListener() {},
    visibilityState: 'visible',
  };
  window = {
    SF: {},
    location: { protocol },
    SKETCHFLOW_TIMEOUTS: { script: 40, engine: 60, idb: 40, permission: 25, folderRead: 35, candidateOpen: 40 },
    indexedDB: idb,
    showDirectoryPicker() {},
    addEventListener() {},
  };
  if (engineScenario === 'ready') window.initSqlJs = async () => SQL;
  const context = {
    window, document, indexedDB: idb, console: { log() {}, error() {}, warn() {} },
    setTimeout, clearTimeout, Uint8Array, ArrayBuffer, Date, Promise, JSON, Math, crypto: require('crypto').webcrypto,
    Blob: global.Blob, URL: { createObjectURL() { return 'blob:test'; }, revokeObjectURL() {} },
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../js/store.js'), 'utf8'), context, { filename: 'store.js' });
  const store = context.window.SF.Store;
  await store.init();
  clearTimeout(store._timer);
  return { store, handle, SQL, loadedScripts, context };
}

(async () => {
  const SQL = await initSqlJsNode({ locateFile: () => path.resolve(__dirname, '../lib/sql-wasm.wasm') });
  const good = await makeSnapshot(SQL);
  const goodFolder = await makeSnapshot(SQL, 'Folder board');

  // HTTP: local WASM source is preferred; a remembered prompt state never requests permission.
  let x = await loadStore({ protocol: 'http:', permission: 'prompt', browserBytes: good });
  assert.strictEqual(x.store.engineSource, 'lib/');
  assert.strictEqual(x.store.engineScript, 'lib/sql-wasm.js');
  assert.strictEqual(x.store.source, 'browser');
  assert.strictEqual(x.store.folderPermission, 'prompt');
  assert.strictEqual(x.handle.requestPermissionCalls, 0);
  const migrated = x.store.get("SELECT mode,payload,sketch_payload,mindflow_payload,active_mode FROM boards WHERE id='browser-board'");
  assert.ok(migrated.payload.includes('split-v1'));
  assert.strictEqual(migrated.sketch_payload, '{"files":{}}');
  assert.ok(migrated.mindflow_payload.includes('Central idea'));
  assert.strictEqual(migrated.active_mode, 'sketch');
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../js/model.js'), 'utf8'), x.context, { filename: 'model.js' });
  const W = x.context.window.SF.Workspaces;
  const dual = W.create('mindflow', 'Dual workspace');
  assert.ok(dual.sketch_payload.includes('excalidraw'));
  assert.ok(dual.mindflow_payload.includes('Central idea'));
  const imageData = 'data:image/png;base64,' + 'A'.repeat(4096);
  W.savePayload(dual.id, 'sketch', JSON.stringify({type:'excalidraw',elements:[{id:'s1',type:'image',fileId:'img-1'}],files:{'img-1':{id:'img-1',mimeType:'image/png',dataURL:imageData,created:1}}}));
  W.savePayload(dual.id, 'mindflow', '{"nodes":[{"id":"m1"}],"edges":[]}');
  const roundTrip = W.get(dual.id);
  assert.ok(roundTrip.sketch_payload.includes('s1'));
  assert.ok(!roundTrip.sketch_payload.includes(imageData));
  assert.strictEqual(x.store.val('SELECT count(*) FROM sketch_files'), 1);
  assert.strictEqual(x.store.val('SELECT count(*) FROM workspace_sketch_files WHERE workspace_id=?', [dual.id]), 1);
  assert.ok(W.payload(roundTrip, 'sketch').includes(imageData));
  assert.ok(roundTrip.mindflow_payload.includes('m1'));
  const duplicate = W.duplicate(dual.id);
  assert.strictEqual(x.store.val('SELECT count(*) FROM sketch_files'), 1);
  assert.strictEqual(x.store.val('SELECT count(*) FROM workspace_sketch_files WHERE workspace_id=?', [duplicate.id]), 1);

  // A legacy MindFlow-only row is also preserved and receives a blank Sketch companion.
  const oldMind = await makeSnapshot(SQL, 'Old mind map', 'mindflow', '{"nodes":[{"id":"legacy-mind"}],"edges":[]}');
  x = await loadStore({ protocol: 'http:', permission: 'prompt', browserBytes: oldMind });
  const migratedMind = x.store.get("SELECT sketch_payload,mindflow_payload,active_mode FROM boards WHERE id='browser-board'");
  assert.ok(migratedMind.sketch_payload.includes('excalidraw'));
  assert.ok(migratedMind.mindflow_payload.includes('legacy-mind'));
  assert.strictEqual(migratedMind.active_mode, 'mindflow');

  // Existing v1.1.0 databases externalize embedded files and remove the duplicate legacy payload.
  const oldV110 = await makeV110Snapshot(SQL);
  x = await loadStore({ protocol: 'http:', permission: 'prompt', browserBytes: oldV110 });
  const migratedV110 = x.store.get("SELECT payload,sketch_payload,mindflow_payload FROM boards WHERE id='v110'");
  assert.ok(migratedV110.payload.includes('split-v1'));
  assert.ok(!migratedV110.sketch_payload.includes('data:image'));
  assert.strictEqual(x.store.val("SELECT count(*) FROM sketch_files WHERE file_id='legacy-file'"), 1);
  assert.strictEqual(x.store.val("SELECT count(*) FROM workspace_sketch_files WHERE workspace_id='v110'"), 1);

  // A connected, already-granted folder is read without prompting and wins when newer.
  x = await loadStore({ protocol: 'http:', permission: 'granted', folderBytes: goodFolder, browserBytes: good });
  assert.strictEqual(x.store.source, 'folder');
  assert.strictEqual(x.store.folderPermission, 'granted');
  assert.strictEqual(x.handle.requestPermissionCalls, 0);

  // HTTP engine fallback: a hanging local WASM initialization times out, then cdnjs succeeds.
  x = await loadStore({ protocol: 'http:', permission: 'prompt', browserBytes: good, engineScenario: 'all-local-hang-fallback' });
  assert.ok(x.store.engineSource.startsWith('https://cdnjs.cloudflare.com/'));
  assert.deepStrictEqual(x.loadedScripts.slice(0, 3), ['lib/sql-wasm.js', 'lib/sql-asm-memory-growth.js', 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/sql-wasm.js']);

  // file://: skip local WASM fetch and use the bundled asm.js engine, fully offline.
  x = await loadStore({ protocol: 'file:', permission: 'denied', browserBytes: good });
  assert.strictEqual(x.store.engineSource, 'lib/');
  assert.strictEqual(x.store.engineScript, 'lib/sql-asm-memory-growth.js');
  assert.strictEqual(x.store.source, 'browser');
  assert.strictEqual(x.handle.requestPermissionCalls, 0);

  // A hanging permission query is bounded and downgraded to reconnect-required.
  x = await loadStore({ protocol: 'http:', permission: 'hang', browserBytes: good });
  assert.strictEqual(x.store.source, 'browser');
  assert.strictEqual(x.store.folderPermission, 'prompt');
  assert.strictEqual(x.handle.requestPermissionCalls, 0);

  // A corrupt, newer folder DB is skipped; the valid browser snapshot opens.
  x = await loadStore({ protocol: 'http:', permission: 'granted', folderBytes: new Uint8Array([1, 2, 3, 4]), browserBytes: good });
  assert.strictEqual(x.store.source, 'browser');
  assert.ok(x.store.startupWarnings.some((w) => w.includes('folder database')));

  // A hanging folder read is bounded; startup still succeeds from browser storage.
  x = await loadStore({ protocol: 'http:', permission: 'granted', browserBytes: good, folderReadHang: true });
  assert.strictEqual(x.store.source, 'browser');
  assert.strictEqual(x.store.folderPermission, 'error');

  // UI regression guard: recovery controls and iframe ready timeout must remain present.
  const index = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
  const app = fs.readFileSync(path.resolve(__dirname, '../js/app.js'), 'utf8');
  assert.match(index, /id="retry-startup"/);
  assert.match(index, /id="startup-without-folder"/);
  assert.match(index, /id="reset-local-cache"/);
  assert.match(index, /id="show-error-details"/);
  assert.match(index, /id="switch-mode-recovery"/);
  assert.match(app, /FRAME_READY_TIMEOUT/);
  assert.match(app, /The editor did not respond/);
  const css = fs.readFileSync(path.resolve(__dirname, '../css/sketchflow.css'), 'utf8');
  assert.match(css, /\.boot-screen\[hidden\]\s*\{\s*display:\s*none/);

  console.log('SketchFlow startup regression tests: 8 scenarios passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
