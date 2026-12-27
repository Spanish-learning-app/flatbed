// Filters. Every filter = optional light map + sharpening + colour + tone curve (or a black/white threshold).
export const FILTERS = {
  original: { name: 'Original', map: 0, sat: 1, sharp: 0 },
  auto: { name: 'Auto', map: 'paper', sat: 1.28, sharp: .55, bp: 24, wp: 233, g: 1.12 },
  shadow: { name: 'No shadow', map: 'light', sat: 1.04, sharp: .3, bp: 4, wp: 246, g: 1 },
  light: { name: 'Lighten', map: 0, levels: 1, sat: 1.06, sharp: .3, g: .82 },
  vivid: { name: 'Vivid', map: 0, levels: 1, sat: 1.32, sharp: .45, g: 1, S: .35 },
  grey: { name: 'Grey', map: 'paper', mode: 1, sat: 1, sharp: .55, bp: 24, wp: 234, g: 1.1 },
  ink: { name: 'Soft black', map: 'paper', bw: 88, sharp: .5 },
  bw: { name: 'Black & white', map: 'paper', bw: 0, sharp: .6 },
  board: { name: 'Whiteboard', map: 'paper', sat: 1.9, sharp: .7, bp: 44, wp: 226, g: 1.25 },
  invert: { name: 'Invert', map: 0, sat: 1, sharp: 0, inv: 1 }
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function blur(a, w, h, r, ch = 1) { // three box passes ≈ gaussian
  r = Math.max(1, Math.round(r)); let s = a, d = new Float32Array(a.length);
  for (let k = 0; k < 3; k++) {
    for (let y = 0; y < h; y++) for (let c = 0; c < ch; c++) { let t = 0; const o = y * w; for (let x = -r; x <= r; x++) t += s[(o + clamp(x, 0, w - 1)) * ch + c]; for (let x = 0; x < w; x++) { d[(o + x) * ch + c] = t / (2 * r + 1); t += s[(o + Math.min(w - 1, x + r + 1)) * ch + c] - s[(o + Math.max(0, x - r)) * ch + c]; } }
    const e = new Float32Array(a.length);
    for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) { let t = 0; for (let y = -r; y <= r; y++) t += d[(clamp(y, 0, h - 1) * w + x) * ch + c]; for (let y = 0; y < h; y++) { e[(y * w + x) * ch + c] = t / (2 * r + 1); t += d[(Math.min(h - 1, y + r + 1) * w + x) * ch + c] - d[(Math.max(0, y - r) * w + x) * ch + c]; } }
    s = e;
  }
  return s;
}
function spread(a, w, h, r, up) { // max (or min) over a (2r+1)² window
  const f = up ? Math.max : Math.min, t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = a[y * w + x]; for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) v = f(v, a[y * w + k]); t[y * w + x] = v; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = t[y * w + x]; for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) v = f(v, t[k * w + x]); o[y * w + x] = v; }
  return o;
}
// Look at a small straightened copy and learn: paper colour and light everywhere, ink level, overall range.
export function analyse(px, W, H) {
  const cs = Math.max(4, Math.max(W, H) / 96), w = Math.max(2, Math.round(W / cs)), h = Math.max(2, Math.round(H / cs)), n = w * h;
  const hi = new Float32Array(n * 3), lo = new Float32Array(n), Lh = new Float32Array(n), hist = new Uint32Array(256), buf = [];
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const x0 = Math.floor(cx * W / w), x1 = Math.max(x0 + 1, Math.floor((cx + 1) * W / w)), y0 = Math.floor(cy * H / h), y1 = Math.max(y0 + 1, Math.floor((cy + 1) * H / h)); buf.length = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4, L = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8; hist[L]++; buf.push(L * 1048576 + (y - y0) * 1024 + x - x0); }
    buf.sort((a, b) => a - b); const a = Math.floor(buf.length * .72), b = Math.max(a + 1, Math.ceil(buf.length * .97)); let r = 0, g = 0, bl = 0, k = 0;
    for (let j = a; j < b; j++) { const v = buf[j] % 1048576, i = ((y0 + (v >> 10)) * W + x0 + (v & 1023)) * 4; r += px[i]; g += px[i + 1]; bl += px[i + 2]; k++; }
    const c = cy * w + cx; hi[c * 3] = r / k; hi[c * 3 + 1] = g / k; hi[c * 3 + 2] = bl / k; Lh[c] = (r * .3 + g * .586 + bl * .114) / k; lo[c] = Math.floor(buf[Math.floor(buf.length * .06)] / 1048576);
  }
  // paper colour: middle hue of the brighter cells
  const S = [...Lh].sort((a, b) => a - b), top = S[Math.floor(n * .6)], R = [], B = []; for (let c = 0; c < n; c++) if (Lh[c] >= top && Lh[c] > 8) { R.push(hi[c * 3] / Lh[c]); B.push(hi[c * 3 + 2] / Lh[c]); }
  R.sort((a, b) => a - b); B.sort((a, b) => a - b); const pr = R[R.length >> 1] || 1, pb = B[B.length >> 1] || 1;
  // Which cells are bare paper? Start at the brightest paper and walk outwards while the light changes gently.
  // Soft shadows are walked into (and later removed); photos, stamps and filled boxes have hard edges and are left alone.
  const near = blur(spread(Lh, w, h, Math.round(Math.max(w, h) / 9), true), w, h, Math.max(w, h) / 14), like = new Uint8Array(n), got = new Uint8Array(n), A = new Float32Array(n * 4);
  for (let c = 0; c < n; c++) { const L = Math.max(6, Lh[c]); like[c] = Math.hypot(hi[c * 3] / L - pr, hi[c * 3 + 2] / L - pb) < .13 + 4 / L ? 1 : 0; }
  const walk = q => { for (let i = 0; i < q.length; i++) { const c = q[i], x = c % w, y = (c / w) | 0, go = m => { if (!got[m] && like[m] && Math.abs(Math.log(Math.max(6, Lh[m]) / Math.max(6, Lh[c]))) < .1) { got[m] = 1; q.push(m); } }; if (x) go(c - 1); if (x < w - 1) go(c + 1); if (y) go(c - w); if (y < h - 1) go(c + w); } return q; };
  const seeds = []; for (let c = 0; c < n; c++) if (like[c] && Lh[c] > near[c] * .9) { got[c] = 1; seeds.push(c); } walk(seeds);
  // a hard-edged area of paper colour that comes in from the edge of the sheet is a cast shadow, not a picture
  for (let c = 0; c < n; c++) { const x = c % w, y = (c / w) | 0; if ((x && y && x < w - 1 && y < h - 1) || got[c] || !like[c] || Lh[c] < near[c] * .25) continue; got[c] = 1; const q = walk([c]); if (q.length < n * .02) for (const m of q) got[m] = 0, like[m] = 0; }
  for (let c = 0; c < n; c++) { const v = got[c] ? 1 : 1e-4; for (let k = 0; k < 3; k++) A[c * 4 + k] = hi[c * 3 + k] * v; A[c * 4 + 3] = v; }
  const f = blur(A, w, h, 1.6, 4), m = blur(A, w, h, Math.max(w, h) / 16, 4), g = blur(A, w, h, Math.max(w, h) / 5, 4), bg = new Float32Array(n * 3);
  for (let c = 0; c < n; c++) { const i = c * 4, a = clamp(f[i + 3] * 2.2, 0, 1), b = clamp(m[i + 3] * 4, 0, 1); for (let k = 0; k < 3; k++) { const G = g[i + k] / g[i + 3], M = m[i + k] / m[i + 3] * b + G * (1 - b); bg[c * 3 + k] = Math.max(10, f[i + k] / f[i + 3] * a + M * (1 - a)); } }
  // overall range for the photo filters
  const tot = W * H, pc = q => { let t = 0; for (let i = 0; i < 256; i++) { t += hist[i]; if (t >= tot * q) return i; } return 255; };
  const lum = new Float32Array(n); for (let c = 0; c < n; c++) lum[c] = bg[c * 3] * .3 + bg[c * 3 + 1] * .586 + bg[c * 3 + 2] * .114;
  const cast = Math.hypot(pr - 1, pb - 1); // a slight tint is the lamp or the camera and is mostly removed; clearly coloured paper keeps its colour
  return { w, h, bg, lum, lo, black: pc(.004), white: pc(.992), neutral: cast < .16 ? .8 : cast < .34 ? .8 - (cast - .16) * 3 : .26, ref: clamp([...lum].sort((a, b) => a - b)[Math.floor(n * .9)] * 1.06, 150, 236) * .4 + 240 * .6 };
}
// gains (rgb) + threshold per cell, for img.wasm
export function buildMap(an, kind, strength) {
  const { w, h, bg, lum, lo, ref, neutral } = an, n = w * h, M = new Float32Array(n * 4), T = 240;
  for (let c = 0; c < n; c++) for (let k = 0; k < 3; k++) { const g = kind === 'light' ? ref / lum[c] * Math.pow(lum[c] / bg[c * 3 + k], neutral) : T / bg[c * 3 + k]; M[c * 4 + k] = Math.pow(clamp(g, .7, 4.5), strength); }
  const ink = new Float32Array(n); for (let c = 0; c < n; c++) ink[c] = clamp(lo[c] * T / lum[c], 0, T); const near = blur(spread(ink, w, h, 1, false), w, h, 1);
  for (let c = 0; c < n; c++) { const k = T - near[c]; M[c * 4 + 3] = T - (k < 26 ? 62 : clamp(k * .46, 40, 104)); }
  return M;
}
export function curveFor(F, e, an) {
  const lut = new Uint8Array(256); let bp = F.bp || 0, wp = F.wp || 255; if (F.levels) { bp = Math.min(60, an.black * .8); wp = Math.max(170, an.white); }
  const g = (F.g || 1) * Math.pow(2, -e.b / 62), k = e.c / 100;
  for (let i = 0; i < 256; i++) {
    let v = clamp((i - bp) / (wp - bp), 0, 1); v = Math.pow(v, g);
    if (F.S) v = v + F.S * (v * v * (3 - 2 * v) - v);
    if (k > 0) { const m = .55, s = v < m ? m * Math.pow(v / m, 1 + 2.2 * k) : 1 - (1 - m) * Math.pow((1 - v) / (1 - m), 1 + 2.2 * k); v = s; } else if (k < 0) v = .6 + (v - .6) * (1 + k * .7);
    lut[i] = Math.round(clamp(F.inv ? 1 - v : v, 0, 1) * 255);
  }
  return lut;
}
