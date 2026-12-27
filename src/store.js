// Everything lives in this browser (IndexedDB). Photos are kept untouched; edits are stored as settings beside them.
import { newEdit } from './geom.js';
let D = null; const mem = { docs: new Map(), pages: new Map(), blobs: new Map(), kv: new Map() };
const req = r => new Promise((a, b) => { r.onsuccess = () => a(r.result); r.onerror = () => b(r.error); });
export async function openDb() {
  try {
    const r = indexedDB.open('flatbed', 1); r.onupgradeneeded = () => { for (const s of ['docs', 'pages', 'blobs', 'kv']) r.result.createObjectStore(s); };
    D = await req(r); D.onversionchange = () => D.close();
  } catch { D = null; }
  return !!D;
}
export const persistent = () => !!D;
const st = (s, m = 'readonly') => D.transaction(s, m).objectStore(s);
export const get = (s, k) => D ? req(st(s).get(k)) : Promise.resolve(mem[s].get(k));
export async function put(s, k, v) { if (!D) return void mem[s].set(k, v); try { await req(st(s, 'readwrite').put(v, k)); } catch (e) { if (/quota/i.test(e && e.name)) throw new Error('This device is out of space for new scans. Delete some documents or free up storage, then try again.'); throw e; } }
export const del = (s, k) => D ? req(st(s, 'readwrite').delete(k)) : Promise.resolve(mem[s].delete(k));
const all = s => D ? req(st(s).getAll()) : Promise.resolve([...mem[s].values()]);
const keys = s => D ? req(st(s).getAllKeys()) : Promise.resolve([...mem[s].keys()]);

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const S = { docs: new Map(), pages: new Map(), set: { filter: 'auto', auto: true, grid: false, paper: 'auto', sort: 'updated', view: 'list', langs: ['eng', 'spa'], signs: [], numbers: false } };
export async function load() {
  for (const d of await all('docs')) S.docs.set(d.id, d); for (const p of await all('pages')) S.pages.set(p.id, p);
  Object.assign(S.set, await get('kv', 'settings') || {});
  const old = Date.now() - 30 * 864e5; for (const d of [...S.docs.values()]) if (d.deleted && d.deleted < old) await dropDoc(d.id);
  // forget photos no page uses any more
  const used = new Set([...S.pages.values()].map(p => p.src)), alive = new Set([...S.docs.values()].flatMap(d => d.pages));
  for (const p of [...S.pages.values()]) if (!alive.has(p.id)) { S.pages.delete(p.id); await del('pages', p.id); }
  for (const k of await keys('blobs')) if (!used.has(k)) await del('blobs', k);
}
export const saveSet = () => put('kv', 'settings', S.set).catch(() => {});
export const saveDoc = (d, touch = true) => { if (touch) d.updated = Date.now(); S.docs.set(d.id, d); return put('docs', d.id, d); };
export const savePage = p => { S.pages.set(p.id, p); return put('pages', p.id, p); };
export const pagesOf = d => d.pages.map(i => S.pages.get(i)).filter(Boolean);
export async function newDoc(o = {}) {
  const d = { id: uid(), name: freeName(o.name || 'Scan ' + stamp()), folder: '', created: Date.now(), updated: Date.now(), pages: [], paper: S.set.paper, orient: 'auto', margin: 0, ...o, }; d.name = freeName(o.name || d.name, d.id); await saveDoc(d); return d;
}
const two = v => String(v).padStart(2, '0');
export const stamp = (t = new Date()) => `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())} ${two(t.getHours())}.${two(t.getMinutes())}`;
export function freeName(n, id) { const has = x => [...S.docs.values()].some(d => d.id !== id && !d.deleted && d.name.toLowerCase() === x.toLowerCase()); if (!has(n)) return n; let i = 2; while (has(`${n} (${i})`)) i++; return `${n} (${i})`; }
export const addBlob = async b => { const k = uid(); await put('blobs', k, b); return k; };
export const blobOf = async p => { const b = await get('blobs', p.src); if (!b) throw new Error('The original photo of this page is missing from storage.'); return b; };
export async function addPage(d, o, at) { const p = { id: uid(), kind: 'img', edit: newEdit(), ...o }; await savePage(p); at == null ? d.pages.push(p.id) : d.pages.splice(at, 0, p.id); await saveDoc(d); return p; }
export async function removePages(d, ids) { d.pages = d.pages.filter(i => !ids.includes(i)); await saveDoc(d); for (const i of ids) { S.pages.delete(i); await del('pages', i); } }
export async function copyPages(ids) { const out = [], sheets = {}; for (const i of ids) { const p = S.pages.get(i); if (!p) continue; const c = { ...p, id: uid(), edit: structuredClone(p.edit) }; if (p.sheet) c.sheet = sheets[p.sheet] ||= uid(); await savePage(c); out.push(c.id); } return out; }
export async function dropDoc(id) { const d = S.docs.get(id); if (!d) return; for (const i of d.pages) { S.pages.delete(i); await del('pages', i); } S.docs.delete(id); await del('docs', id); }
