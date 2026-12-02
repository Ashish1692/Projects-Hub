/* SketchFlow application shell: mode routing, document library and LocalDB UI. */
(function () {
  'use strict';
  const SF = (window.SF = window.SF || {});
  SF.VERSION = '1.1.1';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const frame = $('#mode-frame');
  const titleInput = $('#document-title');
  const state = { current: null, mode: 'sketch', frameReady: false, query: '', pending: new Map(), captureTimer: 0, frameTimer: 0, opening: false, bootGeneration: 0, iframeErrors: [], unsavedSketch: null };
  const STARTUP_TIMEOUT = 35000;
  const FRAME_READY_TIMEOUT = 12000;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  }
  function formatDate(value) {
    if (!value) return 'Never';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? 'Unknown' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(d);
  }
  function formatBytes(n) {
    n = Number(n || 0);
    if (n < 1024) return `${n} B`;
    if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1048576).toFixed(1)} MB`;
  }
  function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('show'), 2600);
  }
  function isMemoryError(error) { return /\bOOM\b|out of memory|Cannot enlarge memory arrays|Array buffer allocation failed|memory access out of bounds/i.test(error?.message || String(error || '')); }
  function showSaveError(error, payload) {
    if (state.mode === 'sketch' && payload) state.unsavedSketch = payload;
    $('#save-error-message').textContent = isMemoryError(error)
      ? 'The database engine ran short of memory while saving this image-heavy Sketch. Your canvas is still open and editable in this tab.'
      : 'The current canvas could not be written to LocalDB. It is still open and editable in this tab.';
    $('#save-error-detail').textContent = `${error?.message || error} Download the current Sketch before closing or reloading.`;
    $('#download-unsaved-sketch').hidden = state.mode !== 'sketch' || !state.unsavedSketch;
    if (!$('#save-error-dialog').open) $('#save-error-dialog').showModal();
    renderSaveStatus('warn', 'Not saved');
  }
  function downloadText(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type: type || 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function withTimeout(promise, ms, label) {
    let timer;
    const guard = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)} seconds`)), ms); });
    return Promise.race([Promise.resolve(promise), guard]).finally(() => clearTimeout(timer));
  }
  function showBootProgress(title, detail) {
    const boot = $('#boot-screen');
    boot.hidden = false;
    boot.classList.remove('has-error');
    boot.dataset.phase = 'startup';
    boot.dataset.startedAt = String(Date.now());
    $('#boot-title').textContent = title || 'Preparing your visual workspace…';
    $('#boot-detail').textContent = detail || 'Opening the newest local database copy';
    $('#boot-recovery').hidden = true;
    $('#boot-error-details').hidden = true;
    $('#show-error-details').setAttribute('aria-expanded', 'false');
  }
  function showStartupError(title, error, detail) {
    const boot = $('#boot-screen');
    const message = error && error.message ? error.message : String(error || 'Unknown startup error');
    boot.hidden = false;
    boot.classList.add('has-error');
    $('#boot-title').textContent = title || 'SketchFlow could not start';
    $('#boot-detail').textContent = detail ? `${detail} ${message}` : message;
    $('#boot-recovery').hidden = false;
    const switchButton = $('#switch-mode-recovery');
    const targetMode = state.mode === 'sketch' ? 'mindflow' : 'sketch';
    switchButton.dataset.targetMode = targetMode;
    switchButton.textContent = targetMode === 'mindflow' ? 'Switch to Mind & Flow' : 'Switch to Sketch';
    renderErrorDetails();
    renderSaveStatus('warn', 'Startup issue');
    console.error(title, error);
  }
  function recordIframeError(detail) {
    const entry = {
      at: new Date().toISOString(),
      mode: detail.mode || state.mode || 'unknown',
      kind: detail.kind || detail.type || 'error',
      message: detail.message || 'Unknown iframe error',
      source: detail.source || '', line: detail.line || 0, column: detail.column || 0, stack: detail.stack || '',
    };
    state.iframeErrors.push(entry);
    if (state.iframeErrors.length > 20) state.iframeErrors.shift();
    window.__SKETCHFLOW_ERRORS = state.iframeErrors.slice();
    renderErrorDetails();
    return entry;
  }
  function renderErrorDetails() {
    const el = $('#boot-error-details');
    if (!el) return;
    const lines = [`SketchFlow ${SF.VERSION}`, `Page: ${window.location.href}`, `Current mode: ${state.mode || 'not selected'}`];
    if (state.iframeErrors.length) {
      lines.push('', ...state.iframeErrors.map((e, i) => `[${i + 1}] ${e.at} · ${e.mode} · ${e.kind}\n${e.message}${e.source ? `\n${e.source}:${e.line}:${e.column}` : ''}${e.stack ? `\n${e.stack}` : ''}`));
    } else lines.push('', 'No iframe error was reported. The dependency or script may have been blocked before execution.');
    el.textContent = lines.join('\n');
  }

  function post(message) {
    if (frame.contentWindow) frame.contentWindow.postMessage(message, '*');
  }
  function shellTheme() { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; }
  function postUiFoundation() {
    post({ type: 'sketchflow:ui', mode: state.mode, theme: shellTheme(), workspaceTitle: state.current?.title || 'Untitled workspace' });
  }
  function requestExport(timeout = 1600) {
    if (!state.current || !state.frameReady || !frame.contentWindow) return Promise.resolve(null);
    const requestId = `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { state.pending.delete(requestId); resolve(null); }, timeout);
      state.pending.set(requestId, { resolve, timer });
      post({ type: 'sketchflow:export-request', mode: state.mode, requestId });
    });
  }
  async function captureCurrent() {
    if (!state.current) return null;
    let answer = null;
    try {
      answer = await requestExport(5000);
      if (!answer || !state.current || answer.mode !== state.mode) return null;
      const saved = SF.Workspaces.savePayload(state.current.id, state.mode, answer.payload);
      if (saved) {
        state.current = saved;
        if (state.mode === 'sketch') state.unsavedSketch = null;
        renderLibrary();
        renderSaveStatus();
      }
      return saved;
    } catch (error) {
      console.error('Canvas save failed', error);
      showSaveError(error, answer?.payload);
      return null;
    }
  }
  function scheduleCapture() {
    clearTimeout(state.captureTimer);
    renderSaveStatus('busy', 'Saving…');
    state.captureTimer = setTimeout(() => { captureCurrent().catch((error) => showSaveError(error)); }, 650);
  }

  async function openBoard(boardOrId, options = {}) {
    if (state.opening && !options.force) return;
    const board = typeof boardOrId === 'string' ? SF.Workspaces.get(boardOrId) : boardOrId;
    if (!board) return;
    state.opening = true;
    try {
      if (state.current && (state.current.id !== board.id || options.mode)) {
        const captured = await captureCurrent();
        if (!captured && state.frameReady) return;
      }
      state.current = SF.Workspaces.get(board.id) || board;
      state.mode = options.mode || state.current.active_mode || 'sketch';
      state.current = SF.Workspaces.setActiveMode(state.current.id, state.mode) || state.current;
      SF.Workspaces.touch(board.id);
      titleInput.value = state.current.title;
      document.title = `${state.current.title} — SketchFlow`;
      state.frameReady = false;
      frame.hidden = false;
      showBootProgress('Opening your editor…', state.mode === 'mindflow' ? 'Loading Mind & Flow mode' : 'Loading Sketch mode');
      const boot = $('#boot-screen');
      boot.dataset.phase = 'editor';
      boot.dataset.startedAt = String(Date.now());
      clearTimeout(state.frameTimer);
      const expectedId = state.current.id;
      const expectedMode = state.mode;
      const modeFile = state.mode === 'mindflow' ? 'modes/mindflow.html' : 'modes/sketchboard.html';
      frame.src = `${modeFile}?v=${encodeURIComponent(SF.VERSION)}&load=${Date.now()}`;
      state.frameTimer = setTimeout(() => {
        if (state.frameReady || state.current?.id !== expectedId || state.mode !== expectedMode) return;
        showStartupError('The editor did not respond', new Error(`${expectedMode === 'sketch' ? 'Sketch' : 'Mind & Flow'} mode did not send its ready signal.`), window.location.protocol === 'file:' ? 'When opened from file://, online canvas libraries may be blocked. Try Retry while online or run the included local HTTP command.' : 'A canvas dependency may have failed to load.');
      }, FRAME_READY_TIMEOUT);
      updateModeButtons();
      renderLibrary();
      if (options.closeDrawer !== false) closeDrawer();
    } finally { state.opening = false; }
  }

  function updateModeButtons() {
    $$('.mode-switch [data-mode]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === state.mode)));
  }
  async function switchMode(mode) {
    if (!state.current || state.mode === mode) return;
    await openBoard(state.current.id, { mode, force: true, closeDrawer: false });
  }

  function renderSaveStatus(kind, text) {
    const btn = $('#data-button');
    const label = $('#save-text');
    if (kind) { btn.dataset.kind = kind; label.textContent = text; return; }
    if (!SF.Store.db) { btn.dataset.kind = 'busy'; label.textContent = 'Starting…'; return; }
    if (SF.Store.saving || SF.Store.dirty) { btn.dataset.kind = 'busy'; label.textContent = 'Saving…'; return; }
    if (SF.Store.lastError) { btn.dataset.kind = 'warn'; label.textContent = 'Storage issue'; return; }
    if (SF.Store.folder && SF.Store.folderPermission !== 'granted') { btn.dataset.kind = 'warn'; label.textContent = 'Reconnect folder'; return; }
    btn.dataset.kind = 'ok';
    label.textContent = SF.Store.folder && SF.Store.folderPermission === 'granted' ? 'Saved to folder' : 'Saved locally';
  }

  function renderLibrary() {
    if (!SF.Store.db) return;
    const list = SF.Workspaces.list(state.query);
    const root = $('#workspace-list');
    if (!list.length) {
      root.innerHTML = '<div class="empty-state"><b>No matching workspaces</b><p>Try another search or create a new one.</p></div>';
      return;
    }
    root.innerHTML = list.map((b) => `
      <article class="workspace-card ${b.id === state.current?.id ? 'current' : ''}" data-id="${escapeHtml(b.id)}">
        <span class="doc-icon dual-icon" aria-hidden="true"><i>✎</i><i>⌘</i></span>
        <button class="open-doc" type="button" title="Open ${escapeHtml(b.title)}">
          <b>${escapeHtml(b.title)}</b>
          <small>Sketch + Mind &amp; Flow · ${escapeHtml(formatDate(b.updated_at))}</small>
        </button>
        <span class="card-actions">
          <button class="doc-menu duplicate-doc" type="button" title="Duplicate" aria-label="Duplicate ${escapeHtml(b.title)}">⧉</button>
          <button class="doc-menu delete-doc" type="button" title="Delete" aria-label="Delete ${escapeHtml(b.title)}">×</button>
        </span>
      </article>`).join('');
  }

  function openDrawer() {
    $('#drawer-backdrop').hidden = false;
    $('#workspace-drawer').classList.add('open');
    $('#workspace-drawer').setAttribute('aria-hidden', 'false');
    renderLibrary();
    setTimeout(() => $('#workspace-search').focus(), 0);
  }
  function closeDrawer() {
    $('#workspace-drawer').classList.remove('open');
    $('#workspace-drawer').setAttribute('aria-hidden', 'true');
    $('#drawer-backdrop').hidden = true;
  }
  function showNewDialog(mode = state.mode || 'sketch') {
    const dlg = $('#new-dialog');
    $(`input[name="new-mode"][value="${mode}"]`, dlg).checked = true;
    $('#new-title').value = 'Untitled workspace';
    dlg.showModal();
    setTimeout(() => $('#new-title').select(), 0);
  }

  async function renderDataDialog() {
    const stats = SF.Workspaces.stats();
    $('#storage-summary').innerHTML = `
      <div class="summary-card"><small>Workspaces</small><b>${stats.total}</b></div>
      <div class="summary-card"><small>Database size</small><b>${escapeHtml(formatBytes(SF.Store.sizeBytes()))}</b></div>
      <div class="summary-card"><small>Loaded from</small><b>${escapeHtml(SF.Store.source || 'new')}</b></div>
      <div class="summary-card"><small>Working folder</small><b>${escapeHtml(SF.Store.folderName() || 'Not connected')}</b></div>`;
    $('#database-detail').textContent = `${stats.total} dual-canvas workspace${stats.total === 1 ? '' : 's'} containing ${stats.sketch} Sketch canvas${stats.sketch === 1 ? '' : 'es'} and ${stats.mindflow} Mind & Flow canvas${stats.mindflow === 1 ? '' : 'es'}; ${stats.activity} logged action${stats.activity === 1 ? '' : 's'}. Integrity check: ${SF.Store.integrityCheck()}. Schema v${SF.Store.SCHEMA_VERSION}.`;
    $('#reconnect-folder').hidden = !SF.Store.folder || SF.Store.folderPermission === 'granted';
    $('#forget-folder').hidden = !SF.Store.folder;
    $('#undo-import').disabled = !(await SF.Store.hasUndoReplace());
    const backups = await SF.Store.listBackups();
    const root = $('#backup-list');
    if (!SF.Store.folder || SF.Store.folderPermission !== 'granted') {
      root.innerHTML = '<p>Connect a working folder to browse and restore its backups. Manual backups download when no folder is connected.</p>';
    } else if (!backups.length) {
      root.innerHTML = '<p>No backups yet. The first successful folder save each day creates one automatically.</p>';
    } else {
      root.innerHTML = backups.map((b) => `<div class="backup-row" data-name="${escapeHtml(b.name)}"><span><b>${escapeHtml(b.name)}</b><br><small>${escapeHtml(formatDate(b.lastModified))} · ${escapeHtml(formatBytes(b.size))}</small></span><button class="text-button restore-backup" type="button">Restore</button><button class="icon-button delete-backup" type="button" aria-label="Delete backup">×</button></div>`).join('');
    }
  }
  async function openData() {
    await captureCurrent();
    await renderDataDialog();
    $('#data-dialog').showModal();
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== frame.contentWindow) return;
    const msg = event.data || {};
    if (msg.type === 'sketchflow:ready' && state.current && msg.mode === state.mode) {
      clearTimeout(state.frameTimer);
      state.frameReady = true;
      postUiFoundation();
      post({ type: 'sketchflow:load', mode: state.mode, payload: SF.Workspaces.payload(state.current, state.mode) });
      $('#boot-screen').hidden = true;
      $('#boot-screen').dataset.phase = 'ready';
      renderSaveStatus();
    }
    if (msg.type === 'sketchflow:error' || msg.type === 'sketchflow:failed') {
      const entry = recordIframeError(msg);
      if (!state.frameReady) showStartupError(`${entry.mode === 'sketch' ? 'Sketch' : 'Mind & Flow'} mode could not start`, new Error(entry.message), 'The editor reported an initialization error.');
      else toast(`${entry.mode === 'sketch' ? 'Sketch' : 'Mind & Flow'} warning: ${entry.message}`);
    }
    if (msg.type === 'sketchflow:changed' && state.current && msg.mode === state.mode) scheduleCapture();
    if (msg.type === 'sketchflow:export-response') {
      const pending = state.pending.get(msg.requestId);
      if (pending) { clearTimeout(pending.timer); state.pending.delete(msg.requestId); pending.resolve(msg); }
    }
  });

  $('#brand-button').addEventListener('click', openDrawer);
  $('#library-button').addEventListener('click', openDrawer);
  $('#drawer-backdrop').addEventListener('click', closeDrawer);
  $('[data-close-drawer]').addEventListener('click', closeDrawer);
  $('#new-button').addEventListener('click', () => showNewDialog());
  $('#drawer-new').addEventListener('click', () => showNewDialog());
  $$('.mode-switch [data-mode]').forEach((b) => b.addEventListener('click', () => switchMode(b.dataset.mode)));
  titleInput.addEventListener('input', () => {
    if (!state.current) return;
    state.current = SF.Workspaces.rename(state.current.id, titleInput.value);
    document.title = `${state.current.title} — SketchFlow`;
    post({ type: 'sketchflow:set-title', mode: state.mode, title: state.current.title });
    postUiFoundation();
    renderLibrary();
  });
  titleInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') titleInput.blur(); });
  $('#workspace-search').addEventListener('input', (e) => { state.query = e.target.value; renderLibrary(); });
  $('#workspace-list').addEventListener('click', async (e) => {
    const card = e.target.closest('.workspace-card');
    if (!card) return;
    if (e.target.closest('.open-doc')) return openBoard(card.dataset.id);
    if (e.target.closest('.duplicate-doc')) {
      const copy = SF.Workspaces.duplicate(card.dataset.id); renderLibrary(); toast(`Duplicated “${copy.title}” with both canvases`); return;
    }
    if (e.target.closest('.delete-doc')) {
      const board = SF.Workspaces.get(card.dataset.id);
      if (!board || !confirm(`Delete “${board.title}” and both of its canvases? This can be recovered only from a database backup.`)) return;
      const deletingCurrent = board.id === state.current?.id;
      SF.Workspaces.remove(board.id);
      const next = SF.Workspaces.ensureSeed();
      renderLibrary();
      if (deletingCurrent) await openBoard(next);
      toast('Workspace deleted');
    }
  });
  $('#new-dialog').addEventListener('close', async () => {
    if ($('#new-dialog').returnValue !== 'default') return;
    const mode = $('input[name="new-mode"]:checked').value;
    const board = SF.Workspaces.create(mode, $('#new-title').value);
    await openBoard(board);
  });

  $('#theme-button').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('sketchflow.theme', next); } catch (_) {}
    postUiFoundation();
  });
  $('#data-button').addEventListener('click', openData);
  $('#retry-startup').addEventListener('click', () => {
    if (SF.Store.db && state.current) openBoard(state.current, { force: true, closeDrawer: false });
    else window.location.reload();
  });
  $('#startup-without-folder').addEventListener('click', () => {
    try { sessionStorage.setItem('sketchflow.skipFolderOnce', '1'); } catch (_) {}
    window.location.reload();
  });
  $('#switch-mode-recovery').addEventListener('click', async () => {
    if (!SF.Store.db) return window.location.reload();
    clearTimeout(state.frameTimer);
    const target = state.current || SF.Workspaces.ensureSeed();
    await openBoard(target, { mode: $('#switch-mode-recovery').dataset.targetMode || 'mindflow', force: true, closeDrawer: false });
  });
  $('#show-error-details').addEventListener('click', () => {
    const details = $('#boot-error-details');
    details.hidden = !details.hidden;
    $('#show-error-details').textContent = details.hidden ? 'Show error details' : 'Hide error details';
    $('#show-error-details').setAttribute('aria-expanded', String(!details.hidden));
    if (!details.hidden) renderErrorDetails();
  });
  $('#reset-local-cache').addEventListener('click', async () => {
    if (!confirm('Clear SketchFlow’s browser cache and remembered folder connection? Files in the working folder will not be deleted.')) return;
    const button = $('#reset-local-cache');
    button.disabled = true;
    button.textContent = 'Clearing…';
    try {
      await withTimeout(SF.Store.resetLocalCache(), 9000, 'Reset local cache');
      window.location.reload();
    } catch (err) {
      button.disabled = false;
      button.textContent = 'Reset local cache';
      showStartupError('The local cache could not be reset', err);
    }
  });
  $('#close-data').addEventListener('click', () => $('#data-dialog').close());
  $('#close-save-error').addEventListener('click', () => $('#save-error-dialog').close());
  $('#keep-working').addEventListener('click', () => $('#save-error-dialog').close());
  $('#download-unsaved-sketch').addEventListener('click', () => {
    if (!state.unsavedSketch) return;
    const name = `${(state.current?.title || 'sketch').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '') || 'sketch'}.excalidraw`;
    downloadText(name, state.unsavedSketch, 'application/json');
    toast('Downloaded current Sketch');
  });
  $('#save-now').addEventListener('click', async () => { if (!await captureCurrent()) return; await SF.Store.save(); await renderDataDialog(); toast('Database saved'); });
  $('#export-db').addEventListener('click', async () => { if (!await captureCurrent()) return; SF.Store.downloadSqlite(); });
  $('#make-backup').addEventListener('click', async () => { if (!await captureCurrent()) return; const x = await SF.Store.createBackup('manual'); await renderDataDialog(); toast(x.where === 'folder' ? `Backup created: ${x.name}` : 'Backup downloaded'); });
  $('#choose-folder').addEventListener('click', async () => {
    try {
      if (!await captureCurrent()) return;
      const result = await SF.Store.chooseFolder();
      if (result.exists) {
        const load = confirm('This folder already contains sketchflow.sqlite.\n\nOK: load the folder copy.\nCancel: keep this browser copy and overwrite the folder file.');
        if (load) await SF.Store.adoptFolderDatabase(); else await SF.Store.save();
      } else await SF.Store.save();
      await renderDataDialog(); toast('Working folder connected');
    } catch (err) { if (err.name !== 'AbortError') toast(err.message); }
  });
  $('#reconnect-folder').addEventListener('click', async () => { try { await SF.Store.reconnectFolder(); await renderDataDialog(); toast('Folder reconnected'); } catch (err) { toast(err.message); } });
  $('#forget-folder').addEventListener('click', async () => { await SF.Store.forgetFolder(); await renderDataDialog(); toast('Folder disconnected; browser saving remains active'); });
  $('#import-db').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file || !confirm(`Replace the current database with “${file.name}”? A one-level safety copy will be kept.`)) return;
    try { const bytes = await SF.Store.readFileInput(file); await SF.Store.replaceWith(bytes, 'import'); await renderDataDialog(); toast('Database imported'); } catch (err) { toast(`Import failed: ${err.message}`); }
  });
  $('#undo-import').addEventListener('click', async () => { if (await SF.Store.undoLastReplace()) { await renderDataDialog(); toast('Previous database restored'); } });
  $('#backup-list').addEventListener('click', async (e) => {
    const row = e.target.closest('.backup-row'); if (!row) return;
    const name = row.dataset.name;
    if (e.target.closest('.restore-backup') && confirm(`Restore ${name}? A pre-restore backup will be created.`)) { await SF.Store.restoreBackup(name); await renderDataDialog(); toast('Backup restored'); }
    if (e.target.closest('.delete-backup') && confirm(`Delete backup ${name}?`)) { await SF.Store.deleteBackup(name); await renderDataDialog(); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#workspace-drawer').classList.contains('open')) closeDrawer();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); captureCurrent().then((saved) => saved ? SF.Store.save().then(() => toast('Saved')) : null).catch((error) => showSaveError(error)); }
  });

  SF.Store.on(async (event) => {
    renderSaveStatus();
    if (event === 'replaced') {
      const candidate = state.current && SF.Workspaces.get(state.current.id) ? SF.Workspaces.get(state.current.id) : SF.Workspaces.ensureSeed();
      await openBoard(candidate, { closeDrawer: false });
      renderLibrary();
    }
    if ($('#data-dialog').open && ['saved', 'folder', 'backup', 'replaced'].includes(event)) renderDataDialog();
  });

  async function boot() {
    const generation = ++state.bootGeneration;
    let skipFolder = false;
    try { skipFolder = sessionStorage.getItem('sketchflow.skipFolderOnce') === '1'; } catch (_) {}
    showBootProgress('Preparing your visual workspace…', skipFolder ? 'Opening without the working folder' : 'Opening the newest local database copy');
    try {
      await withTimeout(SF.Store.init({ skipFolder }), STARTUP_TIMEOUT, 'Database startup');
      if (generation !== state.bootGeneration) return;
      try { sessionStorage.removeItem('sketchflow.skipFolderOnce'); } catch (_) {}
      const board = SF.Workspaces.ensureSeed();
      document.querySelector('.app').classList.remove('is-booting');
      await openBoard(board);
      renderSaveStatus();
      if (SF.Store.startupWarnings.length) toast(`Started safely; ${SF.Store.startupWarnings.length} startup source${SF.Store.startupWarnings.length === 1 ? ' was' : 's were'} skipped`);
    } catch (err) {
      if (generation !== state.bootGeneration) return;
      showStartupError('SketchFlow could not start', err, 'No data was deleted. Retry, bypass the remembered folder for this launch, or clear only the browser cache.');
    }
  }
  boot();
})();
