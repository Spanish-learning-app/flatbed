import * as DB from './store.js'; import * as E from './engine.js';
import { h, fill, $, icon, ib, btn, menu, ask, toast, oops, screen, layer, back, sheet, busy, sure, mb } from './ui.js';
import { FILTERS } from './tone.js'; import { newEdit, isPlain, outSize, SHAPES } from './geom.js';
import { drawMarks, drawMarksRotated, boxOf, turnOf, turnTo, toMark } from './marks.js';
import { choose } from './actions.js';
const S = DB.S, INK = ['#1b2140', '#1d4ed8', '#c1121f', '#0f7a43', '#000000', '#ffffff'], HL = ['#ffe14a', '#b8f28a', '#ffb3c7', '#a5dcff'];

export async function show(d, at, after) {
  let p, tab = 'filter', undo = [], dirty = new Set(), alive = true, z = 1, tx = 0, ty = 0, pw = 1, ph = 1, hi = '', tool = null, sel = -1, col = INK[0], hcol = HL[0], ccol = '#ffffff', size = .006, seq = 0;
  const cv = h('canvas', { class: 'pg' }), ov = h('canvas', { class: 'over' }), stage = h('div', { class: 'stage' }, cv, ov), head = h('header', { class: 'bartop' }), panel = h('div', { class: 'panel' }), tools = h('nav', { class: 'bar tabs', 'aria-label': 'Page tools' });
  const el = screen('dark editor', head, stage, panel, tools), ro = new ResizeObserver(() => { place(); }); ro.observe(stage);
  layer(async () => { alive = false; ro.disconnect(); el.remove(); removeEventListener('keydown', key); await leave(); after?.(); }); addEventListener('keydown', key);

  async function leave() { if (p && dirty.has(p.id)) { dirty.delete(p.id); const x = p; try { await DB.savePage(x); await E.refreshThumb(x); await DB.saveDoc(d); if (!alive) after?.(); } catch (e) { oops(e); } } }
  function go(i) { if (i < 0 || i >= d.pages.length) return; leave(); at = i; p = S.pages.get(d.pages[i]); p.edit = newEdit(p.edit); if (p.flag) { delete p.flag; dirty.add(p.id); } undo = []; sel = -1; tool = null; z = 1; tx = ty = 0; cv.width = cv.width; drawHead(); drawTools(); drawPanel(); paint(true); }
  function mark() { undo.push(structuredClone(p.edit)); if (undo.length > 40) undo.shift(); dirty.add(p.id); drawHead(); }
  function changed(o = {}) { dirty.add(p.id); clearTimeout(changed.t); changed.t = setTimeout(() => DB.savePage(p).catch(oops), 500); hi = ''; if (!o.quiet) paint(); }
  function drawHead() { fill(head, ib('back', 'Back to pages', () => back()), h('h1', null, `Page ${at + 1} of ${d.pages.length}`), ib('left', 'Previous page', () => go(at - 1), { disabled: at === 0 }), ib('right', 'Next page', () => go(at + 1), { disabled: at === d.pages.length - 1 }), h('span', { class: 'gap' }), ib('undo', 'Undo', undoIt, { disabled: !undo.length, id: 'undo' }), p.kind === 'img' && hold(), ib('more', 'More', more)); }
  function undoIt() { if (!undo.length) return; p.edit = undo.pop(); sel = -1; hi = ''; changed(); drawHead(); drawPanel(); }
  const hold = () => { const b = ib('eye', 'Hold to see the photo before enhancing', () => {}); const on = e => { e.preventDefault(); before = true; paint(); }, off = () => { if (before) { before = false; paint(); } }; b.addEventListener('pointerdown', on); for (const x of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(x, off); return b; }; let before = false;

  // ---- picture
  let running = false, again = false;
  async function paint(first) {
    if (running) { again = true; return; } running = true; const q = p, me = ++seq;
    try {
      if (p.kind === 'pdf') { const { pdfCanvas } = await import('./pdfin.js'), c = await pdfCanvas(q, 1800); if (q === p && alive) blit(c, c.width, c.height); }
      else { const e = before ? { ...newEdit(), quad: p.edit.quad, shape: p.edit.shape, rot: p.edit.rot } : p.edit, r = await E.painter.call('preview', { key: q.src, blob: await DB.blobOf(q), edit: e, max: 1600, noMarks: true }); if (q === p && alive) { blit(r.bm, r.bm.width, r.bm.height); q.w = r.W; q.h = r.H; } r.bm.close(); }
    } catch (e) { if (alive) oops(e); }
    running = false; if (again && alive) { again = false; paint(); } else if (z > 1.25) sharpen();
  }
  function blit(s, w, hh) { cv.width = w; cv.height = hh; cv.getContext('2d').drawImage(s, 0, 0); if (Math.abs(w / hh - pw / ph) > .002) { z = 1; tx = ty = 0; } pw = w; ph = hh; place(); }
  function place() { const R = stage.getBoundingClientRect(), pad = 14, s = Math.min((R.width - pad * 2) / pw, (R.height - pad * 2) / ph); stage._w = pw * s; stage._h = ph * s; const mx = Math.max(0, (stage._w * z - R.width) / 2 + 20), my = Math.max(0, (stage._h * z - R.height) / 2 + 20); tx = Math.min(mx, Math.max(-mx, tx)); ty = Math.min(my, Math.max(-my, ty)); const x = R.width / 2 + tx - stage._w * z / 2, y = R.height / 2 + ty - stage._h * z / 2; Object.assign(cv.style, { width: stage._w * z + 'px', height: stage._h * z + 'px', transform: `translate(${x}px,${y}px)` }); stage._x = x; stage._y = y; over(); }
  function sharpen() { if (p.kind !== 'img' || before) return; clearTimeout(sharpen.t); sharpen.t = setTimeout(async () => { const q = p, k = JSON.stringify(p.edit) + p.id; if (hi === k || z <= 1.25 || !alive) return; const me = seq; try { const r = await E.painter.call('full', { key: q.src, blob: await DB.blobOf(q), edit: { ...q.edit, marks: [] }, as: 'bitmap' }); if (q === p && alive && me === seq && JSON.stringify(p.edit) + p.id === k) { cv.width = r.w; cv.height = r.h; cv.getContext('2d').drawImage(r.bm, 0, 0); hi = k; } r.bm.close(); } catch (e) { console.warn(e); } }, 320); }

  // ---- marks layer
  function over() {
    const R = stage.getBoundingClientRect(), dp = devicePixelRatio || 1; if (ov.width !== Math.round(R.width * dp) || ov.height !== Math.round(R.height * dp)) { ov.width = Math.round(R.width * dp); ov.height = Math.round(R.height * dp); } const x = ov.getContext('2d'), W = stage._w * z, H = stage._h * z; x.setTransform(dp, 0, 0, dp, 0, 0); x.clearRect(0, 0, R.width, R.height); if (before) return;
    x.save(); x.translate(stage._x, stage._y); x.save(); x.beginPath(); x.rect(0, 0, W, H); x.clip(); drawMarksRotated(x, W, H, p.edit.rot, p.edit.marks); if (tool?.live) drawMarksRotated(x, W, H, p.edit.rot, [tool.live]); x.restore();
    const m = p.edit.marks[sel]; if (m && m.t !== 'stamp' && tab === 'marks') { x.save(); const [w, hh] = turnTo(x, W, H, turnOf(p.edit.rot, m)), b = boxOf(x, m, w, hh); x.strokeStyle = '#1d4ed8'; x.lineWidth = 1.5; x.setLineDash([5, 4]); x.strokeRect(b[0] - 6, b[1] - 6, b[2] + 12, b[3] + 12); x.setLineDash([]); if (m.t !== 'ink') { x.fillStyle = '#1d4ed8'; x.beginPath(); x.arc(b[0] + b[2] + 6, b[1] + b[3] + 6, 10, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(b[0] + b[2] + 2, b[1] + b[3] + 2); x.lineTo(b[0] + b[2] + 10, b[1] + b[3] + 10); x.stroke(); } x.restore(); }
    x.restore();
  }
  const uv = e => { const R = stage.getBoundingClientRect(); return [(e.clientX - R.left - stage._x) / (stage._w * z), (e.clientY - R.top - stage._y) / (stage._h * z)]; };
  function local(e, m) { const [u, v] = uv(e), t = turnOf(p.edit.rot, m), [a, b] = toMark(u, v, t), W = stage._w * z, H = stage._h * z, [w, hh] = t % 2 ? [H, W] : [W, H]; return { x: a, y: b, px: a * w, py: b * hh, w, h: hh }; }
  function hit(e) { const x = ov.getContext('2d'); for (let i = p.edit.marks.length - 1; i >= 0; i--) { const m = p.edit.marks[i]; if (m.t === 'stamp') continue; const l = local(e, m), b = boxOf(x, m, l.w, l.h); if (i === sel && m.t !== 'ink' && Math.hypot(l.px - b[0] - b[2] - 6, l.py - b[1] - b[3] - 6) < 24) return [i, 'size']; if (l.px > b[0] - 10 && l.py > b[1] - 10 && l.px < b[0] + b[2] + 10 && l.py < b[1] + b[3] + 10) return [i, 'move']; } return null; }
  function addMark(m) { mark(); m.r = p.edit.rot; p.edit.marks.push(m); sel = p.edit.marks.length - 1; tool = null; changed({ quiet: true }); drawPanel(); over(); }

  // ---- fingers
  const pts = new Map(); let g = null;
  stage.addEventListener('pointerdown', e => {
    if (e.button) return; stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { if (tool) tool.live = null; const [a, b] = [...pts.values()], R = stage.getBoundingClientRect(); g = { k: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), z, tx, ty, cx: (a[0] + b[0]) / 2 - R.left - R.width / 2, cy: (a[1] + b[1]) / 2 - R.top - R.height / 2 }; return; } if (pts.size > 2) return;
    if (tab === 'marks' && p.kind === 'img') {
      if (tool) { const [u, v] = uv(e); tool.live = tool.k === 'cover' ? { t: 'box', x: u, y: v, w: 0, h: 0, c: ccol, r: p.edit.rot } : { t: 'ink', pts: [[u, v]], c: tool.k === 'hl' ? hcol : col, w: tool.k === 'hl' ? size * 5 : size, hl: tool.k === 'hl', r: p.edit.rot }; tool.o = [u, v]; g = { k: 'draw' }; over(); return; }
      const t = hit(e); if (t) { sel = t[0]; const m = p.edit.marks[sel]; g = { k: t[1], m, o: structuredClone(m), l: local(e, m), first: true }; drawPanel(); over(); return; } if (sel >= 0) { sel = -1; drawPanel(); over(); }
    }
    g = { k: 'pan', x: e.clientX, y: e.clientY, tx, ty, t: Date.now() };
  });
  stage.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]); if (!g) return;
    if (g.k === 'pinch' && pts.size > 1) { const [a, b] = [...pts.values()], R = stage.getBoundingClientRect(), n = Math.min(8, Math.max(1, g.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / g.d)), mx = (a[0] + b[0]) / 2 - R.left - R.width / 2, my = (a[1] + b[1]) / 2 - R.top - R.height / 2; tx = mx - (g.cx - g.tx) * n / g.z; ty = my - (g.cy - g.ty) * n / g.z; z = n; place(); }
    else if (g.k === 'pan') { if (z > 1) { tx = g.tx + e.clientX - g.x; ty = g.ty + e.clientY - g.y; place(); } }
    else if (g.k === 'draw' && tool?.live) { const [u, v] = uv(e), m = tool.live; if (m.t === 'box') { const [a, b] = tool.o; m.x = Math.min(a, u); m.y = Math.min(b, v); m.w = Math.abs(u - a); m.h = Math.abs(v - b); } else { const l = m.pts[m.pts.length - 1]; if (m.hl) m.pts = [m.pts[0], [u, Math.abs(v - m.pts[0][1]) < .02 ? m.pts[0][1] : v]]; else if (Math.hypot(u - l[0], v - l[1]) > .0015) m.pts.push([u, v]); } over(); }
    else if (g.k === 'move' || g.k === 'size') { if (g.first) { mark(); undo[undo.length - 1].marks[sel] = g.o; g.first = false; } const m = g.m, l = local(e, m), dx = l.x - g.l.x, dy = l.y - g.l.y; if (g.k === 'move') { if (m.t === 'ink') m.pts = g.o.pts.map(q => [q[0] + dx, q[1] + dy]); else { m.x = g.o.x + dx; m.y = g.o.y + dy; } } else if (m.t === 'box') { m.w = Math.max(.01, g.o.w + dx); m.h = Math.max(.005, g.o.h + dy); } else { const b = boxOf(ov.getContext('2d'), g.o, l.w, l.h), k = Math.max(.15, (l.px - b[0]) / (g.l.px - b[0])); if (m.t === 'text') m.s = Math.min(.5, Math.max(.008, g.o.s * k)); else m.w = Math.min(2, Math.max(.03, g.o.w * k)); } over(); }
  });
  const up = e => {
    if (!pts.delete(e.pointerId)) return; if (!g) return;
    if (g.k === 'draw' && tool?.live) { const m = tool.live; tool.live = null; if (e.type === 'pointerup' && (m.t !== 'box' || m.w * m.h > .00002)) { const t = tool; addMark(m); tool = t; sel = -1; if (m.t === 'box') { tool = null; sel = p.edit.marks.length - 1; } drawPanel(); over(); } }
    else if (g.k === 'move' || g.k === 'size') changed({ quiet: true });
    else if (g.k === 'pan' && z === 1) { const dx = e.clientX - g.x, dy = e.clientY - g.y; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) go(at + (dx < 0 ? 1 : -1)); else if (Math.hypot(dx, dy) < 8) { if (Date.now() - (stage._tap || 0) < 320) { zoomAt(e, 2.6); stage._tap = 0; } else stage._tap = Date.now(); } }
    else if (g.k === 'pan' && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 8) { if (Date.now() - (stage._tap || 0) < 320) { z = 1; tx = ty = 0; place(); stage._tap = 0; } else stage._tap = Date.now(); }
    if (z > 1.25) sharpen(); g = null;
  }; stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  function zoomAt(e, n) { const R = stage.getBoundingClientRect(), cx = e.clientX - R.left - R.width / 2, cy = e.clientY - R.top - R.height / 2; n = Math.min(8, Math.max(1, n)); tx = cx - (cx - tx) * n / z; ty = cy - (cy - ty) * n / z; z = n; place(); if (z > 1.25) sharpen(); }
  stage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e, z * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016))); }, { passive: false });
  function key(e) { if ($('dialog[open]') || el !== [...document.querySelectorAll('.screen')].pop() || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range') return; if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undoIt(); } else if (e.key === 'ArrowLeft' && document.activeElement?.type !== 'range') go(at - 1); else if (e.key === 'ArrowRight' && document.activeElement?.type !== 'range') go(at + 1); else if ((e.key === 'Delete' || e.key === 'Backspace') && sel >= 0) delMark(); else if (e.key === 'Escape') { if (tool) { tool = null; drawPanel(); } else back(); } }

  // ---- tools
  function drawTools() {
    const T = [['crop', 'Crop', crop], ['turn', 'Rotate', turn], ['wand', 'Filter', () => set('filter'), 'filter'], ['sliders', 'Adjust', () => set('adjust'), 'adjust'], ['mark', 'Mark up', () => set('marks'), 'marks'], ['read', 'Text', text]];
    fill(tools, ...T.map(([i, t, f, k]) => { const b = btn(i, t, f, { id: 't-' + (k || t.toLowerCase()) }); if (k) b.setAttribute('aria-pressed', String(tab === k)); return b; }));
  }
  const set = async t => { if (p.kind === 'pdf' && !await toPicture()) return; tab = t; tool = null; sel = -1; drawTools(); drawPanel(); over(); };
  async function toPicture() {
    if (!await sure('Turn this page into a picture?', 'This page comes from a PDF. To crop, enhance or mark it, the app makes a 300 dpi picture of it. Its text can then no longer be selected, unless you run text recognition.', 'Turn into a picture', false)) return false;
    const b = busy('Drawing the page at 300 dpi'); try { const { rasterise } = await import('./pdfin.js'), blob = await rasterise(p); Object.assign(p, { kind: 'img', src: await DB.addBlob(blob), type: blob.type, phys: { w: p.w / 72 * 25.4, h: p.h / 72 * 25.4 } }); p.edit = newEdit({ rot: p.edit.rot }); delete p.index; await E.refreshThumb(p); dirty.add(p.id); go(at); } catch (e) { oops(e); return false; } finally { b.end(); } return true;
  }
  async function crop() { if (p.kind === 'pdf' && !await toPicture()) return; const r = await (await import('./crop.js')).show(p); if (!r || !alive) return; if (JSON.stringify([r.quad, r.shape]) === JSON.stringify([p.edit.quad, p.edit.shape])) return; mark(); p.edit.quad = r.quad; p.edit.shape = r.shape; delete p.words; delete p.text; changed(); drawPanel(); }
  function turn() { mark(); p.edit.rot = (p.edit.rot + 90) % 360; delete p.words; changed(); }
  async function text() { if (p.kind === 'pdf' && !await toPicture()) return; await leave(); (await import('./ocr.js')).readPage(p).catch(oops); }
  let stripKey = '';
  function drawPanel() {
    panel.className = 'panel ' + (p.kind === 'pdf' ? 'none' : tab); if (p.kind === 'pdf') { fill(panel, h('p', { class: 'hint' }, 'This page comes from a PDF and is kept exactly as it is.')); return; }
    if (tab === 'filter') filters(); else if (tab === 'adjust') adjust(); else marks();
  }
  async function filters() {
    const row = h('div', { class: 'swatches scroll' }), key = JSON.stringify([p.id, p.edit.quad, p.edit.shape, p.edit.rot]); fill(panel, row, allBtn('Use this filter on every page', q => { q.edit.filter = p.edit.filter; }));
    row.append(...Object.keys(FILTERS).map(k => h('button', { type: 'button', class: 'sw', 'data-k': k, 'aria-pressed': String(k === p.edit.filter), onclick: () => { if (k === p.edit.filter) return; mark(); p.edit.filter = k; for (const b of row.children) b.setAttribute('aria-pressed', String(b.dataset.k === k)); changed(); } }, h('canvas', { width: 90, height: 120 }), h('span', null, FILTERS[k].name))));
    row.querySelector('[aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    try { const q = p, L = stripKey === key ? filters.L : await E.strip(q); if (stripKey !== key) { filters.L?.forEach(x => x[1].close?.()); filters.L = L; stripKey = key; } if (q !== p || !row.isConnected) return; L.forEach(([k, bm]) => { const c = row.querySelector(`[data-k=${k}] canvas`); if (c) { c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); } }); } catch (e) { console.warn(e); }
  }
  function adjust() {
    const F = FILTERS[p.edit.filter], sh0 = F.map ? 100 : 0, R = [['b', 'Brightness', -100, 100, 0], ['c', 'Contrast', -100, 100, 0], ['s', 'Sharpness', 0, 100, 0], ['k', 'Colour', -100, 100, 0], ['sh', 'Shadow removal', 0, 100, sh0]];
    fill(panel, h('div', { class: 'sliders' }, R.map(([k, t, a, b, z0]) => { const v = p.edit[k] ?? z0, o = h('output', null, String(v)), i = h('input', { type: 'range', id: 'r-' + k, min: a, max: b, value: v, oninput: e => { let n = +e.target.value; if (a < 0 && Math.abs(n) < 4) n = 0; o.textContent = n; p.edit[k] = k === 'sh' && n === z0 ? null : n; changed(); }, ondblclick: () => { mark(); p.edit[k] = k === 'sh' ? null : 0; adjust(); changed(); } }); i.addEventListener('pointerdown', mark); i.addEventListener('keydown', e => /Arrow/.test(e.key) && !e.repeat && mark()); return h('label', null, h('span', null, t), i, o); })),
      h('div', { class: 'row' }, btn('restore', 'Reset', () => { mark(); Object.assign(p.edit, { b: 0, c: 0, s: 0, k: 0, sh: null }); adjust(); changed(); }), allBtn('Use on every page', q => { for (const k of ['b', 'c', 's', 'k', 'sh', 'filter']) q.edit[k] = p.edit[k]; })));
  }
  const allBtn = (t, fn) => d.pages.length > 1 && btn('pages', t, async () => { const b = busy('Applying'); let i = 0; try { for (const q of DB.pagesOf(d)) { b.set(null, i++ / d.pages.length); if (q === p || q.kind !== 'img') continue; q.edit = newEdit(q.edit); fn(q); await E.refreshThumb(q); } toast('Applied to every page'); } catch (e) { oops(e); } b.end(); await DB.saveDoc(d); }, { class: 'wide' });

  // ---- mark-up panel
  const delMark = () => { mark(); p.edit.marks.splice(sel, 1); sel = -1; changed({ quiet: true }); drawPanel(); over(); };
  function marks() {
    const pick = k => () => { tool = tool?.k === k ? null : { k }; sel = -1; drawPanel(); over(); }, T = [['sign', 'Sign', sign], ['text', 'Text', addText], ['pen', 'Pen', pick('pen'), 'pen'], ['mark', 'Highlight', pick('hl'), 'hl'], ['cover', 'Cover up', pick('cover'), 'cover'], ['stamp', 'Stamp', stamp]];
    const m = p.edit.marks[sel], cs = m ? (m.hl ? HL : INK) : tool?.k === 'hl' ? HL : INK, cur = m ? m.c : tool?.k === 'hl' ? hcol : tool?.k === 'cover' ? ccol : col, ln = m ? m.t === 'ink' : tool && tool.k !== 'cover', st = p.edit.marks.find(x => x.t === 'stamp');
    const colour = c => { if (m) { mark(); p.edit.marks[sel].c = c; changed({ quiet: true }); } else if (tool?.k === 'hl') hcol = c; else if (tool?.k === 'cover') ccol = c; else col = c; drawPanel(); over(); };
    fill(panel, h('div', { class: 'swrow scroll' }, T.map(([i, t, f, k]) => { const b = btn(i, t, f); if (k) b.setAttribute('aria-pressed', String(tool?.k === k)); return b; })),
      h('div', { class: 'row opt' }, (m || tool) && h('div', { class: 'cols', role: 'group', 'aria-label': 'Colour' }, cs.map(c => h('button', { type: 'button', class: 'col', style: { background: c }, 'aria-label': 'Colour ' + c, 'aria-pressed': String(c === cur), onclick: () => colour(c) }))), ln && h('input', { type: 'range', id: 'mw', 'aria-label': 'Thickness', min: 2, max: 30, value: (m ? m.w / (m.hl ? 5 : 1) : size) * 1000, oninput: e => { const v = e.target.value / 1000; if (m) { m.w = v * (m.hl ? 5 : 1); changed({ quiet: true }); over(); } else size = v; } }), m && m.t === 'text' && btn('pen', 'Edit', async () => { const v = await ask('Text', { value: m.text }); if (v) { mark(); p.edit.marks[sel].text = v; changed({ quiet: true }); over(); } }), m && btn('trash', 'Remove', delMark, { class: 'bad' }), !m && !tool && (st ? [h('label', { class: 'op' }, 'Stamp strength', h('input', { type: 'range', id: 'so', min: 6, max: 60, value: st.o * 100, oninput: e => { st.o = e.target.value / 100; changed({ quiet: true }); over(); } })), btn('trash', 'Remove stamp', () => { mark(); p.edit.marks = p.edit.marks.filter(x => x.t !== 'stamp'); changed({ quiet: true }); drawPanel(); over(); }, { class: 'bad' })] : h('p', { class: 'hint' }, p.edit.marks.length ? 'Tap a mark to move, resize or remove it.' : 'Sign, write, highlight or hide something on this page.'))));
  }
  async function addText() { const v = await ask('Text', { ok: 'Place', placeholder: 'Type the text' }); if (!v) return; addMark({ t: 'text', text: v, x: .3, y: .45, s: .035, c: col }); }
  async function stamp() { const v = await ask('Stamp across the page', { ok: 'Stamp', placeholder: 'COPY for rental application', text: 'Faint text repeated over the whole page. Useful on copies of ID documents, so they cannot be reused for something else.', list: ['COPY', 'COPIA', 'DRAFT'] }); if (!v) return; mark(); p.edit.marks = p.edit.marks.filter(x => x.t !== 'stamp'); undo.pop(); addMark({ t: 'stamp', text: v, s: .045, o: .22, c: '#1b2140' }); sel = -1; drawPanel(); over(); }
  async function sign() {
    if (S.set.signs.length) { const r = await sheet('Signature', s => [h('div', { class: 'signs' }, S.set.signs.map((g, i) => { const c = h('canvas', { width: 480, height: 200 }), x = c.getContext('2d'), w = Math.min(440, 170 * g.ar); drawMarks(x, 480, 200, [{ ...g, t: 'sign', x: (480 - w) / 960, y: (200 - w / g.ar) / 400, w: w / 200, c: INK[0] }]); return h('div', null, h('button', { type: 'button', class: 'sg', 'aria-label': 'Use signature ' + (i + 1), onclick: () => s.close(g) }, c), ib('trash', 'Forget this signature', () => { S.set.signs.splice(i, 1); DB.saveSet(); s.close(); })); })), btn('plus', 'Draw a new one', () => s.close('new'), { class: 'main' })]).done; if (!r) return; if (r !== 'new') return put(r); }
    const g = await pad(); if (g) { S.set.signs.unshift(g); S.set.signs.length = Math.min(4, S.set.signs.length); DB.saveSet(); put(g); }
    function put(g) { addMark({ ...g, t: 'sign', x: .5, y: .78, w: .34, c: col === '#ffffff' ? INK[0] : col }); }
  }
  function pad() { return sheet('Sign here', s => { const c = h('canvas', { class: 'pad', width: 1200, height: 520 }), x = c.getContext('2d'); let L = [], cur; const red = () => { x.clearRect(0, 0, 1200, 520); x.strokeStyle = '#c9c9c4'; x.lineWidth = 2; x.beginPath(); x.moveTo(80, 400); x.lineTo(1120, 400); x.stroke(); x.strokeStyle = '#1b2140'; x.lineWidth = 9; x.lineCap = x.lineJoin = 'round'; for (const k of L) { x.beginPath(); k.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); if (k.length === 1) x.lineTo(k[0][0] + .1, k[0][1]); x.stroke(); } }, at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 1200, (e.clientY - r.top) / r.height * 520]; };
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); cur = [at(e)]; L.push(cur); red(); }); c.addEventListener('pointermove', e => { if (!cur) return; for (const k of e.getCoalescedEvents?.() || [e]) cur.push(at(k)); red(); }); c.addEventListener('pointerup', () => cur = null); red();
    return [c, h('div', { class: 'row end' }, btn('restore', 'Clear', () => { L = []; red(); }), btn('check', 'Use signature', () => { if (!L.length) return toast('Draw your signature first.'); const A = L.flat(), a = Math.min(...A.map(q => q[0])) - 6, b = Math.min(...A.map(q => q[1])) - 6, w = Math.max(...A.map(q => q[0])) + 6 - a, hh = Math.max(30, Math.max(...A.map(q => q[1])) + 6 - b); s.close({ ar: w / hh, lw: 9 / w, strokes: L.map(k => k.map(q => [(q[0] - a) / w, (q[1] - b) / hh])) }); }, { class: 'main' }))]; }).done; }

  async function more() {
    const [w, hh] = p.kind === 'img' ? outSize(p.w, p.h, p.edit) : [], b = p.kind === 'img' ? await DB.blobOf(p).catch(() => null) : null;
    menu(`Page ${at + 1}`, [['camera', 'Retake with the camera', async () => { await (await import('./camera.js')).show({ doc: d, replace: p.id }); go(d.pages.indexOf(p.id) < 0 ? Math.min(at, d.pages.length - 1) : at); }], ['photo', 'Replace with a photo', async () => { const f = await choose('image/*', false); if (f.length) await swap(d, p.id, f[0]).then(() => go(at)).catch(oops); }], ['save', 'Save this page as a picture', async () => { await leave(); (await import('./export.js')).show([d.id], { only: [p.id], format: 'jpg' }); }, { off: p.kind !== 'img' }], ['copy', 'Duplicate page', async () => { await leave(); const [c] = await DB.copyPages([p.id]); d.pages.splice(at + 1, 0, c); await DB.saveDoc(d); go(at + 1); }],
      ['restore', 'Back to the untouched photo', () => { mark(); p.edit = newEdit(); delete p.words; changed(); drawPanel(); }, { off: p.kind !== 'img', note: b && `Photo ${p.w} × ${p.h} px, ${mb(b.size)}. Page ${w} × ${hh} px` }], ['trash', 'Delete page', async () => { dirty.delete(p.id); const id = p.id; await back(); d.pages = d.pages.filter(i => i !== id); await DB.saveDoc(d); after?.(); toast('Page deleted', 'Undo', async () => { d.pages.splice(at, 0, id); await DB.saveDoc(d); after?.(); }); }, { bad: true }]]);
  }
  go(at);
}
export async function swap(d, id, file) { // put a new photo in the place of an old page
  const { pageFromPhoto } = await import('./actions.js'), i = d.pages.indexOf(id), old = S.pages.get(id), n = await pageFromPhoto(d, file, { at: i, filter: old.edit?.filter, shape: old.edit?.shape, extra: { side: old.side, sheet: old.sheet, phys: old.sheet ? old.phys : undefined } }); await DB.removePages(d, [id]); return n;
}
