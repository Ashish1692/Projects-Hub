/* Shared host contract for both native SketchFlow editors. */
(function () {
  'use strict';
  const mode = document.documentElement.dataset.sfMode || document.body?.dataset.sfMode || 'editor';
  function apply(detail) {
    const theme = detail?.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.shellTheme = theme;
    if (document.body) {
      document.body.dataset.sfEditor = mode;
      document.body.dataset.sfEmbedded = String(window.parent !== window);
      if (mode === 'sketch') document.body.classList.toggle('dark', theme === 'dark');
    }
  }
  function ready() {
    apply({ theme: document.documentElement.dataset.shellTheme || 'light' });
    if (window.parent !== window) window.parent.postMessage({ type: 'sketchflow:foundation-ready', mode }, '*');
  }
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent) return;
    const msg = event.data || {};
    if (msg.type === 'sketchflow:ui' && (!msg.mode || msg.mode === mode)) apply(msg);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
})();
