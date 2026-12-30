// Region-mean luminance comparison between two PNGs (share the r9_shoot PNG decoder).
import fs from 'node:fs';
import zlib from 'node:zlib';

function decode(buf) {
  let off = 8, w = 0, h = 0, ct = 6, idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off); const type = buf.toString('ascii', off + 4, off + 8);
    if (type === 'IHDR') { w = buf.readUInt32BE(off + 8); h = buf.readUInt32BE(off + 12); ct = buf[off + 17]; }
    else if (type === 'IDAT') idat.push(buf.subarray(off + 8, off + 8 + len));
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const ch = ct === 6 ? 4 : ct === 2 ? 3 : 1;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const out = Buffer.alloc(h * stride);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0, b = prev[x], c = x >= ch ? prev[x - ch] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      cur[x] = v & 255;
    }
    prev = cur;
  }
  return { w, h, ch, out };
}
function regionMean(img, x0, y0, x1, y1) {
  const { w, h, ch, out } = img;
  const ax = Math.floor(x0 * w), bx = Math.floor(x1 * w), ay = Math.floor(y0 * h), by = Math.floor(y1 * h);
  let s = 0, n = 0;
  for (let y = ay; y < by; y++) for (let x = ax; x < bx; x++) {
    const i = y * w * ch + x * ch;
    s += (0.2126 * out[i] + 0.7152 * out[i + 1] + 0.0722 * out[i + 2]) / 255; n++;
  }
  return +(s / n).toFixed(3);
}
const a = decode(fs.readFileSync(process.argv[2]));
const b = decode(fs.readFileSync(process.argv[3]));
// road center band in 08_vista: x 38-62%, y 72-96%; left verge x 12-30%, y 78-95%; right paddy x 72-95%, y 62-80%
console.log(JSON.stringify({
  road: { base: regionMean(a, 0.38, 0.72, 0.62, 0.96), probe: regionMean(b, 0.38, 0.72, 0.62, 0.96) },
  verge: { base: regionMean(a, 0.12, 0.78, 0.30, 0.95), probe: regionMean(b, 0.12, 0.78, 0.30, 0.95) },
  paddy: { base: regionMean(a, 0.72, 0.62, 0.95, 0.80), probe: regionMean(b, 0.72, 0.62, 0.95, 0.80) },
}));