import * as DB from './store.js'; import * as E from './engine.js';
import { h, icon, btn, sheet, seg, field, flip, toast, oops, mb, layer, back } from './ui.js';
import { PAPERS, autoSheet, isPlain, outSize } from './geom.js'; import { PdfOut, readJpeg, readPng, MM } from './pdfout.js';
const S = DB.S, SHARE_MAX = 50 * 1048576, QUAL = { full: 'Full quality', lossless: 'Lossless', small: 'Smaller file' };
const TURN = { 1: 0, 3: 180, 6: 90, 8: 270 }, coarse = () => matchMedia('(pointer:coarse)').matches;
const sniff = async b => { const a = new Uint8Array(await b.slice(0, 4).arrayBuffer()); return a[0] === 0xff && a[1] === 0xd8 ? 'jpg' : a[0] === 0x89 && a[1] === 0x50 ? 'png' : ''; };

// One page as it should go into the PDF: {kind, rec, w, h, deg}. Untouched photos pass through byte for byte.
async function picture(p, q) {
  if (isPlain(p.edit) && q !== 'small') {
    const b = await DB.blobOf(p), t = await sniff(b); let r = null; if (t === 'jpg') { r = await readJpeg(b); if (r && !(r.bits === 8 && (r.nc === 3 || r.nc === 1) && r.orient in TURN)) r = null; } else if (t === 'png') r = await readPng(b);
    if (r) { const deg = ((t === 'jpg' ? TURN[r.orient] : 0) + p.edit.rot) % 360, s = deg % 180; return { kind: t, rec: r, w: s ? r.h : r.w, h: s ? r.w : r.h, deg, same: true }; }
  }
  const o = q === 'small' ? { as: 'pdf', max: 2200, q: .74 } : q === 'lossless' ? { as: 'pdf', type: 'image/png' } : { as: 'pdf', q: 1 }, r = await E.finished(p, o);
  if (r.type === 'bits') return { kind: 'bits', rec: { w: r.w, h: r.h, body: r.blob }, w: r.w, h: r.h, deg: 0, reduced: r.reduced };
  if (r.type === 'flate') return { kind: 'png', rec: r.rec, w: r.w, h: r.h, deg: 0, reduced: r.reduced };
  return { kind: 'jpg', rec: await readJpeg(r.blob), w: r.w, h: r.h, deg: 0, reduced: r.reduced };
}
function sheetFor(d, w, hh, phys) {
  let s = d.paper === 'custom' && d.custom ? d.custom.slice() : PAPERS[d.paper]?.w ? [PAPERS[d.paper].w, PAPERS[d.paper].h] : null; if (!s) { s = autoSheet(w, hh, phys); if (d.orient === 'portrait' && s[0] > s[1] || d.orient === 'landscape' && s[1] > s[0]) s.reverse(); return s; }
  const land = d.orient === 'landscape' || d.orient !== 'portrait' && w > hh; return land === s[0] > s[1] ? s : s.reverse();
}
export async function buildPdf(jobs, o, step) { // jobs: [{d, pages}]
  const out = new PdfOut(), plan = [], info = { same: 0, made: 0, reduced: false }; let n = 0, total = jobs.reduce((s, j) => s + j.pages.length, 0), no = 0;
  for (const { d, pages } of jobs) for (let i = 0; i < pages.length; i++) {
    const p = pages[i]; no++; if (p.kind === 'pdf') { plan.push({ src: p.src, index: p.index, rot: p.edit.rot, no }); step(++n, total); continue; }
    const group = [p]; if (p.sheet && d.idLayout !== 'apart') while (pages[i + 1]?.sheet === p.sheet && pages[i + 1].kind === 'img') group.push(pages[++i]);
    const items = []; for (const g of group) { const r = await picture(g, o.quality); r.same ? info.same++ : info.made++; info.reduced ||= r.reduced; items.push({ ...r, img: out.image(r.rec, r.kind), words: g.words && g.edit.rot != null ? g.words : null, phys: g.phys }); step(++n, total); }
    if (p.sheet && d.idLayout !== 'apart') {
      const S0 = PAPERS[d.paper]?.w > 150 ? [PAPERS[d.paper].w, PAPERS[d.paper].h] : d.paper === 'custom' && d.custom ? d.custom : [210, 297], k = d.idLayout === 'large' ? Math.min(1.75, (S0[0] - 30) / 85.6) : 1; let H = 0;
      for (const t of items) { const L = Math.max(t.phys.w, t.phys.h) * k, s = Math.min(t.phys.w, t.phys.h) * k, wide = t.w >= t.h, r = t.w / t.h, bw = wide ? L : s, bh = wide ? s : L, f = Math.min(bw / t.w, bh / t.h); t.mw = t.w * f; t.mh = t.h * f; H += t.mh; }
      const gap = Math.min(28, (S0[1] - H) / (items.length + 1)); let y = (S0[1] - H - gap * (items.length - 1)) / (items.length > 1 ? 2 : 3); out.page(S0[0] * MM, S0[1] * MM, items.map(t => { const it = { img: t.img, x: (S0[0] - t.mw) / 2 * MM, y: y * MM, w: t.mw * MM, h: t.mh * MM, deg: t.deg, words: t.words }; y += t.mh + gap; return it; }), o.numbers && no);
    } else { const t = items[0], [sw, sh] = sheetFor(d, t.w, t.h, t.phys), m = Math.min(d.margin || 0, sw / 4, sh / 4), f = Math.min((sw - 2 * m) / t.w, (sh - 2 * m) / t.h), w = t.w * f, hh = t.h * f; out.page(sw * MM, sh * MM, [{ img: t.img, x: (sw - w) / 2 * MM, y: (sh - hh) / 2 * MM, w: w * MM, h: hh * MM, deg: t.deg, words: t.words }], o.numbers && no); }
    plan.push({ own: out.pages.length - 1 });
  }
  let blob = out.finish(o.name);
  if (o.password || plan.some(x => x.src)) { // PDF pages are copied over whole; passwords use AES-256
    const { PDFDocument, degrees, StandardFonts } = await (await import('./pdfin.js')).pdflib(), res = await PDFDocument.create({ updateMetadata: false }), open = new Map(), load = async (k, b) => { if (!open.has(k)) open.set(k, await PDFDocument.load(await b.arrayBuffer(), { updateMetadata: false })); return open.get(k); }; let F;
    for (const x of plan) { const src = x.src ? await load(x.src, await DB.get('blobs', x.src)) : await load('own', blob), [g] = await res.copyPages(src, [x.src ? x.index : x.own]); if (x.src && x.rot) g.setRotation(degrees((g.getRotation().angle + x.rot) % 360)); res.addPage(g); if (x.src && o.numbers) { F ||= await res.embedFont(StandardFonts.Helvetica); g.drawText(String(x.no), { x: g.getWidth() / 2 - F.widthOfTextAtSize(String(x.no), 10) / 2, y: 18, size: 10, font: F }); } }
    res.setTitle(o.name); res.setCreationDate(new Date()); if (o.password) res.encrypt({ userPassword: o.password, ownerPassword: o.password, permissions: { printing: 'highResolution', modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true } });
    blob = new Blob([await res.save({ useObjectStreams: !o.password })], { type: 'application/pdf' });
  }
  return { blob, info };
}
async function buildPics(jobs, o, step) {
  const files = [], total = jobs.reduce((s, j) => s + j.pages.length, 0); let n = 0; const ext = o.format === 'png' ? 'png' : 'jpg', type = ext === 'png' ? 'image/png' : 'image/jpeg';
  for (const { d, pages } of jobs) for (let i = 0; i < pages.length; i++) {
    const p = pages[i], name = `${clean(o.single ? o.name : d.name)}${pages.length > 1 ? ' p' + (i + 1) : ''}.${ext}`; let b;
    if (p.kind === 'pdf') { const { rasterise } = await import('./pdfin.js'), k = await rasterise(p); b = ext === 'png' && !p.edit.rot ? k : (await E.painter.call('full', { key: 'r' + p.id, blob: k, edit: { ...p.edit, quad: null, filter: 'original', b: 0, c: 0, s: 0, k: 0, sh: null, marks: [] }, type, q: 1 })).blob; }
    else { const r = isPlain(p.edit) && !p.edit.rot && o.quality !== 'small' && ext === 'jpg' && await sniff(await DB.blobOf(p)) === 'jpg' ? await readJpeg(await DB.blobOf(p)) : null; b = r && r.orient === 1 && !r.icc ? r.body : (await E.finished(p, { as: 'file', type, q: o.quality === 'small' ? .78 : 1, max: o.quality === 'small' ? 2200 : undefined })).blob; }
    files.push(new File([b], name, { type })); step(++n, total);
  }
  return files;
}
export const clean = s => s.replace(/[\\/:*?"<>|\n\r\t]+/g, '-').trim().slice(0, 120) || 'Scan';
async function zip(files, name) { const { Zip, ZipPassThrough } = await import('../vendor/fflate.mjs'), parts = []; await new Promise(async (ok, no) => { const z = new Zip((e, c, end) => { if (e) no(e); else { parts.push(c); if (end) ok(); } }); for (const f of files) { const s = new ZipPassThrough(f.name); z.add(s); s.push(new Uint8Array(await f.arrayBuffer()), true); } z.end(); }); return new File(parts, clean(name) + '.zip', { type: 'application/zip' }); }

let dl; const host = () => window.claude?.use ? (dl ||= window.claude.use('downloads').catch(() => null)) : Promise.resolve(null);
export async function save(file) { // to the device
  const D = await host(); if (D) { try { await D.save({ filename: file.name, data: file }); return true; } catch (e) { if (e?.code === 'declined') return false; throw new Error(e?.code === 'host_unavailable' ? 'This Claude app cannot save files. Open the page in your browser.' : e?.message || 'The file could not be saved.'); } }
  if (window.claude?.use) throw new Error('Saving files is not available in this Claude view. Open the page in your browser.');
  const a = h('a', { href: URL.createObjectURL(file), download: file.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
}
const canShare = f => { try { return !!navigator.canShare?.({ files: f }); } catch { return false; } };

export async function show(ids, o = {}) {
  const docs = ids.map(i => S.docs.get(i)).filter(Boolean), one = docs.length === 1, jobs = docs.map(d => ({ d, pages: DB.pagesOf(d).filter(p => !o.only || o.only.includes(p.id)) })).filter(j => j.pages.length); if (!jobs.length) return toast('There are no pages to export.');
  const opt = { name: one ? docs[0].name : docs[0].name + ' and ' + (docs.length - 1) + ' more', format: o.format || 'pdf', quality: S.set.quality || 'full', numbers: false, password: '', join: false, single: one }; let run = 0, files = null, timer;
  const st = h('p', { class: 'status', role: 'status' }), bar = h('i'), prog = h('div', { class: 'bar' }, bar), acts = h('div', { class: 'acts' }), note = h('p', { class: 'hint' }), ops = h('div');
  const name = h('input', { type: 'text', id: 'fname', value: opt.name, autocomplete: 'off', oninput: () => { opt.name = name.value.trim() || 'Scan'; again(700); } });
  const s = sheet('Export', [ (one || true) && field(one ? 'File name' : 'Name if joined into one file', name), field('File type', seg({ pdf: 'PDF', jpg: 'JPG pictures', png: 'PNG pictures' }, opt.format, v => { opt.format = v; opts(); again(); }, 'File type')), ops, h('div', { class: 'ready' }, st, prog, note), acts], { class: 'export', onclose: () => { run++; clearTimeout(timer); } });
  function opts() {
    const pdf = opt.format === 'pdf', q = { ...QUAL }; if (!pdf) delete q.lossless; if (opt.format === 'png') { delete q.small; } if (!(opt.quality in q)) opt.quality = 'full';
    const pw = h('input', { type: 'text', id: 'pw', autocomplete: 'off', placeholder: 'No password', value: opt.password, oninput: () => { opt.password = pw.value; again(900); } }), qn = h('small', null, QN[opt.quality]);
    ops.replaceChildren(...[Object.keys(q).length > 1 && h('div', { class: 'field' }, h('span', null, 'Quality'), seg(q, opt.quality, v => { opt.quality = v; S.set.quality = v === 'small' ? 'full' : v; DB.saveSet(); qn.textContent = QN[v]; again(); }, 'Quality'), qn), !one && pdf && flip('Join everything into one PDF', opt.join, v => { opt.join = v; again(); }), pdf && h('details', null, h('summary', null, 'Password and page numbers'), field('Password to open the PDF', pw), flip('Print page numbers', opt.numbers, v => { opt.numbers = v; again(); }))].filter(Boolean));
  }
  const QN = { full: 'Every pixel is kept. Photos you did not edit go in unchanged.', lossless: 'Edited pages are stored without any JPEG compression. Files are several times larger.', small: 'About 200 dpi with stronger compression. Only for upload limits; this one does reduce quality.' };
  function again(ms = 0) { run++; files = null; clearTimeout(timer); draw(); timer = setTimeout(make, ms); }
  async function make() {
    const me = ++run, step = (i, t) => { if (me !== run) throw new Error('stale'); bar.style.width = i / t * 100 + '%'; st.textContent = t > 1 ? `Preparing page ${Math.min(i + 1, t)} of ${t}` : 'Preparing the page'; }; note.textContent = ''; bar.style.width = '0'; st.textContent = 'Preparing…'; prog.hidden = false;
    try {
      let out = [], info = null; if (opt.format === 'pdf') { if (one || opt.join) { const r = await buildPdf(jobs, opt, step); out = [new File([r.blob], clean(opt.name) + '.pdf', { type: 'application/pdf' })]; info = r.info; } else { let k = 0; const t = jobs.reduce((a, j) => a + j.pages.length, 0); for (const j of jobs) { const r = await buildPdf([j], { ...opt, name: j.d.name }, i => step(k + i, t)); k += j.pages.length; out.push(new File([r.blob], clean(j.d.name) + '.pdf', { type: 'application/pdf' })); } } } else out = await buildPics(jobs, opt, step);
      if (me !== run) return; files = out; const size = out.reduce((a, f) => a + f.size, 0), np = jobs.reduce((a, j) => a + j.pages.length, 0); prog.hidden = true; st.textContent = `Ready: ${out.length > 1 ? out.length + ' files' : np === 1 ? '1 page' : np + ' pages'}, ${mb(size)}`;
      const L = []; if (info?.same && info.made === 0 && opt.quality !== 'small') L.push('The original photo data is inside, unchanged.'); if (info?.reduced) L.push('This device ran short of memory, so some pages were made at a lower resolution. Close other apps and export again for full size.'); if (size > SHARE_MAX && canAny) L.push('Files over 50 MB cannot be handed straight to another app by the browser. Save it, then attach it in WhatsApp as a document.'); note.textContent = L.join(' ');
    } catch (e) { if (me !== run || e.message === 'stale') return; st.textContent = 'The file could not be made.'; prog.hidden = true; oops(e); } draw();
  }
  const canAny = canShare([new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })]);
  function draw() {
    const on = !!files, size = on ? files.reduce((a, f) => a + f.size, 0) : 0, many = on && files.length > 1, big = (ic, t, sub, fn, c, off) => h('button', { type: 'button', class: 'act ' + (c || ''), disabled: !on || off || null, onclick: fn }, icon(ic, 26), h('span', null, h('b', null, t), h('small', null, sub))), phone = coarse(), web = u => async () => { try { if (await store()) { const a = h('a', { href: u, target: '_blank', rel: 'noopener' }); document.body.append(a); a.click(); a.remove(); toast('Saved. Attach the file in the window that opened.', null, null, 7000); } } catch (e) { oops(e); } };
    acts.replaceChildren(...[canAny && big('share', phone ? 'Send' : 'Share', phone ? 'WhatsApp, email, Drive and your other apps' : 'Mail and apps on this computer', send, 'main', size > SHARE_MAX), big('save', phone ? 'Save to phone' : 'Save to computer', many ? 'One ZIP with all files' : 'Goes to your Downloads folder', () => store().then(k => k && toast('Saved')).catch(oops), canAny ? '' : 'main'), (!phone || !canAny) && big('share', 'WhatsApp', 'Saves the file, then opens WhatsApp to attach it', web('https://web.whatsapp.com/')), (!phone || !canAny) && big('file', 'Email', 'Saves the file, then opens Gmail to attach it', web('https://mail.google.com/mail/?view=cm&fs=1&su=' + encodeURIComponent(opt.name))), !many && !window.claude?.use && big('eye', 'Open', 'See the finished file', () => { const u = URL.createObjectURL(files[0]); if (!window.open(u, '_blank')) location.href = u; }), !phone && !many && opt.format === 'pdf' && !window.claude?.use && big('print', 'Print', 'With the browser’s print window', print)].filter(Boolean));
  }
  async function send() { let f = files; try { if (f.length > 10) f = [await zip(f, opt.name)]; if (!canShare(f)) return toast('This file type cannot be sent directly. Save it and attach it.'); await navigator.share({ files: f }); s.close(); } catch (e) { if (e.name === 'AbortError') return; toast('The phone did not accept the file. Save it, then attach it in the app you want.', null, null, 6500); } }
  async function store() { return save(files.length > 1 ? await zip(files, opt.name) : files[0]); }
  function print() { const f = h('iframe', { style: { position: 'fixed', right: 0, bottom: 0, width: '1px', height: '1px', border: 0 }, src: URL.createObjectURL(files[0]) }); f.onload = () => setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { window.open(f.src); } }, 400); document.body.append(f); setTimeout(() => f.remove(), 120000); }
  opts(); again();
}
