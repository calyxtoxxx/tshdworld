// Procedural PBR texture library (no external image assets, no AI images).
// Every texture is generated on a canvas from tileable noise so it wraps seamlessly.
import * as THREE from 'three';
import { pfbm, pnoise, hash2, clamp, lerp, smoothstep, mulberry32 } from './rng.js';

let maxAniso = 8;
export function setMaxAnisotropy(v) { maxAniso = Math.max(1, v | 0); }

export function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function canvasTex(canvas, { srgb = true, repeat = [1, 1], wrap = true, aniso } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = aniso ?? maxAniso;
  t.needsUpdate = true;
  return t;
}

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// Build color + normal (+ roughness) maps from a per-pixel sample function.
// fn(u, v, x, y) -> [r, g, b, height, roughness] with channels in 0..1.
export function buildPBR(size, fn, { normalStrength = 2.0, repeat = [1, 1], withRoughness = true } = {}) {
  const n = size;
  const col = makeCanvas(n), cctx = col.getContext('2d');
  const cimg = cctx.createImageData(n, n), cdata = cimg.data;
  const H = new Float32Array(n * n), R = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const v = (y + 0.5) / n;
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const s = fn(u, v, x, y);
      const i = (y * n + x) * 4;
      cdata[i] = clamp01(s[0]) * 255; cdata[i + 1] = clamp01(s[1]) * 255; cdata[i + 2] = clamp01(s[2]) * 255; cdata[i + 3] = 255;
      H[y * n + x] = s[3] ?? 0.5; R[y * n + x] = s[4] ?? 0.85;
    }
  }
  cctx.putImageData(cimg, 0, 0);

  // Normal map from height (wrapped Sobel, strength in texel units).
  const ncan = makeCanvas(n), nctx = ncan.getContext('2d');
  const nimg = nctx.createImageData(n, n), ndata = nimg.data;
  const S = normalStrength * n / 256;
  for (let y = 0; y < n; y++) {
    const ym = (y - 1 + n) % n, yp = (y + 1) % n;
    for (let x = 0; x < n; x++) {
      const xm = (x - 1 + n) % n, xp = (x + 1) % n;
      const dx = (H[y * n + xp] - H[y * n + xm]) * 0.5;
      const dy = (H[yp * n + x] - H[ym * n + x]) * 0.5;
      let nx = -dx * S, ny = dy * S, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y * n + x) * 4;
      ndata[i] = (nx * 0.5 + 0.5) * 255; ndata[i + 1] = (ny * 0.5 + 0.5) * 255; ndata[i + 2] = (nz * 0.5 + 0.5) * 255; ndata[i + 3] = 255;
    }
  }
  nctx.putImageData(nimg, 0, 0);

  const out = {
    map: canvasTex(col, { srgb: true, repeat }),
    normalMap: canvasTex(ncan, { srgb: false, repeat }),
  };
  if (withRoughness) {
    const rcan = makeCanvas(n), rctx = rcan.getContext('2d');
    const rimg = rctx.createImageData(n, n), rdata = rimg.data;
    for (let i = 0; i < n * n; i++) {
      const g = clamp01(R[i]) * 255;
      rdata[i * 4] = g; rdata[i * 4 + 1] = g; rdata[i * 4 + 2] = g; rdata[i * 4 + 3] = 255;
    }
    rctx.putImageData(rimg, 0, 0);
    out.roughnessMap = canvasTex(rcan, { srgb: false, repeat });
  }
  return out;
}

// --- individual generators --------------------------------------------------

function genAsphalt() {
  return buildPBR(512, (u, v, x, y) => {
    const big = pfbm(u, v, 3, 4, 11);
    const med = pfbm(u, v, 12, 3, 23);
    // tar crack network
    const warp = (pfbm(u, v, 6, 3, 41) - 0.5) * 0.12;
    const c1 = Math.abs(pfbm(u + warp, v - warp, 7, 3, 51) - 0.5);
    const c2 = Math.abs(pfbm(u - warp, v + warp, 12, 2, 67) - 0.5);
    const crackZone = smoothstep(0.50, 0.64, pfbm(u, v, 2, 2, 97));
    const crack = smoothstep(0.0075, 0.0015, Math.min(c1, c2 * 0.9)) * crackZone;
    const hsh = hash2(x, y, 7);
    const speck = hsh > 0.86 ? 0.12 : hsh < 0.08 ? -0.07 : 0;
    let base = 0.172 + (big - 0.5) * 0.075 + (med - 0.5) * 0.065 + speck * 0.9;
    // sun-bleached, slightly lighter worn strip
    base += (pfbm(u, v, 2, 2, 91) - 0.5) * 0.05;
    let r = base * 1.02, g = base * 1.0, b = base * 0.98;
    r *= 1 - crack * 0.24; g *= 1 - crack * 0.24; b *= 1 - crack * 0.24;
    // subtle warm dust
    r += 0.012 * pfbm(u, v, 4, 2, 33); g += 0.008 * pfbm(u, v, 4, 2, 33);
    return [r, g, b, 0.5 + speck * 0.7 + (med - 0.5) * 0.25 - crack * 0.5, 0.86 + (hsh - 0.5) * 0.1];
  }, { normalStrength: 1.6 });
}

function genConcrete() {
  return buildPBR(512, (u, v) => {
    const big = pfbm(u, v, 3, 4, 101);
    const fine = pfbm(u, v, 40, 2, 133);
    const pore = hash2(Math.floor(u * 256), Math.floor(v * 256), 9) > 0.975 ? -0.18 : 0;
    const streak = pfbm(u * 1.0, v * 0.25, 8, 2, 177);
    const grime = smoothstep(0.55, 0.8, pfbm(u, v, 4, 3, 191));
    let base = 0.52 + (big - 0.5) * 0.16 + (fine - 0.5) * 0.08 + pore;
    let r = base * 1.0, g = base * 0.985, b = base * 0.95;
    r = lerp(r, r * 0.72, grime * 0.55); g = lerp(g, g * 0.74, grime * 0.5); b = lerp(b, b * 0.66, grime * 0.4);
    r -= (streak - 0.5) * 0.05;
    // faint green algae in damp regions
    const algae = smoothstep(0.62, 0.85, pfbm(u, v, 5, 3, 211));
    r = lerp(r, r * 0.78, algae * 0.35); g = lerp(g, g * 0.88, algae * 0.35); b = lerp(b, b * 0.70, algae * 0.35);
    return [r, g, b, 0.55 + (big - 0.5) * 0.25 + pore + (fine - 0.5) * 0.2, 0.88 + (fine - 0.5) * 0.1];
  }, { normalStrength: 1.8 });
}

function genBlockWall() {
  // Tile = 2 blocks wide (0.8 m) x 4 courses (0.8 m).
  return buildPBR(512, (u, v) => {
    const cols = 2, rows = 4;
    const row = Math.floor(v * rows);
    const uo = u * cols + (row % 2 ? 0.5 : 0);
    const col = Math.floor(uo) % cols;
    const fu = uo - Math.floor(uo), fv = v * rows - row;
    const id = hash2(col, row, 3);
    const du = Math.min(fu, 1 - fu) * (0.8 / cols), dv = Math.min(fv, 1 - fv) * (0.8 / rows);
    const edge = Math.min(du, dv);
    const mortar = smoothstep(0.012, 0.004, edge);
    const bevel = smoothstep(0.0, 0.03, edge);
    const big = pfbm(u, v, 3, 4, 301);
    const fine = pfbm(u, v, 48, 2, 311);
    const pore = hash2(Math.floor(u * 300), Math.floor(v * 300), 17) > 0.97 ? -0.12 : 0;
    let base = 0.47 + id * 0.09 + (big - 0.5) * 0.15 + (fine - 0.5) * 0.06 + pore;
    base *= 1 - mortar * 0.35;
    let r = base * 1.02, g = base * 1.0, b = base * 0.92;
    const grime = smoothstep(0.5, 0.85, pfbm(u, v, 4, 3, 331));
    const algae = smoothstep(0.6, 0.9, pfbm(u, v, 6, 3, 351));
    r = lerp(r, r * 0.72, grime * 0.45); g = lerp(g, g * 0.75, grime * 0.45); b = lerp(b, b * 0.66, grime * 0.4);
    r = lerp(r, r * 0.72, algae * 0.45); g = lerp(g, g * 0.86, algae * 0.45); b = lerp(b, b * 0.66, algae * 0.45);
    const mortarCol = [0.62, 0.61, 0.58];
    const mm = mortar * 0.85;
    r = lerp(r, mortarCol[0], mm); g = lerp(g, mortarCol[1], mm); b = lerp(b, mortarCol[2], mm);
    const h = 0.55 + bevel * 0.35 * (0.8 + id * 0.2) + (fine - 0.5) * 0.1 + pore - mortar * 0.5;
    return [r, g, b, h, 0.9 + (fine - 0.5) * 0.08];
  }, { normalStrength: 3.2 });
}

function genPlaster(tint = [0.86, 0.84, 0.77], seed = 401) {
  return buildPBR(512, (u, v) => {
    const big = pfbm(u, v, 3, 4, seed);
    const fine = pfbm(u, v, 64, 2, seed + 7);
    const drip = pfbm(u, v * 0.3, 10, 2, seed + 13);
    const stain = smoothstep(0.52, 0.85, pfbm(u, v, 4, 4, seed + 21));
    const algae = smoothstep(0.66, 0.92, pfbm(u, v, 5, 3, seed + 31));
    let c = [tint[0] * (0.9 + big * 0.16), tint[1] * (0.9 + big * 0.16), tint[2] * (0.9 + big * 0.16)];
    c = mul3(c, 1 + (fine - 0.5) * 0.07);
    c = mul3(c, 1 - (drip - 0.5) * 0.10);
    c = mix3(c, [c[0] * 0.74, c[1] * 0.71, c[2] * 0.62], stain * 0.5);
    c = mix3(c, [c[0] * 0.78, c[1] * 0.86, c[2] * 0.72], algae * 0.35);
    return [c[0], c[1], c[2], 0.55 + (big - 0.5) * 0.2 + (fine - 0.5) * 0.35, 0.86];
  }, { normalStrength: 1.5 });
}

function genWoodSiding() {
  // Vertical weathered cedar boards (8 boards per 1.6 m tile).
  return buildPBR(512, (u, v) => {
    const boards = 8;
    const bi = Math.floor(u * boards);
    const fu = u * boards - bi;
    const id = hash2(bi, 1, 71);
    const gap = smoothstep(0.035, 0.008, Math.min(fu, 1 - fu));
    const grain = pfbm(u * 4, v * 0.6, 6, 4, 501 + bi);
    const streak = pfbm(u * 4, v * 0.15, 12, 3, 521);
    const weather = smoothstep(0.35, 0.8, pfbm(u, v, 3, 4, 541));
    const dark = [0.20, 0.135, 0.085], gray = [0.36, 0.30, 0.24];
    let c = mix3(dark, gray, clamp01(weather * 0.75 + id * 0.3));
    c = mul3(c, 0.72 + grain * 0.55);
    c = mul3(c, 1 - (streak - 0.5) * 0.22);
    // whitish sun-bleached lower faces of each board
    const edgeLight = smoothstep(0.5, 0.0, fu) * 0.05;
    c = [c[0] + edgeLight, c[1] + edgeLight, c[2] + edgeLight];
    c = mul3(c, 1 - gap * 0.8);
    const h = 0.6 + (fu < 0.5 ? fu : 1 - fu) * 0.25 + (grain - 0.5) * 0.25 - gap * 0.7;
    return [c[0], c[1], c[2], h, 0.82 + (grain - 0.5) * 0.12];
  }, { normalStrength: 3.0 });
}

function genRoofTile() {
  // Japanese slate kawara: 6 tile columns x 4 overlapping courses per tile (≈1.2 m x 1.0 m).
  return buildPBR(512, (u, v) => {
    const cols = 6, rows = 4;
    const ci = Math.floor(u * cols), fu = u * cols - ci;
    const rv = v * rows, ri = Math.floor(rv), fv = rv - ri;
    const wave = 0.5 + 0.5 * Math.cos(fu * Math.PI * 2); // ridge at fu=0
    const rowId = (ri + (ci % 2) * 0 + 100) % rows;
    const id = hash2(ci, rowId, 601);
    // each course overlaps: top edge hidden, bottom lip raised
    const lip = smoothstep(0.0, 0.10, fv) * (1 - smoothstep(0.10, 0.22, fv) * 0.6);
    const under = smoothstep(0.0, 0.06, fv); // shadow line under overlapping upper course
    const big = pfbm(u, v, 3, 4, 611);
    const fine = pfbm(u, v, 48, 2, 621);
    let base = 0.20 + id * 0.06 + (big - 0.5) * 0.07;
    let c = [base * 0.92, base * 0.98, base * 1.08];
    c = mul3(c, 0.78 + wave * 0.40 + (fine - 0.5) * 0.10);
    c = mul3(c, 0.72 + lip * 0.38);
    c = mul3(c, 0.55 + under * 0.45);
    // lichen / warm weathering
    const lich = smoothstep(0.62, 0.86, pfbm(u, v, 5, 3, 641));
    c = mix3(c, [c[0] * 1.15 + 0.03, c[1] * 1.18 + 0.035, c[2] * 1.02 + 0.02], lich * 0.45);
    const rust = smoothstep(0.7, 0.92, pfbm(u, v, 7, 3, 651));
    c = mix3(c, [c[0] * 1.25 + 0.04, c[1] * 0.95, c[2] * 0.72], rust * 0.3);
    const h = 0.25 + wave * 0.42 + lip * 0.30 + (fine - 0.5) * 0.05;
    return [c[0], c[1], c[2], h, 0.62 + (fine - 0.5) * 0.18 + lich * 0.15];
  }, { normalStrength: 5.0 });
}

function genCorrugated() {
  // Vertical ribs, 12 periods per tile.
  return buildPBR(256, (u, v) => {
    const rib = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 12);
    const big = pfbm(u, v, 3, 3, 701);
    const streak = pfbm(u * 3, v * 0.2, 8, 3, 711);
    const rust = smoothstep(0.6, 0.82, pfbm(u, v, 4, 4, 721));
    let base = 0.50 + rib * 0.08 + (big - 0.5) * 0.10 + (streak - 0.5) * 0.10;
    let c = [base * 0.96, base * 0.97, base * 0.98];
    c = mix3(c, [0.38, 0.22, 0.12], rust * 0.6);
    return [c[0], c[1], c[2], 0.5 + (rib - 0.5) * 0.6, 0.52 + rust * 0.3 + (big - 0.5) * 0.15];
  }, { normalStrength: 4.0 });
}

function genPaintedMetal(color = [0.86, 0.85, 0.80], seed = 801) {
  return buildPBR(256, (u, v) => {
    const big = pfbm(u, v, 3, 4, seed);
    const fine = pfbm(u, v, 40, 2, seed + 11);
    const scratch = Math.abs(pfbm(u + v * 0.2, v, 16, 2, seed + 19) - 0.5) < 0.006 ? 0.18 : 0;
    const rustEdge = smoothstep(0.64, 0.82, pfbm(u, v, 5, 4, seed + 31));
    const grime = smoothstep(0.55, 0.9, pfbm(u, v, 4, 3, seed + 41));
    let c = [color[0] * (0.92 + big * 0.1), color[1] * (0.92 + big * 0.1), color[2] * (0.92 + big * 0.1)];
    c = mul3(c, 1 + scratch);
    c = mix3(c, [c[0] * 0.68, c[1] * 0.62, c[2] * 0.52], grime * 0.45);
    c = mix3(c, [0.34, 0.18, 0.09], rustEdge * 0.55);
    return [c[0], c[1], c[2], 0.5 + (big - 0.5) * 0.08 + (fine - 0.5) * 0.05, 0.32 + grime * 0.25 + rustEdge * 0.4];
  }, { normalStrength: 1.0 });
}

function genBark() {
  return buildPBR(256, (u, v) => {
    const fib = pfbm(u * 4, v * 0.45, 8, 4, 901);
    const ridge = Math.abs(fib - 0.5) * 2;
    const big = pfbm(u, v, 3, 3, 911);
    const lich = smoothstep(0.66, 0.88, pfbm(u, v, 5, 3, 921));
    let base = 0.20 + ridge * 0.16 + (big - 0.5) * 0.08;
    let c = [base * 1.05, base * 0.94, base * 0.80];
    c = mix3(c, [0.42, 0.44, 0.34], lich * 0.55);
    return [c[0], c[1], c[2], 0.3 + ridge * 0.6, 0.92];
  }, { normalStrength: 4.0 });
}

function genSoil() {
  return buildPBR(512, (u, v, x, y) => {
    const big = pfbm(u, v, 4, 4, 1001);
    const fine = pfbm(u, v, 48, 2, 1011);
    const moss = smoothstep(0.5, 0.8, pfbm(u, v, 5, 4, 1021));
    const pebble = hash2(x >> 2, y >> 2, 5) > 0.975 ? 0.12 : 0;
    let c = [0.24 + big * 0.14, 0.19 + big * 0.11, 0.12 + big * 0.07];
    c = mul3(c, 0.8 + fine * 0.4);
    c = mix3(c, [0.20, 0.27, 0.11], moss * 0.55);
    c = [c[0] + pebble, c[1] + pebble, c[2] + pebble * 0.9];
    return [c[0], c[1], c[2], 0.5 + (big - 0.5) * 0.3 + (fine - 0.5) * 0.35 + pebble, 0.93];
  }, { normalStrength: 2.2 });
}

function genGravel() {
  return buildPBR(512, (u, v, x, y) => {
    const big = pfbm(u, v, 5, 3, 1101);
    const cell = hash2(x >> 1, y >> 1, 3) * 0.5 + hash2(x >> 2, y >> 2, 9) * 0.5;
    const pebble = smoothstep(0.25, 0.75, cell) * 0.2;
    let base = 0.46 + pebble + (big - 0.5) * 0.12;
    let c = [base * 1.02, base * 0.99, base * 0.92];
    return [c[0], c[1], c[2], 0.3 + cell * 0.7, 0.9];
  }, { normalStrength: 3.0 });
}

// --- alpha card textures (foliage) -----------------------------------------

function drawLeafShape(ctx, x, y, len, wid, ang, fill, stroke, vein) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.25, -wid, len * 0.72, -wid * 0.85, len, 0);
  ctx.bezierCurveTo(len * 0.72, wid * 0.85, len * 0.25, wid, 0, 0);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke(); }
  if (vein) {
    ctx.beginPath(); ctx.moveTo(len * 0.03, 0); ctx.lineTo(len * 0.95, 0);
    ctx.strokeStyle = vein; ctx.lineWidth = Math.max(1, len * 0.025); ctx.stroke();
  }
  ctx.restore();
}

export function genLeafCluster(size = 512, seed = 1) {
  const c = makeCanvas(size), ctx = c.getContext('2d');
  const rnd = mulberry32(seed * 977 + 13);
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5, cy = size * 0.52;
  // twigs
  ctx.strokeStyle = 'rgba(55,42,26,0.9)'; ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2, l = size * (0.20 + rnd() * 0.24);
    ctx.lineWidth = 3 + rnd() * 3;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(cx + Math.cos(a + 0.3) * l * 0.5, cy + Math.sin(a + 0.3) * l * 0.5, cx + Math.cos(a) * l, cy + Math.sin(a) * l);
    ctx.stroke();
  }
  const N = 75;
  for (let i = 0; i < N; i++) {
    // distribute in a disc with soft edge
    const r = Math.sqrt(rnd()) * size * 0.43;
    const a = rnd() * Math.PI * 2;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.94;
    const len = size * (0.10 + rnd() * 0.09) * (1 - r / size * 0.35);
    const wid = len * (0.30 + rnd() * 0.16);
    const ang = rnd() * Math.PI * 2;
    const hue = 78 + rnd() * 42;            // green → yellow-green
    const sat = 34 + rnd() * 30;
    const lit = 16 + rnd() * 26;
    const dark = r / (size * 0.43);        // outer leaves slightly lighter (sun)
    const L = lit + dark * 8;
    const fill = 'hsl(' + hue + ',' + sat + '%,' + L + '%)';
    const stroke = 'hsl(' + (hue - 6) + ',' + sat + '%,' + Math.max(6, L - 12) + '%)';
    const vein = 'hsl(' + (hue + 8) + ',' + (sat - 10) + '%,' + (L + 14) + '%)';
    // shadow underneath
    ctx.save(); ctx.globalAlpha = 0.35;
    drawLeafShape(ctx, x + 3, y + 4, len, wid, ang, 'rgb(8,14,5)', null, null);
    ctx.restore();
    drawLeafShape(ctx, x, y, len, wid, ang, fill, stroke, vein);
  }
  return canvasTex(c, { srgb: true, wrap: false });
}

export function genGrassClump(size = 512, seed = 2, { blades = 130, hueBase = 78, tall = false } = {}) {
  const c = makeCanvas(size), ctx = c.getContext('2d');
  const rnd = mulberry32(seed * 331 + 7);
  ctx.clearRect(0, 0, size, size);
  const baseX = size * 0.5, baseY = size * 0.995;
  for (let i = 0; i < blades; i++) {
    const spread = (rnd() + rnd() + rnd() - 1.5) / 1.5; // approx gaussian -1..1
    const bx = baseX + spread * size * 0.26;
    const len = size * (tall ? 0.45 + rnd() * 0.5 : 0.24 + rnd() * 0.5) * (0.75 + rnd() * 0.35);
    const bend = spread * size * 0.20 + (rnd() - 0.5) * size * 0.12;
    const w = size * (0.008 + rnd() * 0.012);
    const hue = hueBase + rnd() * 34 - 12;
    const sat = 34 + rnd() * 32;
    const lit = 20 + rnd() * 26;
    const tip = 'hsl(' + (hue - 6) + ',' + (sat - 8) + '%,' + (lit + 16) + '%)';
    const root = 'hsl(' + (hue + 4) + ',' + sat + '%,' + (lit - 6) + '%)';
    const g = ctx.createLinearGradient(bx, baseY, bx + bend, baseY - len);
    g.addColorStop(0, root); g.addColorStop(0.7, 'hsl(' + hue + ',' + sat + '%,' + lit + '%)'); g.addColorStop(1, tip);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(bx - w, baseY);
    ctx.quadraticCurveTo(bx - w * 0.4 + bend * 0.5, baseY - len * 0.6, bx + bend, baseY - len);
    ctx.quadraticCurveTo(bx + w * 0.6 + bend * 0.5, baseY - len * 0.55, bx + w, baseY);
    ctx.closePath(); ctx.fill();
  }
  return canvasTex(c, { srgb: true, wrap: false });
}

export function genRicePlant(size = 512, seed = 3) {
  const c = makeCanvas(size), ctx = c.getContext('2d');
  const rnd = mulberry32(seed * 733 + 3);
  ctx.clearRect(0, 0, size, size);
  const baseX = size * 0.5, baseY = size;
  for (let i = 0; i < 26; i++) {
    const spread = (rnd() - 0.5) * size * 0.22;
    const len = size * (0.6 + rnd() * 0.38);
    const lean = spread * 1.6 + (rnd() - 0.5) * size * 0.14;
    const w = size * (0.016 + rnd() * 0.012);
    const hue = 82 + rnd() * 26, sat = 42 + rnd() * 22, lit = 24 + rnd() * 18;
    const bx = baseX + spread * 0.5;
    const g = ctx.createLinearGradient(bx, baseY, bx + lean, baseY - len);
    g.addColorStop(0, 'hsl(' + (hue - 8) + ',' + sat + '%,' + (lit - 8) + '%)');
    g.addColorStop(0.6, 'hsl(' + hue + ',' + sat + '%,' + lit + '%)');
    g.addColorStop(1, 'hsl(' + (hue + 14) + ',' + (sat + 8) + '%,' + (lit + 20) + '%)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(bx - w, baseY);
    ctx.quadraticCurveTo(bx - w * 0.5 + lean * 0.45, baseY - len * 0.55, bx + lean, baseY - len);
    ctx.quadraticCurveTo(bx + w * 0.6 + lean * 0.5, baseY - len * 0.5, bx + w, baseY);
    ctx.closePath(); ctx.fill();
  }
  return canvasTex(c, { srgb: true, wrap: false });
}

// Radial soft particle sprite (dust motes / heat / steam).
export function genSoftDot(size = 64) {
  const c = makeCanvas(size), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return canvasTex(c, { srgb: true, wrap: false });
}

// --- cached library ----------------------------------------------------------

const cache = new Map();
function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

export const T = {
  asphalt: () => cached('asphalt', genAsphalt),
  concrete: () => cached('concrete', genConcrete),
  blockWall: () => cached('blockWall', genBlockWall),
  plaster: (variant = 'cream') => cached('plaster_' + variant, () => {
    const tints = { cream: [0.86, 0.84, 0.77], white: [0.90, 0.89, 0.85], sand: [0.78, 0.72, 0.60], ochre: [0.80, 0.74, 0.62] };
    return genPlaster(tints[variant] || tints.cream, variant === 'cream' ? 401 : 431 + variant.length * 17);
  }),
  woodSiding: () => cached('woodSiding', genWoodSiding),
  roofTile: () => cached('roofTile', genRoofTile),
  corrugated: () => cached('corrugated', genCorrugated),
  paintedMetal: (color = [0.86, 0.85, 0.80], seed = 801) => cached('metal_' + color.join('_') + '_' + seed, () => genPaintedMetal(color, seed)),
  bark: () => cached('bark', genBark),
  soil: () => cached('soil', genSoil),
  gravel: () => cached('gravel', genGravel),
  leafCluster: (seed = 1) => cached('leaf_' + seed, () => genLeafCluster(512, seed)),
  grassClump: (seed = 2, opts) => cached('grass_' + seed + JSON.stringify(opts || {}), () => genGrassClump(512, seed, opts)),
  ricePlant: (seed = 3) => cached('rice_' + seed, () => genRicePlant(512, seed)),
  softDot: () => cached('softDot', () => genSoftDot(64)),
};

// Helper: clone a texture with its own repeat (shares the GPU image source).
export function tiled(tex, rx, ry) {
  const t = tex.clone();
  t.repeat.set(rx, ry);
  t.needsUpdate = true;
  return t;
}
