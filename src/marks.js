// Drawing of pen strokes, signatures, text, covers and stamps. Positions are 0..1 of the unrotated page,
// sizes are relative to the page's shorter side, so marks stay sharp at any export size.
export const FONT = 'Barlow, Roboto, "Helvetica Neue", Arial, sans-serif';
export function textBox(ctx, m, w, h) {
  const U = Math.min(w, h), fs = m.s * U, lines = String(m.text).split('\n'); ctx.font = `500 ${fs}px ${FONT}`;
  return { fs, lines, w: Math.max(fs * .4, ...lines.map(l => ctx.measureText(l).width)), h: lines.length * fs * 1.22 };
}
export function boxOf(ctx, m, w, h) { // in pixels
  const U = Math.min(w, h);
  if (m.t === 'text') { const b = textBox(ctx, m, w, h); return [m.x * w, m.y * h, b.w, b.h]; }
  if (m.t === 'sign') return [m.x * w, m.y * h, m.w * U, m.w * U / m.ar];
  if (m.t === 'box') return [m.x * w, m.y * h, m.w * w, m.h * h];
  if (m.t === 'ink') { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of m.pts) { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); } const k = m.w * U / 2; return [a * w - k, b * h - k, (c - a) * w + 2 * k, (d - b) * h + 2 * k]; }
  return [0, 0, w, h];
}
function path(ctx, P, X, Y) {
  ctx.beginPath(); ctx.moveTo(X(P[0]), Y(P[0]));
  if (P.length === 1) ctx.lineTo(X(P[0]) + .01, Y(P[0]));
  for (let i = 1; i < P.length - 1; i++) ctx.quadraticCurveTo(X(P[i]), Y(P[i]), (X(P[i]) + X(P[i + 1])) / 2, (Y(P[i]) + Y(P[i + 1])) / 2);
  if (P.length > 1) ctx.lineTo(X(P[P.length - 1]), Y(P[P.length - 1])); ctx.stroke();
}
export function drawMarks(ctx, w, h, marks) {
  const U = Math.min(w, h);
  for (const m of marks || []) {
    ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
    if (m.t === 'ink') { ctx.strokeStyle = m.c; ctx.lineWidth = m.w * U; if (m.hl) { ctx.globalCompositeOperation = 'multiply'; ctx.lineCap = 'butt'; } path(ctx, m.pts, p => p[0] * w, p => p[1] * h); }
    else if (m.t === 'text') { const b = textBox(ctx, m, w, h); ctx.fillStyle = m.c; ctx.textBaseline = 'alphabetic'; b.lines.forEach((l, i) => ctx.fillText(l, m.x * w, m.y * h + b.fs * (.95 + i * 1.22))); }
    else if (m.t === 'sign') { const sw = m.w * U, sh = sw / m.ar; ctx.strokeStyle = m.c; ctx.lineWidth = Math.max(1, m.lw * sw); for (const s of m.strokes) path(ctx, s, p => m.x * w + p[0] * sw, p => m.y * h + p[1] * sh); }
    else if (m.t === 'box') { ctx.fillStyle = m.c; ctx.fillRect(m.x * w, m.y * h, m.w * w, m.h * h); }
    else if (m.t === 'stamp') {
      const fs = m.s * U, a = -Math.atan2(h, w); ctx.globalAlpha = m.o; ctx.fillStyle = m.c; ctx.font = `600 ${fs}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(m.text).width + fs * 2.2, D = Math.hypot(w, h), gap = fs * 4.4; ctx.translate(w / 2, h / 2); ctx.rotate(a);
      for (let r = 0, y = 0; y < D / 2 + gap; r++, y = r * gap) for (const s of r ? [-1, 1] : [1]) for (let k = -Math.ceil(D / tw / 2) - 1; k <= Math.ceil(D / tw / 2) + 1; k++) ctx.fillText(m.text, (k + (r % 2) * .5) * tw, s * y);
    }
    ctx.restore();
  }
}
// Marks remember how the page was turned when they were made (m.r), so they turn along with it
export const turnOf = (rot, m) => (((rot - (m.r || 0)) / 90) % 4 + 4) % 4;
export function turnTo(ctx, dw, dh, t) { if (t === 1) ctx.transform(0, 1, -1, 0, dw, 0); else if (t === 2) ctx.transform(-1, 0, 0, -1, dw, dh); else if (t === 3) ctx.transform(0, -1, 1, 0, 0, dh); return t % 2 ? [dh, dw] : [dw, dh]; }
export const toMark = (u, v, t) => t === 1 ? [v, 1 - u] : t === 2 ? [1 - u, 1 - v] : t === 3 ? [1 - v, u] : [u, v];
export function drawMarksRotated(ctx, dw, dh, rot, marks) { for (const m of marks || []) { ctx.save(); const [w, h] = turnTo(ctx, dw, dh, turnOf(rot, m)); drawMarks(ctx, w, h, [m]); ctx.restore(); } }
