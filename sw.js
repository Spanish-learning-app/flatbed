// Keeps a copy of the app on the device so it opens without internet, and receives files shared from other apps.
// APP holds the app's own files and is replaced with every release. LIB holds the big libraries and is kept until they change.
const APP = 'flatbed-9ce3502714', LIB = 'flatbed-lib-053e4551f3', SHARED = 'flatbed-shared', FILES = ["./", "./app.css", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon.svg", "./icons/mask-512.png", "./index.html", "./manifest.webmanifest", "./src/actions.js", "./src/b64.js", "./src/camera.js", "./src/crop.js", "./src/detect.js", "./src/doc.js", "./src/editor.js", "./src/engine.js", "./src/export.js", "./src/follow.js", "./src/geom.js", "./src/home.js", "./src/main.js", "./src/marks.js", "./src/net.js", "./src/ocr.js", "./src/pdfin.js", "./src/pdfout.js", "./src/store.js", "./src/tone.js", "./src/track.js", "./src/ui.js", "./src/wasm.js", "./src/worker.js"], FIRST = ["./vendor/fonts/barlow-latin-400-normal.woff2", "./vendor/fonts/barlow-latin-500-normal.woff2", "./vendor/fonts/barlow-latin-600-normal.woff2", "./vendor/fonts/barlow-latin-ext-400-normal.woff2", "./vendor/fonts/barlow-latin-ext-500-normal.woff2", "./vendor/fonts/barlow-latin-ext-600-normal.woff2", "./vendor/page-net.js"], LATER = ["./vendor/fflate.mjs", "./vendor/heic-to.mjs", "./vendor/ocr/cat.js", "./vendor/ocr/eng.js", "./vendor/ocr/spa.js", "./vendor/ocr/tesseract-core-relaxedsimd-lstm.wasm.js", "./vendor/ocr/tesseract-core-simd-lstm.wasm.js", "./vendor/ocr/tesseract.mjs", "./vendor/ocr/worker.js", "./vendor/pdf-lib.min.mjs", "./vendor/pdfjs/fonts/FoxitDingbats.pfb", "./vendor/pdfjs/fonts/FoxitFixed.pfb", "./vendor/pdfjs/fonts/FoxitFixedBold.pfb", "./vendor/pdfjs/fonts/FoxitFixedBoldItalic.pfb", "./vendor/pdfjs/fonts/FoxitFixedItalic.pfb", "./vendor/pdfjs/fonts/FoxitSerif.pfb", "./vendor/pdfjs/fonts/FoxitSerifBold.pfb", "./vendor/pdfjs/fonts/FoxitSerifBoldItalic.pfb", "./vendor/pdfjs/fonts/FoxitSerifItalic.pfb", "./vendor/pdfjs/fonts/FoxitSymbol.pfb", "./vendor/pdfjs/fonts/LICENSE_FOXIT", "./vendor/pdfjs/fonts/LICENSE_LIBERATION", "./vendor/pdfjs/fonts/LiberationSans-Bold.ttf", "./vendor/pdfjs/fonts/LiberationSans-BoldItalic.ttf", "./vendor/pdfjs/fonts/LiberationSans-Italic.ttf", "./vendor/pdfjs/fonts/LiberationSans-Regular.ttf", "./vendor/pdfjs/pdf.min.mjs", "./vendor/pdfjs/pdf.worker.min.mjs", "./vendor/pdfjs/wasm/jbig2.wasm", "./vendor/pdfjs/wasm/jbig2_nowasm_fallback.js", "./vendor/pdfjs/wasm/openjpeg.wasm", "./vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js", "./vendor/pdfjs/wasm/qcms_bg.wasm"];
const fresh = u => new Request(u, { cache: 'reload' });
async function keep(c, u) { // take a library from the first release's copy if it is there, else download it
  if (await c.match(u)) return; const old = '053e4551f3' === '053e4551f3' && await caches.has('flatbed-a5fffe1a31') && await (await caches.open('flatbed-a5fffe1a31')).match(u); if (old) await c.put(u, old); else await c.add(fresh(u));
}
self.addEventListener('install', e => e.waitUntil((async () => {
  const lib = await caches.open(LIB); for (const u of FIRST) await keep(lib, u); const app = await caches.open(APP); await app.addAll(FILES.map(fresh)); if (await caches.has('flatbed-a5fffe1a31')) for (const u of LATER) await keep(lib, u).catch(() => {}); await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('flatbed-') && k !== APP && k !== LIB && k !== SHARED) await caches.delete(k); await self.clients.claim();
  const lib = await caches.open(LIB); for (const u of LATER) await keep(lib, u).catch(() => {}); // the large parts: text recognition, PDF reading
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin) return;
  if (e.request.method === 'POST' && u.pathname.endsWith('/share')) return e.respondWith((async () => {
    const f = await e.request.formData(), c = await caches.open(SHARED); let i = 0; for (const x of f.getAll('files')) if (x instanceof File) await c.put(`./shared/${Date.now()}-${i++}`, new Response(x, { headers: { 'content-type': x.type, 'x-name': encodeURIComponent(x.name) } }));
    return Response.redirect('./?shared=1', 303);
  })());
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const page = e.request.mode === 'navigate', app = await caches.open(APP), lib = await caches.open(LIB), hit = await app.match(page ? './index.html' : e.request, { ignoreSearch: true }) || await lib.match(e.request, { ignoreSearch: true }); if (hit) return hit;
    const r = await fetch(e.request); if (r.ok && r.status === 200) (u.pathname.includes('/vendor/') ? lib : app).put(e.request, r.clone()); return r;
  })());
});
