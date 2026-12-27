import * as DB from './store.js';
import { h, fill, $, icon, ib, btn, menu, ask, sure, toast, oops, when, url, sheet, flip, pick, field } from './ui.js';
import { choose, takeFiles, binDocs, folders, toFolder, mergeDocs, count } from './actions.js';
import { FILTERS } from './tone.js'; import { PAPERS } from './geom.js';
const S = DB.S; let folder = '', query = '', sel = null, list, chips, bar, head, bin = false;
export const openDoc = async (id, o) => (await import('./doc.js')).show(id, o);
export const exportDocs = async (ids, o) => (await import('./export.js')).show(ids, o);
export const camera = async o => (await import('./camera.js')).show(o);

const stackOf = d => { const P = DB.pagesOf(d), t = P[0]?.thumb; return h('span', { class: 'pic', 'data-n': P.length > 2 ? 3 : P.length }, t ? h('img', { src: url(t), alt: '', loading: 'lazy', draggable: false }) : h('i')); };
function matches(d) { if (!!d.deleted !== bin) return false; if (!bin && folder && d.folder !== folder) return false; if (!query) return true; const q = query.toLowerCase(); return d.name.toLowerCase().includes(q) || DB.pagesOf(d).some(p => p.text && p.text.toLowerCase().includes(q)); }
const order = { updated: (a, b) => b.updated - a.updated, created: (a, b) => b.created - a.created, name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) };
export function draw() {
  if (!list) return; const all = [...S.docs.values()].filter(d => !!d.deleted === bin), L = all.filter(matches).sort(order[S.set.sort] || order.updated), F = folders();
  document.body.classList.toggle('empty', !all.length && !bin); document.body.classList.toggle('selecting', !!sel);
  chips.replaceChildren(...(F.length && !bin ? ['', ...F].map(f => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(f === folder), onclick: () => { folder = f; draw(); } }, f || 'All')) : []));
  list.className = 'docs ' + S.set.view; list.replaceChildren(...L.map(row));
  if (!L.length) list.append(all.length || bin ? h('p', { class: 'none' }, bin ? 'The bin is empty. Deleted documents stay here for 30 days.' : query ? `Nothing matches “${query}”.` : 'No documents in this folder.') : empty());
  fill(head, ...(sel ? selHead() : normalHead())); fill(bar, ...(sel ? selBar() : bin ? [] : mainBar())); bar.hidden = bin && !sel;
}
function row(d) {
  const on = sel?.has(d.id), n = d.pages.length, words = query && DB.pagesOf(d).find(p => p.text && p.text.toLowerCase().includes(query.toLowerCase()) && !d.name.toLowerCase().includes(query.toLowerCase()));
  let t = 0, long = false; const start = () => { long = false; t = setTimeout(() => { long = true; navigator.vibrate?.(12); sel ||= new Set(); toggle(d.id); }, 480); }, stop = () => clearTimeout(t);
  const e = h('div', { class: 'doc' + (on ? ' on' : ''), role: 'listitem' },
    h('button', { type: 'button', class: 'open', 'aria-pressed': sel ? String(!!on) : null, onpointerdown: e => e.button === 0 && start(), onpointerup: stop, onpointerleave: stop, onpointercancel: stop, oncontextmenu: e => { if (matchMedia('(pointer:coarse)').matches) e.preventDefault(); }, onclick: () => { if (long) return; if (sel) toggle(d.id); else if (bin) binMenu(d); else openDoc(d.id).catch(oops); } }, stackOf(d), h('span', { class: 'tx' }, h('b', null, d.name), h('small', null, count(n) + ', ' + when(d.updated)), words && h('small', { class: 'hit' }, snip(words.text)), d.folder && !folder && h('small', { class: 'fold' }, icon('folder', 15), d.folder))),
    !sel && !bin && ib('more', 'Options for ' + d.name, () => docMenu(d)), sel && h('span', { class: 'tick' }, icon('check', 18)));
  return e;
}
const snip = t => { const i = t.toLowerCase().indexOf(query.toLowerCase()); return '…' + t.slice(Math.max(0, i - 24), i + 50).replace(/\s+/g, ' ') + '…'; };
const toggle = id => { sel.has(id) ? sel.delete(id) : sel.add(id); if (!sel.size) sel = null; draw(); };
export function docMenu(d, inside) {
  menu(d.name, [['share', 'Export or send', () => exportDocs([d.id])], ['pen', 'Rename', () => rename(d)], ['folder', 'Move to folder', () => toFolder([d.id], draw)], ['copy', 'Duplicate', async () => { const p = await DB.copyPages(d.pages), n = await DB.newDoc({ ...d, id: DB.uid(), name: d.name + ' copy', created: Date.now(), pages: [] }); n.pages = p; await DB.saveDoc(n); draw(); toast('Copy made'); }], ['trash', 'Delete', () => binDocs([d.id], draw), { bad: true }]]);
}
function binMenu(d) { menu(d.name, [['restore', 'Put back', async () => { delete d.deleted; await DB.saveDoc(d, false); draw(); toast('Put back'); }], ['trash', 'Delete for good', async () => { if (await sure('Delete for good?', `“${d.name}” and its photos will be erased from this device. This cannot be undone.`, 'Delete')) { await DB.dropDoc(d.id); draw(); } }, { bad: true }]]); }
export async function rename(d) { const v = await ask('Rename', { value: d.name }); if (v) { d.name = DB.freeName(v.replace(/[\\/:*?"<>|]/g, '-'), d.id); await DB.saveDoc(d, false); draw(); } return d.name; }

const normalHead = () => [h('div', { class: 'top' }, bin && ib('back', 'Back to documents', () => { bin = false; draw(); }), h('h1', null, bin ? 'Bin' : 'Flatbed'), h('span', { class: 'gap' }), !bin && ib('file', 'Open PDF files', () => openPdfs()), ib(S.set.view === 'list' ? 'grid' : 'list', S.set.view === 'list' ? 'Show as grid' : 'Show as list', () => { S.set.view = S.set.view === 'list' ? 'tiles' : 'list'; DB.saveSet(); draw(); }), !bin && ib('more', 'More', more))];
const selHead = () => [h('div', { class: 'top' }, ib('close', 'Stop selecting', () => { sel = null; draw(); }), h('h1', null, sel.size + ' selected'), h('span', { class: 'gap' }), btn(null, 'All', () => { const L = [...S.docs.values()].filter(matches); sel = new Set(L.map(d => d.id)); draw(); }))];
const mainBar = () => [btn('photo', 'Gallery', () => gallery(), { id: 'gallery' }), btn('scan', 'Scan', () => camera({}).catch(oops), { class: 'main big', id: 'scan' }), btn('id', 'ID card', () => camera({ mode: 'id' }).catch(oops), { id: 'idscan' })];
const selBar = () => { const ids = [...sel], end = f => async () => { sel = null; draw(); await f(); }; return bin ? [btn('restore', 'Put back', async () => { for (const i of ids) { const d = S.docs.get(i); delete d.deleted; await DB.saveDoc(d, false); } sel = null; draw(); })] : [btn('share', 'Export', end(() => exportDocs(ids)), { class: 'main' }), btn('merge', 'Merge', end(async () => { const d = await mergeDocs(ids); draw(); toast('Merged. The originals are still there.'); openDoc(d.id); }), { disabled: ids.length < 2 }), btn('folder', 'Move', end(() => toFolder(ids, draw))), btn('trash', 'Delete', end(() => binDocs(ids, draw)))]; };
export async function gallery(doc, at) { const f = await choose('image/*'); if (f.length) return took(f, doc, at); }
async function openPdfs() { const f = await choose('application/pdf,.pdf'); if (f.length) took(f); }
export async function took(files, doc, at) { try { const had = doc, d = await takeFiles(files, doc, at); draw(); if (d && !had && (files.length === 1 || files.every(f => !/pdf$/i.test(f.type)))) openDoc(d.id); return d; } catch (e) { oops(e); } }

function more() { menu('Flatbed', [['check', 'Select documents', () => { sel = new Set(); draw(); }, { off: !S.docs.size }], ['sort', 'Sort', () => menu('Sort by', [['sort', 'Last changed', () => sort('updated')], ['sort', 'Date made', () => sort('created')], ['sort', 'Name', () => sort('name')]])], ['trash', 'Bin', () => { bin = true; draw(); }], ['gear', 'Settings', settings], ['file', 'About and licences', about]]); }
const sort = k => { S.set.sort = k; DB.saveSet(); draw(); };
function settings() {
  const set = k => v => { S.set[k] = v; DB.saveSet(); }, use = h('p', { class: 'hint' }, 'Checking storage…');
  navigator.storage?.estimate?.().then(e => use.textContent = `Your documents use ${(e.usage / 1e6).toFixed(0)} MB on this device. About ${(e.quota / 1e9).toFixed(0)} GB is available to the app.`).catch(() => use.remove());
  sheet('Settings', [field('Filter for new scans', pick(Object.fromEntries(Object.entries(FILTERS).filter(([k]) => k !== 'invert').map(([k, f]) => [k, f.name])), S.set.filter, set('filter'), 'set-filter'), 'You can change it on any page later. The photo itself is always kept.'), field('Page size for new documents', pick(Object.fromEntries(Object.entries(PAPERS).filter(([k]) => k !== 'custom').map(([k, p]) => [k, p.name])), S.set.paper, set('paper'), 'set-paper')), flip('Take the picture by itself when the page is steady', S.set.auto, set('auto'), null, 'set-auto'), h('hr'), use, h('p', { class: 'hint' }, DB.persistent() ? 'Documents are stored only on this device, inside this browser. Clearing the browser’s data for this site deletes them, so save or send the PDFs you need to keep.' : 'This browser is not letting the app store anything. Documents will be gone when you close the page.')]);
}
const about = () => sheet('About and licences', h('div', { class: 'prose' }, h('p', null, 'Flatbed works on your device. No photo or document is uploaded, there is no account, and nothing is stamped on your pages.'), h('p', null, 'This app is free software under the GNU GPL, version 3. Page finding uses the FairScan network by Pierre-Yves Nicolas (GPL 3). It also uses PDF.js and Tesseract (Apache 2.0), pdf-lib and fflate (MIT), heic-to with libheif (LGPL 3), and the Barlow typeface (OFL).')));

function empty() { return h('div', { class: 'start' }, glass(), h('h2', null, 'Put a page on the glass'), h('p', null, 'Scan with the camera or pick photos you already have. Edges are found for you, and the PDF keeps every pixel.')); }
// The paper-size marks engraved along a scanner's edge, drawn to one scale
function glass() { const e = h('div', { class: 'glass', 'aria-hidden': 'true' }); e.innerHTML = `<svg viewBox="0 0 320 236" role="presentation"><rect x="0" y="0" width="320" height="236" rx="10" fill="var(--lid)"/><rect x="26" y="26" width="294" height="210" fill="var(--glass)"/><g stroke="var(--band-ink)" stroke-width="1.2">${Array.from({ length: 29 }, (_, i) => `<path d="M${26 + i * 10} ${i % 5 ? 21 : 16}V26"/>`).join('')}${Array.from({ length: 21 }, (_, i) => `<path d="M${i % 5 ? 21 : 16} ${26 + i * 10}H26"/>`).join('')}</g><g font-size="10.500" font-weight="600" fill="var(--band-ink)" text-anchor="end">${[['A6', 148], ['A5', 210], ['A4', 297]].map(([t, m]) => { const x = 26 + m * .92; return `<path d="M${x} 24l-4-6.500h8z"/><text x="${x - 6}" y="13">${t}</text>`; }).join('')}</g><g class="paper"><path d="M26 26H219V219H26z" fill="#fff" transform="translate(0 0)" style="display:none"/><rect x="26" y="26" width="193" height="136.500" fill="#fff"/><g fill="#1b2140"><rect x="42" y="42" width="72" height="8"/><rect x="42" y="62" width="156" height="3.500" opacity=".5"/><rect x="42" y="71" width="148" height="3.500" opacity=".5"/><rect x="42" y="80" width="160" height="3.500" opacity=".5"/><rect x="42" y="89" width="110" height="3.500" opacity=".5"/><rect x="42" y="108" width="62" height="38" fill="#f4a6b7"/><rect x="116" y="110" width="84" height="3.500" opacity=".5"/><rect x="116" y="119" width="78" height="3.500" opacity=".5"/><rect x="116" y="128" width="50" height="3.500" opacity=".5"/></g></g><rect class="lampbar" x="26" y="26" width="8" height="210" fill="#fff"/></svg>`; return e; }

export function mount(root) {
  head = h('div', { class: 'head' }); chips = h('div', { class: 'chips scroll' }); list = h('div', { class: 'docs', role: 'list' }); bar = h('nav', { class: 'bar', 'aria-label': 'Add documents' });
  const s = h('input', { type: 'search', id: 'q', placeholder: 'Search names and recognised text', 'aria-label': 'Search documents', oninput: e => { query = e.target.value.trim(); draw(); } });
  root.append(h('header', { class: 'band' }, head, h('div', { class: 'find' }, icon('search', 20), s), h('div', { class: 'ruler', 'aria-hidden': 'true' })), h('main', { id: 'home' }, chips, list), bar);
  addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); document.body.classList.add('drop'); } }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  addEventListener('drop', e => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); document.body.classList.remove('drop'); const c = window.__doc; took([...e.dataTransfer.files], c?.doc).then(() => c?.draw()); });
  addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { const c = window.__doc; took(f, c?.doc).then(() => c?.draw()); } });
  draw();
}
