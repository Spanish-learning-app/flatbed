import * as DB from './store.js'; import * as Home from './home.js'; import { toast, oops } from './ui.js';
addEventListener('unhandledrejection', e => { if (e.reason?.name !== 'AbortError') oops(e.reason); });
(async () => {
  const ok = await DB.openDb(); try { await DB.load(); } catch (e) { console.error(e); }
  try { history.replaceState({ d: 0 }, ''); } catch { /* sandboxed */ }
  Home.mount(document.getElementById('app')); document.documentElement.classList.add('up');
  if (!ok) toast('This browser is not storing data. Save your PDFs before closing.', null, null, 7000);
  navigator.storage?.persist?.().catch(() => {});
  // get the page finder ready while the home screen is up, so the outline is there when the camera opens
  setTimeout(() => (window.requestIdleCallback || setTimeout)(() => import('./engine.js').then(E => E.finder.call('warm', { net: true, run: true })).catch(() => {})), 900);
  const inClaude = !!window.claude?.use; if ('serviceWorker' in navigator && !inClaude && location.protocol.startsWith('http')) {
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => toast('A new version is ready.', 'Reload', () => location.reload(), 20000), { once: true });
    navigator.serviceWorker.register('./sw.js').then(r => { const look = () => r.update().catch(() => {}); look(); document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); }); }).catch(e => console.warn('no offline copy', e)); // asks for a new version each time the app is opened
    if (new URLSearchParams(location.search).has('shared')) { history.replaceState({ d: 0 }, '', location.pathname); const c = await caches.open('flatbed-shared'), files = []; for (const k of await c.keys()) { const r = await c.match(k), b = await r.blob(); files.push(new File([b], decodeURIComponent(r.headers.get('x-name') || 'shared'), { type: b.type })); await c.delete(k); } if (files.length) Home.took(files); }
  }
  window.launchQueue?.setConsumer(async p => { const f = []; for (const x of p.files || []) f.push(await x.getFile()); if (f.length) Home.took(f); });
  const go = new URLSearchParams(location.search).get('go'); if (go) { history.replaceState({ d: 0 }, '', location.pathname); if (go === 'scan') Home.camera({}).catch(oops); if (go === 'id') Home.camera({ mode: 'id' }).catch(oops); }
  let ask; addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; const b = document.getElementById('install'); if (b && !localStorage.getItem('fb-noinstall')) { b.hidden = false; b.querySelector('.yes').onclick = async () => { b.hidden = true; ask.prompt(); }; b.querySelector('.no').onclick = () => { b.hidden = true; try { localStorage.setItem('fb-noinstall', '1'); } catch { /* */ } }; } });
})();
