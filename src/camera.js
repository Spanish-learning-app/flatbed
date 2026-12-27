import * as DB from './store.js'; import * as E from './engine.js';
import { h, icon, ib, btn, screen, layer, back, toast, oops, url, busy } from './ui.js';
import { choose, pageFromPhoto } from './actions.js'; import { Follower } from './follow.js'; import { mul, inv, apply } from './track.js'; import * as Home from './home.js';
const S = DB.S, MODES = { doc: 'Document', id: 'ID card', passport: 'Passport', book: 'Book', photo: 'Photo' };
const PH = { id: { w: 85.6, h: 53.98 }, passport: { w: 125, h: 88 } };

export function show(o = {}) {
  return new Promise(res => {
    let mode = o.mode || 'doc', doc = o.doc || null, made = false, alive = true, stream, track, cap, big = null, torch = false, shots = 0, side = 0, sheetId = null, got = [], jobs = Promise.resolve(), pending = 0;
    const F = new Follower(); let lastSig = null, armed = true, shotSig = null, taking = false;
    const v = h('video', { playsinline: true, muted: true, autoplay: true }), ov = h('canvas', { class: 'over' }), tip = h('p', { class: 'tip', role: 'status' }, 'Starting the camera…'), stage = h('div', { class: 'stage cam' }, v, ov, tip);
    const tb = ib('flash', 'Light', async () => { torch = !torch; try { await track.applyConstraints({ advanced: [{ torch }] }); tb.setAttribute('aria-pressed', String(torch)); } catch { toast('This camera has no light.'); } }), gb = ib('grid', 'Grid', () => { S.set.grid = !S.set.grid; DB.saveSet(); gb.setAttribute('aria-pressed', String(S.set.grid)); draw(); }), ab = btn('auto', 'Auto', () => { S.set.auto = !S.set.auto; DB.saveSet(); ab.setAttribute('aria-pressed', String(S.set.auto)); toast(S.set.auto ? 'Takes the picture when the page is steady' : 'You press the button'); });
    gb.setAttribute('aria-pressed', String(S.set.grid)); ab.setAttribute('aria-pressed', String(S.set.auto)); tb.hidden = true;
    const modes = h('div', { class: 'modes scroll', role: 'radiogroup', 'aria-label': 'What are you scanning?' }), shut = h('button', { type: 'button', class: 'shutter', 'aria-label': 'Take picture', id: 'shutter', onclick: () => shoot(), disabled: true }, h('i')), pile = h('button', { type: 'button', class: 'pile', 'aria-label': 'Pages taken', onclick: () => back() }), fin = btn('check', 'Done', () => back(), { class: 'main', id: 'camdone' }); fin.hidden = pile.hidden = true;
    const el = screen('dark camera', h('header', { class: 'bartop' }, ib('close', 'Close camera', () => back()), h('span', { class: 'gap' }), tb, gb, ab, !window.claude?.use && ib('camera', 'Use the phone’s own camera app', phoneApp)), stage, h('footer', null, modes, h('div', { class: 'shoot' }, h('div', { class: 'l' }, pile), shut, h('div', { class: 'r' }, fin))));
    layer(async () => {
      alive = false; stop(); el.remove(); E.tracker.fail('closed'); if (pending) { const b = busy('Finishing the last page'); await jobs; b.end(); }
      if (doc && made && !doc.pages.length) { await DB.dropDoc(doc.id); doc = null; } if (doc && doc.pages.length) await DB.saveDoc(doc); res(doc); window.__doc?.draw(); Home.draw(); if (made && doc) setTimeout(() => Home.openDoc(doc.id), 30);
    });
    drawModes(); start(); E.finder.call('warm', { net: true, run: true }).catch(() => {});
    const ro = new ResizeObserver(size); ro.observe(stage); addEventListener('visibilitychange', vis);
    function vis() { if (!alive) return removeEventListener('visibilitychange', vis); if (document.hidden) stop(); else if (!stream) start(); }
    function stop() { stream?.getTracks().forEach(t => t.stop()); stream = null; shut.disabled = true; }
    function drawModes() { modes.replaceChildren(...(o.replace ? [] : Object.entries(MODES).map(([k, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === mode), onclick: () => { mode = k; side = 0; sheetId = null; armed = true; F.clear(); drawModes(); say(); draw(); } }, t)))); modes.querySelector('[aria-checked=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }
    let saidAt = 0; function say(t, soft) { const now = performance.now(); if (soft && now - saidAt < 450) return; const x = t || (mode === 'id' ? (side ? 'Now the back of the card' : 'Front of the card') : mode === 'passport' ? 'The page with your photo' : mode === 'book' ? 'Open the book flat, both pages in view' : mode === 'photo' ? 'Takes the whole picture, no cropping' : 'Point the camera at the page'); if (x !== tip.textContent) { tip.textContent = x; saidAt = now; } }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) return none('This browser does not give web pages the camera.');
      const shotApi = 'ImageCapture' in window; // full-size stills come from takePhoto; the preview can then stay light
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: shotApi ? 1920 : 4096 }, height: { ideal: shotApi ? 1440 : 3072 }, frameRate: { ideal: 30 } } }); }
      catch (e) { return none(window.claude?.use ? 'Claude did not give this page the camera, and the Claude phone app never does. Take the photos with your camera app, then choose them here: the edges are still found for you.' : e.name === 'NotAllowedError' ? 'The camera is not allowed here. Allow it in the browser’s site settings (the icon left of the address), then open the camera again.' : e.name === 'NotFoundError' ? 'No camera was found on this device.' : 'The camera could not start. Another app may be using it.'); }
      if (!alive) return stop(); track = stream.getVideoTracks()[0]; v.srcObject = stream; await v.play().catch(() => {});
      const c = track.getCapabilities?.() || {}; tb.hidden = !c.torch; try { if (c.focusMode?.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch { /* fixed focus */ }
      cap = null; big = null; if (shotApi) try { cap = new ImageCapture(track); const pc = await cap.getPhotoCapabilities(); if (pc.imageWidth?.max) big = { imageWidth: pc.imageWidth.max, imageHeight: pc.imageHeight.max }; } catch { /* use defaults */ }
      shut.disabled = false; size(); say(); pump();
    }
    function none(t) { if (!alive) return; tip.remove(); stage.replaceChildren(h('div', { class: 'nocam' }, icon('camera', 44), h('p', null, t), !window.claude?.use && btn('camera', 'Use the phone’s camera app', phoneApp, { class: 'main' }), btn('photo', 'Choose photos', fromGallery, { class: window.claude?.use ? 'main' : '' }))); }
    async function phoneApp() { const f = await choose('image/*', false, true); for (const x of f) queue(x); }
    async function fromGallery() { const f = await choose('image/*', !o.replace && mode !== 'id'); for (const x of f) queue(x); }

    // ---- live edges
    let box = { x: 0, y: 0, w: 1, h: 1 };
    function size() { const R = stage.getBoundingClientRect(), d = devicePixelRatio || 1; ov.width = R.width * d; ov.height = R.height * d; const vw = v.videoWidth || 3, vh = v.videoHeight || 4, s = Math.min(R.width / vw, R.height / vh); box = { w: vw * s, h: vh * s }; box.x = (R.width - box.w) / 2; box.y = (R.height - box.h) / 2; draw(); } v.addEventListener('resize', size);
    const LIM = { doc: .28, book: .28, id: .07, passport: .1 }; // how much of the picture the page must fill before it is taken by itself
    let fid = 0, trk = false, net = false, fails = 0, spot = null, shotAt = null, sigAt = null, lastAt = null, shotT = 0, goneAt = 0, disturbed = false;
    function pump() { // once per video frame
      if (!alive || !stream) return; v.requestVideoFrameCallback ? v.requestVideoFrameCallback(pump) : requestAnimationFrame(pump);
      if (v.readyState < 2 || trk || fails > 5) return; if (mode === 'photo') { if (F.q) F.clear(); draw(); return; }
      const id = ++fid, t = performance.now(), W = v.videoWidth, H = v.videoHeight, shrink = m => ({ resizeWidth: Math.round(W * m / Math.max(W, H) / 4) * 4, resizeHeight: Math.round(H * m / Math.max(W, H) / 4) * 4, resizeQuality: 'low' }); trk = true;
      if (!net) { net = true; createImageBitmap(v, shrink(512)).then(bm => E.finder.call('frame', { bm }, [bm])).then(r => { if (!alive) return; fails = 0; lastSig = r.sig; lastAt = F.hist.get(id); F.found(id, r.quad, r.conf, r.area, r.area > (mode === 'doc' || mode === 'book' ? .08 : .04) ? .66 : 2); swapped(r.sig, lastAt); }).catch(e => { if (++fails > 5) console.warn('live edges off', e); }).finally(() => { net = false; }); }
      createImageBitmap(v, shrink(256)).then(bm => E.tracker.call('track', { bm }, [bm])).catch(() => null).then(T => { trk = false; if (!alive) return; F.frame(id, T, t, W / H); if (!armed && (!T || T[6] < .5)) disturbed = true; draw(); judge(t); });
    }
    // After a shot, wait until there is something new to take: the page left, the phone moved on, or the sheet was swapped
    function rearm() { armed = true; disturbed = false; shotAt = null; F.still = 0; F.anchor = null; }
    const inner = () => { if (!F.q) return null; const X = F.q.map(p => p[0]), Y = F.q.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), e = Math.max(...Y), i = (b - a) * .12, j = (e - c) * .12; return [a + i, b - i, c + j, e - j]; };
    function swapped(sig, now) { // compares the page now with the page at the shot, allowing for how the phone moved in between
      if (armed || !F.q || F.still < 200) return; if (!shotSig || !spot || performance.now() - shotT < 1300) { shotSig = sig; sigAt = now; spot = inner(); disturbed = false; return; } const M = sigAt && now && sigAt[0] === now[0] ? mul(sigAt[1], inv(now[1])) : null, at = (x, y) => shotSig[Math.min(15, Math.max(0, y)) * 16 + Math.min(15, Math.max(0, x))]; let s = 0, n = 0;
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const [u, w] = M ? apply(M, [(x + .5) / 16, (y + .5) / 16]) : [(x + .5) / 16, (y + .5) / 16]; if (u < spot[0] || u > spot[1] || w < spot[2] || w > spot[3]) continue; const X = u * 16 - .5, Y = w * 16 - .5, i = Math.floor(X), j = Math.floor(Y), f = X - i, g = Y - j; s += Math.abs(sig[y * 16 + x] - ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g)); n++; }
      const d = n ? s / n : 0; if (d > (disturbed ? (M ? 3.4 : 5.5) : mode === 'id' ? 6 : 10)) rearm(); else if (d < (M ? 2.6 : 4.5)) { shotSig = sig; sigAt = now; spot = inner(); } // same page: follow slow drift of hand and light
    }
    function judge(t) {
      const q = F.q; if (!armed) { goneAt = q ? 0 : goneAt || t; if (goneAt && t - goneAt > 350) rearm(); else if (shotAt && q) { if (shotAt.run !== F.run) shotAt = { run: F.run, C: F.C }; const M = mul(F.C, inv(shotAt.C)), c = apply(M, [.5, .5]); if (Math.hypot(c[0] - .5, c[1] - .5) > .4) rearm(); } }
      const near = q && F.area > (LIM[mode] || .28), auto = S.set.auto && armed && near && F.conf > .78 && !taking, p = auto ? Math.min(1, F.steady / 480) : 0; shut.style.setProperty('--p', p.toFixed(2));
      if (!taking) say(!q ? null : !armed ? (mode === 'id' ? (side ? 'Turn the card over' : null) : 'Got it. Next page, or press Done') : !near ? 'Move closer' : S.set.auto ? 'Hold still' : 'Page found', true);
      if (p >= 1) shoot();
    }
    function draw() {
      const d = devicePixelRatio || 1, x = ov.getContext('2d'), shown = mode === 'photo' ? null : F.shown(); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, ov.width, ov.height);
      if (S.set.grid) { x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1; x.beginPath(); for (const k of [1 / 3, 2 / 3]) { x.moveTo(box.x + box.w * k, box.y); x.lineTo(box.x + box.w * k, box.y + box.h); x.moveTo(box.x, box.y + box.h * k); x.lineTo(box.x + box.w, box.y + box.h * k); } x.stroke(); }
      if ((mode === 'id' || mode === 'passport') && !shown) { const r = mode === 'id' ? 1.586 : 1.42, w = Math.min(box.w * .84, box.h * .7 * r), hh = w / r; x.strokeStyle = 'rgba(255,255,255,.8)'; x.setLineDash([10, 8]); x.lineWidth = 2; x.beginPath(); x.roundRect(box.x + (box.w - w) / 2, box.y + (box.h - hh) / 2, w, hh, 12); x.stroke(); x.setLineDash([]); }
      if (!shown) return; const L = shown.map(p => [box.x + Math.min(1, Math.max(0, p[0])) * box.w, box.y + Math.min(1, Math.max(0, p[1])) * box.h]); x.beginPath(); L.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.fillStyle = armed ? 'rgba(255,217,74,.18)' : 'rgba(255,255,255,.08)'; x.fill(); x.strokeStyle = armed ? '#ffd94a' : 'rgba(255,255,255,.7)'; x.lineWidth = 3; x.lineJoin = 'round'; x.stroke();
      if (mode === 'book') { const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], wide = Math.hypot(L[1][0] - L[0][0], L[1][1] - L[0][1]) > Math.hypot(L[3][0] - L[0][0], L[3][1] - L[0][1]), a = wide ? m(L[0], L[1]) : m(L[0], L[3]), b = wide ? m(L[3], L[2]) : m(L[1], L[2]); x.setLineDash([8, 6]); x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); x.setLineDash([]); }
    }

    // ---- taking it
    async function shoot() {
      if (taking || !stream) return; taking = true; shut.disabled = true; say('Taking the picture. Hold still'); navigator.vibrate?.(20); let blob = null;
      if (cap) for (const s of big ? [big, undefined] : [undefined]) { try { blob = await Promise.race([cap.takePhoto(s), new Promise((_, n) => setTimeout(() => n(new Error('slow')), 7000))]); if (blob?.size) break; } catch { blob = null; } }
      if (!blob?.size) { const c = h('canvas', { width: v.videoWidth, height: v.videoHeight }); c.getContext('2d').drawImage(v, 0, 0); blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 1)); }
      stage.classList.remove('snap'); void stage.offsetWidth; stage.classList.add('snap'); taking = false; armed = false; goneAt = 0; shotT = performance.now(); shotSig = lastSig; sigAt = lastAt; shotAt = { run: F.run, C: F.C }; disturbed = false; spot = inner(); F.still = 0; if (!alive) return; shut.disabled = !stream; queue(blob);
    }
    function queue(blob) {
      pending++; shots++; const my = { side, sheet: null }; const isId = mode === 'id' || mode === 'passport', m = mode; if (isId) { sheetId ||= DB.uid(); my.sheet = sheetId; my.name = mode === 'id' ? (side ? 'Back' : 'Front') : null; }
      if (mode === 'id') { side = side ? 0 : 1; if (!side) sheetId = null; } else if (isId) sheetId = null; pileUp(); say(isId || o.replace ? null : 'Got it. Next page, or press Done');
      jobs = jobs.then(async () => {
        try {
          if (o.replace) { const { swap } = await import('./editor.js'); const n = await swap(doc, o.replace, blob); o.replace = n[0].id; }
          else { if (!doc) { doc = await DB.newDoc({ name: (isId ? MODES[m] : 'Scan') + ' ' + DB.stamp(), ...(isId ? { paper: 'a4', idLayout: 'real' } : {}) }); made = true; } const P = await pageFromPhoto(doc, blob, { mode: isId ? 'id' : m, shape: isId ? m : undefined, extra: isId ? { side: my.name, sheet: my.sheet, phys: PH[m] } : undefined }); got.push(...P); }
        } catch (e) { oops(e); } pending--; pileUp();
      });
      if (o.replace || (mode === 'id' && !side) || mode === 'passport') jobs.then(() => alive && back());
    }
    function pileUp() { const l = got[got.length - 1]; pile.hidden = fin.hidden = !shots || !!o.replace; pile.replaceChildren(...(l?.thumb ? [h('img', { src: url(l.thumb), alt: '' })] : []), h('b', null, pending ? '…' : String(got.length))); }
  });
}
