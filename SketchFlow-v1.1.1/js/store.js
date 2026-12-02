/* ==========================================================================
   SketchFlow — Store (database engine + persistence)
   --------------------------------------------------------------------------
   Completely independent of the visual interface. It knows nothing about
   views; it only loads sql.js, owns the in-memory SQLite database, applies
   the schema, and persists to IndexedDB, a working folder (File System
   Access API) and db.js.
   ========================================================================== */
(function () {
  'use strict';
  const SF = (window.SF = window.SF || {});

  const SQLJS_VERSION = '1.10.3';
  const SQLJS_SOURCES = [
    // 1. Local copy (drop sql-wasm.js + sql-wasm.wasm into /lib for fully offline use via a local server)
    { js: 'lib/sql-wasm.js', base: 'lib/' },
    // 2. Local memory-growing asm.js build: slower, but safe for large image-heavy
    // Excalidraw workspaces and works from file:// where WASM fetch is blocked.
    { js: 'lib/sql-asm-memory-growth.js', base: 'lib/', asm: true },
    // 3. CDN fallbacks
    { js: `https://cdnjs.cloudflare.com/ajax/libs/sql.js/${SQLJS_VERSION}/sql-wasm.js`, base: `https://cdnjs.cloudflare.com/ajax/libs/sql.js/${SQLJS_VERSION}/` },
    { js: `https://cdn.jsdelivr.net/npm/sql.js@${SQLJS_VERSION}/dist/sql-wasm.js`, base: `https://cdn.jsdelivr.net/npm/sql.js@${SQLJS_VERSION}/dist/` },
  ];

  const DB_FILE = 'sketchflow.sqlite';
  const DBJS_FILE = 'db.js';
  const BACKUP_DIR = 'backups';
  const AUTO_BACKUP_KEEP = 14;
  const MAX_STARTUP_DB_BYTES = 128 * 1024 * 1024;
  const TIMEOUTS = Object.assign({
    script: 3500,
    engine: 6500,
    idb: 3500,
    permission: 1500,
    folderRead: 7000,
    candidateOpen: 5000,
  }, window.SKETCHFLOW_TIMEOUTS || {});

  /* ------------------------------------------------------------------ schema */
  const MIGRATIONS = [
    { version: 1, sql: `
      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT
      );
      CREATE TABLE IF NOT EXISTS boards (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('sketch','mindflow')),
        payload TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_opened_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_boards_mode_updated ON boards(mode, updated_at DESC);
      CREATE TABLE IF NOT EXISTS activity_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        board_id TEXT,
        action TEXT NOT NULL,
        detail TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_activity_board ON activity_log(board_id, created_at DESC);
    ` },
    { version: 2, run(store) {
      const cols = store.all('PRAGMA table_info(boards)').map((c) => c.name);
      if (!cols.includes('last_opened_at')) store.db.exec('ALTER TABLE boards ADD COLUMN last_opened_at TEXT');
    } },
    { version: 3, run(store) {
      const cols = store.all('PRAGMA table_info(boards)').map((c) => c.name);
      if (!cols.includes('sketch_payload')) store.db.exec("ALTER TABLE boards ADD COLUMN sketch_payload TEXT NOT NULL DEFAULT ''");
      if (!cols.includes('mindflow_payload')) store.db.exec("ALTER TABLE boards ADD COLUMN mindflow_payload TEXT NOT NULL DEFAULT ''");
      if (!cols.includes('active_mode')) store.db.exec("ALTER TABLE boards ADD COLUMN active_mode TEXT NOT NULL DEFAULT 'sketch'");
      // v1.0.x stored one mode/payload per row. Preserve it byte-for-byte in the
      // matching v1.1 canvas column; the other canvas is initialized lazily by the model.
      store.db.exec(`
        UPDATE boards
           SET sketch_payload = CASE WHEN mode = 'sketch' AND sketch_payload = '' THEN payload ELSE sketch_payload END,
               mindflow_payload = CASE WHEN mode = 'mindflow' AND mindflow_payload = '' THEN payload ELSE mindflow_payload END,
               active_mode = CASE WHEN mode = 'mindflow' THEN 'mindflow' ELSE 'sketch' END;
        CREATE INDEX IF NOT EXISTS idx_boards_updated ON boards(updated_at DESC);
      `);
      for (const row of store.all('SELECT id,title,sketch_payload,mindflow_payload FROM boards')) {
        const sketch = row.sketch_payload || JSON.stringify({ type: 'excalidraw', version: 2, source: 'sketchflow', elements: [], files: {}, sfState: { style: {}, view: { x: 0, y: 0, zoom: 1 }, theme: 'light', grid: false, smartGuides: true } });
        const mindflow = row.mindflow_payload || JSON.stringify({ title: row.title || 'Untitled workspace', nodes: [{ id: `migrated-${row.id}`, text: 'Central idea', x: 0, y: 0, shape: 'pill', fill: '#6965DB', size: 22, bold: true }], edges: [] });
        if (!row.sketch_payload || !row.mindflow_payload) store.db.run('UPDATE boards SET sketch_payload = ?, mindflow_payload = ? WHERE id = ?', [sketch, mindflow, row.id]);
      }
    } },
    { version: 4, sql: `
      CREATE TABLE IF NOT EXISTS sketch_files (
        file_id     TEXT PRIMARY KEY,
        mime_type   TEXT DEFAULT '',
        data_url    TEXT NOT NULL,
        created_at  TEXT,
        updated_at  TEXT
      );
      CREATE TABLE IF NOT EXISTS workspace_sketch_files (
        workspace_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        file_id       TEXT NOT NULL REFERENCES sketch_files(file_id) ON DELETE CASCADE,
        PRIMARY KEY (workspace_id, file_id)
      );
      CREATE INDEX IF NOT EXISTS idx_workspace_sketch_files_workspace ON workspace_sketch_files(workspace_id);
    `, run(store) {
      if (store.val("SELECT value FROM app_meta WHERE key='mig.v4.externalized'") === 'done') return;
      const ids = store.all('SELECT id FROM boards').map((row) => row.id);
      store.db.exec('BEGIN');
      try {
        for (const id of ids) {
          const row = store.get('SELECT id,mode,payload,sketch_payload FROM boards WHERE id=?', [id]);
          let text = row.sketch_payload || (row.mode === 'sketch' ? row.payload : '') || '';
          if (!text) continue;
          try {
            const scene = JSON.parse(text);
            const files = scene && scene.files && typeof scene.files === 'object' ? scene.files : {};
            for (const [fileId, file] of Object.entries(files)) {
              if (!file || !file.dataURL) continue;
              store.db.run(`INSERT INTO sketch_files(file_id,mime_type,data_url,created_at,updated_at)
                VALUES(?,?,?,?,?) ON CONFLICT(file_id) DO UPDATE SET
                mime_type=excluded.mime_type,data_url=excluded.data_url,updated_at=excluded.updated_at`,
                [fileId, file.mimeType || '', file.dataURL, String(file.created || ''), new Date().toISOString()]);
              store.db.run('INSERT OR IGNORE INTO workspace_sketch_files(workspace_id,file_id) VALUES(?,?)', [row.id, fileId]);
            }
            scene.files = {};
            text = JSON.stringify(scene);
          } catch (e) { console.warn('Could not externalize legacy Sketch files for', row.id, e); }
          store.db.run('UPDATE boards SET sketch_payload = ?, payload = ? WHERE id = ?', [text, JSON.stringify({ storage: 'split-v1', activeMode: row.mode || 'sketch' }), row.id]);
        }
        store.db.run("INSERT OR REPLACE INTO app_meta(key,value) VALUES('mig.v4.externalized','done')");
        store.db.exec('COMMIT');
      } catch (e) {
        try { store.db.exec('ROLLBACK'); } catch (_) {}
        throw e;
      }
    } },
  ];
  const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;
  const CORE_TABLES = ['boards', 'sketch_files', 'workspace_sketch_files', 'activity_log', 'app_meta'];

  /* ------------------------------------------------------------- utilities */
  function timeout(promise, ms, label, fallback) {
    let timer;
    const guard = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        if (arguments.length >= 4) resolve(fallback);
        else reject(new Error(`${label || 'Operation'} timed out after ${ms} ms`));
      }, ms);
    });
    return Promise.race([Promise.resolve(promise), guard]).finally(() => clearTimeout(timer));
  }
  function loadScript(src, ms = TIMEOUTS.script) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      let done = false;
      const finish = (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        s.onload = s.onerror = null;
        if (err) { s.remove(); reject(err); } else resolve();
      };
      const timer = setTimeout(() => finish(new Error(`Timed out loading ${src}`)), ms);
      s.onload = () => finish();
      s.onerror = () => finish(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  function toBase64(u8) {
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(s);
  }
  function fromBase64(b64) {
    const s = atob(b64);
    const u8 = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return u8;
  }

  /* ---------------------------------------------------------- IndexedDB kv */
  const IDB = {
    _db: null,
    open() {
      if (this._db) return Promise.resolve(this._db);
      return new Promise((resolve, reject) => {
        if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
        const req = indexedDB.open('sketchflow', 1);
        const timer = setTimeout(() => reject(new Error('IndexedDB open timed out')), TIMEOUTS.idb);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => { clearTimeout(timer); this._db = req.result; resolve(this._db); };
        req.onerror = () => { clearTimeout(timer); reject(req.error || new Error('IndexedDB open failed')); };
        req.onblocked = () => { clearTimeout(timer); reject(new Error('IndexedDB is blocked by another SketchFlow tab')); };
      });
    },
    async get(key) {
      try {
        const db = await this.open();
        return await timeout(new Promise((resolve, reject) => {
          const r = db.transaction('kv').objectStore('kv').get(key);
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        }), TIMEOUTS.idb, `IndexedDB read (${key})`);
      } catch (e) { console.warn('IDB get', e); return undefined; }
    },
    async set(key, value) {
      try {
        const db = await this.open();
        return await timeout(new Promise((resolve, reject) => {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(value, key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        }), TIMEOUTS.idb, `IndexedDB write (${key})`);
      } catch (e) { console.warn('IDB set', e); }
    },
    async del(key) {
      try {
        const db = await this.open();
        return await timeout(new Promise((resolve) => {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        }), TIMEOUTS.idb, `IndexedDB delete (${key})`);
      } catch (e) { /* ignore */ }
    },
    async clearLocal() {
      await Promise.all(['snapshot', 'folderHandle', 'prefs', 'lastAutoBackup', 'preReplace'].map((key) => this.del(key)));
    },
  };

  /* -------------------------------------------------- File System helpers */
  async function readFileFromDir(dir, name, maxBytes = MAX_STARTUP_DB_BYTES) {
    try {
      return await timeout((async () => {
        const fh = await dir.getFileHandle(name);
        const file = await fh.getFile();
        if (file.size > maxBytes) throw new Error(`${name} is too large to open safely (${Math.ceil(file.size / 1048576)} MB)`);
        return { bytes: new Uint8Array(await file.arrayBuffer()), lastModified: file.lastModified, name };
      })(), TIMEOUTS.folderRead, `Reading ${name}`);
    } catch (e) {
      if (e && e.name === 'NotFoundError') return null;
      throw e;
    }
  }
  async function writeFileToDir(dir, name, data) {
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(data);
    await w.close();
  }
  function dbJsContent(bytes, savedAt) {
    return '/* SketchFlow database snapshot — generated automatically by SketchFlow. Do not edit by hand. */\n' +
      'window.SKETCHFLOW_DB = ' + JSON.stringify({ savedAt, format: 'sqlite-base64', schema: SCHEMA_VERSION, data: toBase64(bytes) }) + ';\n';
  }
  function stamp(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  }
  function download(name, data, type = 'application/octet-stream') {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* ================================================================ Store */
  const Store = {
    SQL: null,
    db: null,
    source: 'new',               // where the current data came from
    dirty: false,
    saving: false,
    lastSavedAt: null,
    lastSavedTo: null,           // 'folder' | 'browser'
    lastError: null,
    folder: null,                // FileSystemDirectoryHandle
    folderPermission: 'none',    // none | granted | prompt | denied | error
    autosave: true,
    saveDelay: 1500,
    _timer: null,
    _txDepth: 0,
    _listeners: new Set(),
    _hooksArmed: false,
    _dbJsAttempted: false,
    startupWarnings: [],
    engineSource: null,

    SCHEMA_VERSION,
    CORE_TABLES,
    fsSupported: typeof window.showDirectoryPicker === 'function',

    on(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); },
    _emit(evt) { this._listeners.forEach((fn) => { try { fn(evt, this); } catch (e) { console.error(e); } }); },

    /* ---------------------------------------------------------------- boot */
    async init(options = {}) {
      const skipFolder = !!options.skipFolder;
      this.startupWarnings = [];
      this.lastError = null;
      this.SQL = await this._loadSqlJs();
      const prefs = (await timeout(IDB.get('prefs'), TIMEOUTS.idb, 'Loading preferences', {})) || {};
      if (typeof prefs.autosave === 'boolean') this.autosave = prefs.autosave;
      if (prefs.saveDelay) this.saveDelay = prefs.saveDelay;

      // Gather candidate sources; use the most recently saved one.
      const candidates = [];
      try {
        const snap = await timeout(IDB.get('snapshot'), TIMEOUTS.idb, 'Loading browser snapshot', null);
        if (snap && snap.bytes) this._addCandidate(candidates, 'browser', snap.bytes, Date.parse(snap.savedAt) || 0);
      } catch (e) {
        this._warn('Browser snapshot was skipped', e);
      }
      try {
        await this._loadDbJsSnapshot();
        const boot = window.SKETCHFLOW_DB;
        if (boot && boot.data) {
          if (boot.data.length > Math.ceil(MAX_STARTUP_DB_BYTES * 4 / 3) + 16) throw new Error('db.js snapshot exceeds the startup size limit');
          this._addCandidate(candidates, 'db.js', fromBase64(boot.data), Date.parse(boot.savedAt) || 0);
        }
      } catch (e) {
        this._warn('db.js snapshot was skipped', e);
      }
      if (this.fsSupported && !skipFolder) {
        const handle = await timeout(IDB.get('folderHandle'), TIMEOUTS.idb, 'Loading folder handle', null);
        if (handle) {
          this.folder = handle;
          try {
            // Startup must never request permission: browsers only allow that from a user gesture.
            // If even the non-prompting query stalls, treat the handle as needing reconnect.
            const perm = await timeout(handle.queryPermission({ mode: 'readwrite' }), TIMEOUTS.permission, 'Checking folder permission', 'prompt');
            this.folderPermission = perm;
            if (perm === 'granted') {
              try {
                const f = await readFileFromDir(handle, DB_FILE);
                if (f) this._addCandidate(candidates, 'folder', f.bytes, f.lastModified);
              } catch (e) {
                this.folderPermission = 'error';
                this.lastError = `Folder startup read failed: ${e.message}`;
                this._warn('Working-folder database was skipped', e);
              }
            }
          } catch (e) {
            this.folderPermission = 'prompt';
            this._warn('Folder permission check was skipped', e);
          }
        }
      } else if (skipFolder) {
        // Keep the remembered handle for a later user-initiated reconnect, but do not touch it now.
        this.folder = await timeout(IDB.get('folderHandle'), TIMEOUTS.idb, 'Loading folder handle', null);
        this.folderPermission = this.folder ? 'prompt' : 'none';
      }
      candidates.sort((a, b) => b.ts - a.ts);
      let opened = false;
      for (const c of candidates) {
        try {
          if (!c.bytes || !c.bytes.length) throw new Error('Snapshot is empty');
          await timeout(Promise.resolve().then(() => {
            this._open(c.bytes);
            this.migrate();
          }), TIMEOUTS.candidateOpen, `Opening ${c.from} database`);
          this.source = c.from;
          this.lastSavedAt = c.ts ? new Date(c.ts).toISOString() : null;
          opened = true;
          break;
        } catch (e) {
          clearTimeout(this._timer);
          this.dirty = false;
          this._warn(`Could not open ${c.from} database`, e);
        }
      }
      if (!opened) {
        try {
          await timeout(Promise.resolve().then(() => { this._open(null); this.source = 'new'; this.migrate(); }), TIMEOUTS.candidateOpen, 'Creating an empty database');
        }
        catch (e) { throw new Error(`Could not create an empty database: ${e.message}`); }
      }

      if (!this._hooksArmed) {
        this._hooksArmed = true;
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && this.dirty) this.save(); });
        window.addEventListener('beforeunload', (e) => { if (this.dirty) { this.save(); e.preventDefault(); e.returnValue = ''; } });
      }
      this._emit('ready');
      return this;
    },

    _warn(message, error) {
      const detail = error && error.message ? error.message : String(error || 'Unknown error');
      const text = `${message}: ${detail}`;
      this.startupWarnings.push(text);
      console.warn(text, error || '');
    },
    _addCandidate(list, from, bytes, ts) {
      const value = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
      if (value.byteLength > MAX_STARTUP_DB_BYTES) throw new Error(`${from} snapshot exceeds the ${MAX_STARTUP_DB_BYTES / 1048576} MB startup limit`);
      const time = Number(ts);
      list.push({ from, bytes: value, ts: Number.isFinite(time) && time > 0 ? time : 0 });
    },
    async _loadDbJsSnapshot() {
      if (window.SKETCHFLOW_DB || this._dbJsAttempted) return;
      this._dbJsAttempted = true;
      // This optional script is deliberately loaded after the shell is visible. The caller
      // continues with IndexedDB or a new DB when it is absent, invalid or timed out.
      try { await loadScript(DBJS_FILE, Math.min(TIMEOUTS.script, 3500)); }
      catch (e) { console.warn('Optional db.js snapshot was not loaded:', e.message || e); }
    },

    async _loadSqlJs() {
      let lastErr;
      const sources = window.location && window.location.protocol === 'file:'
        ? [SQLJS_SOURCES[1], SQLJS_SOURCES[2], SQLJS_SOURCES[3]]
        : SQLJS_SOURCES;
      for (const src of sources) {
        try {
          if (typeof window.initSqlJs !== 'function') await loadScript(src.js);
          const SQL = await timeout(window.initSqlJs({ locateFile: (f) => src.base + f }), TIMEOUTS.engine, `Starting SQLite from ${src.base}`);
          if (!SQL || typeof SQL.Database !== 'function') throw new Error('sql.js did not return a Database constructor');
          this.engineSource = src.base;
          this.engineScript = src.js;
          this.sqljsSource = src.base; // backwards-compatible diagnostic name
          return SQL;
        } catch (e) {
          lastErr = e;
          this._warn(`SQLite source failed (${src.base})`, e);
          try { delete window.initSqlJs; } catch (_) { window.initSqlJs = undefined; }
        }
      }
      throw new Error('Could not load the SQLite engine (sql.js). Check your connection or place sql-wasm.js and sql-wasm.wasm in /lib. ' + (lastErr ? lastErr.message : ''));
    },

    _open(bytes) {
      const next = bytes ? new this.SQL.Database(bytes) : new this.SQL.Database();
      // validate
      next.exec('SELECT count(*) FROM sqlite_master');
      if (this.db) { try { this.db.close(); } catch (e) { /* ignore */ } }
      this.db = next;
      this._pragmas();
    },
    _pragmas() { this.db.exec('PRAGMA foreign_keys = ON;'); },

    migrate() {
      this.db.exec('CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT);');
      const cur = parseInt(this.val("SELECT value FROM app_meta WHERE key='schema_version'") || '0', 10);
      let changed = false;
      for (const m of MIGRATIONS) {
        // Every migration is idempotent, so all are re-applied: imported databases
        // that lack some tables or columns are repaired automatically.
        if (m.sql) this.db.exec(m.sql);
        if (m.run) m.run(this);
        if (m.version > cur) changed = true;
      }
      if (changed || !cur) {
        this.db.run("INSERT OR REPLACE INTO app_meta(key,value) VALUES('schema_version',?)", [String(SCHEMA_VERSION)]);
        this.markDirty();
      }
    },

    /* ------------------------------------------------------------- queries */
    all(sql, params = []) {
      const stmt = this.db.prepare(sql);
      try {
        stmt.bind(params);
        const rows = [];
        while (stmt.step()) rows.push(stmt.getAsObject());
        return rows;
      } finally { stmt.free(); }
    },
    get(sql, params = []) { return this.all(sql, params)[0] || null; },
    val(sql, params = []) {
      const r = this.get(sql, params);
      if (!r) return null;
      const k = Object.keys(r)[0];
      return r[k];
    },
    run(sql, params = []) {
      this.db.run(sql, params);
      const changes = this.db.getRowsModified();
      const lastId = this.db.exec('SELECT last_insert_rowid() AS id')[0].values[0][0];
      if (!this._txDepth) this.markDirty();
      return { changes, lastId };
    },
    tx(fn) {
      if (this._txDepth) { this._txDepth++; try { return fn(); } finally { this._txDepth--; } }
      this.db.exec('BEGIN');
      this._txDepth = 1;
      try {
        const r = fn();
        this.db.exec('COMMIT');
        return r;
      } catch (e) {
        try { this.db.exec('ROLLBACK'); } catch (_) { /* ignore */ }
        throw e;
      } finally {
        this._txDepth = 0;
        this.markDirty();
      }
    },
    /** Raw multi-statement execution for the SQL console. */
    execRaw(sql) {
      const before = this.db.exec('SELECT total_changes() AS c')[0].values[0][0];
      const results = this.db.exec(sql);
      const after = this.db.exec('SELECT total_changes() AS c')[0].values[0][0];
      const changed = after - before;
      if (changed > 0 || /^\s*(create|drop|alter|insert|update|delete|replace|vacuum|reindex)/im.test(sql)) this.markDirty();
      return { results, changed };
    },

    /* ------------------------------------------------------ introspection */
    schema() {
      const objects = this.all("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'view' THEN 1 WHEN 'index' THEN 2 ELSE 3 END, name");
      return objects.map((o) => {
        const out = { ...o };
        if (o.type === 'table' || o.type === 'view') {
          out.columns = this.all(`PRAGMA table_info(${JSON.stringify(o.name)})`);
          out.rowCount = this.val(`SELECT count(*) FROM ${JSON.stringify(o.name)}`);
          if (o.type === 'table') out.foreignKeys = this.all(`PRAGMA foreign_key_list(${JSON.stringify(o.name)})`);
        }
        return out;
      });
    },
    integrityCheck() { return this.val('PRAGMA integrity_check'); },
    sizeBytes() { return (this.val('PRAGMA page_count') || 0) * (this.val('PRAGMA page_size') || 0); },

    /* --------------------------------------------------------- persistence */
    markDirty() {
      this.dirty = true;
      this._emit('dirty');
      if (!this.autosave) return;
      clearTimeout(this._timer);
      this._timer = setTimeout(() => this.save(), this.saveDelay);
    },
    exportBytes() {
      const bytes = this.db.export();
      this._pragmas(); // sql.js re-opens the db on export; pragmas reset
      return bytes;
    },
    async save() {
      if (!this.db || this._txDepth) return;
      clearTimeout(this._timer);
      if (this.saving) { this._timer = setTimeout(() => this.save(), 300); return; }
      this.saving = true;
      this._emit('saving');
      const savedAt = new Date().toISOString();
      let bytes;
      try { bytes = this.exportBytes(); } catch (e) { this.saving = false; this.lastError = e.message; this._emit('error'); return; }
      this.dirty = false;
      await IDB.set('snapshot', { savedAt, bytes });
      let to = 'browser';
      if (this.folder && this.folderPermission === 'granted') {
        try {
          await writeFileToDir(this.folder, DB_FILE, bytes);
          await writeFileToDir(this.folder, DBJS_FILE, dbJsContent(bytes, savedAt));
          to = 'folder';
          this.lastError = null;
          await this._autoBackup(bytes);
        } catch (e) {
          console.warn('Folder save failed', e);
          this.lastError = 'Folder save failed: ' + e.message;
          this.folderPermission = 'error';
        }
      }
      this.lastSavedAt = savedAt;
      this.lastSavedTo = to;
      this.saving = false;
      this._emit('saved');
    },
    async setAutosave(on, delay) {
      this.autosave = !!on;
      if (delay) this.saveDelay = Math.max(300, delay | 0);
      await IDB.set('prefs', { autosave: this.autosave, saveDelay: this.saveDelay });
      if (this.autosave && this.dirty) this.markDirty();
      this._emit('prefs');
    },

    /* ----------------------------------------------------- working folder */
    folderName() { return this.folder ? this.folder.name : null; },
    async chooseFolder() {
      if (!this.fsSupported) throw new Error('This browser does not support the File System Access API. Use Chrome or Edge, or rely on export/import.');
      const handle = await window.showDirectoryPicker({ id: 'sketchflow', mode: 'readwrite' });
      this.folder = handle;
      this.folderPermission = 'granted';
      await IDB.set('folderHandle', handle);
      const existing = await readFileFromDir(handle, DB_FILE);
      this._emit('folder');
      return existing ? { exists: true, lastModified: existing.lastModified, size: existing.bytes.length } : { exists: false };
    },
    /** After chooseFolder(): either adopt the folder's database or overwrite it with the current one. */
    async adoptFolderDatabase() {
      const f = await readFileFromDir(this.folder, DB_FILE);
      if (!f) return false;
      this._open(f.bytes);
      this.migrate();
      this.source = 'folder';
      this.lastSavedAt = new Date(f.lastModified).toISOString();
      this._emit('replaced');
      await this.save();
      return true;
    },
    async reconnectFolder() {
      if (!this.folder) return false;
      const perm = await this.folder.requestPermission({ mode: 'readwrite' });
      this.folderPermission = perm;
      if (perm !== 'granted') { this._emit('folder'); return false; }
      const f = await readFileFromDir(this.folder, DB_FILE);
      const mine = Date.parse(this.lastSavedAt || 0) || 0;
      if (f && f.lastModified > mine + 1000 && !this.dirty) {
        this._open(f.bytes); this.migrate(); this.source = 'folder';
        this.lastSavedAt = new Date(f.lastModified).toISOString();
        this._emit('replaced');
      } else {
        await this.save();
      }
      this._emit('folder');
      return true;
    },
    async forgetFolder() {
      this.folder = null;
      this.folderPermission = 'none';
      await IDB.del('folderHandle');
      this._emit('folder');
    },
    async resetLocalCache() {
      clearTimeout(this._timer);
      await timeout(IDB.clearLocal(), TIMEOUTS.idb * 2, 'Clearing local cache');
      this.folder = null;
      this.folderPermission = 'none';
      this.lastError = null;
      try { delete window.SKETCHFLOW_DB; } catch (_) { window.SKETCHFLOW_DB = undefined; }
      return true;
    },

    /* ------------------------------------------------- import / export */
    async replaceWith(bytes, label = 'import') {
      // validate first
      const test = new this.SQL.Database(bytes);
      try { test.exec('SELECT count(*) FROM sqlite_master'); } finally { test.close(); }
      // keep a safety copy of the current db in the browser
      try { await IDB.set('preReplace', { savedAt: new Date().toISOString(), label, bytes: this.exportBytes() }); } catch (e) { /* ignore */ }
      this._open(bytes);
      this.migrate();
      this.source = label;
      this.markDirty();
      this._emit('replaced');
      await this.save();
    },
    async undoLastReplace() {
      const snap = await IDB.get('preReplace');
      if (!snap) return false;
      this._open(snap.bytes); this.migrate(); this.markDirty(); this._emit('replaced');
      await IDB.del('preReplace');
      await this.save();
      return true;
    },
    async hasUndoReplace() { return !!(await IDB.get('preReplace')); },
    downloadSqlite(name) { download(name || `sketchflow-${stamp()}.sqlite`, this.exportBytes()); },
    downloadDbJs() { download(DBJS_FILE, dbJsContent(this.exportBytes(), new Date().toISOString()), 'text/javascript'); },
    async readFileInput(file) {
      const buf = new Uint8Array(await file.arrayBuffer());
      if (/\.js$/i.test(file.name)) {
        const text = new TextDecoder().decode(buf);
        const m = text.match(/"data"\s*:\s*"([A-Za-z0-9+/=]+)"/);
        if (!m) throw new Error('This db.js file does not contain a SketchFlow database.');
        return fromBase64(m[1]);
      }
      return buf;
    },

    /* --------------------------------------------------------- backups */
    async createBackup(label = 'manual') {
      const bytes = this.exportBytes();
      const name = `sketchflow-${label}-${stamp()}.sqlite`;
      if (this.folder && this.folderPermission === 'granted') {
        const dir = await this.folder.getDirectoryHandle(BACKUP_DIR, { create: true });
        await writeFileToDir(dir, name, bytes);
        this._emit('backup');
        return { where: 'folder', name };
      }
      download(name, bytes);
      return { where: 'download', name };
    },
    async listBackups() {
      if (!this.folder || this.folderPermission !== 'granted') return [];
      try {
        const dir = await this.folder.getDirectoryHandle(BACKUP_DIR, { create: true });
        const out = [];
        for await (const [name, h] of dir.entries()) {
          if (h.kind === 'file' && /\.(sqlite|db)$/i.test(name)) {
            const f = await h.getFile();
            out.push({ name, size: f.size, lastModified: f.lastModified });
          }
        }
        return out.sort((a, b) => b.lastModified - a.lastModified);
      } catch (e) { return []; }
    },
    async restoreBackup(name) {
      const dir = await this.folder.getDirectoryHandle(BACKUP_DIR);
      const f = await readFileFromDir(dir, name);
      if (!f) throw new Error('Backup not found');
      await this.createBackup('pre-restore');
      await this.replaceWith(f.bytes, 'backup');
    },
    async deleteBackup(name) {
      const dir = await this.folder.getDirectoryHandle(BACKUP_DIR);
      await dir.removeEntry(name);
    },
    async _autoBackup(bytes) {
      const today = stamp().slice(0, 10);
      const last = await IDB.get('lastAutoBackup');
      if (last === today) return;
      try {
        const dir = await this.folder.getDirectoryHandle(BACKUP_DIR, { create: true });
        await writeFileToDir(dir, `sketchflow-auto-${today}.sqlite`, bytes);
        await IDB.set('lastAutoBackup', today);
        // prune old auto backups
        const autos = [];
        for await (const [name, h] of dir.entries()) if (h.kind === 'file' && name.startsWith('sketchflow-auto-')) autos.push(name);
        autos.sort().reverse().slice(AUTO_BACKUP_KEEP).forEach((n) => dir.removeEntry(n).catch(() => {}));
      } catch (e) { console.warn('auto backup failed', e); }
    },

    async resetDatabase() {
      try { await IDB.set('preReplace', { savedAt: new Date().toISOString(), label: 'reset', bytes: this.exportBytes() }); } catch (e) { /* ignore */ }
      this._open(null);
      this.migrate();
      this.source = 'reset';
      this.markDirty();
      this._emit('replaced');
      await this.save();
    },
  };

  SF.Store = Store;
  SF.StoreUtil = { toBase64, fromBase64, download, stamp };
})();
