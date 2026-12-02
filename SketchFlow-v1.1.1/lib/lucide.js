/*
 * Small offline Lucide-compatible renderer containing the icons used by SketchFlow.
 * Exposes window.lucide.createIcons(). Original icon design: Lucide, ISC license.
 */
(function (global) {
  'use strict';
  const P = {
    menu:'M4 6h16M4 12h16M4 18h16', x:'M18 6 6 18M6 6l12 12', plus:'M12 5v14M5 12h14', minus:'M5 12h14',
    square:'M4 4h16v16H4z', circle:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', diamond:'M12 3l9 9-9 9-9-9z',
    hand:'M7 11V7a2 2 0 0 1 4 0v3-4M11 10V5a2 2 0 0 1 4 0v5M15 10V7a2 2 0 0 1 4 0v8c0 4-3 7-7 7h-1c-3 0-5-2-7-5l-2-3a2 2 0 0 1 3-2l2 2',
    'mouse-pointer-2':'M4 3l7 17 2-7 7-2z', 'move-right':'M5 12h14M15 8l4 4-4 4', pencil:'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
    eraser:'M7 20h10M5 15l8-10 6 6-7 9H8z', type:'M5 5h14M12 5v14M8 19h8', image:'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01',
    'image-plus':'M4 5h10v14H4zM4 16l4-4 4 4M17 8h5M19.5 5.5v5', frame:'M5 3v4H3M19 3v4h2M5 21v-4H3M19 21v-4h2M8 6h8v12H8z',
    shapes:'M5 4h6v6H5zM17 4l4 7h-8zM17 15a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
    'folder-open':'M3 7h7l2 2h9l-2 10H5zM3 7v12', download:'M12 3v12M8 11l4 4 4-4M4 20h16', upload:'M12 21V9M8 13l4-4 4 4M4 4h16',
    trash:'M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6', 'trash-2':'M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6',
    library:'M4 4h3v16H4zM10 4h3v16h-3zM16 5l3-1 3 15-3 1z', 'grid-3x3':'M4 4h16v16H4zM4 10h16M4 16h16M10 4v16M16 4v16',
    magnet:'M6 4v8a6 6 0 0 0 12 0V4M6 8h4M14 8h4', moon:'M20 15a8 8 0 0 1-11-11 8 8 0 1 0 11 11',
    heart:'M20 5c-2-2-5-1-8 2-3-3-6-4-8-2-3 3-1 8 8 15 9-7 11-12 8-15z', 'help-circle':'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M9.5 9a2.5 2.5 0 1 1 3 2.5c-.5.3-.5.8-.5 1.5M12 17h.01',
    'rotate-ccw':'M3 12a9 9 0 1 0 3-7M3 4v6h6', 'undo-2':'M9 7l-5 5 5 5M4 12h9a6 6 0 0 1 6 6', 'redo-2':'M15 7l5 5-5 5M20 12h-9a6 6 0 0 0-6 6',
    'file-image':'M6 2h8l4 4v16H6zM14 2v5h5M8 18l3-3 2 2 2-2 3 3', 'file-code-2':'M6 2h8l4 4v16H6zM14 2v5h5M11 12l-2 2 2 2M15 12l2 2-2 2',
    'clipboard-copy':'M9 5h6v3H9zM7 6H5v15h10v-2M13 10h6v9h-6z', copy:'M9 9h11v11H9zM4 15V4h11',
    group:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', ungroup:'M4 8V4h4M16 4h4v4M4 16v4h4M20 16v4h-4M9 9h6v6H9z',
    lock:'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3', 'lock-open':'M6 10h12v11H6zM9 10V7a4 4 0 0 1 7-2',
    'arrow-up':'M12 19V5M7 10l5-5 5 5', 'arrow-down':'M12 5v14M7 14l5 5 5-5', 'arrow-up-to-line':'M12 19V7M7 12l5-5 5 5M5 3h14', 'arrow-down-to-line':'M12 5v12M7 12l5 5 5-5M5 21h14',
    timer:'M9 2h6M12 6v6l3 2M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16', 'book-plus':'M4 5a3 3 0 0 1 3-3h12v17H7a3 3 0 0 0-3 3zM15 7v6M12 10h6',
    'wand-sparkles':'M5 20L16 9l3 3L8 23zM15 3v3M13.5 4.5h3M20 5v4M18 7h4'
  };
  const aliases = { 'lock-open':'lock-open' };
  function createIcons(options) {
    const attrs = (options && options.attrs) || {};
    document.querySelectorAll('[data-lucide]').forEach((el) => {
      if (el.tagName && el.tagName.toLowerCase() === 'svg') return;
      const name = aliases[el.dataset.lucide] || el.dataset.lucide;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', attrs['stroke-width'] || '2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('data-lucide', name);
      if (el.className) svg.setAttribute('class', typeof el.className === 'string' ? el.className : el.className.baseVal || '');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', P[name] || P.circle); svg.appendChild(path); el.replaceWith(svg);
    });
  }
  global.lucide = { createIcons, icons: P };
})(window);
