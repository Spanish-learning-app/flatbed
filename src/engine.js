// Talks to the two workers: one finds pages, one renders them.
import * as DB from './store.js';
import { editKey, isPlain } from './geom.js';
class Wk {
  constructor() { this.n = 0; this.w = new Map(); this.k = null; }
  boot() { const k = this.k = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); k.onmessage = e => { const p = this.w.get(e.data.id); this.w.delete(e.data.id); if (!p) return; e.data.err != null ? p[1](new Error(e.data.err)) : p[0](e.data.r); }; k.onerror = e => { e.preventDefault?.(); this.fail(e.message || 'worker stopped'); }; }
  fail(m) { for (const p of this.w.values()) p[1](new Error(m)); this.w.clear(); this.k?.terminate(); this.k = null; }
  call(op, m = {}, tr = []) { if (!this.k) this.boot(); return new Promise((a, b) => { const id = ++this.n; this.w.set(id, [a, b]); this.k.postMessage({ id, op, ...m }, tr); }); }
}
export const finder = new Wk(), painter = new Wk(), tracker = new Wk();

// HEIC photos (iPhone, some Samsung) are decoded once, without loss, because browsers cannot show them
export async function normalise(file) {
  const h = new Uint8Array(await file.slice(4, 12).arrayBuffer()), tag = String.fromCharCode(...h);
  if (/^ftyp(hei|hev|mif|msf)/.test(tag)) { const { heicTo } = await import('../vendor/heic-to.mjs'); return heicTo({ blob: file, type: 'image/png' }); }
  return file;
}
const args = async p => ({ key: p.src, blob: await DB.blobOf(p), edit: p.edit });
export const preview = async (p, o = {}) => painter.call('preview', { ...await args(p), ...o });
export const source = async p => painter.call('source', await args(p));
export const strip = async p => painter.call('strip', await args(p));
export const bigBitmap = async p => painter.call('full', { ...await args(p), as: 'bitmap' });
export const detect = blob => finder.call('detect', { blob });
export async function refreshThumb(p) {
  if (p.kind === 'pdf') { const { pdfThumb } = await import('./pdfin.js'); p.thumb = await pdfThumb(p); }
  else { const r = await painter.call('thumb', await args(p)); p.thumb = r.blob; p.w = r.W; p.h = r.H; }
  p.tv = (p.tv || 0) + 1; await DB.savePage(p); return p;
}
const done = new Map(); // finished pages of this session, so exporting twice is instant
export async function finished(p, opt) {
  const plain = isPlain(p.edit), key = JSON.stringify([p.src, plain && 'p', editKey(p.edit), opt]), hit = done.get(p.id); if (hit && hit.key === key) return hit.r;
  const r = await painter.call('full', { ...await args(p), ...opt }); done.set(p.id, { key, r }); if (done.size > 60) done.delete(done.keys().next().value); return r;
}
