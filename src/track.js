// Frame-to-frame motion of the camera picture, as an affine map in 0..1 coordinates [a,b,c,d,e,f]: x' = ax+by+c, y' = dx+ey+f
export const ID = [1, 0, 0, 0, 1, 0];
export const mul = (A, B) => [A[0] * B[0] + A[1] * B[3], A[0] * B[1] + A[1] * B[4], A[0] * B[2] + A[1] * B[5] + A[2], A[3] * B[0] + A[4] * B[3], A[3] * B[1] + A[4] * B[4], A[3] * B[2] + A[4] * B[5] + A[5]];
export const inv = A => { const d = 1 / (A[0] * A[4] - A[1] * A[3]), a = A[4] * d, b = -A[1] * d, c = -A[3] * d, e = A[0] * d; return [a, b, -(a * A[2] + b * A[5]), c, e, -(c * A[2] + e * A[5])]; };
export const apply = (A, p) => [A[0] * p[0] + A[1] * p[1] + A[2], A[3] * p[0] + A[4] * p[1] + A[5]];

// Least squares that ignores points moving differently from the rest (hands, reflections)
function fit(P, Q, n, W) {
  let A = null; const w = new Float64Array(n).fill(1);
  const dx = [], dy = []; for (let i = 0; i < n; i++) { dx.push(Q[i * 2] - P[i * 2]); dy.push(Q[i * 2 + 1] - P[i * 2 + 1]); } const md = a => a.slice().sort((x, y) => x - y)[a.length >> 1], ux = md(dx), uy = md(dy);
  for (let i = 0; i < n; i++) w[i] = 1 / (1 + (Math.hypot(dx[i] - ux, dy[i] - uy) / (W * .012)) ** 2);
  for (let it = 0; it < 5; it++) {
    let s = 0, sx = 0, sy = 0; for (let i = 0; i < n; i++) { s += w[i]; sx += w[i] * P[i * 2]; sy += w[i] * P[i * 2 + 1]; } const cx = sx / s, cy = sy / s;
    let xx = 1e-3, xy = 0, yy = 1e-3, ax = 0, ay = 0, bx = 0, by = 0, mx = 0, my = 0;
    for (let i = 0; i < n; i++) { mx += w[i] * (Q[i * 2] - P[i * 2]); my += w[i] * (Q[i * 2 + 1] - P[i * 2 + 1]); } mx /= s; my /= s;
    for (let i = 0; i < n; i++) { const x = P[i * 2] - cx, y = P[i * 2 + 1] - cy, u = Q[i * 2] - P[i * 2] - mx, v = Q[i * 2 + 1] - P[i * 2 + 1] - my, k = w[i]; xx += k * x * x; xy += k * x * y; yy += k * y * y; ax += k * x * u; ay += k * y * u; bx += k * x * v; by += k * y * v; }
    const D = 1 / (xx * yy - xy * xy), a = (ax * yy - ay * xy) * D, b = (ay * xx - ax * xy) * D, c = (bx * yy - by * xy) * D, d = (by * xx - bx * xy) * D; A = [1 + a, b, mx + cx - (1 + a) * cx - b * cy, c, 1 + d, my + cy - c * cx - (1 + d) * cy];
    const sg = Math.max(.12, .9 / (1 + it)); for (let i = 0; i < n; i++) { const e = Math.hypot(A[0] * P[i * 2] + A[1] * P[i * 2 + 1] + A[2] - Q[i * 2], A[3] * P[i * 2] + A[4] * P[i * 2 + 1] + A[5] - Q[i * 2 + 1]); w[i] = e > sg * 4 ? 0 : (1 - (e / (sg * 4)) ** 2) ** 2; }
  }
  let good = 0; for (let i = 0; i < n; i++) if (w[i] > .4) good++; return { A, good };
}
export async function makeTracker(bytes) {
  const E = (await WebAssembly.instantiate(bytes, {})).instance.exports; let W = 0, H = 0, B, last = null, G = ID.slice(), pts, out, gu, src, seen = 0; const MAX = 140;
  const build = (w, h) => { W = w; H = h; E.reset(); src = E.alloc(w * h * 4); B = [0, 1].map(() => [E.alloc(w * h), E.alloc(w * h), E.alloc(w * h)]); pts = E.alloc(MAX * 12); out = E.alloc(MAX * 12); gu = E.alloc(24); last = null; };
  return function push(rgba, w, h) { // returns the motion since the previous frame, or null when it cannot tell
    if (w !== W || h !== H) build(w, h); const cur = B[seen++ & 1]; new Uint8Array(E.memory.buffer).set(rgba, src); E.gray(src, cur[0], w * h); E.half(cur[0], w, h, cur[1]); E.half(cur[1], w >> 1, h >> 1, cur[2]);
    if (!last) { last = cur; return null; } const prev = last; last = cur;
    const cell = Math.round(Math.sqrt(w * h / 110)); let n = E.corners(prev[0], w, h, cell, 900, pts, MAX); if (n < 8) { G = ID.slice(); return null; }
    let F = new Float32Array(E.memory.buffer); const p = pts >> 2, o = out >> 2, P = new Float64Array(n * 2), Q = new Float64Array(n * 2); for (let i = 0; i < n; i++) { P[i * 2] = F[p + i * 3]; P[i * 2 + 1] = F[p + i * 3 + 1]; } for (let i = 0; i < n * 2; i++) F[p + i] = P[i];
    F.set(G, gu >> 2); E.flow(prev[0], prev[1], prev[2], cur[0], cur[1], cur[2], w, h, pts, out, n, gu); let k = 0;
    for (let i = 0; i < n; i++) { const e = F[o + i * 3 + 2]; if (e < 0 || e > 14) continue; P[k * 2] = P[i * 2]; P[k * 2 + 1] = P[i * 2 + 1]; Q[k * 2] = F[o + i * 3]; Q[k * 2 + 1] = F[o + i * 3 + 1]; k++; }
    if (k < 8) { G = ID.slice(); return null; } const { A, good } = fit(P, Q, k, w); if (good < Math.max(7, k * .3) || Math.abs(A[0] * A[4] - A[1] * A[3] - 1) > .35) { G = ID.slice(); return null; }
    G = A; const cxy = [.5, .5]; // pixel centres to 0..1
    const a = A[0], b = A[1], c = A[3], d = A[4]; return [a, b * h / w, (A[2] + cxy[0] - a * .5 - b * .5) / w, c * w / h, d, (A[5] + .5 - c * .5 - d * .5) / h, good / n]; // last: share of the picture's details that could be followed
  };
}
