// Small building blocks: elements, icons, layers that obey the phone's Back button, sheets, toasts.
export function h(tag, props, ...kids) {
  const svg = tag === 'svg' || tag === 'path', e = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.setAttribute('class', v); else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b); else if (!svg && k in e && k !== 'list' && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e;
}
export const fill = (e, ...k) => { e.replaceChildren(...k.flat(9).filter(x => x != null && x !== false)); return e; };
export const $ = (s, r = document) => r.querySelector(s);
const P = {
  back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', more: 'M12 5.5v.01M12 12v.01M12 18.5v.01', plus: 'M12 5v14M5 12h14', check: 'M5 12.5l4.5 4.5L19 7.5', search: 'M11 4.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM16 16l4 4',
  scan: 'M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M4 12h16', photo: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9v.01', id: 'M3 6h18v12H3zM8 10a1.6 1.6 0 100 .01M5.7 15c.5-1.6 4.1-1.6 4.6 0M14 10.5h4M14 14h4', file: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 15.5h5',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7M10.5 10.5v6M13.5 10.5v6', share: 'M12 15V4M8 7.5L12 3.5l4 4M6 11v8.5h12V11', save: 'M12 4v11M8 11.5l4 4 4-4M5 19.5h14', crop: 'M7 3v14h14M3 7h14v14', wand: 'M5 19L15 9M13.5 7.5l3 3M18 3v4M16 5h4M8 4v3M6.5 5.5h3M19 14v3M17.5 15.5h3', sliders: 'M4 7h8M16 7h4M14 4.8v4.4M4 12h3M11 12h9M9 9.8v4.4M4 17h9M17 17h3M15 14.8v4.4',
  turn: 'M19 12a7 7 0 11-2.2-5.1M17.5 3v4.2h-4.2', pen: 'M4 20l1-4L16.5 4.5l3 3L8 19zM14.5 6.5l3 3', text: 'M5 6.5V5h14v1.5M12 5v14M9.5 19h5', read: 'M4 7V4.5h2.5M17.5 4.5H20V7M20 17v2.5h-2.5M6.5 19.5H4V17M8 9h8M8 12h8M8 15h5', camera: 'M4 7.5h3.5L9 5h6l1.5 2.5H20V19H4zM12 10a3.3 3.3 0 100 6.6 3.3 3.3 0 000-6.6z',
  flash: 'M13 3L6 13.5h5L10.5 21 18 10h-5.5z', grid: 'M4 4h16v16H4zM9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16', folder: 'M3.5 6h6l2 2.5h9V19h-17z', merge: 'M5 4h6v7H5zM13 13h6v7h-6zM8 14v3.5h3M11.5 16l-1.8 1.7 1.8 1.7', split: 'M6 4h12v6H6zM6 14h12v6H6zM3 12h2M8 12h2M13 12h2M18 12h2', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', copy: 'M9 8h10v12H9zM5 16V4h10', print: 'M7 9V4h10v5M7 16H4V9h16v7h-3M7 13.5h10V20H7z', undo: 'M8 5L4 9l4 4M4 9h9.5a5.5 5.5 0 010 11H8', pages: 'M4 4h6.5v7H4zM13.5 4H20v7h-6.5zM4 14h6.5v6H4zM13.5 14H20v6h-6.5z',
  sheet: 'M6 3h12v18H6zM9 7h6M9 17h6', mark: 'M9 14l-3 3v2h4l1-1M9 14l7.5-8.5 3 2.7L12 17zM9 14l3 3', cover: 'M4 8h16v8H4z', sign: 'M3 17c3-1 5.5-9 7.5-10s1 5-1 8 1 3 3-.5 2 .5 2.5 1.5 2-.5 5-1.5M4 20.5h16', stamp: 'M4 18L18 4M8 20L20 8M4 11l7-7', left: 'M14 6l-6 6 6 6', right: 'M10 6l6 6-6 6', sort: 'M7 5v13M4 15l3 3 3-3M14 6h7M14 11h5M14 16h3', list: 'M4 6h16M4 12h16M4 18h16', gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8', eye: 'M3 12c3-5 6-6.5 9-6.5s6 1.500 9 6.500c-3 5-6 6.500-9 6.500S6 17 3 12zM12 9.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5z', auto: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 15.500l3-7.500 3 7.500M10 13h4', whole: 'M4 4h16v16H4z', move: 'M12 3v18M3 12h18M12 3L9.500 5.500M12 3l2.500 2.500M12 21l-2.500-2.500M12 21l2.500-2.500M3 12l2.500-2.500M3 12l2.500 2.500M21 12l-2.500-2.500M21 12l-2.500 2.500', restore: 'M5 12a7 7 0 107-7c-2.500 0-4.500 1.200-6 3M5.500 3.500V8H10', book: 'M12 6c-2-1.500-5-1.500-8-1v13c3-.5 6-.5 8 1 2-1.500 5-1.500 8-1V5c-3-.5-6-.5-8 1zM12 6v13'
};
export function icon(n, s = 24) { const e = h('svg', { viewBox: '0 0 24 24', width: s, height: s, class: 'ic', 'aria-hidden': 'true' }); e.append(h('path', { d: P[n] || P.file })); return e; }
export const btn = (ic, label, on, o = {}) => h('button', { type: 'button', class: 'b ' + (o.class || ''), onclick: on, 'aria-label': o.iconOnly ? label : null, title: o.iconOnly ? label : null, disabled: o.disabled || null, id: o.id }, ic && icon(ic, o.size || 24), !o.iconOnly && h('span', null, label));
export const ib = (ic, label, on, o = {}) => btn(ic, label, on, { iconOnly: true, ...o, class: 'ib ' + (o.class || '') });

// ---- layers and the Back button
const stack = []; let wait = [], ignore = 0;
addEventListener('popstate', async e => {
  const d = (e.state && e.state.d) || 0; while (stack.length > d) { const l = stack.pop(); try { await l.close(); } catch (x) { console.error(x); } }
  const w = wait; wait = []; w.forEach(f => f());
});
export function layer(close) { stack.push({ close }); try { history.pushState({ d: stack.length }, ''); } catch { /* history not available */ } return stack.length; }
export function back(n = 1) { n = Math.min(n, stack.length); if (!n) return Promise.resolve(); return new Promise(r => { let fin = false; const f = () => { if (!fin) { fin = true; r(); } }; wait.push(f); history.go(-n); setTimeout(async () => { if (!fin && history.state?.d === undefined) { while (n-- > 0 && stack.length) await stack.pop().close(); } f(); }, 700); }); }
export const depth = () => stack.length;
export const backTo = d => back(stack.length - d);

export function screen(cls, ...kids) { // a full-screen page on top of the others
  const e = h('section', { class: 'screen ' + cls }, ...kids); document.body.append(e); return e;
}
export function sheet(title, content, o = {}) {
  const dlg = h('dialog', { class: 'sheet ' + (o.class || ''), 'aria-label': title }); let res, val;
  const p = new Promise(r => res = r), api = { el: dlg, done: p, close: v => { val = v; return back(); } };
  dlg.append(h('header', null, h('h2', null, title), ib('close', 'Close', () => api.close())), h('div', { class: 'body' }, typeof content === 'function' ? content(api) : content));
  dlg.addEventListener('cancel', e => { e.preventDefault(); api.close(); }); dlg.addEventListener('click', e => { if (e.target === dlg) api.close(); });
  document.body.append(dlg); dlg.showModal(); layer(() => { dlg.close(); dlg.remove(); o.onclose?.(); res(val); }); return api;
}
export const menu = (title, items) => sheet(title, s => h('div', { class: 'menu' }, items.filter(Boolean).map(([ic, label, fn, o = {}]) => h('button', { type: 'button', class: o.bad ? 'bad' : '', disabled: o.off || null, onclick: async () => { await s.close(); fn(); } }, icon(ic), h('span', null, label, o.note && h('small', null, o.note))))));
export function ask(title, o = {}) { // text prompt -> string or undefined
  return sheet(title, s => { const i = h('input', { type: o.type || 'text', id: 'ask', value: o.value || '', placeholder: o.placeholder || '', autocomplete: 'off', 'aria-label': title }); setTimeout(() => { i.focus(); i.select(); }, 60);
    return h('form', { onsubmit: e => { e.preventDefault(); if (i.value.trim() || o.empty) s.close(i.value.trim()); } }, o.text && h('p', null, o.text), i, o.list && h('div', { class: 'chips wrap' }, o.list.map(x => h('button', { type: 'button', class: 'chip', onclick: () => s.close(x) }, x))), h('div', { class: 'row end' }, h('button', { class: 'b main', type: 'submit' }, o.ok || 'Save'))); }).done;
}
export const sure = (title, text, ok, bad = true) => sheet(title, s => [h('p', null, text), h('div', { class: 'row end' }, btn(null, 'Cancel', () => s.close()), btn(null, ok, () => s.close(true), { class: bad ? 'bad' : 'main' }))]).done;
let tt; export function toast(msg, act, fn, ms) {
  $('.toast')?.remove(); clearTimeout(tt); const e = h('div', { class: 'toast', role: 'status' }, h('span', null, msg), act && h('button', { type: 'button', onclick: () => { e.remove(); fn(); } }, act)); (([...document.querySelectorAll('dialog[open]')].pop()) || document.body).append(e); tt = setTimeout(() => e.remove(), ms || (act ? 7000 : 3600));
}
export const oops = e => { console.error(e); let m = String(e && e.message || e); if (/decode|source image|InvalidState/i.test(m)) m = 'This file could not be opened as a picture.'; if (m === 'memory') m = 'This photo is too large for the memory this device has free. Close other tabs and try again.'; toast(m, null, null, 6000); };
export function busy(text) { // progress over everything
  const t = h('p', null, text), bar = h('i'), e = h('div', { class: 'busy', role: 'status' }, h('div', null, h('div', { class: 'lamp' }), t, h('div', { class: 'bar' }, bar))); document.body.append(e); const d = document.querySelector('dialog[open]'); if (d) d.append(e);
  return { set(s, f) { if (s) t.textContent = s; if (f != null) bar.style.width = Math.round(f * 100) + '%'; }, end() { e.remove(); } };
}
export const mb = n => n < 1e5 ? Math.max(1, Math.round(n / 1000)) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB';
export function when(t) { const d = new Date(t), n = new Date(), day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()), k = Math.round((day(n) - day(d)) / 864e5), hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return k === 0 ? 'today ' + hm : k === 1 ? 'yesterday ' + hm : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }); }
const urls = new WeakMap(); export const url = b => { let u = urls.get(b); if (!u) urls.set(b, u = URL.createObjectURL(b)); return u; };
export const field = (label, el, note) => h('label', { class: 'field' }, h('span', null, label), el, note && h('small', null, note));
export const pick = (opts, val, on, id) => h('select', { id, onchange: e => on(e.target.value) }, Object.entries(opts).map(([k, v]) => h('option', { value: k, selected: k === val || null }, v)));
export const flip = (label, val, on, note, id) => h('label', { class: 'flip' }, h('span', null, label, note && h('small', null, note)), h('input', { type: 'checkbox', role: 'switch', id, checked: !!val, onchange: e => on(e.target.checked) }));
export const seg = (opts, val, on, label) => { const e = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }); const draw = v => e.replaceChildren(...Object.entries(opts).map(([k, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === v), onclick: () => { draw(k); on(k); } }, t))); draw(val); return e; };
