// The live outline. The finder says where the page is, a few times a second and a little late; the tracker says how the
// picture moved, on every frame. Together: an outline that is there at once, sticks to the paper and does not wander.
import { ID, mul, inv, apply } from './track.js';
const far = (a, b, r) => Math.max(...a.map((p, i) => Math.hypot((p[0] - b[i][0]) * r, p[1] - b[i][1])));
const turned = (q, k) => [0, 1, 2, 3].map(i => q[(i + k) % 4]);
export class Follower {
  constructor() { this.clear(); }
  clear() { this.q = null; this.n = 0; this.conf = 0; this.area = 0; this.miss = 0; this.odd = null; this.ease = null; this.C = ID; this.run = 0; this.hist = new Map(); this.still = 0; this.anchor = null; this.t = 0; this.ratio = .75; }
  // A new video frame. T: motion since the last frame, null if unknown
  frame(id, T, t, ratio) {
    const dt = this.t ? Math.min(200, t - this.t) : 33; this.t = t; if (ratio) this.ratio = ratio;
    if (T) { this.C = mul(T, this.C); if (this.q) this.q = this.q.map(p => apply(T, p)); if (this.odd) this.odd = this.odd.map(p => apply(T, p)); }
    else { this.run++; this.C = ID; this.still = 0; }
    this.hist.set(id, [this.run, this.C]); if (this.hist.size > 120) this.hist.delete(this.hist.keys().next().value);
    if (this.ease) { const k = Math.exp(-dt / 55); this.ease = this.ease.map(p => [p[0] * k, p[1] * k]); if (Math.max(...this.ease.map(p => Math.hypot(...p))) < 4e-4) this.ease = null; }
    // steady = the page has hardly moved in the frame for a while
    if (this.q && T) { if (!this.anchor) this.anchor = this.q; const d = far(this.q, this.anchor, this.ratio); if (d > .022) { this.anchor = this.q; this.still = 0; } else this.still += dt; } else { this.anchor = null; this.still = 0; }
    return this.shown();
  }
  shown() { return this.q && (this.ease ? this.q.map((p, i) => [p[0] + this.ease[i][0], p[1] + this.ease[i][1]]) : this.q); }
  move(q) { const s = this.shown(); this.ease = s ? s.map((p, i) => [p[0] - q[i][0], p[1] - q[i][1]]) : null; const d = this.q && far(q, this.q, this.ratio); this.q = q; if (this.anchor && d < .03) this.anchor = this.anchor.map((p, i) => [p[0] + (q[i][0] - (s ? s[i][0] : q[i][0])) * 1, p[1] + (q[i][1] - (s ? s[i][1] : q[i][1])) * 1]); else this.anchor = null; }
  // The finder's answer for an earlier frame
  found(id, quad, conf, area, min = .62) {
    const h = this.hist.get(id); if (!quad || conf < min) { if (++this.miss >= (this.n > 2 ? 3 : 2)) { this.q = this.ease = this.odd = this.anchor = null; this.n = 0; this.conf = conf || 0; } return; }
    let q = quad; if (h && h[0] === this.run) { const M = mul(this.C, inv(h[1])); q = quad.map(p => apply(M, p)); } else if (this.q && h) q = quad; // the thread was cut in between: take it as it is
    this.miss = 0; this.area = area;
    if (!this.q) { this.q = q; this.ease = null; this.n = 1; this.conf = conf; this.anchor = null; return; }
    let k = 0, d = 9; for (let i = 0; i < 4; i++) { const e = far(turned(q, i), this.q, this.ratio); if (e < d) { d = e; k = i; } } q = turned(q, k);
    this.conf = this.conf * .5 + conf * .5;
    if (d < .07) { const a = Math.max(1 / (this.n + 1), d > .025 ? .45 : .22); this.move(this.q.map((p, i) => [p[0] + (q[i][0] - p[0]) * a, p[1] + (q[i][1] - p[1]) * a])); this.n = Math.min(12, this.n + 1); this.odd = null; }
    else if (this.n < 2 || (this.odd && far(q, this.odd, this.ratio) < .08) || conf > this.conf + .12) { this.move(q); this.n = 1; this.odd = null; this.anchor = null; } // it says so twice: believe it
    else this.odd = q;
  }
  get steady() { return this.n >= 2 ? this.still : 0; }
}
