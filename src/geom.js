// Shapes, paper sizes and perspective maths. Shared by the page and the worker.

// millimetres, portrait
export const PAPERS = {
  auto: { name: 'Fit to page', note: 'Sheet takes the shape of each scan' },
  a4: { name: 'A4', w: 210, h: 297 }, a3: { name: 'A3', w: 297, h: 420 }, a5: { name: 'A5', w: 148, h: 210 }, a6: { name: 'A6', w: 105, h: 148 },
  b5: { name: 'B5', w: 176, h: 250 }, letter: { name: 'US Letter', w: 215.9, h: 279.4 }, legal: { name: 'US Legal', w: 215.9, h: 355.6 }, tabloid: { name: 'Tabloid', w: 279.4, h: 431.8 },
  photo: { name: 'Photo 10 × 15', w: 100, h: 150 }, id: { name: 'ID card', w: 53.98, h: 85.6 }, passport: { name: 'Passport page', w: 88, h: 125 }, card: { name: 'Business card', w: 55, h: 85 },
  custom: { name: 'Custom size' }
};
// proportions the crop can be forced to (long side ÷ short side)
export const SHAPES = {
  auto: { name: 'Auto' }, iso: { name: 'A4 / A5 / A3', r: Math.SQRT2 }, letter: { name: 'US Letter', r: 279.4 / 215.9 }, legal: { name: 'US Legal', r: 355.6 / 215.9 },
  id: { name: 'ID card', r: 85.6 / 53.98 }, passport: { name: 'Passport page', r: 125 / 88 }, card: { name: 'Business card', r: 85 / 55 }, photo: { name: 'Photo 3:2', r: 1.5 }, square: { name: 'Square', r: 1 }, free: { name: 'As measured' }
};
export const FULL = [[0, 0], [1, 0], [1, 1], [0, 1]];
export const newEdit = o => ({ quad: null, shape: 'auto', rot: 0, filter: 'original', b: 0, c: 0, s: 0, k: 0, sh: null, marks: [], ...o });

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const sameQuad = (a, b, e = .004) => (a || FULL).every((p, i) => Math.abs(p[0] - (b || FULL)[i][0]) < e && Math.abs(p[1] - (b || FULL)[i][1]) < e);

// True width ÷ height of a flat rectangle seen in perspective (Zhang & He's whiteboard method).
export function trueRatio(q, W, H) {
  const [tl, tr, br, bl] = q.map(p => [p[0] * W - W / 2, p[1] * H - H / 2, 1]);
  const plain = Math.max(dist(tl, tr), dist(bl, br)) / Math.max(dist(tl, bl), dist(tr, br));
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const k2 = dot(cr(tl, br), bl) / dot(cr(tr, br), bl), k3 = dot(cr(tl, br), tr) / dot(cr(bl, br), tr);
  if (!isFinite(k2) || !isFinite(k3)) return plain;
  const n2 = [0, 1, 2].map(i => k2 * tr[i] - tl[i]), n3 = [0, 1, 2].map(i => k3 * bl[i] - tl[i]), D = Math.hypot(W, H);
  let f = .62 * D; // a phone's main camera
  if (Math.abs(n2[2]) > .06 && Math.abs(n3[2]) > .06) { const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]); if (f2 > 0) { const g = Math.sqrt(f2); if (g > .45 * D && g < 1.6 * D) f = g; } }
  const len = n => Math.sqrt((n[0] * n[0] + n[1] * n[1]) / (f * f) + n[2] * n[2]), r = len(n2) / len(n3);
  return isFinite(r) && r > plain * .6 && r < plain * 1.7 ? r : plain;
}
// Size in pixels of the straightened page. Never fewer pixels than the photo has along either side.
export function outSize(W, H, edit, max) {
  const q = edit.quad; let w, h;
  if (!q) { w = W; h = H; }
  else {
    const P = q.map(p => [p[0] * W, p[1] * H]);
    w = Math.max(dist(P[0], P[1]), dist(P[3], P[2])); h = Math.max(dist(P[0], P[3]), dist(P[1], P[2]));
    let r = trueRatio(q, W, H); const S = SHAPES[edit.shape] || SHAPES.auto;
    if (S.r) r = r >= 1 ? S.r : 1 / S.r;
    else if (edit.shape !== 'free') { const long = Math.max(r, 1 / r); for (const k of ['iso', 'letter', 'id']) if (Math.abs(long / SHAPES[k].r - 1) < .03) { r = r >= 1 ? SHAPES[k].r : 1 / SHAPES[k].r; break; } }
    if (w / h > r) h = w / r; else w = h * r;
    const over = w * h / (W * H * 1.6); if (over > 1) { w /= Math.sqrt(over); h /= Math.sqrt(over); }
  }
  w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
  if (edit.rot % 180) [w, h] = [h, w];
  if (max && Math.max(w, h) > max) { const s = max / Math.max(w, h); w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s)); }
  return [w, h];
}
// 3×3 matrix from output pixels to source pixels (source W×H)
export function outMatrix(W, H, edit, dw, dh) {
  let q = (edit.quad || FULL).map(p => [p[0] * W, p[1] * H]); const t = ((edit.rot / 90) % 4 + 4) % 4;
  q = [0, 1, 2, 3].map(i => q[(i + 4 - t) % 4]);
  const [a, b, c, d] = q, sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1]; let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const x1 = b[0] - c[0], y1 = b[1] - c[1], x2 = d[0] - c[0], y2 = d[1] - c[1], D = x1 * y2 - x2 * y1; g = (sx * y2 - x2 * sy) / D; h = (x1 * sy - sx * y1) / D;
  }
  return [(b[0] - a[0] + g * b[0]) / dw, (d[0] - a[0] + h * d[0]) / dh, a[0], (b[1] - a[1] + g * b[1]) / dw, (d[1] - a[1] + h * d[1]) / dh, a[1], g / dw, h / dh, 1];
}
export const isPlain = e => !e.quad && e.filter === 'original' && !e.b && !e.c && !e.s && !e.k && !e.sh && !(e.marks && e.marks.length);
export const editKey = e => JSON.stringify([e.quad, e.shape, e.rot, e.filter, e.b, e.c, e.s, e.k, e.sh, e.marks]);

// Physical size in mm of a scan when the sheet is "Fit to page"
export function autoSheet(w, h, phys) {
  if (phys) return w >= h === phys.w >= phys.h ? [phys.w, phys.h] : [phys.h, phys.w];
  const L = w > h, long = Math.max(w, h), short = Math.min(w, h), r = long / short; let a, b; // a = long side, b = short side
  if (Math.abs(r / Math.SQRT2 - 1) < .006) { a = 297; b = 210; } else if (Math.abs(r / SHAPES.letter.r - 1) < .006) { a = 279.4; b = 215.9; }
  else if (r > Math.SQRT2) { a = 297; b = 297 / r; } else { b = 210; a = 210 * r; }
  return L ? [a, b] : [b, a];
}
