// A small PDF writer. Pictures are streamed in as they are: an untouched JPEG goes into the PDF byte for byte,
// black & white pages go in as 1-bit lossless, and nothing is held in memory twice, so long documents are fine.
const enc = s => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; };
const n = v => (Math.round(v * 1000) / 1000).toString();
const hex16 = s => 'FEFF' + [...Array(s.length).keys()].map(i => s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase()).join('');
export const MM = 72 / 25.4;

// Read size, colour channels, orientation and colour profile; drop camera metadata (place, phone model) without touching the picture
export async function readJpeg(blob) {
  const b = new Uint8Array(await blob.arrayBuffer()); if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let p = 2, w, h, nc, bits, orient = 1; const keep = [[0, 2]], icc = [];
  const u16 = o => b[o] << 8 | b[o + 1];
  while (p < b.length) {
    if (b[p] !== 0xff) return null; const m = b[p + 1]; if (m === 0xff) { p++; continue; }
    if (m === 0xd9) { keep.push([p, p + 2]); break; }
    const len = u16(p + 2), end = p + 2 + len;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { bits = b[p + 4]; h = u16(p + 5); w = u16(p + 7); nc = b[p + 9]; if (m > 0xc2) return null; }
    if (m === 0xe1 && b[p + 4] === 0x45 && b[p + 5] === 0x78) { // Exif
      const t = p + 10, le = b[t] === 0x49, r16 = o => le ? b[o] | b[o + 1] << 8 : u16(o), r32 = o => le ? (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0 : (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0;
      const d = t + r32(t + 4); if (d + 2 < end) for (let i = 0, k = r16(d); i < k && d + 2 + i * 12 + 12 <= end; i++) if (r16(d + 2 + i * 12) === 0x112) orient = r16(d + 2 + i * 12 + 8) || 1;
    }
    if (m === 0xe2 && b[p + 4] === 0x49 && b[p + 5] === 0x43 && b[p + 6] === 0x43) icc[b[p + 16] - 1] = b.slice(p + 18, end);
    if (!(m >= 0xe1 && m <= 0xef && m !== 0xee) && m !== 0xfe) keep.push([p, end]);
    p = end;
    if (m === 0xda) { const s = p; while (p < b.length - 1 && !(b[p] === 0xff && b[p + 1] !== 0 && !(b[p + 1] >= 0xd0 && b[p + 1] <= 0xd7) && b[p + 1] !== 0xff)) p++; if (p >= b.length - 1) p = b.length; keep.push([s, p]); }
  }
  if (!w || !h) return null;
  return { w, h, nc, bits, orient, icc: icc.length && icc.every(Boolean) ? icc : null, body: new Blob(keep.map(([a, z]) => b.subarray(a, z))) };
}
export async function readPng(blob) {
  const b = new Uint8Array(await blob.arrayBuffer()), v = new DataView(b.buffer); if (v.getUint32(0) !== 0x89504e47) return null;
  let p = 8, H, plte = null, alpha = false; const idat = [];
  while (p < b.length) { const len = v.getUint32(p), t = String.fromCharCode(...b.subarray(p + 4, p + 8)), d = b.subarray(p + 8, p + 8 + len); if (t === 'IHDR') H = { w: v.getUint32(p + 8), h: v.getUint32(p + 12), bits: d[8], ct: d[9], lace: d[12] }; if (t === 'PLTE') plte = d; if (t === 'tRNS') alpha = true; if (t === 'IDAT') idat.push(d); if (t === 'IEND') break; p += len + 12; }
  if (!H || H.lace || alpha || H.ct > 3) return null; return { ...H, nc: H.ct === 2 ? 3 : 1, plte, body: new Blob(idat) };
}
const W1 = '278278355556556889667191333333389584278333278278556556556556556556556556556556278278584584584556';
const HW = {}; for (let i = 0; i < 32; i++) HW[i + 32] = +W1.substr(i * 3, 3); HW[64] = 1015;
[667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611].forEach((v, i) => HW[65 + i] = v);
[556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500].forEach((v, i) => HW[97 + i] = v);
const CP = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'Š': 138, 'š': 154, 'Œ': 140, 'œ': 156, 'Ž': 142, 'ž': 158, 'Ÿ': 159 };
function win(s) { let o = '', w = 0; for (const ch of s) { let c = CP[ch] || ch.codePointAt(0); if (c > 255) { const d = ch.normalize('NFD').codePointAt(0); if (d > 255) continue; c = d; } if (c < 32) continue; o += String.fromCharCode(c); const base = ch.normalize('NFD').charCodeAt(0); w += HW[c] || HW[base] || 556; } return [o, w / 1000]; }
const esc = s => s.replace(/[\\()]/g, '\\$&');

export class PdfOut {
  constructor() { this.parts = []; this.len = 0; this.off = []; this.pages = []; this.put('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n'); this.cat = this.id(); this.tree = this.id(); this.font = 0; }
  id() { this.off.push(0); return this.off.length; }
  put(x) { if (typeof x === 'string') x = enc(x); this.parts.push(x); this.len += x.size ?? x.length; }
  obj(id, dict, body) { this.off[id - 1] = this.len; this.put(`${id} 0 obj\n`); if (body) { this.put(`${dict.slice(0, -2)}/Length ${body.size ?? body.length}>>\nstream\n`); this.put(body); this.put('\nendstream'); } else this.put(dict); this.put('\nendobj\n'); return id; }
  // rec: from readJpeg/readPng, or {bits:true,w,h,body} for 1-bit pages
  image(r, kind) {
    const base = `<</Type/XObject/Subtype/Image/Width ${r.w}/Height ${r.h}`;
    if (kind === 'bits') return this.obj(this.id(), `${base}/ColorSpace/DeviceGray/BitsPerComponent 1/Filter/FlateDecode>>`, r.body);
    if (kind === 'png') { const cs = r.plte ? `[/Indexed/DeviceRGB ${r.plte.length / 3 - 1}<${[...r.plte].map(x => x.toString(16).padStart(2, '0')).join('')}>]` : r.nc === 3 ? '/DeviceRGB' : '/DeviceGray'; return this.obj(this.id(), `${base}/ColorSpace${cs}/BitsPerComponent ${r.bits}/Filter/FlateDecode/DecodeParms<</Predictor 15/Colors ${r.nc}/BitsPerComponent ${r.bits}/Columns ${r.w}>>>>`, r.body); }
    let cs = r.nc === 1 ? '/DeviceGray' : '/DeviceRGB'; if (r.icc) { const blob = new Blob(r.icc), i = this.obj(this.id(), `<</N ${r.nc}/Alternate${cs}>>`, blob); cs = `[/ICCBased ${i} 0 R]`; }
    return this.obj(this.id(), `${base}/ColorSpace${cs}/BitsPerComponent ${r.bits}/Filter/DCTDecode>>`, r.body);
  }
  // items: {img,x,y,w,h in points from the top left,deg clockwise,words}
  page(w, h, items, number) {
    let c = '', t = ''; const res = {};
    items.forEach((it, i) => {
      const X = it.x, Y = h - it.y - it.h, W = it.w, H = it.h, m = { 0: [W, 0, 0, H, X, Y], 90: [0, -H, W, 0, X, Y + H], 180: [-W, 0, 0, -H, X + W, Y + H], 270: [0, H, -W, 0, X + W, Y] }[((it.deg || 0) % 360 + 360) % 360];
      res['I' + i] = it.img; c += `q ${m.map(n).join(' ')} cm /I${i} Do Q\n`;
      for (const d of it.words || []) { const [s, u] = win(d.t); if (!s || !u) continue; const fs = Math.max(1, d.h * H * .92), wd = d.w * W; t += `/F1 ${n(fs)} Tf ${n(Math.min(1000, wd / (u * fs) * 100))} Tz 1 0 0 1 ${n(X + d.x * W)} ${n(Y + H - (d.y + d.h * .8) * H)} Tm (${esc(s)} ) Tj\n`; }
    });
    if (t) c += `BT 3 Tr\n${t}ET\n`;
    if (number) { const [s, u] = win(String(number)); c += `BT 0 Tr 100 Tz 0 g /F1 10 Tf 1 0 0 1 ${n(w / 2 - u * 5)} 18 Tm (${esc(s)}) Tj ET\n`; }
    if ((t || number) && !this.font) this.font = this.obj(this.id(), '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
    const cid = this.obj(this.id(), '<<>>', enc(c)), pid = this.id();
    this.obj(pid, `<</Type/Page/Parent ${this.tree} 0 R/MediaBox[0 0 ${n(w)} ${n(h)}]/Contents ${cid} 0 R/Resources<</XObject<<${Object.entries(res).map(([k, v]) => `/${k} ${v} 0 R`).join('')}>>${t || number ? `/Font<</F1 ${this.font} 0 R>>` : ''}>>>>`); this.pages.push(pid);
  }
  finish(title) {
    const d = new Date(), z = v => String(v).padStart(2, '0'), o = -d.getTimezoneOffset(), stamp = `D:${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}${o < 0 ? '-' : '+'}${z(Math.abs(o) / 60 | 0)}'${z(Math.abs(o) % 60)}'`;
    this.obj(this.tree, `<</Type/Pages/Count ${this.pages.length}/Kids[${this.pages.map(p => p + ' 0 R').join(' ')}]>>`); this.obj(this.cat, `<</Type/Catalog/Pages ${this.tree} 0 R/ViewerPreferences<</DisplayDocTitle true>>>>`);
    const info = this.obj(this.id(), `<</Title<${hex16(title)}>/CreationDate(${stamp})/ModDate(${stamp})>>`), at = this.len, k = this.off.length + 1, id = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
    this.put(`xref\n0 ${k}\n0000000000 65535 f \n${this.off.map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${k}/Root ${this.cat} 0 R/Info ${info} 0 R/ID[<${id}><${id}>]>>\nstartxref\n${at}\n%%EOF\n`);
    return new Blob(this.parts, { type: 'application/pdf' });
  }
}
