// Page detection: neural corner finder, then each side is snapped to the real paper edge
// on a larger copy of the picture. All coordinates returned are 0..1 of the source picture.

const sig = v => 1 / (1 + Math.exp(-v)), G = 64;

export function polyArea(q) {
  let a = 0;
  for (let i = 0; i < q.length; i++) { const p = q[i], n = q[(i + 1) % q.length]; a += p[0] * n[1] - n[0] * p[1]; }
  return a / 2;
}
export function isConvex(q) {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-9) return false;
    if (s && Math.sign(z) !== s) return false;
    s = Math.sign(z);
  }
  return true;
}
const inside = (q, x, y) => {
  let c = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const a = q[i], b = q[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};
// Everything below works on the 64×64 page mask the network returns; grid units.
function quadIou(q, m) {
  let I = 0, U = 0;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const a = inside(q, x, y), b = m[y * G + x] > 0;
    if (a && b) I++; if (a || b) U++;
  }
  return U ? I / U : 0;
}
// Keep the largest blob, fill the rest with "no page"
function mainBlob(l) {
  const seen = new Uint8Array(G * G); let best = [];
  for (let s = 0; s < G * G; s++) if (l[s] > 0 && !seen[s]) {
    const cur = [s]; seen[s] = 1;
    for (let i = 0; i < cur.length; i++) {
      const p = cur[i], x = p % G, y = (p / G) | 0, go = n => { if (l[n] > 0 && !seen[n]) { seen[n] = 1; cur.push(n); } };
      if (x) go(p - 1); if (x < G - 1) go(p + 1); if (y) go(p - G); if (y < G - 1) go(p + G);
    }
    if (cur.length > best.length) best = cur;
  }
  const out = new Float32Array(G * G).fill(-4), set = new Uint8Array(G * G); for (const p of best) set[p] = 1;
  for (let i = 0; i < G * G; i++) if (set[i] || l[i] <= 0) out[i] = l[i];
  return { m: out, n: best.length };
}
// Sub-cell boundary points where the score crosses zero (the frame counts as "no page")
function boundary(m) {
  const P = [], at = (x, y) => m[y * G + x];
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const v = at(x, y);
    if (x < G - 1) { const r = at(x + 1, y); if ((v > 0) !== (r > 0)) P.push([x + v / (v - r), y]); }
    if (y < G - 1) { const d = at(x, y + 1); if ((v > 0) !== (d > 0)) P.push([x, y + v / (v - d)]); }
    if (v > 0) { if (x === 0) P.push([-.12, y, 1]); if (x === G - 1) P.push([G - .88, y, 1]); if (y === 0) P.push([x, -.12, 1]); if (y === G - 1) P.push([x, G - .88, 1]); }
  }
  return P;
}
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function hull(P) {
  const S = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = Q => { const h = []; for (const p of Q) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return half(S).concat(half(S.reverse()));
}
// Remove hull sides one by one, always the one that adds the least area, until four are left
function hullQuad(h) {
  h = h.map(p => [p[0], p[1]]);
  while (h.length > 4) {
    let bi = -1, bc = Infinity, bp = null; const n = h.length;
    for (let i = 0; i < n; i++) {
      const a = h[(i + n - 1) % n], b = h[i], c = h[(i + 1) % n], d = h[(i + 2) % n], X = meet(a, b, c, d);
      if (!X || X[0] < -9 || X[1] < -9 || X[0] > G + 8 || X[1] > G + 8) continue;
      const cost = Math.abs(cross(b, X, c)); if (cost < bc) { bc = cost; bi = i; bp = X; }
    }
    if (bi < 0) return null;
    h[bi] = bp; h.splice((bi + 1) % n, 1);
  }
  return h.length === 4 ? h : null;
}
// Robust straight line through the boundary points that belong to each side
function fitSides(q, P) {
  const L = [];
  for (let s = 0; s < 4; s++) {
    let A = q[s], B = q[(s + 1) % 4]; const len = Math.hypot(B[0] - A[0], B[1] - A[1]); if (len < 2) return null;
    for (let it = 0; it < 6; it++) {
      const ux = (B[0] - A[0]) / Math.hypot(B[0] - A[0], B[1] - A[1]), uy = (B[1] - A[1]) / Math.hypot(B[0] - A[0], B[1] - A[1]), lim = it < 2 ? 3 : 1.6;
      let sw = 0, mx = 0, my = 0, xx = 0, xy = 0, yy = 0; const K = [];
      for (const p of P) {
        const dx = p[0] - A[0], dy = p[1] - A[1], t = (dx * ux + dy * uy) / len, d = dx * uy - dy * ux;
        if (t < .07 || t > .93 || Math.abs(d) > lim) continue;
        const w = 1 / (1 + (d / .5) ** 2); K.push([p, w]); sw += w; mx += w * p[0]; my += w * p[1];
      }
      if (K.length < Math.max(4, len * .25)) break;
      mx /= sw; my /= sw; for (const [p, w] of K) { const a = p[0] - mx, b = p[1] - my; xx += w * a * a; xy += w * a * b; yy += w * b * b; }
      const th = .5 * Math.atan2(2 * xy, xx - yy); let cx = Math.cos(th), cy = Math.sin(th); if (cx * ux + cy * uy < 0) { cx = -cx; cy = -cy; }
      const pr = p => { const t = (p[0] - mx) * cx + (p[1] - my) * cy; return [mx + t * cx, my + t * cy]; };
      A = pr(q[s]); B = pr(q[(s + 1) % 4]);
    }
    L.push([A, B]);
  }
  const o = [0, 1, 2, 3].map(i => meet(...L[(i + 3) % 4], ...L[i]));
  return o.every(p => p && p[0] > -9 && p[1] > -9 && p[0] < G + 8 && p[1] < G + 8) && isConvex(o) ? o : null;
}
// Overlap of a four-sided shape with the page probabilities, one scan line at a time
function softIou(q, pr, sum) {
  let I = 0, A = 0;
  for (let y = 0; y < G; y++) {
    let a = 1e9, b = -1e9;
    for (let i = 0; i < 4; i++) { const p = q[i], n = q[(i + 1) % 4]; if ((p[1] > y) !== (n[1] > y)) { const x = p[0] + (y - p[1]) * (n[0] - p[0]) / (n[1] - p[1]); if (x < a) a = x; if (x > b) b = x; } }
    if (b < a) continue; a = Math.max(-.5, a); b = Math.min(G - .5, b); if (b <= a) continue; A += b - a;
    for (let x = Math.max(0, Math.round(a)); x <= Math.min(G - 1, Math.round(b)); x++) I += pr[y * G + x] * (Math.min(b, x + .5) - Math.max(a, x - .5));
  }
  return I / (A + sum - I);
}
// Nudge the corners until the shape overlaps the page best; cuts off bits of neighbouring paper
function settle(q, pr, sum) {
  q = q.map(p => p.slice()); let best = softIou(q, pr, sum);
  for (const st of [6, 3, 1.5, .75, .4]) for (let it = 0; it < 6; it++) {
    let moved = false;
    for (let i = 0; i < 4; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]]) {
      const o = q[i]; q[i] = [o[0] + dx * st, o[1] + dy * st];
      const v = isConvex(q) ? softIou(q, pr, sum) : 0; if (v > best + 1e-5) { best = v; moved = true; } else q[i] = o;
    }
    if (!moved) break;
  }
  return q;
}
// logits (64×64) -> {quad 0..1, conf, area}
export function decode(logits) {
  const { m, n } = mainBlob(logits); if (n < 40) return null;
  const P = boundary(m), h = hull(P); let q = h.length >= 4 ? hullQuad(h) : null; if (!q || !isConvex(q)) return null;
  const pr = new Float32Array(G * G); let sum = 0, inner = 0; for (let i = 0; i < G * G; i++) { sum += pr[i] = sig(m[i]); if (m[i] > 0) inner += pr[i]; }
  if (quadIou(q, m) < .97) q = settle(q, pr, sum);
  let iou = quadIou(q, m); const f = fitSides(q, P); if (f) { const j = quadIou(f, m); if (j > iou - .012) { q = f; iou = j; } }
  const N = v => Math.min(1, Math.max(0, (v * 255 / 63 + .5) / 256));
  return { quad: order(q).map(p => [N(p[0]), N(p[1])]), iou, area: n / (G * G), conf: iou * inner / n };
}
export function meet(a, b, c, d) {
  const x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = d[0] - c[0], y2 = d[1] - c[1], D = x1 * y2 - y1 * x2;
  if (Math.abs(D) < 1e-6) return null;
  const t = ((c[0] - a[0]) * y2 - (c[1] - a[1]) * x2) / D;
  return [a[0] + t * x1, a[1] + t * y1];
}
// clockwise on screen, starting at the corner nearest the top left
export function order(q) {
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  const r = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let k = 0; for (let i = 1; i < 4; i++) if (r[i][0] + r[i][1] < r[k][0] + r[k][1]) k = i;
  return [0, 1, 2, 3].map(i => r[(i + k) % 4]);
}

// Snap the four sides to real edges. px: RGBA, W×H (about 1000 px). quad in 0..1.
export function snap(px, W, H, quad, reach = 0.022) {
  const Q = quad.map(p => [p[0] * W, p[1] * H]), diag = Math.hypot(W, H), R = Math.max(4, Math.round(diag * reach));
  const lines = [], edge = [];
  for (let s = 0; s < 4; s++) {
    const A = Q[s], B = Q[(s + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 20) { lines.push([A, B]); edge.push(0); continue; }
    const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, nx = uy, ny = -ux; // outward normal
    const N = Math.max(24, Math.min(90, Math.round(L / 7))), M = 2 * R + 1, g = new Float32Array(N * M * 3); let used = 0; const seen = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const t = 0.04 + 0.92 * i / (N - 1), bx = A[0] + ux * L * t, by = A[1] + uy * L * t;
      if (bx < 1 || by < 1 || bx > W - 2 || by > H - 2) continue;
      seen[i] = 1; used++;
      const v = (o, c) => {
        // mean of 3 points along the side steadies noise and print texture
        let r = 0; for (let k = -1; k <= 1; k++) {
          const x = Math.min(W - 1, Math.max(0, Math.round(bx + nx * o + ux * k * 1.5))), y = Math.min(H - 1, Math.max(0, Math.round(by + ny * o + uy * k * 1.5)));
          r += px[(y * W + x) * 4 + c];
        } return r / 3;
      };
      for (let c = 0; c < 3; c++) {
        const pr = new Float32Array(M + 4); for (let o = 0; o < M + 4; o++) pr[o] = v(o - R - 2, c);
        for (let o = 0; o < M; o++) { const d = (pr[o] + pr[o + 1] - pr[o + 3] - pr[o + 4]) / 2; g[(c * N + i) * M + o] = Math.max(-28, Math.min(28, d)); }
      }
    }
    if (used < N * 0.4) { lines.push([A, B]); edge.push(-1); continue; } // runs along the frame
    let bs = -1, ba = 0, bb = 0, be = 0; const sg = R * 0.75;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
      let S0 = 0, S1 = 0, S2 = 0;
      for (let i = 0; i < N; i++) if (seen[i]) {
        const o = Math.round(a + (b - a) * (0.04 + 0.92 * i / (N - 1))) + R;
        S0 += g[i * M + o]; S1 += g[(N + i) * M + o]; S2 += g[(2 * N + i) * M + o];
      }
      const e = Math.max(Math.abs(S0), Math.abs(S1), Math.abs(S2), Math.abs(S0 + S1 + S2) / 2.4) / used;
      const sc = e * (0.45 + 0.55 * Math.exp(-(a * a + b * b) / (2 * sg * sg)));
      if (sc > bs) { bs = sc; ba = a; bb = b; be = e; }
    }
    edge.push(be); if (bs < 2.2) { ba = bb = 0; }
    lines.push([[A[0] + nx * ba, A[1] + ny * ba], [B[0] + nx * bb, B[1] + ny * bb]]);
  }
  const out = [];
  for (let i = 0; i < 4; i++) {
    const p = meet(lines[(i + 3) % 4][0], lines[(i + 3) % 4][1], lines[i][0], lines[i][1]);
    out.push(p && Math.hypot(p[0] - Q[i][0], p[1] - Q[i][1]) < R * 2.5 ? p : Q[i]);
  }
  return { edge, quad: isConvex(out) ? out.map(p => [Math.min(1, Math.max(0, p[0] / W)), Math.min(1, Math.max(0, p[1] / H))]) : quad };
}

// Does the paper really end at these sides? Compares the lighter colour just inside with just outside each side.
// Text blocks on a flat screenshot fail this: the "paper" is the same on both sides.
export function sideSteps(px, W, H, quad) {
  const Q = quad.map(p => [p[0] * W, p[1] * H]), D = Math.hypot(W, H), out = [];
  for (let s = 0; s < 4; s++) {
    const A = Q[s], B = Q[(s + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, nx = uy, ny = -ux, side = sg => {
      const C = [[], [], []]; for (let i = 0; i < 60; i++) for (const o of [.008, .012, .016]) { const t = .06 + .88 * i / 59, x = Math.round(A[0] + ux * L * t + nx * D * o * sg), y = Math.round(A[1] + uy * L * t + ny * D * o * sg); if (x < 0 || y < 0 || x >= W || y >= H) continue; const k = (y * W + x) * 4; C[0].push(px[k]); C[1].push(px[k + 1]); C[2].push(px[k + 2]); }
      return C[0].length < 40 ? null : C.map(c => { c.sort((a, b) => a - b); return c[Math.floor(c.length * .7)]; }); };
    const a = side(1), b = side(-1); out.push(a && b ? Math.max(...a.map((v, i) => Math.abs(v - b[i]))) : -1);
  }
  return out;
}
// Shrink RGBA to side×side by area averaging (the network expects the picture stretched to a square)
export function squash(px, W, H, win, S = 256) {
  const [x0, y0, x1, y1] = win || [0, 0, W, H], fx = (x1 - x0) / S, fy = (y1 - y0) / S, o = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const xa = x0 + x * fx, xb = xa + fx, ya = y0 + y * fy, yb = ya + fy; let r = 0, g = 0, b = 0, n = 0;
    for (let yy = Math.floor(ya); yy < yb && yy < H; yy++) for (let xx = Math.floor(xa); xx < xb && xx < W; xx++) {
      const w = (Math.min(yb, yy + 1) - Math.max(ya, yy)) * (Math.min(xb, xx + 1) - Math.max(xa, xx)); if (w <= 0) continue;
      const i = (yy * W + xx) * 4; r += px[i] * w; g += px[i + 1] * w; b += px[i + 2] * w; n += w;
    }
    const i = (y * S + x) * 4; o[i] = r / n; o[i + 1] = g / n; o[i + 2] = b / n; o[i + 3] = 255;
  }
  return o;
}

// Full detection on a still picture (RGBA, about 1000 px on the long side)
export function detectStill(infer, px, W, H) {
  let r = decode(infer(squash(px, W, H))); if (!r) return null;
  const full = r.area;
  // Small page in a wide shot (ID cards, receipts): look again, closer
  if (r.conf > .5 && r.area < .3) {
    const xs = r.quad.map(p => p[0] * W), ys = r.quad.map(p => p[1] * H), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), m = .3 * Math.max(x1 - x0, y1 - y0);
    const w = [Math.max(0, Math.floor(x0 - m)), Math.max(0, Math.floor(y0 - m)), Math.min(W, Math.ceil(x1 + m)), Math.min(H, Math.ceil(y1 + m))];
    if (w[2] - w[0] > 60 && w[3] - w[1] > 60) {
      const z = decode(infer(squash(px, W, H, w)));
      if (z && z.conf > r.conf - .04) r = { ...z, quad: z.quad.map(p => [(w[0] + p[0] * (w[2] - w[0])) / W, (w[1] + p[1] * (w[3] - w[1])) / H]) };
    }
  }
  const s = snap(px, W, H, r.quad); return { ...r, area: full, raw: r.quad, quad: s.quad, edge: s.edge, step: sideSteps(px, W, H, s.quad) };
}
