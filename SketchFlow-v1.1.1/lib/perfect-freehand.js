/*
 * Offline-compatible perfect-freehand API for SketchFlow.
 * Exposes window.perfectFreehand.getStroke(points, options).
 * The implementation creates a smoothed pressure-sensitive outline and keeps
 * Sketchboard drawing available when package CDNs are blocked.
 * MIT-compatible local vendor shim; see THIRD_PARTY_NOTICES.md.
 */
(function (global) {
  'use strict';
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

  function getStroke(input, options) {
    options = options || {};
    if (!Array.isArray(input) || !input.length) return [];
    const size = Math.max(0.1, Number(options.size) || 16);
    const thinning = clamp(options.thinning == null ? 0.5 : Number(options.thinning), -1, 1);
    const smoothing = clamp(options.smoothing == null ? 0.5 : Number(options.smoothing), 0, 1);
    const streamline = clamp(options.streamline == null ? 0.5 : Number(options.streamline), 0, 1);
    const simulate = options.simulatePressure !== false;
    const easing = typeof options.easing === 'function' ? options.easing : (t) => t;
    const raw = input.map((p) => [Number(p[0]) || 0, Number(p[1]) || 0, p.length > 2 ? clamp(Number(p[2]) || 0, 0, 1) : 0.5]);
    if (raw.length === 1) {
      const r = size / 2, out = [];
      for (let i = 0; i < 16; i++) { const a = Math.PI * 2 * i / 16; out.push([raw[0][0] + Math.cos(a) * r, raw[0][1] + Math.sin(a) * r]); }
      return out;
    }

    // Streamline noisy input and discard points too close to affect the outline.
    const pts = [raw[0].slice()];
    const follow = mix(0.15, 0.65, 1 - streamline);
    for (let i = 1; i < raw.length; i++) {
      const prev = pts[pts.length - 1], p = raw[i];
      const next = [mix(prev[0], p[0], follow), mix(prev[1], p[1], follow), p[2]];
      if (dist(prev, next) > 0.35 || i === raw.length - 1) pts.push(next);
    }
    if (pts.length < 2) return getStroke([pts[0]], options);

    let running = 0;
    const lengths = [0];
    for (let i = 1; i < pts.length; i++) { running += dist(pts[i - 1], pts[i]); lengths.push(running); }
    const total = Math.max(running, 1);
    const left = [], right = [];
    let simulatedPressure = 0.5;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], before = pts[Math.max(0, i - 1)], after = pts[Math.min(pts.length - 1, i + 1)];
      let dx = after[0] - before[0], dy = after[1] - before[1];
      const mag = Math.hypot(dx, dy) || 1; dx /= mag; dy /= mag;
      if (simulate) {
        const speed = i ? dist(pts[i - 1], p) / Math.max(size, 1) : 0;
        const target = clamp(1 - speed, 0.15, 1);
        simulatedPressure = mix(simulatedPressure, target, 0.25 + smoothing * 0.45);
      } else simulatedPressure = p[2];
      const pressure = clamp(easing(clamp(simulatedPressure, 0, 1)), 0, 1);
      let radius = size / 2 * (1 - thinning + thinning * pressure);
      const progress = lengths[i] / total;
      const taper = Math.min(1, progress * 8, (1 - progress) * (options.last === false ? 50 : 8) + 0.08);
      radius = Math.max(size * 0.075, radius * taper);
      const nx = -dy, ny = dx;
      left.push([p[0] + nx * radius, p[1] + ny * radius]);
      right.push([p[0] - nx * radius, p[1] - ny * radius]);
    }
    return left.concat(right.reverse());
  }

  global.perfectFreehand = { getStroke };
})(window);
