import * as DB from './store.js'; import * as E from './engine.js';
import { h, sheet, btn, toast, busy, oops } from './ui.js'; import { editKey } from './geom.js'; import { b64 } from './b64.js';
const S = DB.S, L = { eng: 'English', spa: 'Spanish', cat: 'Catalan' }; let W, key = '', prog = null;
async function worker() {
  const k = S.set.langs.join('+'); if (W && key === k) return W; if (W) await W.terminate(); W = null; const T = await import('../vendor/ocr/tesseract.mjs'), base = new URL('../vendor/ocr/', import.meta.url).href, mk = T.createWorker || T.default.createWorker;
  const files = await Promise.all(S.set.langs.map(async c => ({ code: c, data: b64((await import(`../vendor/ocr/${c}.js`)).default) })));
  W = await mk(files, 1, { workerPath: base + 'worker.js', corePath: base, workerBlobURL: false, cacheMethod: 'none', logger: m => prog?.(m) }); key = k; return W;
}
export async function recognise(p) { // words with their place on the page, for searchable PDFs
  const k = editKey({ ...p.edit, marks: [] }) + S.set.langs; if (p.words && p.ocrKey === k) return p;
  const w = await worker(), r = await E.painter.call('full', { key: p.src, blob: await DB.blobOf(p), edit: { ...p.edit, marks: [], filter: p.edit.filter === 'bw' ? 'grey' : p.edit.filter }, max: 3000, q: .95 }), { data } = await w.recognize(r.blob, {}, { text: true, blocks: true }), out = [];
  for (const b of data.blocks || []) for (const g of b.paragraphs) for (const l of g.lines) { const y0 = l.bbox.y0, y1 = l.bbox.y1; for (const x of l.words) if (x.text.trim() && x.confidence > 25) out.push({ t: x.text, x: x.bbox.x0 / r.w, y: y0 / r.h, w: (x.bbox.x1 - x.bbox.x0) / r.w, h: (y1 - y0) / r.h }); }
  p.words = out; p.text = data.text.trim(); p.ocrKey = k; await DB.savePage(p); return p;
}
const langs = on => h('div', { class: 'chips wrap', role: 'group', 'aria-label': 'Languages on the page' }, Object.entries(L).map(([k, t]) => { const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(S.set.langs.includes(k)), onclick: () => { const s = new Set(S.set.langs); s.has(k) ? s.size > 1 && s.delete(k) : s.add(k); S.set.langs = [...s]; b.setAttribute('aria-pressed', String(s.has(k))); DB.saveSet(); on(); } }, t); return b; }));
export async function readPage(p) {
  const ta = h('textarea', { id: 'ocr', rows: 12, 'aria-label': 'Recognised text' }), st = h('p', { class: 'hint' }), go = async () => { st.textContent = 'Reading the page…'; prog = m => { if (m.status === 'recognizing text') st.textContent = `Reading the page, ${Math.round(m.progress * 100)}%`; else if (/load/.test(m.status)) st.textContent = 'Getting the language files. Only needed once…'; }; try { await recognise(p); ta.value = p.text; st.textContent = p.text ? `${p.words.length} words. They are now part of the PDF, so it can be searched and copied from.` : 'No text was found on this page.'; } catch (e) { oops(e); st.textContent = 'The text could not be read.'; } prog = null; };
  sheet('Text on this page', [langs(go), st, ta, h('div', { class: 'row end' }, btn('copy', 'Copy text', async () => { try { await navigator.clipboard.writeText(ta.value); toast('Text copied'); } catch { ta.select(); document.execCommand('copy'); toast('Text copied'); } }, { class: 'main' }))]); await go();
}
export async function readDoc(d) {
  const P = DB.pagesOf(d).filter(p => p.kind === 'img'); if (!P.length) return toast('These pages come from a PDF, their text is already in it.');
  const ok = await sheet('Recognise text', s => [h('p', null, `Reads ${P.length === 1 ? 'the page' : P.length + ' pages'} on this device and puts the text behind the picture, so the PDF can be searched. The picture does not change.`), langs(() => {}), h('div', { class: 'row end' }, btn('read', 'Start', () => s.close(true), { class: 'main' }))]).done; if (!ok) return;
  const b = busy('Getting the language files'); let i = 0; try { for (const p of P) { prog = m => m.status === 'recognizing text' && b.set(`Reading page ${i + 1} of ${P.length}`, (i + m.progress) / P.length); await recognise(p); i++; } toast('Done. The PDF is now searchable.'); } finally { prog = null; b.end(); }
}
