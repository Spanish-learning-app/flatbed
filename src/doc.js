import * as DB from './store.js';
import * as E from './engine.js';
import { h, fill, $, icon, ib, btn, menu, ask, sure, toast, oops, screen, layer, back, url, sheet, field, pick, flip, seg, busy } from './ui.js';
import { choose, takeFiles, binDocs, toFolder, pickDoc, count } from './actions.js';
import * as Home from './home.js';
import { PAPERS } from './geom.js'; import { FILTERS } from './tone.js';
const S = DB.S; let d, el, grid, head, bar, sel;
const editor = async i => (await import('./editor.js')).show(d, i, draw);

export async function show(id, o = {}) {
  d = S.docs.get(id); if (!d) return; sel = null;
  head = h('header', { class: 'bartop' }); grid = h('div', { class: 'pages', role: 'list' }); bar = h('nav', { class: 'bar', 'aria-label': 'Document tools' });
  el = screen('docview', head, h('main', null, grid), bar); window.__doc = { get doc() { return d; }, draw };
  layer(() => { el.remove(); window.__doc = null; const x = d; if (!x.pages.length && !x.deleted) DB.dropDoc(x.id).then(Home.draw); Home.draw(); }); draw();
}
export function draw() {
  if (!el?.isConnected) return; const P = DB.pagesOf(d);
  fill(head, ...(sel ? [ib('close', 'Stop selecting', () => { sel = null; draw(); }), h('h1', null, sel.size + ' selected'), h('span', { class: 'gap' }), btn(null, 'All', () => { sel = new Set(d.pages); draw(); })]
    : [ib('back', 'Back to documents', () => back()), h('button', { type: 'button', class: 'title', title: 'Rename', onclick: async () => { await Home.rename(d); draw(); } }, h('b', null, d.name), h('small', null, count(P.length) + ', ' + paperName())), h('span', { class: 'gap' }), P.length > 1 && ib('check', 'Select pages', () => { sel = new Set(); draw(); }), ib('more', 'More', more)]));
  fill(grid, ...P.map(tile), ...(sel ? [] : [h('button', { type: 'button', class: 'add', onclick: () => add() }, icon('plus', 30), h('span', null, 'Add pages'))]));
  fill(bar, ...(sel ? [btn('share', 'Export', () => { const ids = d.pages.filter(i => sel.has(i)); Home.exportDocs([d.id], { only: ids }); }, { class: 'main', disabled: !sel.size }), btn('turn', 'Rotate', turnSel, { disabled: !sel.size }), btn('split', 'New document', extract, { disabled: !sel.size }), btn('trash', 'Delete', () => drop([...sel]), { disabled: !sel.size })]
    : [btn('plus', 'Add', () => add()), btn('sheet', 'Page size', setup), btn('wand', 'Enhance', enhance), btn('share', 'Export', () => Home.exportDocs([d.id]), { class: 'main big', disabled: !P.length, id: 'export' })]));
}
const paperName = () => d.paper === 'custom' && d.custom ? `${d.custom[0]} × ${d.custom[1]} mm` : (PAPERS[d.paper] || PAPERS.auto).name;
function tile(p, i) {
  const on = sel?.has(p.id), e = h('div', { class: 'page' + (on ? ' on' : ''), role: 'listitem', 'data-id': p.id },
    h('button', { type: 'button', class: 'face', 'aria-label': `Page ${i + 1}`, 'aria-pressed': sel ? String(!!on) : null }, p.thumb && h('img', { src: url(p.thumb), alt: '', draggable: false })), h('span', { class: 'no' }, String(i + 1), p.side && h('em', null, p.side), p.kind === 'pdf' && h('em', null, 'PDF')),
    p.flag === 'check' && !sel && h('button', { type: 'button', class: 'flag', onclick: () => editor(d.pages.indexOf(p.id)) }, 'Check edges'), sel && h('span', { class: 'tick' }, icon('check', 18)));
  grab(e, p); return e;
}
// Tap opens, long press (or mouse drag) picks a page up to reorder it
function grab(e, p) {
  const f = $('.face', e); let t, up = false, ghost, sx, sy, moved, id;
  const lift = () => { up = true; navigator.vibrate?.(14); const r = e.getBoundingClientRect(); ghost = e.cloneNode(true); ghost.className = 'page ghost'; Object.assign(ghost.style, { width: r.width + 'px', height: r.height + 'px', left: r.left + 'px', top: r.top + 'px' }); ghost._dx = sx - r.left; ghost._dy = sy - r.top; el.append(ghost); e.classList.add('gone'); };
  const end = async ok => { clearTimeout(t); removeEventListener('pointermove', move); removeEventListener('pointerup', done); removeEventListener('pointercancel', stop); if (!up) return; up = false; ghost.remove(); e.classList.remove('gone'); const o = [...grid.querySelectorAll('.page')].map(x => x.dataset.id); if (ok && o.join() !== d.pages.join()) { d.pages = o; await DB.saveDoc(d); } draw(); };
  const move = ev => { if (ev.pointerId !== id) return; const far = Math.hypot(ev.clientX - sx, ev.clientY - sy) > 7; if (!up) { if (far) { moved = true; clearTimeout(t); if (ev.pointerType === 'mouse' && !sel) lift(); else return end(); } else return; }
    ghost.style.left = ev.clientX - ghost._dx + 'px'; ghost.style.top = ev.clientY - ghost._dy + 'px'; const m = grid.parentElement, mr = m.getBoundingClientRect(); if (ev.clientY < mr.top + 60) m.scrollBy(0, -12); if (ev.clientY > mr.bottom - 60) m.scrollBy(0, 12);
    const o = document.elementsFromPoint(ev.clientX, ev.clientY).find(x => x.closest?.('.page:not(.ghost)') && x.closest('.pages') === grid)?.closest('.page'); if (o && o !== e) { const L = [...grid.children]; grid.insertBefore(e, L.indexOf(o) > L.indexOf(e) ? o.nextSibling : o); } };
  const done = ev => { if (ev.pointerId !== id) return; const tap = !moved && !up; end(true); if (tap) { if (sel) { sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id); draw(); } else editor(d.pages.indexOf(p.id)).catch(oops); } }, stop = ev => { if (ev.pointerId === id) end(true); };
  f.addEventListener('pointerdown', ev => { if (ev.button) return; id = ev.pointerId; sx = ev.clientX; sy = ev.clientY; moved = false; if (ev.pointerType === 'mouse') ev.preventDefault(); if (!sel && ev.pointerType !== 'mouse') t = setTimeout(lift, 380); addEventListener('pointermove', move); addEventListener('pointerup', done); addEventListener('pointercancel', stop); });
  f.addEventListener('touchmove', ev => up && ev.preventDefault(), { passive: false }); f.addEventListener('contextmenu', ev => ev.preventDefault());
  f.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (sel) { sel.has(p.id) ? sel.delete(p.id) : sel.add(p.id); draw(); } else editor(d.pages.indexOf(p.id)); } if (ev.altKey && /Arrow(Left|Right)/.test(ev.key)) { ev.preventDefault(); const i = d.pages.indexOf(p.id), j = i + (ev.key === 'ArrowLeft' ? -1 : 1); if (j >= 0 && j < d.pages.length) { [d.pages[i], d.pages[j]] = [d.pages[j], d.pages[i]]; DB.saveDoc(d); draw(); grid.querySelector(`[data-id="${p.id}"] .face`)?.focus(); } } });
}
function add() { menu('Add pages', [['scan', 'Scan with the camera', () => Home.camera({ doc: d }).catch(oops)], ['photo', 'Photos from the gallery', async () => { await Home.gallery(d); draw(); }], ['id', 'ID card, front and back', () => Home.camera({ doc: d, mode: 'id' }).catch(oops)], ['file', 'Pages of a PDF file', async () => { const f = await choose('application/pdf,.pdf'); if (f.length) { await takeFiles(f, d).catch(oops); draw(); } }], ['pages', 'Pages of another document', async () => { const o = await pickDoc('Copy pages from', d.id); if (!o) return; d.pages.push(...await DB.copyPages(o.pages)); await DB.saveDoc(d); draw(); }]]); }
async function drop(ids) {
  const keep = ids.map(i => [d.pages.indexOf(i), i]).sort((a, b) => a[0] - b[0]), before = d.pages.slice(); d.pages = d.pages.filter(i => !ids.includes(i)); sel = null; await DB.saveDoc(d); draw();
  toast(ids.length > 1 ? `${ids.length} pages deleted` : 'Page deleted', 'Undo', async () => { const now = new Set(d.pages); d.pages = [...before.filter(i => now.has(i) || ids.includes(i)), ...d.pages.filter(i => !before.includes(i))]; await DB.saveDoc(d); draw(); });
}
async function turnSel() { const b = busy('Rotating'); try { for (const i of sel) { const p = S.pages.get(i); p.edit.rot = (p.edit.rot + 90) % 360; await E.refreshThumb(p); } } catch (e) { oops(e); } b.end(); await DB.saveDoc(d); draw(); }
async function extract() { const ids = d.pages.filter(i => sel.has(i)), c = await DB.copyPages(ids), n = await DB.newDoc({ name: d.name + ' part', paper: d.paper, orient: d.orient, margin: d.margin, custom: d.custom, folder: d.folder }); n.pages = c; await DB.saveDoc(n); sel = null; draw(); toast(`Copied to “${n.name}”`, 'Take them out of here', () => drop(ids)); }
function more() {
  menu(d.name, [['read', 'Recognise text on every page', async () => { (await import('./ocr.js')).readDoc(d).then(draw).catch(oops); }, { note: 'Makes the PDF searchable. English, Spanish, Catalan.' }], ['split', 'Split into separate documents', splitUp, { off: d.pages.length < 2 }], ['merge', 'Add another document to the end', async () => { const o = await pickDoc('Add to the end', d.id); if (!o) return; d.pages.push(...await DB.copyPages(o.pages)); await DB.saveDoc(d); draw(); toast(`Pages of “${o.name}” added`); }], ['sort', 'Reverse page order', async () => { d.pages.reverse(); await DB.saveDoc(d); draw(); }, { off: d.pages.length < 2 }], ['pen', 'Rename', async () => { await Home.rename(d); draw(); }], ['folder', 'Move to folder', () => toFolder([d.id], draw)], ['trash', 'Delete document', async () => { await back(); binDocs([d.id], Home.draw); }, { bad: true }]]);
}
async function splitUp() {
  const v = await ask('Split into separate documents', { value: d.pages.length > 6 ? '' : [...d.pages.keys()].map(i => i + 1).join(', '), placeholder: '1-3, 4-6, 7', ok: 'Split', text: `Write the page ranges, separated by commas. Each range becomes a document. This one has ${d.pages.length} pages and stays as it is.` }); if (!v) return;
  const R = v.split(/[,;]/).map(s => s.trim().match(/^(\d+)\s*(?:[-–]\s*(\d+))?$/)).map(m => m && [+m[1], +(m[2] || m[1])]); if (R.some(r => !r || r[0] < 1 || r[1] > d.pages.length || r[1] < r[0])) return toast(`Use page numbers from 1 to ${d.pages.length}, like 1-3, 4.`);
  for (const [a, b] of R) { const c = await DB.copyPages(d.pages.slice(a - 1, b)), n = await DB.newDoc({ name: `${d.name} p${a}${b > a ? '-' + b : ''}`, paper: d.paper, orient: d.orient, margin: d.margin, custom: d.custom, folder: d.folder }); n.pages = c; await DB.saveDoc(n); } toast(`${R.length} documents made`); Home.draw();
}
export function setup() {
  const save = () => { DB.saveDoc(d); draw(); }, ids = DB.pagesOf(d).some(p => p.sheet), cust = h('div', { class: 'two' });
  const custom = () => { cust.replaceChildren(...(d.paper !== 'custom' ? [] : ['Width (mm)', 'Height (mm)'].map((t, i) => field(t, h('input', { type: 'number', id: 'cs' + i, min: 10, max: 2000, value: (d.custom ||= [210, 297])[i], oninput: e => { const v = +e.target.value; if (v >= 10 && v <= 2000) { d.custom[i] = v; save(); } } }))))); };
  sheet('Page size', [h('div', { class: 'papers', role: 'radiogroup', 'aria-label': 'Page size' }, Object.entries(PAPERS).map(([k, p]) => h('button', { type: 'button', role: 'radio', class: 'paper', 'aria-checked': String(k === d.paper), onclick: e => { d.paper = k; for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-checked', String(b === e.currentTarget)); save(); custom(); } }, h('i', { style: p.w ? { width: p.w / 9 + 'px', height: p.h / 9 + 'px' } : { width: '24px', height: '32px' }, class: k }), h('span', null, p.name), h('small', null, p.w ? `${p.w} × ${p.h} mm` : k === 'auto' ? 'Same shape as the scan' : 'Type the size')))), cust,
    field('Direction', seg({ auto: 'Follow the scan', portrait: 'Upright', landscape: 'Sideways' }, d.orient, v => { d.orient = v; save(); }, 'Direction')), field('White margin', seg({ 0: 'None', 5: 'Small', 10: 'Medium', 20: 'Wide' }, String(d.margin || 0), v => { d.margin = +v; save(); }, 'White margin')),
    ids && field('ID cards', seg({ real: 'One A4, real size', large: 'One A4, enlarged', apart: 'Separate pages' }, d.idLayout || 'real', v => { d.idLayout = v; save(); }, 'ID cards'), 'Offices usually ask for both sides on one A4 sheet.'), h('p', { class: 'hint' }, 'Scans are never stretched. If the shapes differ, the rest of the sheet stays white. Pages that came from a PDF keep their own size.')]); custom();
}
async function enhance() {
  const P = DB.pagesOf(d).filter(p => p.kind === 'img'); if (!P.length) return toast('These pages come from a PDF. Open one to turn it into a picture first.');
  const row = h('div', { class: 'swatches wrap' }, h('p', { class: 'hint' }, 'Preparing samples…')), s = sheet('Enhance every page', [row, h('p', { class: 'hint' }, 'You can still adjust brightness, contrast and sharpness page by page. The photos themselves are not changed.')]);
  try { const L = await E.strip(P[0]); row.replaceChildren(...L.map(([k, bm]) => { const c = h('canvas', { width: bm.width, height: bm.height }); c.getContext('2d').drawImage(bm, 0, 0); return h('button', { type: 'button', class: 'sw', 'aria-pressed': String(P.every(p => p.edit.filter === k)), onclick: async () => { await s.close(); const b = busy('Enhancing'); let i = 0; try { for (const p of P) { b.set(`Page ${i + 1} of ${P.length}`, i++ / P.length); p.edit.filter = k; await E.refreshThumb(p); } } catch (e) { oops(e); } b.end(); await DB.saveDoc(d); draw(); } }, c, h('span', null, FILTERS[k].name)); })); } catch (e) { row.replaceChildren(h('p', null, 'Samples could not be drawn.')); oops(e); }
}
