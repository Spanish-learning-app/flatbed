// Bringing PDFs in. Their pages stay as they are (text stays text) until you choose to edit one as a picture.
import * as DB from './store.js';
import { ask, busy } from './ui.js';
let lib, libP; const open = new Map();
async function pdfjs() { if (!lib) { lib = await import('../vendor/pdfjs/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href; } return lib; }
export const pdflib = () => libP ||= import('../vendor/pdf-lib.min.mjs');
async function proxy(src, bytes) {
  if (open.has(src)) return open.get(src); const L = await pdfjs(), data = bytes || new Uint8Array(await (await DB.get('blobs', src)).arrayBuffer()), base = new URL('../vendor/pdfjs/', import.meta.url).href;
  const d = L.getDocument({ data, standardFontDataUrl: base + 'fonts/', wasmUrl: base + 'wasm/', isEvalSupported: false }).promise; open.set(src, d); if (open.size > 3) { const k = open.keys().next().value; open.get(k).then(x => x.destroy?.() ?? x.loadingTask?.destroy()).catch(() => {}); open.delete(k); } d.catch(() => open.delete(src)); return d;
}
export async function importPdf(file, doc, at) {
  let bytes = new Uint8Array(await file.arrayBuffer()); const { PDFDocument } = await pdflib();
  let probe; try { probe = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }); } catch { throw new Error(`“${file.name}” is damaged or is not a PDF.`); }
  if (probe.isEncrypted) for (let msg = 'This PDF is protected. Enter its password to bring it in.'; ;) {
    const pw = await ask(file.name, { type: 'password', text: msg, ok: 'Open' }); if (pw === undefined) return null;
    try { const d = await PDFDocument.load(bytes, { password: pw, updateMetadata: false }); bytes = await d.save(); break; } catch { msg = 'That password did not open it. Try again.'; }
  }
  const src = await DB.addBlob(new Blob([bytes], { type: 'application/pdf' })), d = await proxy(src, bytes.slice()), name = file.name.replace(/\.pdf$/i, '');
  doc ||= await DB.newDoc({ name }); const b = d.numPages > 4 ? busy('Opening ' + name) : null, out = [];
  try { for (let i = 1; i <= d.numPages; i++) { const v = (await d.getPage(i)).getViewport({ scale: 1 }), p = await DB.addPage(doc, { kind: 'pdf', src, index: i - 1, w: v.width, h: v.height }, at == null ? null : at + i - 1); p.thumb = await pdfThumb(p); await DB.savePage(p); out.push(p); b?.set(`Opening page ${i} of ${d.numPages}`, i / d.numPages); } } finally { b?.end(); }
  return { doc, pages: out };
}
async function draw(p, scale) { const d = await proxy(p.src), g = await d.getPage(p.index + 1), v = g.getViewport({ scale, rotation: (g.rotate + p.edit.rot) % 360 }), c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height); await g.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v, background: '#fff' }).promise; return c; }
const toBlob = (c, t, q) => new Promise((a, b) => c.toBlob(x => x ? a(x) : b(new Error('memory')), t, q));
export const pdfCanvas = (p, max) => draw(p, max / Math.max(p.w, p.h));
export const pdfThumb = async p => toBlob(await draw(p, 520 / Math.max(p.w, p.h)), 'image/jpeg', .88);
export async function rasterise(p, dpi = 300) { return toBlob(await draw({ ...p, edit: { rot: 0 } }, dpi / 72), 'image/png'); }
