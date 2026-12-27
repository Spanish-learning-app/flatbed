// Runs the FairScan page-segmentation network in a ~20 KB WebAssembly runtime (nn/net.c).
// Weights: © Pierre-Yves Nicolas, FairScan, GPL-3.0. infer(rgba, side) -> logits (side/4)².
export async function loadNet(wasmList, modelBuf) {
  let inst = null;
  for (const bytes of wasmList) if (bytes && WebAssembly.validate(bytes)) { inst = (await WebAssembly.instantiate(bytes, {})).instance; break; }
  if (!inst) throw new Error('This browser has no WebAssembly SIMD');
  const { alloc, unpack, run, prep8, memory } = inst.exports;
  const H = new Int32Array(modelBuf, 0, 8), nops = H[1], nw = H[2], ns = H[3], nz = H[4], Z = new Int32Array(modelBuf, 32, nz * 4), OB = nops * 80;
  let p = 32 + nz * 16; const tabs = {}; let top = 0;
  const put = (ptr, n) => { new Uint8Array(memory.buffer).set(new Uint8Array(modelBuf, p, n), ptr); p += n; };
  for (let i = 0; i < nz; i++) { const o = alloc(OB); put(o, OB); tabs[Z[i * 4]] = { o, in0: Z[i * 4 + 2], out: Z[i * 4 + 3] }; top = Math.max(top, Z[i * 4 + 1]); }
  const sc = alloc(ns * 4); put(sc, ns * 4); const bi = alloc(ns * 4); put(bi, ns * 4); const q = alloc(nw); put(q, nw);
  const wf = alloc(nw * 4), mem = alloc(top * 4), tmp = alloc(1280 * 256 * 4 * 2 + 64);
  unpack(tabs[256].o, nops, q, sc, wf); if (prep8) prep8(tabs[256].o, nops, q); // the fast build works on the int8 weights directly
  return (rgba, side = 256) => {
    const t = tabs[side], F = new Float32Array(memory.buffer), n = side * side; let o = (mem >> 2) + t.in0;
    for (let i = 0, j = 0; i < n; i++, o += 4, j += 4) {
      F[o] = (rgba[j] / 255 - .485) / .229; F[o + 1] = (rgba[j + 1] / 255 - .456) / .224; F[o + 2] = (rgba[j + 2] / 255 - .406) / .225; F[o + 3] = 0;
    }
    run(t.o, nops, mem, wf, bi, tmp, q, sc);
    const m = (side / 4) ** 2, out = new Float32Array(m), b = (mem >> 2) + t.out;
    for (let i = 0; i < m; i++) out[i] = F[b + i * 4];
    return out;
  };
}
