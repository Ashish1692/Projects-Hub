/* SketchFlow workspace model — one SQLite row owns both native canvases. */
(function () {
  'use strict';
  const SF = (window.SF = window.SF || {});

  const now = () => new Date().toISOString();
  const id = () => (crypto.randomUUID ? crypto.randomUUID() : `sf-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const validMode = (mode) => (mode === 'mindflow' ? 'mindflow' : 'sketch');
  const legacyRef = (mode) => JSON.stringify({ storage: 'split-v1', activeMode: validMode(mode) });

  function sketchPayload() {
    return JSON.stringify({
      type: 'excalidraw', version: 2, source: 'sketchflow', elements: [], files: {},
      sfState: { style: {}, view: { x: 0, y: 0, zoom: 1 }, theme: 'light', grid: false, smartGuides: true },
    });
  }

  function mindPayload(title) {
    return JSON.stringify({
      title: title || 'Untitled workspace',
      nodes: [{ id: `root-${Date.now()}-${Math.random().toString(16).slice(2)}`, text: 'Central idea', x: 0, y: 0, shape: 'pill', fill: '#6965DB', size: 22, bold: true }],
      edges: [],
    });
  }

  function normalize(row) {
    if (!row) return null;
    const active = validMode(row.active_mode || row.mode);
    return {
      ...row,
      active_mode: active,
      sketch_payload: row.sketch_payload || (row.mode === 'sketch' ? row.payload : '') || sketchPayload(),
      mindflow_payload: row.mindflow_payload || (row.mode === 'mindflow' ? row.payload : '') || mindPayload(row.title),
    };
  }

  function splitSketchPayload(payload) {
    const scene = JSON.parse(payload || sketchPayload());
    if (!scene || typeof scene !== 'object' || !Array.isArray(scene.elements)) throw new Error('Sketch payload is not a valid Excalidraw scene');
    const files = scene.files && typeof scene.files === 'object' ? scene.files : {};
    scene.files = {};
    return { compact: JSON.stringify(scene), files };
  }

  const Workspaces = {
    blankPayload(mode, title) { return validMode(mode) === 'mindflow' ? mindPayload(title) : sketchPayload(); },

    list(query = '') {
      const params = [];
      let where = '';
      if (query.trim()) { where = 'WHERE lower(title) LIKE ?'; params.push(`%${query.trim().toLowerCase()}%`); }
      return SF.Store.all(`SELECT id, title, active_mode, mode, created_at, updated_at, last_opened_at,
        length(sketch_payload) AS sketch_size, length(mindflow_payload) AS mindflow_size
        FROM boards ${where} ORDER BY COALESCE(last_opened_at, updated_at) DESC`, params).map(normalize);
    },

    get(workspaceId) { return normalize(SF.Store.get('SELECT * FROM boards WHERE id = ?', [workspaceId])); },

    create(startMode = 'sketch', title) {
      const workspaceId = id();
      const stamp = now();
      const active = validMode(startMode);
      const safeTitle = (title || 'Untitled workspace').trim().slice(0, 120) || 'Untitled workspace';
      const sketch = sketchPayload();
      const mindflow = mindPayload(safeTitle);
      SF.Store.tx(() => {
        SF.Store.run(`INSERT INTO boards(
          id,title,mode,payload,created_at,updated_at,last_opened_at,sketch_payload,mindflow_payload,active_mode
        ) VALUES(?,?,?,?,?,?,?,?,?,?)`, [workspaceId, safeTitle, active, legacyRef(active), stamp, stamp, stamp, sketch, mindflow, active]);
        this.log(workspaceId, 'created', `dual-canvas:${active}`);
      });
      return this.get(workspaceId);
    },

    ensureSeed() {
      const first = SF.Store.get('SELECT id FROM boards ORDER BY COALESCE(last_opened_at, updated_at) DESC LIMIT 1');
      return first ? this.get(first.id) : this.create('sketch', 'My first workspace');
    },

    payload(workspace, mode) {
      const active = validMode(mode);
      if (active === 'mindflow') return workspace?.mindflow_payload || mindPayload(workspace?.title);
      let scene;
      try { scene = JSON.parse(workspace?.sketch_payload || sketchPayload()); }
      catch (_) { scene = JSON.parse(sketchPayload()); }
      const files = {};
      if (workspace?.id) {
        for (const row of SF.Store.all(`SELECT f.file_id,f.mime_type,f.data_url,f.created_at
          FROM workspace_sketch_files wf JOIN sketch_files f ON f.file_id=wf.file_id
          WHERE wf.workspace_id=?`, [workspace.id])) {
          files[row.file_id] = { id: row.file_id, mimeType: row.mime_type || '', dataURL: row.data_url, created: Number(row.created_at) || Date.now() };
        }
      }
      scene.files = files;
      return JSON.stringify(scene);
    },

    savePayload(workspaceId, mode, payload) {
      const workspace = this.get(workspaceId);
      if (!workspace) return null;
      const active = validMode(mode);
      const safePayload = payload || this.blankPayload(active, workspace.title);
      const stamp = now();
      if (active === 'sketch') {
        const { compact, files } = splitSketchPayload(safePayload);
        SF.Store.tx(() => {
          SF.Store.run('DELETE FROM workspace_sketch_files WHERE workspace_id = ?', [workspaceId]);
          for (const [fileId, file] of Object.entries(files)) {
            if (!file || !file.dataURL) continue;
            SF.Store.run(`INSERT INTO sketch_files(file_id,mime_type,data_url,created_at,updated_at)
              VALUES(?,?,?,?,?) ON CONFLICT(file_id) DO UPDATE SET
              mime_type=excluded.mime_type,data_url=excluded.data_url,updated_at=excluded.updated_at`,
              [fileId, file.mimeType || '', file.dataURL, String(file.created || ''), stamp]);
            SF.Store.run('INSERT OR IGNORE INTO workspace_sketch_files(workspace_id,file_id) VALUES(?,?)', [workspaceId, fileId]);
          }
          SF.Store.run(`UPDATE boards SET sketch_payload = ?, active_mode = ?, mode = ?, payload = ?, updated_at = ?, last_opened_at = ? WHERE id = ?`,
            [compact, active, active, legacyRef(active), stamp, stamp, workspaceId]);
          SF.Store.run('DELETE FROM sketch_files WHERE file_id NOT IN (SELECT file_id FROM workspace_sketch_files)');
        });
      } else {
        SF.Store.run(`UPDATE boards SET mindflow_payload = ?, active_mode = ?, mode = ?, payload = ?, updated_at = ?, last_opened_at = ? WHERE id = ?`,
          [safePayload, active, active, legacyRef(active), stamp, stamp, workspaceId]);
      }
      return this.get(workspaceId);
    },

    setActiveMode(workspaceId, mode) {
      const active = validMode(mode);
      const workspace = this.get(workspaceId);
      if (!workspace) return null;
      SF.Store.run('UPDATE boards SET active_mode = ?, mode = ?, payload = ?, last_opened_at = ? WHERE id = ?', [active, active, legacyRef(active), now(), workspaceId]);
      return this.get(workspaceId);
    },

    rename(workspaceId, title) {
      const next = (title || 'Untitled workspace').trim().slice(0, 120) || 'Untitled workspace';
      SF.Store.run('UPDATE boards SET title = ?, updated_at = ? WHERE id = ?', [next, now(), workspaceId]);
      return this.get(workspaceId);
    },

    touch(workspaceId) { SF.Store.run('UPDATE boards SET last_opened_at = ? WHERE id = ?', [now(), workspaceId]); },

    duplicate(workspaceId) {
      const source = this.get(workspaceId);
      if (!source) throw new Error('Workspace not found');
      const copy = this.create(source.active_mode, `${source.title} — copy`);
      SF.Store.run(`UPDATE boards SET sketch_payload = ?, mindflow_payload = ?, active_mode = ?, mode = ?, payload = ?, updated_at = ? WHERE id = ?`,
        [source.sketch_payload, source.mindflow_payload, source.active_mode, source.active_mode, legacyRef(source.active_mode), now(), copy.id]);
      SF.Store.run(`INSERT OR IGNORE INTO workspace_sketch_files(workspace_id,file_id)
        SELECT ?,file_id FROM workspace_sketch_files WHERE workspace_id=?`, [copy.id, source.id]);
      this.log(copy.id, 'duplicated', source.id);
      return this.get(copy.id);
    },

    remove(workspaceId) {
      if (!this.get(workspaceId)) return false;
      SF.Store.run('DELETE FROM boards WHERE id = ?', [workspaceId]);
      SF.Store.run('DELETE FROM sketch_files WHERE file_id NOT IN (SELECT file_id FROM workspace_sketch_files)');
      return true;
    },

    log(workspaceId, action, detail = '') {
      SF.Store.run('INSERT INTO activity_log(board_id, action, detail, created_at) VALUES(?,?,?,?)', [workspaceId, action, detail, now()]);
    },

    stats() {
      const total = Number(SF.Store.val('SELECT count(*) FROM boards') || 0);
      return {
        total,
        sketch: Number(SF.Store.val("SELECT count(*) FROM boards WHERE sketch_payload <> ''") || 0),
        mindflow: Number(SF.Store.val("SELECT count(*) FROM boards WHERE mindflow_payload <> ''") || 0),
        activity: Number(SF.Store.val('SELECT count(*) FROM activity_log') || 0),
      };
    },
  };

  SF.Workspaces = Workspaces;
  SF.Documents = Workspaces; // compatibility for extensions written against v1.0.x
})();
