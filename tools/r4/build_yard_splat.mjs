// R4 yard ground splat generator: writes public/assets/yard_ground_splat.png
// Channels: R = bare soil/earth, G = gravel/trodden path, B = leaf litter/forest floor, A = dry/worn grass.
// Region mapping matches src/world/yard.js: u = (lat - LAT_MIN)/(LAT_MAX-LAT_MIN), v = (z - Z_MIN)/(Z_MAX-Z_MIN).
// Image row 0 is z = Z_MAX (TextureLoader flipY maps uv v=0 to z=Z_MIN).
import fs from 'node:fs';
import sharp from 'sharp';

const LAT_MIN = -28, LAT_MAX = -3.0, Z_MIN = -58, Z_MAX = 42;
const N = 1024;
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);

function hash2(x, y, s) {
  let h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}
function vnoise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s), c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y, oct, s) {
  let amp = 0.5, f = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) { sum += amp * vnoise(x * f + i * 13.7, y * f - i * 7.3, s + i * 3.1); norm += amp; amp *= 0.5; f *= 2.03; }
  return sum / norm;
}
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }
function sdRect(lat, z, r) {
  const dx = Math.max(r.lat0 - lat, 0, lat - r.lat1), dz = Math.max(r.z0 - z, 0, z - r.z1);
  const outside = Math.hypot(dx, dz);
  const inside = Math.min(Math.max(r.lat0 - lat, lat - r.lat1), Math.max(r.z0 - z, z - r.z1));
  return outside > 0 ? outside : inside; // negative inside
}
function sdSeg(lat, z, a, b) {
  const vx = b[0] - a[0], vz = b[1] - a[1];
  const wx = lat - a[0], wz = z - a[1];
  const t = clamp((wx * vx + wz * vz) / (vx * vx + vz * vz || 1));
  return Math.hypot(lat - (a[0] + vx * t), z - (a[1] + vz * t));
}
function sdPoly(lat, z, pts) {
  let d = 1e9;
  for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, sdSeg(lat, z, pts[i], pts[i + 1]));
  return d;
}

// --- features (all in road coordinates: lat = x - roadX(z), z) ---
const houses = [
  { name: 'C', lat0: -16.25, lat1: -8.75, z0: -42.5, z1: -33.5, soilW: 0.92, band: 0.95, gravelW: 0.85, gravelBand: 0.30 },
  { name: 'B', lat0: -15.65, lat1: -7.15, z0: -16.5, z1: -4.5, soilW: 0.86, band: 0.78, gravelW: 0.55, gravelBand: 0.24 },
  { name: 'A', lat0: -14.85, lat1: -6.35, z0: 14.25, z1: 24.75, soilW: 0.86, band: 0.80, gravelW: 0.55, gravelBand: 0.24 },
];
const engawa = { lat0: -6.9, lat1: -5.15, z0: -15.9, z1: -5.1 };
const shed = { lat0: -18.9, lat1: -15.7, z0: -26.0, z1: -23.0 };
const garden = { lat0: -11.55, lat1: -7.95, z0: -45.25, z1: -43.05 };

const paths = [
  { pts: [[-7.35, -36.1], [-6.35, -36.0], [-5.4, -35.8], [-4.5, -35.6], [-3.3, -35.45]], w: 0.44, a: 1.0 },   // House C steps -> road
  { pts: [[-3.2, -44.55], [-5.3, -44.45], [-7.3, -44.35], [-9.75, -44.1]], w: 0.40, a: 1.0 },              // road -> kitchen garden gate
  { pts: [[-6.5, -35.9], [-7.9, -34.7], [-9.1, -33.5], [-10.0, -32.6]], w: 0.34, a: 0.85 },                 // House C front -> pine side
  { pts: [[-5.35, -6.4], [-4.45, -6.15], [-3.5, -5.95]], w: 0.38, a: 0.9 },                                 // House B -> road
  { pts: [[-12.4, -16.8], [-13.3, -18.3], [-14.2, -20.0], [-15.1, -21.6], [-16.3, -22.9]], w: 0.33, a: 0.82 }, // shed path
  { pts: [[-3.3, 19.55], [-4.15, 19.7], [-5.0, 19.85], [-5.75, 19.95]], w: 0.35, a: 0.86 },                 // House A garden path
  { pts: [[-4.4, -28.9], [-5.4, -28.6], [-6.2, -28.2], [-7.0, -27.8]], w: 0.32, a: 0.72 },                  // stepping path road -> House C yard
];
// trees: [lat, z, baseR, soilW, litterR, litterW]
const trees = [
  [-5.5, 8.6, 1.45, 0.86, 2.6, 0.95], [-5.65, 30.25, 1.55, 0.86, 2.7, 0.95],
  [-10.8, 9.6, 1.35, 0.75, 2.2, 0.86], [-12.8, -21.2, 1.40, 0.78, 2.4, 0.88],
  [-5.95, -18.9, 1.35, 0.76, 2.1, 0.82], [-6.0, -30.1, 1.05, 0.62, 1.7, 0.62],
  [-13.4, -47.6, 1.25, 0.70, 2.1, 0.82], [-24.5, -50.5, 1.2, 0.6, 1.9, 0.7],
  [-12.3, 4.4, 0.75, 0.5, 1.25, 0.50], [-13.9, 5.7, 0.70, 0.5, 1.15, 0.45],
  [-10.8, -31.2, 0.85, 0.55, 1.35, 0.58],
  [-19.0, 20.6, 0.85, 0.55, 1.4, 0.5], [-20.5, 14.8, 1.0, 0.55, 1.6, 0.55],
  [-8.0, -24.0, 0.8, 0.5, 1.3, 0.5], [-25.5, 27.5, 1.1, 0.55, 1.8, 0.6],
  [-27.0, 20.0, 1.1, 0.55, 1.8, 0.6], [-30.5, 1.0, 1.0, 0.5, 1.7, 0.55],
  [-28.0, -3.0, 1.0, 0.5, 1.7, 0.55], [-26.0, 16.0, 1.0, 0.5, 1.7, 0.55],
];
// bamboo / dense grove litter blobs: [lat, z, rx, rz, w]
const groves = [
  [-14.6, -19.9, 3.2, 2.6, 0.95], [-19.3, -20.4, 3.6, 2.9, 0.95], [-12.8, -29.0, 2.5, 2.2, 0.82],
  [-22.0, -17.5, 2.8, 3.4, 0.75], [-18.0, -13.5, 2.0, 1.8, 0.55],
];
// small bare / worn patches in the open yards: [lat, z, r, w]
const bareSpots = [
  [-6.4, -34.4, 1.1, 0.5], [-19.2, -27.6, 1.2, 0.6], [-22.0, -36.5, 1.6, 0.65],
  [-21.0, -43.0, 1.8, 0.6], [-11.0, -40.5, 1.3, 0.45], [-18.5, -31.5, 1.2, 0.5],
  [-17.0, -10.0, 1.4, 0.45], [-12.0, -2.0, 1.5, 0.55], [-17.0, 2.0, 1.6, 0.55],
  [-11.0, 11.5, 1.3, 0.45], [-17.5, 15.5, 1.6, 0.5], [-20.0, 20.0, 1.5, 0.45],
  [-12.0, 28.0, 1.5, 0.5], [-18.0, 31.0, 1.6, 0.5], [-23.0, -8.0, 1.8, 0.55],
  [-23.5, 8.0, 1.8, 0.55], [-14.0, -50.5, 2.0, 0.6],
];

const out = Buffer.alloc(N * N * 4);
for (let py = 0; py < N; py++) {
  const z = lerp(Z_MAX, Z_MIN, py / (N - 1));
  for (let px = 0; px < N; px++) {
    const lat = lerp(LAT_MIN, LAT_MAX, px / (N - 1));
    const nEdge = fbm(lat * 0.75 + 3.1, z * 0.75 - 1.7, 3, 41);
    const nEdge2 = fbm(lat * 2.3 - 5.0, z * 2.3 + 2.2, 2, 77);
    const nBare = fbm(lat * 0.28 + 1.3, z * 0.28 + 4.1, 4, 19);
    const nLitter = fbm(lat * 1.1 + 8.1, z * 1.1 + 3.7, 3, 29);
    const nDry = fbm(lat * 0.16 + 6.0, z * 0.16 + 2.0, 4, 53);
    const nFine = fbm(lat * 4.2 + 2.0, z * 4.2 + 9.0, 2, 61);

    let soil = 0, gravel = 0, litter = 0, dry = 0;

    // --- paths (gravel/trodden) with ragged noisy edges ---
    for (const p of paths) {
      const d = sdPoly(lat, z, p.pts);
      const w = p.w * (0.82 + 0.36 * nEdge);
      const m = (1 - smoothstep(w * 0.55, w * 1.25, d + (nEdge - 0.5) * 0.22 + (nFine - 0.5) * 0.06)) * p.a;
      gravel = Math.max(gravel, m);
      // bare / worn earth shoulder around paths
      const sh = (1 - smoothstep(w * 0.9, w * 1.8, d + (nEdge - 0.5) * 0.35)) * 0.34 * p.a;
      soil = Math.max(soil, sh);
    }

    // --- house perimeter bands: gravel inner apron + soil/earth band + fading halo ---
    for (const h of houses) {
      const d = sdRect(lat, z, h) + (nEdge - 0.5) * 0.34 + (nEdge2 - 0.5) * 0.12;
      if (d < 1.8) {
        const gr = (1 - smoothstep(h.gravelBand * 0.55, h.gravelBand * 1.18, d)) * h.gravelW;
        const so = (1 - smoothstep(h.band * 0.42, h.band * 1.42, d)) * h.soilW;
        gravel = Math.max(gravel, gr);
        soil = Math.max(soil, so);
        const halo = (1 - smoothstep(h.band * 0.9, h.band * 1.95, d)) * 0.30 * h.soilW;
        soil = Math.max(soil, halo);
      }
    }
    // engawa skirt + shed
    {
      const d = sdRect(lat, z, engawa) + (nEdge - 0.5) * 0.26;
      gravel = Math.max(gravel, (1 - smoothstep(0.12, 0.55, d)) * 0.80);
      soil = Math.max(soil, (1 - smoothstep(0.35, 0.95, d)) * 0.55);
      const ds = sdRect(lat, z, shed) + (nEdge - 0.5) * 0.32;
      soil = Math.max(soil, (1 - smoothstep(0.3, 1.15, ds)) * 0.86);
      gravel = Math.max(gravel, (1 - smoothstep(0.10, 0.38, ds)) * 0.40);
      litter = Math.max(litter, (1 - smoothstep(0.8, 2.4, ds)) * 0.45);
    }

    // --- kitchen garden plot (dark soil) ---
    {
      const d = sdRect(lat, z, garden) + (nEdge - 0.5) * 0.20 + (nEdge2 - 0.5) * 0.05;
      const m = 1 - smoothstep(-0.10, 0.28, d);
      soil = Math.max(soil, m * 0.98);
      // tilled rows: subtle darker lanes along z
      const row = 0.5 + 0.5 * Math.sin((lat + 9.75) * 2 * Math.PI / 0.45);
      if (d < 0.1) dry = Math.max(dry, m * 0.0);
    }
    // herb bed by House B
    {
      const dx = (lat + 4.85) / 0.55, dz = (z + 6.8) / 0.95;
      const d = (Math.hypot(dx, dz) - 1) * 0.55 + (nEdge - 0.5) * 0.35;
      soil = Math.max(soil, (1 - smoothstep(-0.1, 0.5, d)) * 0.9);
    }

    // --- bare spots in lawns ---
    for (const [blat, bz, r, w] of bareSpots) {
      const d = Math.hypot(lat - blat, (z - bz) * 0.85) / r + (nEdge - 0.5) * 0.75 + (nEdge2 - 0.5) * 0.25;
      soil = Math.max(soil, (1 - smoothstep(0.35, 1.05, d)) * w);
    }
    // broad patchy bare earth from noise (subtle, never a hard blob)
    const bareNoise = smoothstep(0.58, 0.78, nBare + (nFine - 0.5) * 0.10);
    soil = Math.max(soil, bareNoise * 0.46);

    // --- trees: soil ring + leaf litter blob ---
    for (const [tlat, tz, baseR, soilW, litR, litW] of trees) {
      const dl = Math.hypot(lat - tlat, z - tz);
      const so = (1 - smoothstep(baseR * 0.55, baseR * 1.5, dl + (nEdge - 0.5) * 0.5)) * soilW;
      soil = Math.max(soil, so);
      const li = (1 - smoothstep(litR * 0.35, litR * 1.18, dl + (nEdge - 0.5) * 0.9 + (nLitter - 0.5) * 0.5)) * litW;
      litter = Math.max(litter, li);
    }
    // --- groves / bamboo floor ---
    for (const [glat, gz, rx, rz, w] of groves) {
      const d = Math.hypot((lat - glat) / rx, (z - gz) / rz) + (nEdge - 0.5) * 0.35 + (nLitter - 0.5) * 0.22;
      litter = Math.max(litter, (1 - smoothstep(0.45, 1.05, d)) * w);
      soil = Math.max(soil, (1 - smoothstep(0.3, 0.95, d)) * w * 0.5);
    }
    // drift of leaf litter against the inside of the left block wall (lat ~ -3.9..-4.5)
    {
      const wallBand = (1 - smoothstep(3.55, 4.6, -lat)) * smoothstep(3.15, 3.6, -lat);
      const zd = smoothstep(0.8, 2.5, z) * (1 - smoothstep(32.5, 34.5, z));
      const drift = wallBand * zd * (0.28 + 0.34 * smoothstep(0.42, 0.72, nLitter));
      litter = Math.max(litter, drift);
    }

    // --- dry / worn grass patches (sunny open lawn) ---
    const open = clamp(1 - Math.max(soil, gravel, litter) * 1.3);
    dry = Math.max(dry, smoothstep(0.50, 0.74, nDry + (nEdge - 0.5) * 0.12) * 0.78 * open);
    dry = Math.max(dry, smoothstep(0.56, 0.80, fbm(lat * 0.52 + 9, z * 0.52 + 4, 3, 97)) * 0.34 * open);

    // soft global edge attenuation at the region borders (so it blends into the base meadow)
    const edge = smoothstep(LAT_MIN + 0.5, LAT_MIN + 3.0, lat) * (1 - smoothstep(LAT_MAX - 0.35, LAT_MAX, lat)) * smoothstep(Z_MIN + 0.5, Z_MIN + 3.5, z) * (1 - smoothstep(Z_MAX - 3.5, Z_MAX - 0.5, z));
    soil *= edge; gravel *= edge; litter *= edge; dry *= edge;

    const i = (py * N + px) * 4;
    out[i] = Math.round(clamp(soil) * 255);
    out[i + 1] = Math.round(clamp(gravel) * 255);
    out[i + 2] = Math.round(clamp(litter) * 255);
    out[i + 3] = Math.round(clamp(dry) * 255);
  }
}
fs.mkdirSync('public/assets', { recursive: true });
await sharp(out, { raw: { width: N, height: N, channels: 4 } }).png({ compressionLevel: 9 }).toFile('public/assets/yard_ground_splat.png');
// Debug preview (channel colours: soil=red, gravel=yellow, litter=blue, dry=white-ish)
const prev = Buffer.alloc(N * N * 3);
for (let k = 0; k < N * N; k++) {
  const r = out[k * 4] / 255, g = out[k * 4 + 1] / 255, b = out[k * 4 + 2] / 255, a = out[k * 4 + 3] / 255;
  let cr = 0.25 + r * 0.75 + g * 0.75 + a * 0.4, cg = 0.35 + r * 0.45 + g * 0.65 + b * 0.15 + a * 0.4, cb = 0.25 + b * 0.75 + a * 0.4;
  prev[k * 3] = Math.min(255, cr * 255); prev[k * 3 + 1] = Math.min(255, cg * 255); prev[k * 3 + 2] = Math.min(255, cb * 255);
}
await sharp(prev, { raw: { width: N, height: N, channels: 3 } }).resize(512, 512).png().toFile('docs/r4/yard_splat_preview.png');
console.log('wrote public/assets/yard_ground_splat.png', fs.statSync('public/assets/yard_ground_splat.png').size, 'bytes');
