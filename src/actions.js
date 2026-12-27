// Things several screens do: take in files, find page edges, delete with undo, move to a folder.
import * as DB from './store.js';
import * as E from './engine.js';
import { newEdit } from './geom.js';
import { h, busy, toast, oops, ask, sheet, btn, icon } from './ui.js';
const S = DB.S, isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''), isImg = f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|avif|bmp|gif|tiff?)$/i.test(f.name || '');

export function choose(accept, multiple = true, capture) { return new Promise(r => { const i = h('input', { type: 'file', accept, multiple, style: { display: 'none' } }); if (capture) i.setAttribute('capture', 'environment'); document.body.append(i); i.onchange = () => { r([...i.files]); i.remove(); }; i.addEventListener('cancel', () => { r([]); i.remove(); }); i.click(); }); }

// One photo becomes one page: edges found, crop and filter set. mode: doc | id | photo | book
export async function pageFromPhoto(doc, blob, o = {}) {
  blob = await E.normalise(blob); const src = await DB.addBlob(blob); let d = { quad: null, conf: 0 };
  if (o.mode !== 'photo') { try { d = await E.detect(blob); } catch (e) { console.warn(e); d.off = true; } } if (!d.W) { const s = await E.painter.call('size', { blob }); d.W = s.W; d.H = s.H; }
  const good = d.quad && d.conf > .62, quad = good ? tuck(d.quad) : null, filter = o.filter || (o.mode === 'photo' || (o.gallery && !quad) ? 'original' : o.mode === 'id' ? 'shadow' : S.set.filter), base = { kind: 'img', src, w: d.W, h: d.H, type: blob.type, flag: o.mode !== 'photo' && !good && !(o.gallery && !d.quad) ? 'check' : null };
  const parts = o.mode === 'book' ? halves(quad || [[0, 0], [1, 0], [1, 1], [0, 1]], d.W, d.H) : [quad], out = [];
  for (const q of parts) { const p = await DB.addPage(doc, { ...base, ...o.extra, edit: newEdit({ quad: q, filter, shape: o.shape || (o.mode === 'book' ? 'free' : 'auto') }) }, o.at == null ? null : o.at + out.length); await E.refreshThumb(p); out.push(p); }
  return out;
}
// Paper edges are never perfectly straight: stay 0.4 % inside them, so no line of table shows. Sides on the photo's border stay.
function tuck(q) { const c = [0, 1].map(k => q.reduce((s, p) => s + p[k], 0) / 4), k = .992; return q.map(p => p.map((v, i) => v < .004 || v > .996 ? v : c[i] + (v - c[i]) * k)); }
// An open book seen from above: cut at the fold, allowing for perspective
function halves(q, W, H) {
  const m = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], L = Math.hypot((q[3][0] - q[0][0]) * W, (q[3][1] - q[0][1]) * H), R = Math.hypot((q[2][0] - q[1][0]) * W, (q[2][1] - q[1][1]) * H), t = L / (L + R), wide = Math.hypot((q[1][0] - q[0][0]) * W, (q[1][1] - q[0][1]) * H) >= L;
  if (wide) { const a = m(q[0], q[1], t), b = m(q[3], q[2], t); return [[q[0], a, b, q[3]], [a, q[1], q[2], b]]; }
  const T = Math.hypot((q[1][0] - q[0][0]) * W, (q[1][1] - q[0][1]) * H), B = Math.hypot((q[2][0] - q[3][0]) * W, (q[2][1] - q[3][1]) * H), u = T / (T + B), a = m(q[0], q[3], u), b = m(q[1], q[2], u); return [[q[0], q[1], b, a], [a, b, q[2], q[3]]];
}
export async function takeFiles(files, doc, at) { // photos and PDFs from the gallery, the file picker, drag and drop, or another app
  files = files.filter(f => isPdf(f) || isImg(f)); if (!files.length) { toast('Choose photos or PDF files.'); return null; }
  const pdfs = files.filter(isPdf), imgs = files.filter(f => !isPdf(f)); let made = doc, first = null, bad = 0;
  if (imgs.length) { const b = busy(imgs.length > 1 ? 'Finding the page edges' : 'Finding the page edges'); try { made ||= await DB.newDoc(imgs.length === 1 && imgs[0].name && !/^(img|pxl|image|dsc|\d)/i.test(imgs[0].name) ? { name: imgs[0].name.replace(/\.\w+$/, '') } : {}); first = made; let i = 0; for (const f of imgs) { b.set(imgs.length > 1 ? `Photo ${i + 1} of ${imgs.length}` : null, i / imgs.length); try { await pageFromPhoto(made, f, { gallery: true, at: at == null ? null : at + i }); } catch (e) { console.error(e); bad++; if (imgs.length === 1) oops(e); } i++; } } finally { b.end(); } if (!made.pages.length) { await DB.dropDoc(made.id); made = first = null; } }
  const { importPdf } = pdfs.length ? await import('./pdfin.js') : {}; for (const f of pdfs) try { const r = await importPdf(f, doc, at); if (r) first ||= r.doc; } catch (e) { oops(e); }
  if (bad && imgs.length > 1) toast(`${bad} of ${imgs.length} photos could not be opened.`); return first;
}
export async function binDocs(ids, after) { for (const i of ids) { const d = S.docs.get(i); d.deleted = Date.now(); await DB.saveDoc(d, false); } after(); toast(ids.length > 1 ? `${ids.length} documents moved to the bin` : 'Moved to the bin', 'Undo', async () => { for (const i of ids) { const d = S.docs.get(i); if (d) { delete d.deleted; await DB.saveDoc(d, false); } } after(); }); }
export const folders = () => [...new Set([...S.docs.values()].filter(d => !d.deleted && d.folder).map(d => d.folder))].sort((a, b) => a.localeCompare(b));
export async function toFolder(ids, after) { const L = folders(), v = await ask('Move to folder', { placeholder: 'Folder name', empty: true, ok: 'Move', text: L.length ? 'Pick a folder or type a new name. Leave it empty for no folder.' : 'Type a name for the folder.', list: L }); if (v === undefined) return; for (const i of ids) { const d = S.docs.get(i); d.folder = v; await DB.saveDoc(d, false); } after(); toast(v ? `Moved to ${v}` : 'Taken out of the folder'); }
export async function mergeDocs(ids) { // pages are copied, the originals stay
  const L = ids.map(i => S.docs.get(i)), pages = []; for (const d of L) pages.push(...await DB.copyPages(d.pages)); const n = await DB.newDoc({ name: L[0].name + ' merged', paper: L[0].paper, orient: L[0].orient, margin: L[0].margin, custom: L[0].custom, folder: L[0].folder }); n.pages = pages; await DB.saveDoc(n); return n;
}
export async function pickDoc(title, skip) { const L = [...S.docs.values()].filter(d => !d.deleted && d.id !== skip).sort((a, b) => b.updated - a.updated); if (!L.length) { toast('There is no other document yet.'); return; } return sheet(title, s => h('div', { class: 'menu' }, L.map(d => h('button', { type: 'button', onclick: () => s.close(d) }, icon('pages'), h('span', null, d.name, h('small', null, count(d.pages.length))))))).done; }
export const count = n => n === 1 ? '1 page' : n + ' pages';
