// Generates procedural leaf-blade albedo textures (512x512 PNG) for the R4 Blender-built Japanese trees.
// UV convention: u across the blade (0.5 = midrib), v from base (0) to tip (1).
import fs from 'node:fs';
import sharp from 'sharp';
const OUT = 'tools/r4/assets';
fs.mkdirSync(OUT, { recursive: true });
function hash(x, y, s) { const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return h - Math.floor(h); }
function vn(x, y, s) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy; const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy); return hash(ix, iy, s) * (1 - ux) * (1 - uy) + hash(ix + 1, iy, s) * ux * (1 - uy) + hash(ix, iy + 1, s) * (1 - ux) * uy + hash(ix + 1, iy + 1, s) * ux * uy; }
function fbm(x, y, s) { let a = 0.5, f = 1, n = 0, d = 0; for (let i = 0; i < 4; i++) { n += a * vn(x * f, y * f, s + i * 7); d += a; a *= 0.5; f *= 2.1; } return n / d; }
const S = 512;
const species = {
  keyaki: { base: [62, 96, 34], tip: [116, 150, 60], vein: [150, 176, 96], edge: [46, 74, 26], spot: [128, 112, 48], contrast: 0.30, veins: 13, gloss: 0.35 },
  sakura: { base: [72, 112, 40], tip: [132, 166, 74], vein: [170, 194, 116], edge: [54, 86, 30], spot: [150, 120, 52], contrast: 0.24, veins: 11, gloss: 0.5 },
  camphor: { base: [42, 82, 32], tip: [92, 132, 58], vein: [132, 164, 86], edge: [34, 64, 24], spot: [110, 100, 44], contrast: 0.22, veins: 9, gloss: 0.7 },
  sugi: { base: [40, 68, 42], tip: [78, 104, 60], vein: [94, 118, 70], edge: [30, 52, 34], spot: [88, 82, 44], contrast: 0.20, veins: 0, gloss: 0.18 },
  pine: { base: [48, 82, 46], tip: [88, 118, 64], vein: [104, 132, 76], edge: [36, 62, 38], spot: [98, 86, 48], contrast: 0.22, veins: 0, gloss: 0.2 },
};
for (const [name, sp] of Object.entries(species)) {
  const buf = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    const v = 1 - (y + 0.5) / S; // image top = tip
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S;
      const du = Math.abs(u - 0.5) * 2; // 0 midrib .. 1 edge
      const t = Math.pow(v, 0.9);
      let r = sp.base[0] + (sp.tip[0] - sp.base[0]) * t;
      let g = sp.base[1] + (sp.tip[1] - sp.base[1]) * t;
      let b = sp.base[2] + (sp.tip[2] - sp.base[2]) * t;
      // mottling
      const m = 0.86 + sp.contrast * (fbm(u * 6 + 1, v * 9 + 3, 11) - 0.5) * 2 + 0.08 * (fbm(u * 24, v * 30, 17) - 0.5);
      r *= m; g *= m; b *= m;
      // midrib
      const mid = Math.exp(-Math.pow(du / 0.035, 2));
      // lateral veins angling toward tip
      let vein = 0;
      if (sp.veins > 0) {
        const ph = (v * sp.veins - du * 0.85);
        const ld = Math.abs(ph - Math.round(ph));
        vein = Math.max(0, 1 - ld / 0.085) * (1 - du * 0.35) * (v > 0.03 && v < 0.985 ? 1 : 0.2);
      }
      const vv = Math.min(1, mid * 1.0 + vein * 0.62);
      r = r + (sp.vein[0] - r) * vv * 0.72;
      g = g + (sp.vein[1] - g) * vv * 0.72;
      b = b + (sp.vein[2] - b) * vv * 0.72;
      // darker margin and base
      const edge = Math.pow(du, 5) * 0.35 + (1 - Math.min(1, v / 0.08)) * 0.18 + Math.max(0, v - 0.93) * 1.6;
      r = r + (sp.edge[0] - r) * Math.min(1, edge); g = g + (sp.edge[1] - g) * Math.min(1, edge); b = b + (sp.edge[2] - b) * Math.min(1, edge);
      // sparse blemishes
      const sp1 = fbm(u * 14 + 5, v * 14 + 2, 31);
      if (sp1 > 0.72) { const k = Math.min(1, (sp1 - 0.72) * 4.5); r = r + (sp.spot[0] - r) * k * 0.55; g = g + (sp.spot[1] - g) * k * 0.55; b = b + (sp.spot[2] - b) * k * 0.55; }
      const i = (y * S + x) * 3;
      buf[i] = Math.max(0, Math.min(255, r)); buf[i + 1] = Math.max(0, Math.min(255, g)); buf[i + 2] = Math.max(0, Math.min(255, b));
    }
  }
  await sharp(buf, { raw: { width: S, height: S, channels: 3 } }).png({ compressionLevel: 9 }).toFile(OUT + '/leaf_' + name + '.png');
  console.log('leaf texture', name);
}
