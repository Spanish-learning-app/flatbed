// Off-screen work: finding pages and rendering them. One instance watches the camera, another renders.
import { loadNet } from './net.js';
import { detectStill, decode, squash, snap } from './detect.js';
import { FULL, outSize, outMatrix, isPlain, sameQuad } from './geom.js';
import { FILTERS, analyse, buildMap, curveFor } from './tone.js';
import { drawMarksRotated } from './marks.js';
import { WASM_IMG, WASM_NET, WASM_NET_FMA, WASM_TRACK } from './wasm.js';
import { makeTracker } from './track.js';

import { b64 } from './b64.js';

let netP, imgP, trkP;
const grab = {}; // one reusable canvas per use, so live frames do not create garbage
function pixels(k, bm) { let g = grab[k]; if (!g || g[0].width !== bm.width || g[0].height !== bm.height) g = grab[k] = canvas(bm.width, bm.height); g[1].drawImage(bm, 0, 0); bm.close(); return g[1].getImageData(0, 0, g[0].width, g[0].height).data; }
const net = () => netP ||= (async () => {
  const m = await import('../vendor/page-net.js'); return loadNet([b64(WASM_NET_FMA), b64(WASM_NET)], b64(m.default).buffer);
})().catch(e => { netP = null; throw e; });
const img = () => imgP ||= WebAssembly.instantiate(b64(WASM_IMG), {}).then(r => r.instance.exports);

function canvas(w, h, opaque = true) { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d', { willReadFrequently: true, alpha: !opaque })]; }
async function open(blob) { return createImageBitmap(blob, { imageOrientation: 'from-image', premultiplyAlpha: 'premultiply' }); }
function scaled(bm, max) {
  const s = Math.min(1, max / Math.max(bm.width, bm.height)), w = Math.max(1, Math.round(bm.width * s)), h = Math.max(1, Math.round(bm.height * s));
  let src = bm, sw = bm.width, sh = bm.height; // halve step by step so fine print does not alias
  while (sw / 2 >= w && sh / 2 >= h && sw / w > 2.05) { sw = Math.ceil(sw / 2); sh = Math.ceil(sh / 2); const [c, x] = canvas(sw, sh); x.fillStyle = '#fff'; x.fillRect(0, 0, sw, sh); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, sw, sh); src = c; }
  const [c, x] = canvas(w, h); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); return [c, x];
}
// small working copies of the last few photos, so sliders answer at once
const cache = new Map();
async function small(key, blob) {
  let c = cache.get(key); if (c) { cache.delete(key); cache.set(key, c); return c; }
  const bm = await open(blob), [cv, x] = scaled(bm, 1800); c = { W: bm.width, H: bm.height, w: cv.width, h: cv.height, cv, px: x.getImageData(0, 0, cv.width, cv.height).data, an: new Map() }; bm.close();
  cache.set(key, c); while (cache.size > 4) cache.delete(cache.keys().next().value); return c;
}
function plan(E, W, H, sw, sh, e, max) {
  const [dw, dh] = outSize(W, H, e, max); return { dw, dh, M: outMatrix(sw, sh, e, dw, dh) };
}
// what the light looks like on this crop; reused by the full-size render so preview and export match
function learn(E, c, e) {
  const key = JSON.stringify([e.quad, e.shape, e.rot]); let a = c.an.get(key); if (a) return a;
  const [dw, dh] = outSize(c.W, c.H, e, 900); E.reset(); const s = E.alloc(c.px.length), H = E.alloc(72), d = E.alloc(dw * dh * 4); if (!d) throw new Error('memory');
  new Uint8Array(E.memory.buffer).set(c.px, s); new Float64Array(E.memory.buffer, H, 9).set(outMatrix(c.w, c.h, e, dw, dh)); E.warp(s, c.w, c.h, d, dw, 0, dh, H, 1);
  a = analyse(new Uint8Array(E.memory.buffer, d, dw * dh * 4), dw, dh); c.an.set(key, a); if (c.an.size > 6) c.an.delete(c.an.keys().next().value); return a;
}
// source pixels are already in wasm memory at s (sw×sh). Calls sink(rowStart, rows, Uint8ClampedArray) strip by strip.
function process(E, s, sw, sh, dw, dh, M, e, an, sink) {
  const F = FILTERS[e.filter] || FILTERS.original, H = E.alloc(72); new Float64Array(E.memory.buffer, H, 9).set(M);
  const str = e.sh == null ? 1 : e.sh / 100, kind = F.map || (e.sh ? 'light' : 0), sharp = Math.round((F.sharp + e.s / 100 * 1.3) * 256 * (dw * dh > 3e6 ? 1.35 : 1)), sat = Math.round(Math.max(0, F.sat || 1) * (e.k >= 0 ? 1 + e.k / 70 : 1 + e.k / 100) * 256);
  const plainCurve = !F.bp && !F.wp && !F.levels && !F.inv && !F.S && (F.g || 1) === 1 && !e.b && !e.c, touch = kind || sharp > 0 || sat !== 256 || !plainCurve || F.mode || F.bw != null;
  let mp = 0, lut = 0; if (kind) { const m = buildMap(an, kind, str); mp = E.alloc(m.length * 4); new Float32Array(E.memory.buffer, mp, m.length).set(m); }
  if (touch) { lut = E.alloc(256); new Uint8Array(E.memory.buffer).set(curveFor(F, e, an), lut); }
  const step = Math.max(16, Math.min(dh, Math.floor(2.4e6 / dw))), pad = sharp > 0 ? 2 : 0, d = E.alloc(dw * (step + 4) * 4), tmp = pad ? E.alloc(dw * (step + 4) * 4 + 64) : 0, bits = F.bw === 0 ? E.alloc(Math.ceil(dw / 8) * step + 8) : 0; if (!d) throw new Error('memory');
  for (let y = 0; y < dh; y += step) {
    const y1 = Math.min(dh, y + step), a = Math.max(0, y - pad), b = Math.min(dh, y1 + pad), n = b - a, off = (y - a) * dw * 4;
    E.warp(s, sw, sh, d, dw, a, b, H, 1);
    if (kind) E.gain(d, dw, a, b, dh, mp, an.w, an.h);
    if (sharp > 0) E.sharpen(d, dw, n, y - a, y1 - a, sharp, tmp);
    if (F.bw != null) { E.bw(d + off, dw, y, y1, dh, mp, an.w, an.h, F.bw, -e.b * .5); if (e.c && F.bw) E.curve(d + off, (y1 - y) * dw, 256, lut, 0); }
    else if (touch) E.curve(d + off, (y1 - y) * dw, sat, lut, F.mode || 0);
    if (bits) E.pack1(d + off, dw, y1 - y, bits);
    sink(y, y1 - y, new Uint8ClampedArray(E.memory.buffer, d + off, (y1 - y) * dw * 4), bits ? new Uint8Array(E.memory.buffer, bits, Math.ceil(dw / 8) * (y1 - y)) : null);
  }
}
async function preview(E, m) {
  const c = await small(m.key, m.blob), e = m.edit, an = learn(E, c, e), [dw, dh] = outSize(c.W, c.H, e, m.max || 1400);
  E.reset(); const s = E.alloc(c.px.length); new Uint8Array(E.memory.buffer).set(c.px, s); const [cv, x] = canvas(dw, dh);
  process(E, s, c.w, c.h, dw, dh, outMatrix(c.w, c.h, e, dw, dh), e, an, (y, n, px) => x.putImageData(new ImageData(px.slice(), dw, n), 0, y));
  if (!m.noMarks) drawMarksRotated(x, dw, dh, e.rot, e.marks); return { cv, W: c.W, H: c.H };
}
// Full size. Every pixel of the photo is used; nothing is scaled down unless m.max asks for it.
async function full(E, m) {
  const e = m.edit, c = await small(m.key, m.blob), an = learn(E, c, e), bm = await open(m.blob), W = bm.width, H = bm.height; let sw = W, sh = H;
  E.reset(); let s = E.alloc(W * H * 4), src = bm, reduced = false;
  for (let k = .8; !s && k > .2; k *= .8) { sw = Math.round(W * k); sh = Math.round(H * k); s = E.alloc(sw * sh * 4); reduced = true; }
  if (!s) throw new Error('memory');
  const band = Math.max(64, Math.min(sh, Math.floor(4e6 / sw))), [bc, bx] = canvas(sw, band); // read the photo in bands to keep memory low
  for (let y = 0; y < sh; y += band) { const n = Math.min(band, sh - y); bx.fillStyle = '#fff'; bx.fillRect(0, 0, sw, n); if (reduced) bx.drawImage(src, 0, y * H / sh, W, n * H / sh, 0, 0, sw, n); else bx.drawImage(src, 0, y, W, n, 0, 0, W, n); new Uint8Array(E.memory.buffer).set(bx.getImageData(0, 0, sw, n).data, s + y * sw * 4); }
  bm.close(); bc.width = 1; let [dw, dh] = outSize(sw, sh, e, m.max); const F = FILTERS[e.filter] || FILTERS.original, oneBit = F.bw === 0 && m.as === 'pdf' && !(e.marks || []).length;
  let cv, x, z, zw; if (oneBit) { z = new CompressionStream('deflate'); zw = z.writable.getWriter(); } else [cv, x] = canvas(dw, dh);
  const zres = oneBit && new Response(z.readable).blob();
  process(E, s, sw, sh, dw, dh, outMatrix(sw, sh, e, dw, dh), e, an, (y, n, px, bits) => { if (oneBit) zw.write(bits.slice()); else x.putImageData(new ImageData(px.slice(), dw, n), 0, y); });
  if (oneBit) { await zw.close(); return { blob: await zres, w: dw, h: dh, type: 'bits', reduced }; }
  drawMarksRotated(x, dw, dh, e.rot, e.marks); return { cv, w: dw, h: dh, reduced, grey: F.mode === 1 || F.bw != null };
}

// Lossless picture data for a PDF: rows with the PNG "Paeth" filter, deflated. Grey pages need one channel only.
async function lossless(cv, grey) {
  const w = cv.width, h = cv.height, x = cv.getContext('2d'), n = grey ? 1 : 3, z = new CompressionStream('deflate'), wr = z.writable.getWriter(), out = new Response(z.readable).blob(); let prev = new Uint8Array(w * n), cur = new Uint8Array(w * n);
  const band = Math.max(16, Math.floor(1.5e6 / w)); for (let y = 0; y < h; y += band) {
    const k = Math.min(band, h - y), d = x.getImageData(0, y, w, k).data, o = new Uint8Array(k * (w * n + 1)); let q = 0, s = 0;
    for (let r = 0; r < k; r++) { o[q++] = 4; for (let i = 0, j = 0; i < w; i++, s += 4) for (let c = 0; c < n; c++, j++) { const v = d[s + c], a = j >= n ? cur[j - n] : 0, b = prev[j], e = j >= n ? prev[j - n] : 0, pa = Math.abs(b - e), pb = Math.abs(a - e), pc = Math.abs(a + b - 2 * e); cur[j] = v; o[q++] = v - (pa <= pb && pa <= pc ? a : pb <= pc ? b : e); } const t = prev; prev = cur; cur = t; }
    await wr.write(o);
  }
  await wr.close(); return { w, h, nc: n, bits: 8, plte: null, body: await out };
}
const api = {
  async warm(m) { if (m.net) { const f = await net(); if (m.run) f(new Uint8Array(262144)); } else await img(); return true; },
  async frame(m) { // live camera frame, about 512 px: where is the page?
    const w = m.bm.width, h = m.bm.height, f = await net(), px = pixels('net', m.bm), sq = squash(px, w, h), r = decode(f(sq));
    const sig = new Array(256).fill(0); for (let y = 0, i = 1; y < 256; y++) for (let x = 0; x < 256; x++, i += 4) sig[(y >> 4) * 16 + (x >> 4)] += sq[i] / 256; // brightness of 16×16 areas
    return { quad: r && snap(px, w, h, r.quad, .02).quad, conf: r ? r.conf : 0, area: r ? r.area : 0, sig };
  },
  async track(m) { // every camera frame, about 256 px: how did the picture move?
    const w = m.bm.width, h = m.bm.height, f = await (trkP ||= makeTracker(b64(WASM_TRACK))); return f(pixels('trk', m.bm), w, h);
  },
  async detect(m) { // still photo, full accuracy
    const f = await net(), bm = await open(m.blob), W = bm.width, H = bm.height, [cv, x] = scaled(bm, 1100); bm.close();
    const r = detectStill(f, x.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); if (!r || r.step.filter(v => v >= 0 && v < 4).length >= Math.min(3, r.step.filter(v => v >= 0).length)) return { quad: null, conf: 0, W, H }; // nothing, or a flat screenshot
    return { quad: sameQuad(r.quad, FULL, .02) || r.area > .955 ? null : r.quad, conf: r.conf, area: r.area, W, H };
  },
  async size(m) { const bm = await open(m.blob), r = { W: bm.width, H: bm.height }; bm.close(); return r; },
  async preview(m) { const E = await img(), r = await preview(E, m), bm = r.cv.transferToImageBitmap(); return [{ bm, W: r.W, H: r.H }, [bm]]; },
  async source(m) { const c = await small(m.key, m.blob), bm = await createImageBitmap(c.cv); return [{ bm, W: c.W, H: c.H }, [bm]]; },
  async thumb(m) { const E = await img(), r = await preview(E, { ...m, max: m.max || 520 }); return { blob: await r.cv.convertToBlob({ type: 'image/jpeg', quality: .86 }), W: r.W, H: r.H }; },
  async strip(m) { // little samples of every filter
    const E = await img(), out = [], tr = []; for (const k of Object.keys(FILTERS)) { const r = await preview(E, { ...m, edit: { ...m.edit, filter: k, sh: null, b: 0, c: 0, s: 0, k: 0, marks: [] }, max: 190 }), bm = r.cv.transferToImageBitmap(); out.push([k, bm]); tr.push(bm); } return [out, tr];
  },
  async full(m) { // finished page as a file, or as a bitmap for zooming in
    const E = await img(), r = await full(E, m); if (E.memory.buffer.byteLength > 3e8) imgP = null; if (r.type === 'bits') return r;
    if (m.as === 'bitmap') { const bm = r.cv.transferToImageBitmap(); return [{ bm, w: r.w, h: r.h, reduced: r.reduced }, [bm]]; }
    if (m.as === 'pdf' && m.type === 'image/png') { const rec = await lossless(r.cv, r.grey && !(m.edit.marks || []).length); r.cv.width = 1; return { rec, w: r.w, h: r.h, type: 'flate', reduced: r.reduced }; }
    const type = m.type || 'image/jpeg', blob = await r.cv.convertToBlob({ type, quality: m.q ?? 1 }); r.cv.width = 1; return { blob, w: r.w, h: r.h, type, reduced: r.reduced };
  },
  async forget(m) { for (const k of m.keys) cache.delete(k); return true; }
};
let q = Promise.resolve();
self.onmessage = ev => { const { id, op, ...m } = ev.data; q = q.then(async () => {
  try { let r = await api[op](m), t = []; if (Array.isArray(r) && Array.isArray(r[1]) && r.length === 2 && op !== 'x') [r, t] = r; self.postMessage({ id, r }, t); }
  catch (e) { self.postMessage({ id, err: String(e && e.message || e) }); }
}); };
