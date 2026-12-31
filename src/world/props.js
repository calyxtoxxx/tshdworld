// Roadside props for the summer countryside scene.
// Owns: utility poles + catenary wires, vending machine + nook (apron, fence, recycle bin),
// pipe guardrail along the irrigation channel, curve mirror, road signs, traffic cones.
// Geometry uses scanned Poly Haven PBR sets from the Materials library (metre UVs) plus
// procedural high-res canvas art for printed/branded detail and crisp close-up text.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadX, roadYaw, LANDMARKS } from '../core/layout.js';
import { canvasTex, makeCanvas, buildPBR } from '../core/textures.js';
import { RNG, clamp, lerp, pfbm, hash2, smoothstep } from '../core/rng.js';
import { Materials } from '../library/materials.js';
import { surfaceY } from './surface.js';

// ---------------------------------------------------------------------------
// scanned material access + metre-UV helpers
// ---------------------------------------------------------------------------
function hasScan(id) { const e = Materials.info(id); return !!(e && e.textures && e.textures.diff); }
function scanMat(id, opts, fallbackColor = 0x9a978f) {
  if (hasScan(id)) return Materials.get(id, opts);
  return new THREE.MeshStandardMaterial({ color: fallbackColor, roughness: 0.85, metalness: 0.0 });
}
function setRepeat(maps, rx, ry) {
  for (const t of Object.values(maps)) {
    if (t && t.isTexture) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.needsUpdate = true; }
  }
  return maps;
}

// scale UVs (used for cylinder / lathe / tube parameterisations)
function uvMul(g, su, sv) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}
// BoxGeometry with per-face UVs in metres (24 verts, 4 per face, 1x1x1 segments)
function boxUV(g, w, h, d) {
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
  }
  return g;
}
const boxG = (w, h, d) => boxUV(new THREE.BoxGeometry(w, h, d), w, h, d);
const cylG = (rt, rb, h, seg = 12, open = false) => uvMul(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), Math.PI * (rt + rb), h);
// metric axis-aligned box projection driven by vertex normals (rounded boxes, blobs)
function projUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) uv.setXY(i, p.getZ(i), p.getY(i));
    else if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i), p.getZ(i));
    else uv.setXY(i, p.getX(i), p.getY(i));
  }
  return g;
}
const rboxG = (w, h, d, r = 0.012, seg = 3) => projUV(new RoundedBoxGeometry(w, h, d, seg, r));
function uvShift(g, du, dv) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + du, uv.getY(i) + dv);
  return g;
}

// ---------------------------------------------------------------------------
// geometry helpers
// ---------------------------------------------------------------------------
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

function place(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
  _m4.compose(_p, _q, _s);
  g.applyMatrix4(_m4);
  return g;
}

function mergeCustom(geoms, keep) {
  const gs = geoms.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of gs) {
    for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
    g.morphAttributes = {};
  }
  return gs.length === 1 ? gs[0] : mergeGeometries(gs, false);
}
const mergeAll = (geoms) => mergeCustom(geoms, ['position', 'normal', 'uv']);

// Cylinder/rod between two world points (radius a at a, radius b at b).
function cylBetween(a, b, ra, rb = ra, seg = 8, open = false) {
  const dir = _p.copy(b).sub(a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(rb, ra, len, seg, 1, open);
  _q.setFromUnitVectors(Y_AXIS, dir.normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  _m4.compose(mid, _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m4);
  return g;
}

// Rod sticking out from `origin` along `dir` (normalized) for `len`.
function rod(origin, dir, len, r, seg = 6, rEnd = r) {
  const d = new THREE.Vector3().copy(dir).normalize();
  const a = new THREE.Vector3().copy(origin);
  const b = new THREE.Vector3().copy(origin).addScaledVector(d, len);
  return cylBetween(a, b, r, rEnd, seg, false);
}

// Accumulates geometries per material key, then emits one merged mesh per material.
class Bag {
  constructor() { this.items = new Map(); }
  add(key, material, geom, opts = {}) {
    let it = this.items.get(key);
    if (!it) {
      it = { material, geoms: [], order: opts.order ?? 0, name: key };
      this.items.set(key, it);
    }
    it.geoms.push(geom);
    return geom;
  }
  flush(parent) {
    const out = [];
    for (const it of this.items.values()) {
      if (!it.geoms.length) continue;
      const mesh = new THREE.Mesh(mergeAll(it.geoms), it.material);
      mesh.name = it.name;
      mesh.castShadow = it.order >= 0;
      mesh.receiveShadow = it.order >= 0;
      parent.add(mesh);
      out.push(mesh);
    }
    this.items.clear();
    return out;
  }
}

// ---------------------------------------------------------------------------
// small canvas helpers
// ---------------------------------------------------------------------------
function rrect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function shade(col, k) {
  const n = parseInt(col.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * k, 0, 255) | 0;
  const g = clamp(((n >> 8) & 255) * k, 0, 255) | 0;
  const b = clamp((n & 255) * k, 0, 255) | 0;
  return `rgb(${r},${g},${b})`;
}

// generic weathering overlay: grime at the bottom, a few scratches and faded patches
function weather(ctx, w, h, seed = 1, strength = 0.22) {
  const rnd = new RNG(seed);
  const g = ctx.createLinearGradient(0, h * 0.55, 0, h);
  g.addColorStop(0, 'rgba(60,52,38,0)');
  g.addColorStop(1, `rgba(60,52,38,${strength * 2.1})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = `rgba(${rnd.chance(0.5) ? '230,228,215' : '52,46,36'},${0.04 + rnd.next() * 0.07})`;
    ctx.fillRect(rnd.range(0, w), rnd.range(0, h), rnd.range(4, 30), rnd.range(1, 4));
  }
}

// crisp scratches / scuffs overlay for painted & printed surfaces (drawn in 1024-ish space)
function scratches(ctx, w, h, seed, count = 26, alpha = 0.1) {
  const r = new RNG(seed);
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = r.range(0, w), y = r.range(0, h), len = r.range(8, 70) * (w / 512), ang = r.range(-0.5, 0.5) + (r.chance(0.3) ? Math.PI / 2 : 0);
    ctx.strokeStyle = r.chance(0.55) ? `rgba(235,232,220,${alpha * r.range(0.4, 1)})` : `rgba(40,34,26,${alpha * r.range(0.4, 1)})`;
    ctx.lineWidth = r.range(0.6, 2.2) * (w / 512);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// procedural PBR generators (tileable)
// ---------------------------------------------------------------------------
function makePaintPBR(seed, base, { dirt = 0.35, rough = 0.32, streak = 0.3, nStr = 0.9, size = 512, bump = 0.35 } = {}) {
  return buildPBR(size, (u, v, x, y) => {
    const big = pfbm(u, v, 3, 4, seed);
    const med = pfbm(u * 4, v * 2, 6, 3, seed + 11);
    const fine = pfbm(u * 48, v * 48, 2, 2, seed + 23);
    const st = smoothstep(0.5, 0.9, pfbm(u * 5.5, v * 1.4, 4, 3, seed + 37)) * streak;
    let k = 0.95 + (big - 0.5) * 0.10 + (med - 0.5) * 0.05 + (fine - 0.5) * 0.025;
    k *= 1 - st * 0.07;                       // faint dirt streaks
    let r = base[0] * k, g = base[1] * k, b = base[2] * k;
    r = lerp(r, r * 0.96, st); g = lerp(g, g * 0.93, st); b = lerp(b, b * 0.86, st);
    const rgh = clamp(rough + (med - 0.5) * 0.10 + st * dirt * 0.6, 0.05, 1);
    const h = 0.5 + (fine - 0.5) * bump * 0.6 + (med - 0.5) * 0.12;
    return [r, g, b, h, rgh];
  }, { normalStrength: nStr, repeat: [1, 1] });
}

// chipped ivory paint over rusting steel (guardrail etc.)
function makeChippedPaintPBR(seed, base = [0.86, 0.855, 0.82], chipAmt = 0.70) {
  return buildPBR(256, (u, v, x, y) => {
    const big = pfbm(u, v, 3, 3, seed);
    const chipN = pfbm(u, v, 16, 3, seed + 12);
    const fine = pfbm(u, v, 40, 2, seed + 18);
    const chip = smoothstep(chipAmt, chipAmt + 0.07, chipN * 0.74 + big * 0.26);
    const rim = smoothstep(chipAmt - 0.05, chipAmt, chipN * 0.74 + big * 0.26) * (1 - chip);
    const dirt = smoothstep(0.48, 0.85, pfbm(u, v, 5, 3, seed + 20)) * 0.4;
    let r = lerp(base[0], base[0] * 0.62, dirt), g = lerp(base[1], base[1] * 0.6, dirt), b = lerp(base[2], base[2] * 0.52, dirt);
    r = lerp(r, 0.42, rim * 0.6); g = lerp(g, 0.25, rim * 0.6); b = lerp(b, 0.13, rim * 0.6);
    r = lerp(r, 0.30, chip); g = lerp(g, 0.15, chip); b = lerp(b, 0.075, chip);
    const rough = lerp(lerp(0.3, 0.62, dirt), 0.92, chip);
    const h = 0.5 + (fine - 0.5) * 0.16 - chip * 0.5 - rim * 0.12 + (big - 0.5) * 0.2;
    return [r, g, b, h, rough];
  }, { normalStrength: 1.7, repeat: [2, 2] });
}

// heavily rusted steel (guardrail couplings, brackets)
function makeRustPBR(seed) {
  return buildPBR(256, (u, v, x, y) => {
    const big = pfbm(u, v, 3, 4, seed);
    const med = pfbm(u * 5, v * 5, 5, 3, seed + 7);
    const fine = pfbm(u * 30, v * 30, 2, 2, seed + 13);
    const t = clamp(med * 0.6 + big * 0.4, 0, 1);
    let r = lerp(0.25, 0.57, t), g = lerp(0.14, 0.31, t), b = lerp(0.075, 0.16, t);
    const dark = smoothstep(0.55, 0.8, pfbm(u * 2.2, v * 2.2, 3, 3, seed + 19));
    r *= 1 - dark * 0.42; g *= 1 - dark * 0.46; b *= 1 - dark * 0.46;
    return [r, g, b, 0.5 + (fine - 0.5) * 0.5 + (med - 0.5) * 0.3, lerp(0.86, 0.96, t)];
  }, { normalStrength: 1.6, repeat: [1, 1] });
}

// ---------------------------------------------------------------------------
// textures
// ---------------------------------------------------------------------------
let _tex = null;
function propsTextures() {
  if (_tex) return _tex;
  _tex = {};

  // yellow / black diagonal protective sleeve (tileable in x, weathered at the bottom)
  {
    const S = 512, c = makeCanvas(S), ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S, v = 1 - y / S;
      const stripe = (((x + y) / 128) % 1 + 1) % 1 < 0.5;
      const n = pfbm(u, v, 4, 3, 77), f = pfbm(u, v, 28, 2, 81);
      const grime = clamp((0.06 + Math.pow(1 - v, 2.4) * 0.95) * (0.5 + n), 0, 0.9);
      const dust = smoothstep(0.58, 0.86, pfbm(u * 1.2, v * 1.2, 6, 3, 93)) * 0.3;
      const scuff = pfbm(u, v, 9, 2, 97) > 0.70 ? 0.16 : 0;
      let r, g, b;
      if (stripe) { r = 0.085; g = 0.085; b = 0.09; } else { r = 0.87; g = 0.66; b = 0.10; }
      const fade = 0.86 + n * 0.2 + (f - 0.5) * 0.16 + scuff;
      r *= fade; g *= fade; b *= fade;
      // dusty film + ground grime
      r = lerp(r, 0.62, dust * 0.55); g = lerp(g, 0.56, dust * 0.55); b = lerp(b, 0.45, dust * 0.55);
      r = lerp(r, 0.27, grime * 0.62); g = lerp(g, 0.25, grime * 0.62); b = lerp(b, 0.19, grime * 0.58);
      const chip = hash2(x >> 1, y >> 1, 5) > 0.993 ? 0.6 : 0;
      r = lerp(r, 0.66, chip); g = lerp(g, 0.64, chip); b = lerp(b, 0.58, chip);
      const i = (y * S + x) * 4;
      d[i] = clamp(r, 0, 1) * 255; d[i + 1] = clamp(g, 0, 1) * 255; d[i + 2] = clamp(b, 0, 1) * 255; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    _tex.sleeve = canvasTex(c, { srgb: true, repeat: [2, 1] });
  }

  // pole number plates atlas: 3 cols x 2 rows, each cell 256x512 (drawn at 2x)
  {
    const names = ['31', '30', '29', '28', '27', '26'];
    const W = 768, H = 1024, c = makeCanvas(W, H), ctx = c.getContext('2d');
    const r2 = new RNG(5150);
    names.forEach((nm, i) => {
      const col = i % 3, row = (i / 3) | 0;
      ctx.save(); ctx.translate(col * 256, row * 512); ctx.scale(2, 2);
      ctx.fillStyle = '#e9e6da'; ctx.fillRect(0, 0, 128, 256);
      const g0 = ctx.createLinearGradient(0, 0, 128, 0); g0.addColorStop(0, 'rgba(255,255,255,0.25)'); g0.addColorStop(0.4, 'rgba(255,255,255,0)'); g0.addColorStop(1, 'rgba(60,50,36,0.12)');
      ctx.fillStyle = g0; ctx.fillRect(0, 0, 128, 256);
      ctx.strokeStyle = '#f7f6f1'; ctx.lineWidth = 8; ctx.strokeRect(3, 3, 122, 250);
      ctx.strokeStyle = '#1d3a78'; ctx.lineWidth = 4; ctx.strokeRect(9, 9, 110, 238);
      ctx.fillStyle = '#16306a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 74px "Yu Gothic","Meiryo","MS Gothic",sans-serif';
      ctx.fillText('幹', 64, 54);
      ctx.font = 'bold 60px Arial,sans-serif';
      ctx.fillText(nm[0], 64, 120);
      ctx.fillText(nm[1], 64, 174);
      ctx.fillStyle = '#b32820'; ctx.fillRect(22, 210, 84, 5);
      ctx.fillStyle = '#31435e'; ctx.font = 'bold 18px Arial,sans-serif';
      ctx.fillText('No.' + nm, 64, 234);
      // weathering: faded streaks, rust spots near bolts, dust at the bottom
      for (let s = 0; s < 16; s++) { ctx.fillStyle = `rgba(80,68,48,${0.06 + r2.next() * 0.1})`; ctx.fillRect(6 + r2.next() * 108, 8 + r2.next() * 226, 1.5 + r2.next() * 6, 6 + r2.next() * 34); }
      ctx.fillStyle = 'rgba(110,60,30,0.5)'; ctx.beginPath(); ctx.arc(14, 14, 4.5, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.arc(114, 14, 4.5, 0, 6.283); ctx.fill();
      const gg = ctx.createLinearGradient(0, 180, 0, 256);
      gg.addColorStop(0, 'rgba(70,58,40,0)'); gg.addColorStop(1, 'rgba(70,58,40,0.32)');
      ctx.fillStyle = gg; ctx.fillRect(0, 180, 128, 76);
      scratches(ctx, 128, 256, 900 + i, 10, 0.08);
      ctx.restore();
    });
    _tex.plates = canvasTex(c, { srgb: true, wrap: false });
  }

  // ---------------- vending machine textures -------------------------------
  // main backlit display: 1536 x 1096 canvas, artwork laid out in 896 x 640 space (3 rows x 6 drinks)
  {
    const W = 1536, H = 1096, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.scale(W / 896, H / 640);
    const rv = new RNG(4242);
    const cols = 6, rows = 3, cw = 896 / cols, rh = 640 / rows;
    const bg = ctx.createLinearGradient(0, 0, 0, 640);
    bg.addColorStop(0, '#8fc2ee'); bg.addColorStop(0.5, '#c4e2fa'); bg.addColorStop(1, '#88bae6');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 896, 640);
    const L = [
      { n: 'CIDER', lab: '#d8332c', lab2: '#a91f1c', liq: '#e2b96a', cap: '#f1f1ee', tc: '#ffffff', band: '#ffffff', sub: 'すっきり' },
      { n: 'COLA', lab: '#b7201f', lab2: '#6e1212', liq: '#3a2016', cap: '#c9302c', tc: '#ffffff', band: '#f4f0e6', sub: 'carbonated' },
      { n: 'ORANGE', lab: '#f08a1a', lab2: '#c8640c', liq: '#f39a1d', cap: '#f08a1a', tc: '#ffffff', band: '#fff3c4', sub: 'みかん' },
      { n: 'TEA', lab: '#2f9a58', lab2: '#1c6f3d', liq: '#b5772a', cap: '#2f9a58', tc: '#ffffff', band: '#eaf7ec', sub: '緑茶' },
      { n: 'MILK', lab: '#2a6fc4', lab2: '#1b4f96', liq: '#f1ead8', cap: '#4a86d0', tc: '#ffffff', band: '#ffffff', sub: 'CALCIUM' },
      { n: 'SPORTS', lab: '#1f8fc9', lab2: '#146a9c', liq: '#a9d8ee', cap: '#e9f4fb', tc: '#ffffff', band: '#ffffff', sub: 'ION' },
      { n: 'LEMON', lab: '#f2c62d', lab2: '#d4a414', liq: '#f3e38c', cap: '#f2c62d', tc: '#3a3410', band: '#ffffff', sub: 'はちみつ' },
      { n: 'PEACH', lab: '#e8669a', lab2: '#c2447a', liq: '#f6d2c2', cap: '#e8669a', tc: '#ffffff', band: '#ffe9f1', sub: 'もも' },
      { n: 'COFFEE', lab: '#5a3a24', lab2: '#33200f', liq: '#3b2415', cap: '#2b1c12', tc: '#f2e2c4', band: '#c9a26b', sub: 'BLACK' },
      { n: 'GREEN', lab: '#5a9b2e', lab2: '#3c711c', liq: '#c7b23c', cap: '#5a9b2e', tc: '#ffffff', band: '#f0f6df', sub: 'TEA' },
      { n: 'SODA', lab: '#57b7e8', lab2: '#2f8cc4', liq: '#d9f1fb', cap: '#ffffff', tc: '#ffffff', band: '#ffffff', sub: 'blue' },
      { n: 'MINERAL', lab: '#3a8fb0', lab2: '#256c88', liq: '#c4e6f3', cap: '#2f7f9a', tc: '#ffffff', band: '#ffffff', sub: '天然水' },
      { n: 'CAFE', lab: '#8a5a3a', lab2: '#5e3a22', liq: '#c9a074', cap: '#e8e0d0', tc: '#fff6e6', band: '#f3e3c8', sub: 'LATTE' },
      { n: 'APPLE', lab: '#c9343a', lab2: '#8f1c24', liq: '#e8d58a', cap: '#c9343a', tc: '#ffffff', band: '#ffe4e4', sub: 'りんご' },
      { n: 'GRAPE', lab: '#7d4bb3', lab2: '#57307f', liq: '#c9b0dc', cap: '#7d4bb3', tc: '#ffffff', band: '#f1e6fb', sub: 'ぶどう' },
      { n: 'BARLEY', lab: '#9a7a2e', lab2: '#6d5518', liq: '#c08a34', cap: '#d9c07a', tc: '#fffbe8', band: '#f5ecd0', sub: '麦茶' },
      { n: 'MATCHA', lab: '#3f8a3a', lab2: '#2a6327', liq: '#9cc16a', cap: '#3f8a3a', tc: '#ffffff', band: '#e9f5e2', sub: '抹茶' },
      { n: 'PUDDING', lab: '#e2b13c', lab2: '#b8862a', liq: '#f5e2a0', cap: '#e2b13c', tc: '#4a3212', band: '#fff8e0', sub: 'custard' },
    ];
    const priceList = ['¥130', '¥130', '¥130', '¥130', '¥140', '¥150', '¥120', '¥140', '¥130', '¥130', '¥130', '¥110', '¥140', '¥120', '¥140', '¥130', '¥150', '¥150'];
    const soldOut = { '0,1': true, '1,4': true };

    function drawCan(cx, baseY, s) {
      const w = 60, h = 108, x = cx - w / 2, top = baseY - h;
      const sh = ctx.createLinearGradient(x, 0, x + w, 0);
      sh.addColorStop(0, s.lab2); sh.addColorStop(0.26, s.lab); sh.addColorStop(0.6, s.lab2); sh.addColorStop(0.76, s.lab); sh.addColorStop(1, s.lab2);
      ctx.fillStyle = sh; rrect(ctx, x, top, w, h, 9); ctx.fill();
      ctx.save(); rrect(ctx, x, top, w, h, 9); ctx.clip();
      ctx.fillStyle = s.band; ctx.fillRect(x, top + h * 0.34, w, h * 0.30);
      ctx.fillStyle = s.lab; ctx.fillRect(x, top + h * 0.58, w, 5); ctx.fillRect(x, top + h * 0.40, w, 2);
      ctx.fillStyle = s.lab2; ctx.font = 'bold 16px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.n, cx, top + h * 0.49 - 8);
      ctx.font = 'bold 10px "Yu Gothic","Meiryo",Arial,sans-serif'; ctx.fillText(s.sub, cx, top + h * 0.49 + 9);
      ctx.restore();
      const rimg = ctx.createLinearGradient(x, 0, x + w, 0);
      rimg.addColorStop(0, '#6c7278'); rimg.addColorStop(0.3, '#e4e8ea'); rimg.addColorStop(0.55, '#9aa0a5'); rimg.addColorStop(0.8, '#d4d8da'); rimg.addColorStop(1, '#5e646a');
      ctx.fillStyle = rimg; rrect(ctx, x - 1, top, w + 2, 8, 4); ctx.fill();
      ctx.fillStyle = rimg; rrect(ctx, x - 1, baseY - 8, w + 2, 8, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x + 8, top + 2, w - 16, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.26)'; rrect(ctx, x + 7, top + 10, 6, h - 20, 3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.10)'; rrect(ctx, x + 16, top + 12, 3, h - 24, 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      for (let i = 0; i < 10; i++) { ctx.beginPath(); ctx.arc(x + 10 + rv.next() * (w - 20), top + 12 + rv.next() * (h - 24), 0.8 + rv.next() * 1.2, 0, 6.283); ctx.fill(); }
    }

    function bodyPath(bx, top, bodyTop, baseY) {
      const hw = 25;
      ctx.beginPath();
      ctx.moveTo(bx - 15, top + 22);
      ctx.lineTo(bx - hw, bodyTop);
      ctx.quadraticCurveTo(bx - hw, bodyTop + 6, bx - hw, bodyTop + 16);
      ctx.lineTo(bx - hw, baseY - 8);
      ctx.quadraticCurveTo(bx - hw, baseY, bx - hw + 8, baseY);
      ctx.lineTo(bx + hw - 8, baseY);
      ctx.quadraticCurveTo(bx + hw, baseY, bx + hw, baseY - 8);
      ctx.lineTo(bx + hw, bodyTop + 16);
      ctx.quadraticCurveTo(bx + hw, bodyTop + 6, bx + hw, bodyTop);
      ctx.lineTo(bx + 15, top + 22);
      ctx.closePath();
    }

    function drawBottle(cx, baseY, s) {
      const bw = 50, top = baseY - 152, bodyTop = baseY - 104;
      bodyPath(cx, top, bodyTop, baseY);
      const gg = ctx.createLinearGradient(cx - 25, 0, cx + 25, 0);
      gg.addColorStop(0, '#9db8c8'); gg.addColorStop(0.22, '#e3eff5'); gg.addColorStop(0.55, '#c8dde8'); gg.addColorStop(0.8, '#eef6f9'); gg.addColorStop(1, '#88a4b4');
      ctx.fillStyle = gg; ctx.fill();
      ctx.save(); bodyPath(cx, top, bodyTop, baseY); ctx.clip();
      // clear shoulder/neck showing liquid below
      const lg = ctx.createLinearGradient(cx - 25, 0, cx + 25, 0);
      lg.addColorStop(0, shade(s.liq, 0.66)); lg.addColorStop(0.3, shade(s.liq, 1.1)); lg.addColorStop(0.65, s.liq); lg.addColorStop(1, shade(s.liq, 0.64));
      ctx.fillStyle = lg; ctx.fillRect(cx - 30, bodyTop + 2, 60, baseY - bodyTop);
      ctx.fillStyle = 'rgba(255,255,255,0.34)'; ctx.fillRect(cx - 30, bodyTop + 2, 60, 3);
      const labTop = baseY - 88, labH = 54;
      const labg = ctx.createLinearGradient(cx - 25, 0, cx + 25, 0);
      labg.addColorStop(0, s.lab2); labg.addColorStop(0.3, s.lab); labg.addColorStop(0.62, s.lab2); labg.addColorStop(0.82, s.lab); labg.addColorStop(1, s.lab2);
      ctx.fillStyle = labg; ctx.fillRect(cx - 30, labTop, 60, labH);
      ctx.fillStyle = s.band; ctx.fillRect(cx - 30, labTop + 5, 60, 8); ctx.fillRect(cx - 30, labTop + labH - 8, 60, 3);
      ctx.fillStyle = s.tc; ctx.font = 'bold 17px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.n, cx, labTop + 28);
      ctx.font = 'bold 10px "Yu Gothic","Meiryo",Arial,sans-serif'; ctx.fillText(s.sub, cx, labTop + 42);
      ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(cx - 30, baseY - 30, 60, 2); ctx.fillRect(cx - 30, baseY - 22, 60, 2);
      ctx.restore();
      bodyPath(cx, top, bodyTop, baseY); ctx.strokeStyle = 'rgba(90,120,140,0.6)'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.40)'; rrect(ctx, cx - 20, bodyTop + 14, 5, baseY - bodyTop - 24, 2.5); ctx.fill();
      ctx.fillStyle = 'rgba(190,208,220,0.95)'; rrect(ctx, cx - 15, top + 20, 30, 4, 2); ctx.fill();
      const capg = ctx.createLinearGradient(cx - 14, 0, cx + 14, 0);
      capg.addColorStop(0, shade(s.cap, 0.6)); capg.addColorStop(0.35, s.cap); capg.addColorStop(0.7, shade(s.cap, 0.82)); capg.addColorStop(1, shade(s.cap, 0.55));
      ctx.fillStyle = capg; rrect(ctx, cx - 14, top, 28, 21, 4); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; for (let k = 0; k < 6; k++) ctx.fillRect(cx - 12 + k * 4.6, top + 3, 1.5, 15);
      ctx.fillStyle = 'rgba(255,255,255,0.32)'; ctx.fillRect(cx - 9, top + 2, 3, 16);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(cx - 18 + rv.next() * 36, bodyTop + 16 + rv.next() * (baseY - bodyTop - 24), 0.8 + rv.next() * 1.2, 0, 6.283); ctx.fill(); }
    }

    for (let r = 0; r < rows; r++) {
      const y0 = r * rh;
      rrect(ctx, 10, y0 + 8, 876, rh - 14, 14);
      const g = ctx.createLinearGradient(0, y0, 0, y0 + rh);
      g.addColorStop(0, '#a9d2f4'); g.addColorStop(0.38, '#dceefc'); g.addColorStop(1, '#98c4ec');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = '#3d78b8'; ctx.lineWidth = 4; ctx.stroke();
      const gl = ctx.createLinearGradient(0, y0 + 8, 0, y0 + 70);
      gl.addColorStop(0, 'rgba(255,255,255,0.55)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl; rrect(ctx, 16, y0 + 10, 864, 60, 10); ctx.fill();
      // shelf / price strip
      const sg = ctx.createLinearGradient(0, y0 + rh - 48, 0, y0 + rh - 8);
      sg.addColorStop(0, '#4b7cb4'); sg.addColorStop(0.22, '#7ba6d4'); sg.addColorStop(0.3, '#2f5c90'); sg.addColorStop(1, '#1f406a');
      ctx.fillStyle = sg; ctx.fillRect(14, y0 + rh - 48, 868, 42);
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(14, y0 + rh - 48, 868, 2);
      for (let ci = 0; ci < cols; ci++) {
        const idx = r * cols + ci, spec = L[idx % L.length], hot = r === 2 && ci >= 3;
        const cx = ci * cw + cw / 2, baseY = y0 + rh - 54;
        if (ci > 0) { ctx.fillStyle = 'rgba(40,86,140,0.22)'; ctx.fillRect(ci * cw - 1, y0 + 18, 2, rh - 70); }
        const type = (idx % 5 === 1 || idx % 5 === 3) ? 'can' : 'bottle';
        // soft contact shadow on the shelf
        ctx.fillStyle = 'rgba(30,60,100,0.20)'; ctx.beginPath(); ctx.ellipse(cx, baseY - 1, type === 'can' ? 30 : 24, 5, 0, 0, 6.283); ctx.fill();
        if (type === 'can') drawCan(cx, baseY - 8, spec); else drawBottle(cx, baseY, spec);
        // price button
        const px = ci * cw + 18, py = y0 + rh - 43, pw = cw - 36, ph = 29;
        rrect(ctx, px, py, pw, ph, 7);
        ctx.fillStyle = hot ? '#ffe3d8' : '#eef6fc'; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = hot ? '#c0392b' : '#2a62a8'; ctx.stroke();
        ctx.fillStyle = hot ? '#d0392b' : '#1f6fc4'; rrect(ctx, px + 5, py + 7, 10, 15, 3); ctx.fill();
        ctx.fillStyle = hot ? '#8f1f16' : '#102c66'; ctx.font = 'bold 20px Arial,sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText(priceList[idx], px + pw - 8, py + ph / 2 + 1);
        ctx.font = 'bold 9px Arial,sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(hot ? 'HOT' : 'COLD', px + 18, py + ph / 2 + 1);
        if (soldOut[r + ',' + ci]) {
          ctx.fillStyle = 'rgba(14,22,36,0.46)'; rrect(ctx, ci * cw + 10, y0 + 14, cw - 20, rh - 68, 8); ctx.fill();
          ctx.save(); ctx.translate(cx, baseY - 66); ctx.rotate(-0.32);
          ctx.fillStyle = '#ff4a3a'; ctx.font = 'bold 38px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3; ctx.strokeText('売切', 0, 0); ctx.fillText('売切', 0, 0); ctx.restore();
          ctx.fillStyle = 'rgba(120,132,146,0.92)'; rrect(ctx, px, py, pw, ph, 7); ctx.fill();
          ctx.fillStyle = '#333b45'; ctx.font = 'bold 19px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('売切', px + pw / 2, py + ph / 2 + 1);
        }
      }
    }
    // small top strip labels inside the glass ("つめた〜い" blue / "あったか〜い" red)
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath(); ctx.moveTo(70, 0); ctx.lineTo(210, 0); ctx.lineTo(40, 640); ctx.lineTo(-100, 640); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(260, 0); ctx.lineTo(312, 0); ctx.lineTo(142, 640); ctx.lineTo(90, 640); ctx.closePath(); ctx.fill();
    // subtle glass darkening at the frame edges for depth
    const vg = ctx.createRadialGradient(448, 320, 220, 448, 320, 560);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,24,44,0.22)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, 896, 640);
    _tex.display = canvasTex(c, { srgb: true, wrap: false });
  }

  // red brand header band (1024 x 176)
  {
    const W = 1024, H = 176, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.scale(2, 2); // drawn in 512 x 88 space
    const g = ctx.createLinearGradient(0, 0, 0, 88);
    g.addColorStop(0, '#dd3f33'); g.addColorStop(0.45, '#c92e26'); g.addColorStop(1, '#9c1d18');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 88);
    const gl = ctx.createLinearGradient(0, 0, 0, 30); gl.addColorStop(0, 'rgba(255,255,255,0.28)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, 512, 30);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0, 82, 512, 6);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(60,8,6,0.45)'; ctx.font = 'italic bold 60px Arial,sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('DRINK', 27, 47);
    ctx.fillStyle = '#ffffff'; ctx.fillText('DRINK', 25, 45);
    ctx.fillStyle = '#ffe3da'; ctx.beginPath(); ctx.arc(234, 68, 4, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#ffe7df'; ctx.font = 'bold 36px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('つめた〜い', 492, 48);
    // snow dots
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [sx, sy, sr] of [[214, 20, 3.5], [426, 16, 3], [200, 74, 2.4], [176, 60, 2]]) { ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 6.283); ctx.fill(); }
    // fine printed frame line
    ctx.strokeStyle = 'rgba(255,225,215,0.45)'; ctx.lineWidth = 1.5; ctx.strokeRect(6, 6, 500, 76);
    weather(ctx, 512, 88, 31, 0.10);
    _tex.header = canvasTex(c, { srgb: true, wrap: false });
  }

  // LCD strip (512 x 192)
  {
    const W = 512, H = 192, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = '#0a1a12'; ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, 320);
    g.addColorStop(0, 'rgba(40,110,76,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#49dc92'; ctx.font = 'bold 30px Arial,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('MONEY', 24, 20);
    ctx.fillStyle = '#a6ffcf'; ctx.font = 'bold 108px "Courier New",monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText('¥130', 486, 118);
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; for (let y = 0; y < H; y += 10) ctx.fillRect(0, y, W, 2);
    _tex.lcd = canvasTex(c, { srgb: true, wrap: false });
  }

  // POINT CARD sticker (320 x 224)
  {
    const W = 320, H = 224, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.scale(2, 2); // 160 x 112
    ctx.fillStyle = '#f4f3ee'; rrect(ctx, 0, 0, 160, 112, 9); ctx.fill();
    ctx.strokeStyle = '#8b8f8c'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#1f8a5a'; ctx.fillRect(5, 5, 150, 29);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 18px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('POINT CARD', 80, 20);
    ctx.fillStyle = '#23405e'; ctx.font = 'bold 16px "Yu Gothic","Meiryo",sans-serif';
    ctx.fillText('ポイントカード', 80, 50);
    ctx.fillStyle = '#1c1c1c';
    let bx = 14; const r3 = new RNG(88);
    while (bx < 146) { const bw = 1.6 + ((r3.next() * 3.4) | 0); ctx.fillRect(bx, 68, bw, 28); bx += bw + 1.6 + ((r3.next() * 2.6) | 0); }
    ctx.fillStyle = '#6a6f6c'; ctx.font = 'bold 8px Arial,sans-serif'; ctx.fillText('1P = 1円 貯まります', 80, 103);
    weather(ctx, 160, 112, 41, 0.12);
    _tex.sticker = canvasTex(c, { srgb: true, wrap: false });
  }

  // coin slot face plate (384 x 192) — brushed metal with engraved legends
  {
    const W = 384, H = 192, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.scale(2, 2); // 192 x 96
    const g = ctx.createLinearGradient(0, 0, 192, 96);
    g.addColorStop(0, '#d4d8db'); g.addColorStop(0.35, '#aab0b5'); g.addColorStop(0.6, '#c9cdd0'); g.addColorStop(1, '#8f969b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 192, 96);
    for (let i = 0; i < 60; i++) { ctx.fillStyle = `rgba(${i % 2 ? '255,255,255' : '40,44,48'},0.06)`; ctx.fillRect(0, i * 1.6, 192, 0.8); }
    ctx.fillStyle = '#23282c'; ctx.font = 'bold 15px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('硬貨', 12, 20);
    ctx.font = 'bold 9px Arial,sans-serif'; ctx.fillText('COINS', 48, 21);
    ctx.font = 'bold 13px Arial,sans-serif'; ctx.fillStyle = '#1b2024';
    ctx.fillText('10   50   100   500', 12, 42);
    ctx.fillStyle = '#b3281f'; ctx.font = 'bold 11px "Yu Gothic","Meiryo",sans-serif';
    ctx.fillText('返却 LEVER', 12, 74);
    // slot surround (dark recess) on the right side
    rrect(ctx, 118, 12, 62, 72, 6); ctx.fillStyle = '#2b3034'; ctx.fill();
    rrect(ctx, 123, 17, 52, 62, 4); ctx.fillStyle = '#c3c8cc'; ctx.fill();
    rrect(ctx, 145, 24, 8, 46, 3); ctx.fillStyle = '#08090a'; ctx.fill();
    ctx.fillStyle = '#3a4045'; ctx.fillRect(130, 66, 38, 4);
    // screw heads
    for (const [sx, sy] of [[8, 8], [184, 8], [8, 88], [184, 88]]) { ctx.fillStyle = '#5c6266'; ctx.beginPath(); ctx.arc(sx, sy, 3, 0, 6.283); ctx.fill(); ctx.fillStyle = '#202428'; ctx.fillRect(sx - 2.4, sy - 0.6, 4.8, 1.2); }
    _tex.coinPlate = canvasTex(c, { srgb: true, wrap: false });
  }

  // bill acceptor face plate (384 x 192)
  {
    const W = 384, H = 192, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.scale(2, 2); // 192 x 96
    const g = ctx.createLinearGradient(0, 0, 0, 96);
    g.addColorStop(0, '#6f7a82'); g.addColorStop(0.45, '#5a656d'); g.addColorStop(1, '#464f56');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 192, 96);
    ctx.strokeStyle = 'rgba(220,228,232,0.35)'; ctx.lineWidth = 2; ctx.strokeRect(2, 2, 188, 92);
    ctx.fillStyle = '#e9eef1'; ctx.font = 'bold 15px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('紙幣', 12, 20);
    ctx.font = 'bold 9px Arial,sans-serif'; ctx.fillText('BILL', 48, 21);
    // insertion mouth
    rrect(ctx, 20, 40, 152, 24, 5); ctx.fillStyle = '#1b2024'; ctx.fill();
    rrect(ctx, 24, 45, 144, 6, 3); ctx.fillStyle = '#050607'; ctx.fill();
    ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.moveTo(100, 82); ctx.lineTo(116, 70); ctx.lineTo(132, 82); ctx.lineTo(132, 88); ctx.lineTo(116, 77); ctx.lineTo(100, 88); ctx.closePath(); ctx.fill();
    for (const [sx, sy] of [[8, 8], [184, 8], [8, 88], [184, 88]]) { ctx.fillStyle = '#aab2b7'; ctx.beginPath(); ctx.arc(sx, sy, 3, 0, 6.283); ctx.fill(); ctx.fillStyle = '#202428'; ctx.fillRect(sx - 2.4, sy - 0.6, 4.8, 1.2); }
    _tex.billPlate = canvasTex(c, { srgb: true, wrap: false });
  }

  // IC card reader face (320 x 192)
  {
    const W = 320, H = 192, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.scale(2, 2); // 160 x 96
    const g = ctx.createLinearGradient(0, 0, 0, 96);
    g.addColorStop(0, '#2d5f9c'); g.addColorStop(1, '#1a3d70');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 160, 96);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(2, 2, 156, 92);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 20px Arial,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('IC', 14, 30);
    ctx.font = 'bold 11px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('カード', 44, 30);
    // contactless waves
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(44, 60, 8 + k * 8, -0.7, 0.7); ctx.stroke(); }
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(44, 60, 3.5, 0, 6.283); ctx.fill();
    ctx.font = 'bold 10px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('タッチでお支払い', 78, 56);
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = 'bold 9px Arial,sans-serif'; ctx.fillText('TRANSPORT IC', 78, 72);
    _tex.icPlate = canvasTex(c, { srgb: true, wrap: false });
  }

  // speed limit "30" sign (1024 x 1024)
  {
    const S = 1024, c = makeCanvas(S), ctx = c.getContext('2d');
    ctx.scale(4, 4); // 256 x 256 space
    ctx.fillStyle = '#eceae3'; ctx.fillRect(0, 0, 256, 256);
    // subtle plate sheen
    const sheen = ctx.createLinearGradient(0, 0, 256, 256);
    sheen.addColorStop(0, 'rgba(255,255,255,0.35)'); sheen.addColorStop(0.45, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(70,62,48,0.14)');
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, 256, 256);
    ctx.beginPath(); ctx.arc(128, 128, 121, 0, 6.283); ctx.fillStyle = '#f4f3ee'; ctx.fill();
    ctx.beginPath(); ctx.arc(128, 128, 103, 0, 6.283); ctx.lineWidth = 26; ctx.strokeStyle = '#c3211a'; ctx.stroke();
    // inner fine white keyline
    ctx.beginPath(); ctx.arc(128, 128, 88.5, 0, 6.283); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.stroke();
    ctx.fillStyle = '#15388c'; ctx.font = 'bold 124px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('30', 128, 138);
    // embossed inner shadow on numerals
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillText('30', 128, 136.2);
    ctx.fillStyle = '#15388c'; ctx.fillText('30', 128, 138);
    // weathering: sun fade, dust at the bottom, small chips in the red ring, water streaks
    ctx.fillStyle = 'rgba(232,226,210,0.14)'; ctx.beginPath(); ctx.arc(128, 128, 120, 0, 6.283); ctx.fill();
    const r4 = new RNG(303);
    for (let i = 0; i < 9; i++) {
      const a = r4.range(0, 6.283);
      ctx.fillStyle = 'rgba(236,234,226,0.55)';
      ctx.beginPath(); ctx.arc(128 + Math.cos(a) * 103, 128 + Math.sin(a) * 103, 1.2 + r4.next() * 2.6, 0, 6.283); ctx.fill();
    }
    for (let i = 0; i < 30; i++) {
      const x = r4.range(14, 242), y = r4.range(14, 242), len = 8 + r4.next() * 34;
      const gr = ctx.createLinearGradient(0, y, 0, y + len);
      gr.addColorStop(0, `rgba(84,72,54,${0.10 + r4.next() * 0.14})`); gr.addColorStop(1, 'rgba(84,72,54,0)');
      ctx.fillStyle = gr; ctx.fillRect(x, y, 1 + r4.next() * 3.2, len);
    }
    const g = ctx.createLinearGradient(0, 140, 0, 250); g.addColorStop(0, 'rgba(92,80,60,0)'); g.addColorStop(1, 'rgba(92,80,60,0.34)');
    ctx.beginPath(); ctx.arc(128, 128, 120, 0, 6.283); ctx.fillStyle = g; ctx.fill();
    scratches(ctx, 256, 256, 305, 26, 0.12);
    _tex.sign30 = canvasTex(c, { srgb: true, wrap: false });
  }

  // supplementary plate for the 30 sign (512 x 192)
  {
    const W = 512, H = 192, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.scale(2, 2); // 256 x 96
    ctx.fillStyle = '#eceae2'; ctx.fillRect(0, 0, 256, 96);
    const sheen = ctx.createLinearGradient(0, 0, 256, 96); sheen.addColorStop(0, 'rgba(255,255,255,0.3)'); sheen.addColorStop(0.5, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(70,62,48,0.12)');
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#1d3d86'; ctx.lineWidth = 6; ctx.strokeRect(7, 7, 242, 82);
    ctx.strokeStyle = 'rgba(29,61,134,0.45)'; ctx.lineWidth = 1.5; ctx.strokeRect(13, 13, 230, 70);
    ctx.fillStyle = '#1a2c5c'; ctx.font = 'bold 44px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('速度落とせ', 128, 49);
    // bolt heads
    for (const [sx, sy] of [[16, 16], [240, 16], [16, 80], [240, 80]]) { ctx.fillStyle = '#8e9294'; ctx.beginPath(); ctx.arc(sx, sy, 3.2, 0, 6.283); ctx.fill(); ctx.fillStyle = '#4a4e50'; ctx.beginPath(); ctx.arc(sx, sy, 1.4, 0, 6.283); ctx.fill(); }
    weather(ctx, 256, 96, 33, 0.26);
    scratches(ctx, 256, 96, 36, 12, 0.1);
    _tex.subPlate = canvasTex(c, { srgb: true, wrap: false });
  }

  // yellow diamond school-route sign with alpha corners (768 x 768)
  {
    const S = 768, c = makeCanvas(S), ctx = c.getContext('2d');
    ctx.scale(2, 2); // 384 x 384
    ctx.clearRect(0, 0, 384, 384);
    const dia = (inset) => { ctx.beginPath(); ctx.moveTo(192, 12 + inset * 1.4); ctx.lineTo(372 - inset * 1.4, 192); ctx.lineTo(192, 372 - inset * 1.4); ctx.lineTo(12 + inset * 1.4, 192); ctx.closePath(); };
    ctx.lineJoin = 'round';
    dia(0); ctx.fillStyle = '#f4f2ea'; ctx.fill();
    dia(5); ctx.fillStyle = '#1c1b18'; ctx.fill();
    dia(13); ctx.fillStyle = '#f6c60e'; ctx.fill();
    dia(26); ctx.lineWidth = 5; ctx.strokeStyle = '#1c1b18'; ctx.stroke();
    // sun-fade patch on the yellow field
    const fade = ctx.createRadialGradient(150, 130, 20, 150, 130, 200);
    fade.addColorStop(0, 'rgba(255,235,140,0.35)'); fade.addColorStop(1, 'rgba(255,235,140,0)');
    dia(14); ctx.fillStyle = fade; ctx.fill();
    // walking children silhouettes
    ctx.fillStyle = '#171614';
    const kid = (x, y, s, lean, bag) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(lean);
      ctx.beginPath(); ctx.arc(0, -48, 10.5, 0, 6.283); ctx.fill();                // head
      ctx.beginPath(); ctx.ellipse(0, -56, 19, 4.2, 0, 0, 6.283); ctx.fill();      // hat brim
      ctx.beginPath(); ctx.ellipse(0, -62, 10, 6.5, 0, 0, 6.283); ctx.fill();      // hat crown
      rrect(ctx, -11, -36, 22, 38, 6); ctx.fill();                                  // body
      if (bag) { rrect(ctx, -20, -32, 10, 20, 3); ctx.fill(); ctx.strokeStyle = '#171614'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(-15, -32); ctx.lineTo(4, -38); ctx.stroke(); }
      ctx.lineWidth = 7.5; ctx.strokeStyle = '#171614'; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-5, 1); ctx.lineTo(-10, 30); ctx.moveTo(5, 1); ctx.lineTo(12, 28); ctx.stroke(); // legs
      ctx.beginPath(); ctx.moveTo(-10, -28); ctx.lineTo(-19, -6); ctx.stroke(); // arm
      ctx.beginPath(); ctx.moveTo(10, -28); ctx.lineTo(21, -12); ctx.stroke();
      ctx.fillStyle = '#171614'; ctx.beginPath(); ctx.ellipse(-12, 31, 6.5, 3.4, 0, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.ellipse(14.5, 29, 6.5, 3.4, 0, 0, 6.283); ctx.fill();
      ctx.restore();
    };
    kid(147, 210, 1.22, -0.05, true);
    kid(230, 216, 1.04, 0.06, false);
    // small hand-in-hand link
    ctx.strokeStyle = '#171614'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(166, 179); ctx.lineTo(192, 176); ctx.stroke();
    ctx.fillStyle = '#171614'; ctx.font = 'bold 52px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('通学路', 192, 290);
    // weathering: dust at the bottom corner, small edge chips, streaks
    const r5 = new RNG(404);
    for (let i = 0; i < 20; i++) { ctx.fillStyle = `rgba(80,70,50,${0.05 + r5.next() * 0.08})`; ctx.fillRect(r5.range(60, 320), r5.range(60, 330), r5.range(4, 22), r5.range(1, 4)); }
    const dg = ctx.createLinearGradient(0, 250, 0, 372); dg.addColorStop(0, 'rgba(96,82,54,0)'); dg.addColorStop(1, 'rgba(96,82,54,0.26)');
    dia(13); ctx.save(); ctx.clip(); ctx.fillStyle = dg; ctx.fillRect(0, 0, 384, 384); ctx.restore();
    scratches(ctx, 384, 384, 407, 20, 0.12);
    _tex.school = canvasTex(c, { srgb: true, wrap: false });
  }

  // recycle bin label (512 x 640)
  {
    const W = 512, H = 640, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.scale(4, 4); // 128 x 160
    ctx.fillStyle = '#eef1ef'; rrect(ctx, 0, 0, 128, 160, 8); ctx.fill();
    ctx.strokeStyle = '#1f5c50'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#237a66'; ctx.fillRect(4, 4, 120, 36);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('かん・びん', 64, 23);
    // recycle triangle arrows
    ctx.strokeStyle = '#237a66'; ctx.lineWidth = 7.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(64, 52); ctx.lineTo(95, 104); ctx.lineTo(33, 104); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#2a8f78';
    for (const [x, y, a] of [[64, 52, 1.05], [95, 104, 3.3], [33, 104, 5.4]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(6, 4); ctx.lineTo(-6, 4); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#1f4f5c'; ctx.font = 'bold 15px Arial,sans-serif'; ctx.fillText('CAN & BOTTLE', 64, 124);
    ctx.fillStyle = '#4c5a5e'; ctx.font = 'bold 9px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('空きかん・ペットボトル', 64, 140);
    weather(ctx, 128, 160, 55, 0.24);
    scratches(ctx, 128, 160, 58, 10, 0.12);
    _tex.binLabel = canvasTex(c, { srgb: true, wrap: false });
  }

  // pole transformer nameplate (256 x 176)
  {
    const W = 256, H = 176, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = '#c9cdc9'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#2a2e30'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, W - 12, H - 12);
    ctx.fillStyle = '#1d2226'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('単相柱上変圧器', W / 2, 38);
    ctx.font = 'bold 30px Arial,sans-serif'; ctx.fillText('50 kVA', W / 2, 80);
    ctx.font = 'bold 18px Arial,sans-serif'; ctx.fillText('6600V / 210-105V', W / 2, 112);
    ctx.font = 'bold 15px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('東洋変圧器工業株式会社', W / 2, 142);
    weather(ctx, W, H, 71, 0.3);
    _tex.trafoPlate = canvasTex(c, { srgb: true, wrap: false });
  }

  // rust streak + splash decals (RGBA, used on painted props near feet/edges)
  _tex.rustStreak = (() => {
    const W = 256, H = 512, c = makeCanvas(W, H), ctx = c.getContext('2d');
    const img = ctx.createImageData(W, H), d = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = 1 - y / H;
      const n = pfbm(u * 2.2, v * 1.1, 5, 4, 311);
      const f = pfbm(u * 8, v * 2.6, 4, 3, 317);
      const drip = smoothstep(0.42, 0.74, pfbm(u * 6.5, 0.3, 4, 2, 331));
      const fall = Math.pow(clamp(v, 0, 1), 1.5);
      const a = smoothstep(0.42, 0.66, n * 0.52 + f * 0.34 + v * 0.34) * fall * (0.5 + 0.5 * drip);
      const edge = smoothstep(0.0, 0.16, u) * smoothstep(0.0, 0.16, 1 - u) * smoothstep(0.0, 0.1, v) * smoothstep(0.0, 0.16, 1 - v);
      const tone = pfbm(u * 13, v * 13, 3, 2, 337);
      const i = (y * W + x) * 4;
      d[i] = lerp(0.32, 0.60, tone) * 255; d[i + 1] = lerp(0.18, 0.33, tone) * 255; d[i + 2] = lerp(0.09, 0.17, tone) * 255;
      d[i + 3] = clamp(a * edge * 1.9, 0, 0.86) * 255;
    }
    ctx.putImageData(img, 0, 0);
    return canvasTex(c, { srgb: true, wrap: false });
  })();
  _tex.grimeSplash = (() => {
    const W = 512, H = 256, c = makeCanvas(W, H), ctx = c.getContext('2d');
    const img = ctx.createImageData(W, H), d = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = 1 - y / H;
      const n = pfbm(u * 3.5, v * 1.6, 5, 4, 401);
      const f = pfbm(u * 16, v * 7, 4, 3, 409);
      const low = Math.pow(clamp(1 - v * 1.25, 0, 1), 0.75);
      const a = smoothstep(0.4, 0.66, n * 0.55 + f * 0.35 + low * 0.42) * low;
      const edge = smoothstep(0.0, 0.12, u) * smoothstep(0.0, 0.12, 1 - u) * smoothstep(0.0, 0.35, v) * smoothstep(0.0, 0.12, 1 - v);
      const tone = pfbm(u * 22, v * 22, 3, 2, 419);
      const i = (y * W + x) * 4;
      d[i] = lerp(0.24, 0.45, tone) * 255; d[i + 1] = lerp(0.20, 0.36, tone) * 255; d[i + 2] = lerp(0.14, 0.25, tone) * 255;
      d[i + 3] = clamp(a * edge * 1.9, 0, 0.85) * 255;
    }
    ctx.putImageData(img, 0, 0);
    return canvasTex(c, { srgb: true, wrap: false });
  })();

  return _tex;
}

// decal materials (alpha-blended overlays that hug painted surfaces)
const _decalMats = new Map();
function decalMat(map, opacity = 1, rough = 0.82) {
  const key = map.uuid + '|' + opacity + '|' + rough;
  let m = _decalMats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      map, transparent: true, opacity, roughness: rough, metalness: 0.05, envMapIntensity: 0.4,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    _decalMats.set(key, m);
  }
  return m;
}
function addDecal(parent, map, w, h, x, y, z, ry = 0, rx = 0, rz = 0, opacity = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), decalMat(map, opacity));
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.renderOrder = 2; m.castShadow = false; m.receiveShadow = true;
  parent.add(m);
  return m;
}
// ===========================================================================
// MAIN
// ===========================================================================
export function createProps(scene) {
  const group = new THREE.Group();
  group.name = 'props';
  scene.add(group);

  const colliders = [];
  const rng = new RNG(20260728);
  const tex = propsTextures();
  const windUniform = { value: 0 };

  const addColliderAt = (x, z, hx, hz, label) => colliders.push({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, label });
  // pipe/cylinder between two points with UVs in metres (u = circumference, v = length)
  function pipeBetween(a, b, r, seg = 10) {
    const g = cylBetween(a, b, r, r, seg, false);
    const uv = g.attributes.uv, circ = 2 * Math.PI * r, len = a.distanceTo(b);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * len);
    return g;
  }
  const sphereMetric = (r, w = 10, h = 8) => uvMul(new THREE.SphereGeometry(r, w, h), 2 * Math.PI * r, Math.PI * r);

  // =========================================================================
  // 1) UTILITY POLES + WIRES
  // =========================================================================
  const poleZ = LANDMARKS.polesZ;
  const poleLat = LANDMARKS.poleLateral;
  const poleX = poleZ.map((z) => roadX(z) + poleLat);
  const poleYaw = poleZ.map((z) => roadYaw(z));
  const polePositions = poleZ.map((z, i) => new THREE.Vector3(poleX[i], 0, z));
  const POLE_H = 9.8, POLE_BOT = -0.3, POLE_SEG = 10.1, POLE_R0 = 0.185, POLE_R1 = 0.105;
  const poleR = (y) => POLE_R0 + (POLE_R1 - POLE_R0) * (y - POLE_BOT) / POLE_SEG;

  function atPole(i, g, lx = 0, ly = 0, lz = 0, rx = 0, ry = 0, rz = 0) {
    if (lx || ly || lz || rx || ry || rz) place(g, lx, ly, lz, rx, ry, rz);
    return place(g, poleX[i], 0, poleZ[i], 0, poleYaw[i], 0);
  }
  function poleAttach(i, lx, ly, lz = 0) {
    const c = Math.cos(poleYaw[i]), s = Math.sin(poleYaw[i]);
    return new THREE.Vector3(poleX[i] + lx * c + lz * s, ly, poleZ[i] - lx * s + lz * c);
  }

  // ---- materials (scanned Poly Haven PBR, metre UVs) ------------------------
  const poleConcreteMat = scanMat('brushed_concrete', { tile: 2.5, tint: 0xdfd8c6, roughness: 1.0, normalScale: 0.75, env: 0.35 }, 0xa8a498);
  const poleTrimMat = scanMat('brushed_concrete', { tile: 1.2, tint: 0xbdb6a5, roughness: 1.0, normalScale: 0.6, env: 0.3 }, 0x86857c);
  const sleeveMat = new THREE.MeshStandardMaterial({ map: tex.sleeve, roughness: 0.58, metalness: 0.05, envMapIntensity: 0.5 });
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x4b4a43, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide });
  const armSteelMat = scanMat('brushed_concrete', { tile: 0.62, tint: 0xb9c4c6, roughness: 0.85, metalness: 0.72, normalScale: 0.7, env: 0.7 }, 0x5a6064);
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x33373a, roughness: 0.44, metalness: 0.85, envMapIntensity: 0.8 });
  const ceramicMat = new THREE.MeshPhysicalMaterial({ color: 0xf1eee4, roughness: 0.2, metalness: 0.0, clearcoat: 0.6, clearcoatRoughness: 0.14, envMapIntensity: 1.0 });
  const plateMat = new THREE.MeshStandardMaterial({ map: tex.plates, roughness: 0.45, metalness: 0.1, envMapIntensity: 0.5 });
  const trafoMat = scanMat('brushed_concrete', { tile: 1.1, tint: 0xb6c4be, roughness: 0.82, metalness: 0.6, normalScale: 0.8, env: 0.65 }, 0x7c8183);
  const finMat = new THREE.MeshStandardMaterial({ color: 0x6c7174, roughness: 0.5, metalness: 0.68, envMapIntensity: 0.65 });
  const fuseMat = scanMat('brushed_concrete', { tile: 0.75, tint: 0xd2d8d4, roughness: 0.8, metalness: 0.55, normalScale: 0.6, env: 0.6 }, 0xa8aaa4);
  const plateTrafoMat = new THREE.MeshStandardMaterial({ map: tex.trafoPlate, roughness: 0.5, metalness: 0.35, envMapIntensity: 0.5 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xb9bebe, roughness: 0.42, metalness: 0.5, envMapIntensity: 0.75 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0xdde4e4, roughness: 0.2, metalness: 0.0, envMapIntensity: 0.9 });
  const coilMat = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.5, metalness: 0.25, envMapIntensity: 0.45 });

  const pb = new Bag();

  // seam ribbon hugging the tapered shaft (sin/cos azimuth: 0 = +Z)
  function seamRibbon(y0, y1, theta, halfAng, lift) {
    const pos = [], uv = [], idx = [], steps = 6;
    for (let k = 0; k <= steps; k++) {
      const y = y0 + (y1 - y0) * (k / steps);
      const r = poleR(y) + lift;
      pos.push(Math.sin(theta - halfAng) * r, y, Math.cos(theta - halfAng) * r);
      pos.push(Math.sin(theta + halfAng) * r, y, Math.cos(theta + halfAng) * r);
      uv.push(0, k / steps, 1, k / steps);
    }
    for (let k = 0; k < steps; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  function braceLocal(x0, y0, x1, y1, w = 0.028) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    const g = boxG(w, len, w);
    return place(g, (x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, Math.atan2(-dx, dy));
  }

  // ceramic pin insulator profile (lathe, ~0.24 m tall, 0.064 m max radius)
  const insProfile = [
    [0.022, 0.0], [0.040, 0.008], [0.061, 0.026], [0.065, 0.042], [0.041, 0.060], [0.034, 0.070],
    [0.057, 0.086], [0.061, 0.102], [0.039, 0.120], [0.033, 0.130], [0.053, 0.146], [0.056, 0.162],
    [0.033, 0.180], [0.023, 0.192], [0.023, 0.220], [0.017, 0.230], [0.0, 0.236],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const insGeo = new THREE.LatheGeometry(insProfile, 14);
  const INS_H = 0.236, ARM_T = 0.0375;

  // crossarm layout (local x = lateral from pole axis, arm along local X)
  const ARM_A = { y: 9.48, len: 1.56, cx: -0.04, ins: [-0.62, 0.62] };
  const ARM_B = { y: 8.84, len: 1.96, cx: 0.0, ins: [-0.86, 0.0, 0.86] };
  const ARM_C = { y: 8.20, len: 1.36, cx: -0.06, ins: [-0.50, 0.50] };

  for (let i = 0; i < poleZ.length; i++) {
    // tapered concrete shaft (16 sides) + footing collar
    pb.add('poles.concrete', poleConcreteMat, atPole(i, cylG(POLE_R1, POLE_R0, POLE_SEG, 16), 0, POLE_BOT + POLE_SEG / 2, 0));
    pb.add('poles.trim', poleTrimMat, atPole(i, cylG(0.235, 0.285, 0.30, 16), 0, -0.09, 0));
    // top cap dome
    pb.add('poles.trim', poleTrimMat, atPole(i, cylG(0.092, 0.113, 0.05, 14), 0, POLE_H + 0.02, 0));

    // striped protective sleeve on the bottom 1.4-1.5 m (kept UV 0..1, texture repeats 2x)
    const hs = 1.38 + (i % 3) * 0.065;
    pb.add('poles.sleeve', sleeveMat, atPole(i, new THREE.CylinderGeometry(poleR(hs) + 0.014, poleR(0) + 0.014, hs, 22, 1, true), 0, hs / 2, 0, 0, i * 1.37 + 0.4, 0));
    pb.add('poles.trim', poleTrimMat, atPole(i, cylG(poleR(hs) + 0.02, poleR(hs) + 0.022, 0.032, 16, true), 0, hs + 0.004, 0));

    // subtle vertical casting seam + form joint rings
    pb.add('poles.seam', seamMat, atPole(i, seamRibbon(hs + 0.03, 9.55, 0.34 + (i % 2) * 0.22, 0.045, 0.003)));
    for (const ry of [3.3, 6.5]) {
      pb.add('poles.trim', poleTrimMat, atPole(i, cylG(poleR(ry) + 0.005, poleR(ry) + 0.006, 0.028, 16, true), 0, ry, 0));
    }

    // climbing step bolts (first 3 m), alternating sides
    for (let k = 0; k < 5; k++) {
      const y = 1.62 + k * 0.42;
      const side = k % 2 === 0 ? 1 : -1;
      const dir = new THREE.Vector3(-0.28, 0.10, side * 0.95).normalize();
      const org = new THREE.Vector3(dir.x * (poleR(y) - 0.03), y + dir.y * (poleR(y) - 0.03), dir.z * (poleR(y) - 0.03));
      pb.add('poles.dark', darkSteelMat, atPole(i, rod(org, dir, 0.185, 0.011, 8)));
      // step bolt washer collar
      const wg = cylBetween(org.clone().addScaledVector(dir, 0.0), org.clone().addScaledVector(dir, 0.014), 0.02, 0.02, 8);
      pb.add('poles.dark', darkSteelMat, atPole(i, wg));
    }

    // pole number plate (atlas cell i), facing the road (-X local)
    {
      const pg = new THREE.PlaneGeometry(0.11, 0.20);
      const col = i % 3, row = (i / 3) | 0, u0 = col / 3, u1 = (col + 1) / 3, v1 = 1 - row * 0.5, v0 = v1 - 0.5;
      const uv = pg.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * (u1 - u0), v0 + uv.getY(k) * (v1 - v0));
      const py = 2.38;
      pb.add('poles.dark', darkSteelMat, atPole(i, boxG(0.006, 0.212, 0.122), -(poleR(py) + 0.006), py, 0));
      atPole(i, pg, -(poleR(py) + 0.011), py, 0, 0, -Math.PI / 2, 0);
      pb.add('poles.plates', plateMat, pg);
    }

    // steel crossarms + braces + U-bands + insulators
    const arms = [ARM_A, ARM_B, ARM_C];
    for (const arm of arms) {
      pb.add('poles.armSteel', armSteelMat, atPole(i, boxG(arm.len, 0.075, 0.075), arm.cx, arm.y, 0));
      // channel lips for a steel crossarm silhouette
      pb.add('poles.armSteel', armSteelMat, atPole(i, boxG(arm.len, 0.012, 0.092), arm.cx, arm.y + 0.040, 0));
      pb.add('poles.armSteel', armSteelMat, atPole(i, boxG(arm.len, 0.012, 0.092), arm.cx, arm.y - 0.040, 0));
      pb.add('poles.dark', darkSteelMat, atPole(i, cylG(poleR(arm.y) + 0.013, poleR(arm.y) + 0.013, 0.064, 16, true), 0, arm.y, 0));
      // washer plates + ceramic pin insulators
      for (const ix of arm.ins) {
        pb.add('poles.dark', darkSteelMat, atPole(i, cylG(0.034, 0.034, 0.016, 10), arm.cx + ix, arm.y + ARM_T + 0.004, 0));
        pb.add('poles.dark', darkSteelMat, atPole(i, cylG(0.012, 0.012, 0.052, 8), arm.cx + ix, arm.y + ARM_T + 0.012, 0));
        pb.add('poles.ceramic', ceramicMat, atPole(i, insGeo.clone(), arm.cx + ix, arm.y + ARM_T + 0.008, 0));
      }
      // diagonal braces
      const half = arm.len / 2;
      for (const sgn of [-1, 1]) {
        const ex = arm.cx + sgn * (half - 0.14), px0 = sgn * 0.035;
        if (Math.abs(ex) < 0.2) continue;
        pb.add('poles.armSteel', armSteelMat, atPole(i, braceLocal(px0, arm.y - 0.46, ex, arm.y - 0.035), 0, 0, 0));
        // brace end bolts
        pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.SphereGeometry(0.016, 8, 6), ex, arm.y - 0.048, 0));
      }
      // bolt heads along arm
      for (const bx of [-half + 0.08, half - 0.08]) {
        pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.CylinderGeometry(0.015, 0.015, 0.105, 6), arm.cx + bx, arm.y, 0, 0, 0, Math.PI / 2));
      }
    }

    // --- pole-specific hardware -------------------------------------------
    if (i === 2) {
      // pole transformer (0.45 dia x 0.85 tall) on the road-facing side of the pole
      const tx = -0.47, ty = 7.46;
      pb.add('poles.trafo', trafoMat, atPole(i, cylG(0.225, 0.225, 0.85, 24), tx, ty, 0));
      pb.add('poles.trafo', trafoMat, atPole(i, cylG(0.236, 0.236, 0.045, 24), tx, ty + 0.4475, 0));
      pb.add('poles.trafo', trafoMat, atPole(i, cylG(0.236, 0.236, 0.035, 24), tx, ty - 0.4425, 0));
      // cooling fins
      for (let k = 0; k < 16; k++) {
        const phi = (k / 16) * Math.PI * 2 + 0.12;
        const fin = new THREE.BoxGeometry(0.014, 0.64, 0.052);
        place(fin, Math.cos(phi) * 0.252, 0, Math.sin(phi) * 0.252, 0, -phi, 0);
        atPole(i, fin, tx, ty, 0);
        pb.add('poles.fins', finMat, fin);
      }
      // bushings on the lid
      for (const bz of [-0.10, 0, 0.10]) {
        pb.add('poles.ceramic', ceramicMat, atPole(i, new THREE.CylinderGeometry(0.024, 0.032, 0.12, 10), tx, ty + 0.47 + 0.06, bz));
        pb.add('poles.ceramic', ceramicMat, atPole(i, new THREE.SphereGeometry(0.026, 10, 8), tx, ty + 0.47 + 0.125, bz));
        pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.CylinderGeometry(0.036, 0.036, 0.014, 10), tx, ty + 0.47 + 0.008, bz));
      }
      // lifting lugs
      for (const sgn of [-1, 1]) pb.add('poles.fins', finMat, atPole(i, new THREE.BoxGeometry(0.05, 0.06, 0.02), tx + sgn * 0.13, ty + 0.49, 0.06));
      // nameplate facing the road
      {
        const np = new THREE.PlaneGeometry(0.17, 0.115);
        atPole(i, np, tx - 0.2275, ty + 0.13, 0, 0, -Math.PI / 2, 0);
        pb.add('poles.plateT', plateTrafoMat, np);
      }
      // mounting brackets + bands around pole
      for (const by of [ty - 0.24, ty + 0.24]) {
        pb.add('poles.armSteel', armSteelMat, atPole(i, boxG(0.42, 0.055, 0.075), -0.26, by, 0));
        pb.add('poles.dark', darkSteelMat, atPole(i, cylG(poleR(by) + 0.014, poleR(by) + 0.014, 0.064, 16, true), 0, by, 0));
        pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.CylinderGeometry(0.014, 0.014, 0.09, 6), -0.09, by, 0.055, Math.PI / 2, 0, 0));
      }
      // fusible cutout box lower on the pole, facing the road
      const fy = 6.34, fx = -(poleR(fy) + 0.075);
      pb.add('poles.fuseBox', fuseMat, atPole(i, rboxG(0.135, 0.34, 0.22, 0.018, 3), fx, fy, 0));
      pb.add('poles.fuseBox', fuseMat, atPole(i, rboxG(0.014, 0.27, 0.17, 0.004, 2), fx - 0.07, fy, 0));
      pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.BoxGeometry(0.02, 0.035, 0.035), fx - 0.08, fy + 0.01, 0.055));
      pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.CylinderGeometry(0.009, 0.009, 0.30, 8), fx - 0.081, fy, -0.048));
      for (const fz of [-0.065, 0, 0.065]) {
        pb.add('poles.ceramic', ceramicMat, atPole(i, new THREE.CylinderGeometry(0.02, 0.024, 0.10, 10), fx, fy + 0.17 + 0.05, fz));
        pb.add('poles.ceramic', ceramicMat, atPole(i, new THREE.SphereGeometry(0.021, 10, 8), fx, fy + 0.17 + 0.105, fz));
      }
      // conduit running down from the cutout
      const cx1 = -(poleR(5.8) + 0.035);
      pb.add('poles.dark', darkSteelMat, atPole(i, cylG(0.018, 0.018, 1.25, 10), cx1, 5.15, 0.055));
    }

    if (i === 1) {
      // curved streetlight arm + cobra-head fixture (off in daytime)
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.03, 7.12, 0), new THREE.Vector3(-0.08, 7.62, 0), new THREE.Vector3(-0.30, 8.10, 0),
        new THREE.Vector3(-0.76, 8.42, 0), new THREE.Vector3(-1.30, 8.51, 0), new THREE.Vector3(-1.86, 8.43, 0),
      ]);
      pb.add('poles.lamp', lampMat, atPole(i, new THREE.TubeGeometry(curve, 36, 0.038, 10, false)));
      pb.add('poles.lamp', lampMat, atPole(i, cylG(poleR(7.2) + 0.018, poleR(7.2) + 0.02, 0.075, 16), 0, 7.2, 0));
      pb.add('poles.lamp', lampMat, atPole(i, cylG(poleR(7.62) + 0.016, poleR(7.62) + 0.018, 0.065, 16), -0.04, 7.62, 0));
      // collar + cobra head
      pb.add('poles.lamp', lampMat, atPole(i, new THREE.CylinderGeometry(0.056, 0.05, 0.14, 12), -1.87, 8.43, 0, 0, 0, Math.PI / 2 - 0.05));
      const head = new RoundedBoxGeometry(0.62, 0.12, 0.25, 3, 0.052);
      place(head, -2.20, 8.37, 0, 0, 0, -0.07);
      pb.add('poles.lamp', lampMat, atPole(i, head));
      const lens = new THREE.BoxGeometry(0.44, 0.022, 0.17);
      place(lens, -2.22, 8.30, 0, 0, 0, -0.07);
      pb.add('poles.lens', lensMat, atPole(i, lens));
    }

    if (i === 4) {
      // small junction box + coiled spare cable loops
      const jy = 4.72, jx = -(poleR(jy) + 0.07);
      pb.add('poles.junc', fuseMat, atPole(i, rboxG(0.14, 0.38, 0.28, 0.02, 3), jx, jy, 0));
      pb.add('poles.junc', fuseMat, atPole(i, rboxG(0.016, 0.33, 0.23, 0.005, 2), jx - 0.07, jy, 0));
      pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.BoxGeometry(0.016, 0.30, 0.034), jx - 0.082, jy, 0.085));
      pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.SphereGeometry(0.016, 8, 6), jx - 0.086, jy + 0.07, 0.085));
      pb.add('poles.dark', darkSteelMat, atPole(i, cylG(0.017, 0.017, 1.15, 10), -(poleR(3.8) + 0.032), 3.88, 0.06));
      // hanging coil on the +Z face of the pole
      const coilR = [0.16, 0.142, 0.125];
      for (let k = 0; k < 3; k++) {
        const tg = new THREE.TorusGeometry(coilR[k], 0.015, 6, 26);
        place(tg, 0.13 + k * 0.008, 5.05 - k * 0.02, poleR(5.0) + 0.068 + k * 0.012, 0, 0.22, 0.1 * k);
        pb.add('poles.coil', coilMat, atPole(i, tg));
      }
      pb.add('poles.dark', darkSteelMat, atPole(i, rod(new THREE.Vector3(0.05, 5.24, poleR(5.24) - 0.02), new THREE.Vector3(0.25, 0.15, 1), 0.13, 0.012, 6)));
    }

    // collider at the pole base
    addColliderAt(poleX[i], poleZ[i], 0.22, 0.22, 'utility pole');
  }
  pb.flush(group);
  // rust streaks running down the transformer tank (road-facing side, pole index 2)
  {
    const i = 2, tx = -0.47, ty = 7.46;
    const pm = new THREE.Matrix4().makeRotationY(poleYaw[i]).setPosition(poleX[i], 0, poleZ[i]);
    for (const [th, w, h, dy] of [[-0.52, 0.11, 0.44, 0.20], [-0.12, 0.085, 0.34, 0.24], [0.30, 0.08, 0.36, 0.19]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), decalMat(tex.rustStreak, 0.85));
      m.position.set(tx - 0.2295 * Math.cos(th), ty + dy, 0.2295 * Math.sin(th));
      m.rotation.y = -Math.PI / 2 + th; m.renderOrder = 2;
      m.applyMatrix4(pm);
      group.add(m);
    }
  }

  // ---- overhead wires (catenary tubes with vertex-shader wind sway) --------
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.45, metalness: 0.3, envMapIntensity: 0.5 });
  wireMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aSag;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float w = aSag;
          float ph = dot(position.xz, vec2(0.41, 0.23)) + uTime * 2.05;
          transformed.x += sin(ph) * 0.030 * w;
          transformed.z += cos(ph * 0.77 + 1.3) * 0.018 * w;
          transformed.y += sin(ph * 0.53 + 0.7) * 0.005 * w;
        }`);
  };
  wireMat.customProgramCacheKey = () => 'props-wire-wind-v1';

  const wireGeoms = [];
  function addWire(a, b, sag, radius, tubular = 48, radial = 4) {
    const span = a.distanceTo(b);
    const k = 1.25, ch = Math.cosh(k) - 1;
    const pts = [];
    const N = 12;
    for (let j = 0; j <= N; j++) {
      const t = j / N;
      const w = (Math.cosh(k * (2 * t - 1)) - Math.cosh(k)) / -ch;
      pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * w, a.z + (b.z - a.z) * t));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const segs = tubular || clamp(Math.round(span / 0.42), 36, 56);
    const geo = new THREE.TubeGeometry(curve, segs, radius, radial, false);
    const uv = geo.attributes.uv, n = geo.attributes.position.count;
    const sagArr = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const t = clamp(uv.getX(j), 0, 1);
      sagArr[j] = Math.pow(4 * t * (1 - t), 1.1);
    }
    geo.setAttribute('aSag', new THREE.BufferAttribute(sagArr, 1));
    wireGeoms.push(geo);
  }

  // channel layouts on the insulators / lower clamp (local pole coordinates)
  const P_CH = [
    { lx: ARM_A.cx - 0.62, ly: ARM_A.y + ARM_T + 0.008 + INS_H, r: 0.015, sag: 0.40 },
    { lx: ARM_A.cx + 0.62, ly: ARM_A.y + ARM_T + 0.008 + INS_H, r: 0.015, sag: 0.42 },
    { lx: ARM_B.cx - 0.86, ly: ARM_B.y + ARM_T + 0.008 + INS_H, r: 0.014, sag: 0.48 },
    { lx: ARM_B.cx + 0.86, ly: ARM_B.y + ARM_T + 0.008 + INS_H, r: 0.014, sag: 0.50 },
  ];
  const C_CH = [
    { lx: ARM_C.cx - 0.50, ly: ARM_C.y + ARM_T + 0.008 + INS_H, r: 0.010, sag: 0.64 },
    { lx: ARM_C.cx + 0.50, ly: ARM_C.y + ARM_T + 0.008 + INS_H, r: 0.010, sag: 0.68 },
    { lx: -(poleR(7.05) + 0.035), ly: 7.05, r: 0.011, sag: 0.76 },
  ];

  // spans between consecutive poles
  for (let i = 0; i < poleZ.length - 1; i++) {
    for (const ch of [...P_CH, ...C_CH]) {
      const a = poleAttach(i, ch.lx, ch.ly), b = poleAttach(i + 1, ch.lx, ch.ly);
      addWire(a, b, ch.sag + rng.range(-0.035, 0.05), ch.r);
    }
  }
  // continuation beyond the first and last pole (to off-screen virtual poles)
  for (const ext of [{ i: 0, z: 45.5 }, { i: poleZ.length - 1, z: -80.0 }]) {
    const vz = ext.z, vx = roadX(vz) + poleLat, vyaw = roadYaw(vz);
    const c = Math.cos(vyaw), s = Math.sin(vyaw);
    for (const ch of [...P_CH, ...C_CH]) {
      const a = poleAttach(ext.i, ch.lx, ch.ly);
      const b = new THREE.Vector3(vx + ch.lx * c, ch.ly - 0.04, vz - ch.lx * s);
      addWire(a, b, ch.sag + 0.06, ch.r, 52);
    }
  }
  // service drops to eaves (world-space targets given by the brief)
  {
    const eaveA = new THREE.Vector3(roadX(19.5) - 6.4, 5.8, 19.5);
    const eaveShop = new THREE.Vector3(roadX(-2.2) + 6.0, 3.6, -2.2);
    const eaveB = new THREE.Vector3(roadX(-10.5) - 7.1, 5.2, -10.5);
    // pole z=15.4 -> House A (duplex pair)
    addWire(poleAttach(1, -0.16, 7.86, 0.02), eaveA, 0.55, 0.010, 44);
    addWire(poleAttach(1, -0.16, 7.79, 0.07), eaveA.clone().add(new THREE.Vector3(0, -0.06, 0)), 0.60, 0.008, 44);
    // pole z=-3.8 -> shop eave (duplex pair, leaving the pole below the transformer)
    addWire(poleAttach(2, -0.16, 6.95, 0.03), eaveShop, 0.46, 0.010, 40);
    addWire(poleAttach(2, -0.16, 6.87, 0.07), eaveShop.clone().add(new THREE.Vector3(0, -0.06, 0)), 0.50, 0.008, 40);
    // pole z=-3.8 -> House B
    addWire(poleAttach(2, -0.16, 6.93, -0.04), eaveB, 0.66, 0.010, 48);
  }

  // merge all wires into one mesh (keep aSag for the wind shader)
  {
    const merged = mergeCustom(wireGeoms, ['position', 'normal', 'aSag']);
    const mesh = new THREE.Mesh(merged, wireMat);
    mesh.name = 'wires';
    mesh.castShadow = true; mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    wireGeoms.length = 0;
  }  // =========================================================================
  // 2) VENDING MACHINE + NOOK
  // =========================================================================
  const vz = LANDMARKS.vending.z, vlat = LANDMARKS.vending.lateral, vx = roadX(vz) + vlat;
  const APRON_Y = 0.01;
  const vg = new THREE.Group();
  vg.name = 'vending';
  vg.position.set(vx, APRON_Y, vz);
  vg.rotation.y = -Math.PI / 2 + roadYaw(vz);
  group.add(vg);

  const vb = new Bag();
  {
    // ---- materials ---------------------------------------------------------
    // sun-faded cream painted steel: procedural tileable PBR (orange-peel, streaks, roughness variation)
    const bodyMaps = makePaintPBR(881, [0.875, 0.835, 0.735], { rough: 0.30, dirt: 0.38, streak: 0.4, nStr: 1.0, bump: 0.45 });
    setRepeat(bodyMaps, 1.25, 1.25); // 0.8 m tile
    const bodyMat = new THREE.MeshStandardMaterial({
      map: bodyMaps.map, normalMap: bodyMaps.normalMap, roughnessMap: bodyMaps.roughnessMap,
      roughness: 1.0, metalness: 0.24, envMapIntensity: 0.8, normalScale: new THREE.Vector2(0.7, 0.7),
    });
    // brand red accent panels: scanned weathered red painted metal
    const redMat = scanMat('rusty_painted_metal', { tile: 1.5, tint: 0xe26455, roughness: 0.82, metalness: 0.7, normalScale: 0.55, env: 0.6 }, 0xb5352a);
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x202428, roughness: 0.42, metalness: 0.55, envMapIntensity: 0.75 });
    const seamGapMat = new THREE.MeshStandardMaterial({ color: 0x5f5a4e, roughness: 0.92, metalness: 0.05 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.3 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.16, metalness: 1.0, envMapIntensity: 1.25 });
    const billBaseMat = new THREE.MeshStandardMaterial({ color: 0x4c545a, roughness: 0.34, metalness: 0.6, envMapIntensity: 0.85 });
    const cavityMat = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.95, metalness: 0.0 });
    const cavityMat2 = new THREE.MeshStandardMaterial({ color: 0x15191e, roughness: 0.8, metalness: 0.1 });
    const warmBtnMat = new THREE.MeshStandardMaterial({ color: 0xe06a24, emissive: 0xd0480e, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.05, envMapIntensity: 0.7 });
    const coolBtnMat = new THREE.MeshStandardMaterial({ color: 0x2b82d8, emissive: 0x1a5fc0, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.05, envMapIntensity: 0.7 });
    const ledMat = new THREE.MeshStandardMaterial({ color: 0xd8ffe6, emissive: 0x58ff9c, emissiveIntensity: 1.25, roughness: 0.3 });
    const btnLedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2e0, emissiveIntensity: 0.75, roughness: 0.3 });
    const flapMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a232c, roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.5,
      envMapIntensity: 1.4, side: THREE.DoubleSide, depthWrite: false,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf2f8ff, roughness: 0.035, metalness: 0.0, transparent: true, opacity: 0.065,
      envMapIntensity: 1.6, clearcoat: 1.0, clearcoatRoughness: 0.03, depthWrite: false, side: THREE.FrontSide,
    });
    const displayMat = new THREE.MeshStandardMaterial({
      map: tex.display, emissiveMap: tex.display, emissive: 0xffffff, emissiveIntensity: 0.36,
      color: 0x9a9a9a, roughness: 0.3, metalness: 0.0, envMapIntensity: 0.18,
    });
    const headerMat = new THREE.MeshStandardMaterial({
      map: tex.header, emissiveMap: tex.header, emissive: 0xffffff, emissiveIntensity: 0.16,
      color: 0xb4b4b4, roughness: 0.42, metalness: 0.1, envMapIntensity: 0.5,
    });
    const lcdMat = new THREE.MeshStandardMaterial({
      map: tex.lcd, emissiveMap: tex.lcd, emissive: 0xffffff, emissiveIntensity: 0.95, color: 0x9a9a9a, roughness: 0.25, metalness: 0.0,
    });
    const stickerMat = new THREE.MeshStandardMaterial({ map: tex.sticker, roughness: 0.6, metalness: 0.0, envMapIntensity: 0.45, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const coinFaceMat = new THREE.MeshStandardMaterial({ map: tex.coinPlate, roughness: 0.34, metalness: 0.72, envMapIntensity: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const billFaceMat = new THREE.MeshStandardMaterial({ map: tex.billPlate, roughness: 0.42, metalness: 0.45, envMapIntensity: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const icFaceMat = new THREE.MeshStandardMaterial({ map: tex.icPlate, roughness: 0.3, metalness: 0.3, envMapIntensity: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });

    // ---- feet / levelers + plinth -------------------------------------------
    for (const [fx, fz] of [[-0.40, -0.285], [0.40, -0.285], [-0.40, 0.285], [0.40, 0.285]]) {
      vb.add('vending.rubber', rubberMat, place(cylG(0.030, 0.034, 0.016, 16), fx, 0.008, fz));            // rubber foot pad
      vb.add('vending.dark', darkMat, place(cylG(0.014, 0.014, 0.032, 10), fx, 0.030, fz));                  // threaded stem
      vb.add('vending.chrome', chromeMat, place(new THREE.CylinderGeometry(0.024, 0.024, 0.014, 6), fx, 0.036, fz)); // leveling hex nut
    }
    vb.add('vending.dark', darkMat, place(rboxG(0.93, 0.07, 0.70, 0.018, 3), 0, 0.04, 0));
    // under-body shadow gap strip
    vb.add('vending.cavity', cavityMat, place(boxG(0.97, 0.012, 0.75), 0, 0.079, 0));

    // ---- main cabinet (rounded painted steel) --------------------------------
    const body = new THREE.Mesh(rboxG(1.0, 1.765, 0.78, 0.032, 4), bodyMat);
    body.position.set(0, 0.065 + 0.8825, 0);
    body.castShadow = true; body.receiveShadow = true; body.name = 'vending.body';
    vg.add(body);

    // ---- red brand header band -----------------------------------------------
    const header = new THREE.Mesh(new THREE.PlaneGeometry(0.90, 0.155), headerMat);
    header.position.set(0, 1.675, 0.3916);
    header.name = 'vending.header';
    vg.add(header);
    // thin dark trim lines framing the header
    vb.add('vending.dark', darkMat, place(boxG(0.905, 0.004, 0.006), 0, 1.7545, 0.3905));
    vb.add('vending.dark', darkMat, place(boxG(0.905, 0.004, 0.006), 0, 1.5955, 0.3905));

    // red accent trim strips framing the display sides (scanned weathered red metal)
    vb.add('vending.red', redMat, place(boxG(0.020, 0.80, 0.014), -0.461, 1.275, 0.392));
    vb.add('vending.red', redMat, place(boxG(0.020, 0.80, 0.014), 0.461, 1.275, 0.392));

    // ---- display bezel (outer 0.91 x 0.67, opening 0.84 x 0.60) ----------------
    vb.add('vending.dark', darkMat, place(rboxG(0.91, 0.036, 0.026, 0.008, 3), 0, 1.593, 0.400));
    vb.add('vending.dark', darkMat, place(rboxG(0.91, 0.036, 0.026, 0.008, 3), 0, 0.957, 0.400));
    vb.add('vending.dark', darkMat, place(rboxG(0.036, 0.60, 0.026, 0.008, 3), -0.437, 1.275, 0.400));
    vb.add('vending.dark', darkMat, place(rboxG(0.036, 0.60, 0.026, 0.008, 3), 0.437, 1.275, 0.400));
    // thin chrome inner lip around the glass
    vb.add('vending.chrome', chromeMat, place(boxG(0.846, 0.005, 0.008), 0, 0.9775, 0.405));
    vb.add('vending.chrome', chromeMat, place(boxG(0.846, 0.005, 0.008), 0, 1.5725, 0.405));

    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.60), displayMat);
    display.position.set(0, 1.275, 0.3985);
    display.name = 'vending.display';
    vg.add(display);
    // glass cover in front of the display (subtle reflection + sheen)
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.836, 0.596), glassMat);
    glass.position.set(0, 1.275, 0.4072);
    glass.name = 'vending.glass'; glass.renderOrder = 3;
    vg.add(glass);

    // ---- control strip housing ------------------------------------------------
    vb.add('vending.dark', darkMat, place(rboxG(0.905, 0.185, 0.020, 0.010, 3), 0, 0.862, 0.398));
    // hairline chrome strip along the bottom of the control panel
    vb.add('vending.chrome', chromeMat, place(boxG(0.86, 0.0035, 0.004), 0, 0.7715, 0.4085));
    // selection buttons aligned with the 6 drink columns
    for (let ci = 0; ci < 6; ci++) {
      const bx = -0.35 + ci * 0.14;
      const warm = ci === 0 || ci === 1 || ci === 4 || ci === 5;
      vb.add(warm ? 'vending.btnWarm' : 'vending.btnCool', warm ? warmBtnMat : coolBtnMat, place(rboxG(0.080, 0.036, 0.024, 0.011, 3), bx, 0.905, 0.412));
      // lit indicator bar on each button
      vb.add('vending.btnLed', btnLedMat, place(rboxG(0.036, 0.007, 0.010, 0.003, 2), bx, 0.904, 0.4245));
    }

    // coin slot unit
    vb.add('vending.chrome', chromeMat, place(rboxG(0.120, 0.066, 0.024, 0.009, 3), -0.345, 0.818, 0.414));
    const coinFace = new THREE.Mesh(new THREE.PlaneGeometry(0.110, 0.056), coinFaceMat);
    coinFace.position.set(-0.345, 0.818, 0.4266); vg.add(coinFace);
    vb.add('vending.chrome', chromeMat, place(rboxG(0.028, 0.015, 0.016, 0.006, 2), -0.378, 0.797, 0.428));
    // bill acceptor
    vb.add('vending.billBase', billBaseMat, place(rboxG(0.158, 0.068, 0.026, 0.009, 3), -0.195, 0.818, 0.414));
    const billFace = new THREE.Mesh(new THREE.PlaneGeometry(0.148, 0.058), billFaceMat);
    billFace.position.set(-0.195, 0.818, 0.4276); vg.add(billFace);
    vb.add('vending.led', ledMat, place(rboxG(0.014, 0.012, 0.008, 0.003, 2), -0.128, 0.840, 0.4282));
    // LCD bezel + emissive LCD + glass
    vb.add('vending.dark', darkMat, place(rboxG(0.122, 0.054, 0.016, 0.006, 3), -0.035, 0.822, 0.413));
    const lcd = new THREE.Mesh(new THREE.PlaneGeometry(0.108, 0.040), lcdMat);
    lcd.position.set(-0.035, 0.822, 0.4216); lcd.name = 'vending.lcd'; vg.add(lcd);
    const lcdGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.108, 0.040), glassMat);
    lcdGlass.position.set(-0.035, 0.822, 0.4232); lcdGlass.renderOrder = 3; vg.add(lcdGlass);
    // coin return cup
    vb.add('vending.dark', darkMat, place(rboxG(0.086, 0.064, 0.022, 0.008, 3), 0.100, 0.818, 0.412));
    vb.add('vending.cavity', cavityMat, place(boxG(0.060, 0.036, 0.006), 0.100, 0.812, 0.4242));
    vb.add('vending.chrome', chromeMat, place(rboxG(0.066, 0.042, 0.008, 0.005, 2), 0.100, 0.822, 0.4242, -0.12, 0, 0));
    vb.add('vending.dark', darkMat, place(boxG(0.03, 0.004, 0.006), 0.100, 0.831, 0.4286));
    // IC card reader
    vb.add('vending.dark', darkMat, place(rboxG(0.112, 0.070, 0.022, 0.008, 3), 0.225, 0.818, 0.413));
    const icFace = new THREE.Mesh(new THREE.PlaneGeometry(0.104, 0.062), icFaceMat);
    icFace.position.set(0.225, 0.818, 0.4251); vg.add(icFace);
    vb.add('vending.led', ledMat, place(rboxG(0.010, 0.008, 0.006, 0.003, 2), 0.266, 0.838, 0.4258));
    // key lock
    vb.add('vending.chrome', chromeMat, place(cylG(0.019, 0.019, 0.016, 16), 0.372, 0.818, 0.415, Math.PI / 2, 0, 0));
    vb.add('vending.dark', darkMat, place(boxG(0.0045, 0.020, 0.004), 0.372, 0.818, 0.4242));
    vb.add('vending.dark', darkMat, place(new THREE.TorusGeometry(0.024, 0.004, 6, 18), 0.372, 0.818, 0.4075));

    // ---- pickup bay: rubber gasket, dark recess, translucent flap ----------------
    vb.add('vending.rubber', rubberMat, place(rboxG(0.83, 0.365, 0.020, 0.032, 3), 0, 0.42, 0.396));
    vb.add('vending.dark', darkMat, place(rboxG(0.79, 0.325, 0.016, 0.024, 3), 0, 0.42, 0.399));
    vb.add('vending.cavity', cavityMat, place(boxG(0.70, 0.245, 0.008), 0, 0.408, 0.4048));
    vb.add('vending.cavity2', cavityMat2, place(boxG(0.70, 0.032, 0.032), 0, 0.286, 0.396));
    vb.add('vending.cavity2', cavityMat2, place(boxG(0.03, 0.245, 0.028), -0.352, 0.408, 0.396));
    vb.add('vending.cavity2', cavityMat2, place(boxG(0.03, 0.245, 0.028), 0.352, 0.408, 0.396));
    vb.add('vending.cavity2', cavityMat2, place(boxG(0.70, 0.03, 0.028), 0, 0.540, 0.396));
    const flap = new THREE.Group(); flap.name = 'vending.flap';
    flap.position.set(0, 0.408, 0.4305); flap.rotation.x = 0.13;
    const flapPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.70, 0.235), flapMat);
    flapPanel.renderOrder = 3; flap.add(flapPanel);
    const flapLip = new THREE.Mesh(rboxG(0.70, 0.014, 0.007, 0.003, 2), rubberMat);
    flapLip.position.set(0, -0.114, 0.002); flap.add(flapLip);
    vg.add(flap);
    for (const hx of [-0.326, 0.326]) {
      vb.add('vending.chrome', chromeMat, place(cylG(0.011, 0.011, 0.06, 12), hx, 0.532, 0.413, 0, 0, Math.PI / 2));
      vb.add('vending.dark', darkMat, place(rboxG(0.04, 0.03, 0.022, 0.006, 2), hx, 0.520, 0.404));
    }

    // ---- service panel seams on the lower front door ---------------------------
    vb.add('vending.seam', seamGapMat, place(boxG(0.0035, 0.662, 0.004), -0.412, 0.416, 0.3904));
    vb.add('vending.seam', seamGapMat, place(boxG(0.0035, 0.662, 0.004), 0.412, 0.416, 0.3904));
    vb.add('vending.seam', seamGapMat, place(boxG(0.8275, 0.0035, 0.004), 0, 0.747, 0.3904));
    vb.add('vending.seam', seamGapMat, place(boxG(0.8275, 0.0035, 0.004), 0, 0.085, 0.3904));

    // ---- POINT CARD sticker -----------------------------------------------------
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.132, 0.0925), stickerMat);
    sticker.position.set(0.295, 0.672, 0.3914); sticker.name = 'vending.sticker';
    vg.add(sticker);

    // ---- side panels: red accent band + real louvre slats -----------------------
    for (const sgn of [-1, 1]) {
      const sx0 = sgn * 0.5;
      vb.add('vending.red', redMat, place(boxG(0.007, 0.11, 0.58), sx0 + sgn * 0.002, 0.672, 0));
      // louvre vent: dark recess + pressed frame + 8 angled slats
      const ly = 0.29, lz = 0.085;
      vb.add('vending.dark', darkMat, place(boxG(0.006, 0.286, 0.382), sx0 + sgn * 0.0008, ly, lz));
      vb.add('vending.body', bodyMat, place(rboxG(0.024, 0.032, 0.436, 0.008, 2), sx0 + sgn * 0.008, 0.458, lz));
      vb.add('vending.body', bodyMat, place(rboxG(0.024, 0.032, 0.436, 0.008, 2), sx0 + sgn * 0.008, 0.122, lz));
      vb.add('vending.body', bodyMat, place(rboxG(0.024, 0.304, 0.032, 0.008, 2), sx0 + sgn * 0.008, ly, lz - 0.202));
      vb.add('vending.body', bodyMat, place(rboxG(0.024, 0.304, 0.032, 0.008, 2), sx0 + sgn * 0.008, ly, lz + 0.202));
      for (let k = 0; k < 8; k++) {
        const sy = 0.152 + k * 0.0394;
        vb.add('vending.body', bodyMat, place(boxG(0.036, 0.0075, 0.376), sx0 + sgn * 0.012, sy, lz, 0, 0, -sgn * 0.62));
      }
    }
  }
  vb.flush(vg);

  // ---- grime / rust decals (alpha overlays on the painted cabinet) --------------
  {
    addDecal(vg, tex.rustStreak, 0.085, 0.26, -0.446, 0.175, 0.3922, 0, 0, 0.04, 0.9);
    addDecal(vg, tex.rustStreak, 0.075, 0.22, 0.45, 0.185, 0.3922, 0, 0, -0.03, 0.85);
    addDecal(vg, tex.rustStreak, 0.06, 0.16, 0.47, 1.56, 0.3922, 0, 0, 0.05, 0.7);
    addDecal(vg, tex.grimeSplash, 0.98, 0.15, 0, 0.14, 0.3920, 0, 0, 0, 0.85);
    addDecal(vg, tex.grimeSplash, 0.80, 0.13, 0, 1.79, 0.3920, 0, 0, Math.PI, 0.35);
    for (const sgn of [-1, 1]) {
      addDecal(vg, tex.rustStreak, 0.10, 0.28, sgn * 0.5022, 0.21, -0.26, sgn * Math.PI / 2, 0, 0.03 * sgn, 0.85);
      addDecal(vg, tex.grimeSplash, 0.56, 0.14, sgn * 0.5022, 0.145, 0.02, sgn * Math.PI / 2, 0, 0, 0.8);
    }
  }

  const vendingLight = new THREE.PointLight(0xcfe2ff, 0.9, 4.0, 2);
  vendingLight.position.set(0, 1.275, 0.3985 + 0.55);
  vendingLight.name = 'vending.light';
  vg.add(vendingLight);
  vg.updateMatrixWorld(true);
  const vendingWorldPos = vg.localToWorld(new THREE.Vector3(0, 1.275, 0.3985));
  const vendingLightWorld = vendingLight.getWorldPosition(new THREE.Vector3());
  const vending = { worldPos: vendingWorldPos, light: vendingLight, displayY: vendingWorldPos.y, lightWorldPos: vendingLightWorld };
  {
    const yaw = vg.rotation.y, c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    const hw = 0.50, hd = 0.46; // half width (local X) and half depth incl. flap (local Z)
    const ex = hw * c + hd * s, ez = hw * s + hd * c;
    colliders.push({ minX: vx - ex, maxX: vx + ex, minZ: vz - ez, maxZ: vz + ez, label: 'vending machine' });
  }
  // ---- concrete apron (4 slabs following the road curve) ----------------------
  {
    const apronMat = scanMat('concrete_floor_worn_001', { tile: 3.0, tint: 0xcfc9bb, roughness: 0.95, normalScale: 0.9, env: 0.35 }, 0xc4c1b6);
    const parts = [], gapParts = [];
    const segLen = 1.95, zStart = 6.5, AW = 2.06, AH = 0.16;
    for (let k = 0; k < 4; k++) {
      const zc = zStart + segLen * (k + 0.5);
      const g = rboxG(AW, AH, segLen - 0.012, 0.012, 2);
      place(g, roadX(zc) + 3.73, APRON_Y - AH / 2, zc, 0, roadYaw(zc), 0);
      parts.push(g);
    }
    const apron = new THREE.Mesh(mergeAll(parts), apronMat);
    apron.name = 'apron'; apron.castShadow = false; apron.receiveShadow = true;
    group.add(apron);
    // dark bitumen joint filler visible through the 12 mm slab seams
    const gapMat = new THREE.MeshStandardMaterial({ color: 0x2b2924, roughness: 1.0, metalness: 0.0 });
    for (let k = 0; k < 3; k++) {
      const zc = zStart + segLen * (k + 1);
      const g = boxG(AW - 0.05, 0.13, 0.05);
      place(g, roadX(zc) + 3.73, APRON_Y - 0.085, zc, 0, roadYaw(zc), 0);
      gapParts.push(g);
    }
    // thin expansion joint across the middle of the apron (between slabs)
    const seams = new THREE.Mesh(mergeAll(gapParts), gapMat);
    seams.name = 'apronSeams'; seams.castShadow = false; seams.receiveShadow = true;
    group.add(seams);
    // two hairline saw-cut joints on the apron surface
    const cutMat = new THREE.MeshStandardMaterial({ color: 0x4a463d, roughness: 1.0, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    for (const [zc, off] of [[8.475, 0], [10.425, 0], [12.375, 0]]) {
      const g = new THREE.PlaneGeometry(AW - 0.12, 0.012); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, cutMat);
      m.position.set(roadX(zc) + 3.73, APRON_Y + 0.0015, zc); m.rotation.y = roadYaw(zc); m.receiveShadow = true;
      group.add(m);
    }
  }

  // ---- weathered timber screen fence behind the machine ------------------------
  {
    // scanned Poly Haven boards (rotated so the planks run vertically), dark wood posts, troweled concrete curb
    const boardMat = scanMat('weathered_plank_siding', { tile: 1.57, tint: 0xdccfbb, rotation: Math.PI / 2, roughness: 1.0, normalScale: 1.1, env: 0.3 }, 0x8a7660);
    const postMat = scanMat('dark_wooden_planks', { tile: 2.0, tint: 0xc2a585, rotation: Math.PI / 2, roughness: 1.0, normalScale: 1.0, env: 0.3 }, 0x5a4a3c);
    const railMat = scanMat('dark_wooden_planks', { tile: 1.55, tint: 0xb0916f, roughness: 1.0, normalScale: 0.9, env: 0.3 }, 0x57483a);
    const curbMat = scanMat('brushed_concrete', { tile: 2.5, tint: 0xd6cebb, roughness: 1.0, normalScale: 0.8, env: 0.3 }, 0xaeab9f);
    const boltMat = new THREE.MeshStandardMaterial({ color: 0x46433c, roughness: 0.58, metalness: 0.72, envMapIntensity: 0.55 });
    const fb = new Bag();
    const fenceLat = 4.50, fz = [7.0, 9.27, 11.54, 13.8];
    const fx = fz.map((z) => roadX(z) + fenceLat);
    for (let k = 0; k < fz.length; k++) {
      fb.add('fence.posts', postMat, place(rboxG(0.13, 1.90, 0.13, 0.012, 2), fx[k], 0.87, fz[k], 0, roadYaw(fz[k]), 0));
      fb.add('fence.posts', postMat, place(rboxG(0.17, 0.045, 0.17, 0.012, 2), fx[k], 1.835, fz[k], 0, roadYaw(fz[k]), 0));
      fb.add('fence.curb', curbMat, place(rboxG(0.20, 0.06, 0.20, 0.01, 2), fx[k], 0.03, fz[k], 0, roadYaw(fz[k]), 0));
    }
    for (let k = 0; k < fz.length - 1; k++) {
      const dx = fx[k + 1] - fx[k], dz = fz[k + 1] - fz[k], L = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const mx = (fx[k] + fx[k + 1]) / 2, mz = (fz[k] + fz[k + 1]) / 2;
      const nx = -Math.cos(yaw), nz = Math.sin(yaw); // toward the road-facing side of the fence
      // bottom concrete curb
      fb.add('fence.curb', curbMat, place(rboxG(0.15, 0.32, L - 0.06, 0.012, 2), mx, 0.155, mz, 0, yaw, 0));
      // vertical board panel (scanned planks): local X = thickness, local Z = run along the fence
      const bg = boxG(0.045, 1.455, L - 0.14); uvShift(bg, k * 0.43 + 0.1, 0);
      fb.add('fence.boards', boardMat, place(bg, mx + nx * 0.012, 1.0275, mz + nz * 0.012, 0, yaw, 0));
      // top cap rail
      const rg1 = boxG(0.115, 0.05, L + 0.02); uvShift(rg1, k * 0.27, 0.1);
      fb.add('fence.rail', railMat, place(rg1, mx, 1.782, mz, 0, yaw, 0));
      // mid + upper horizontal battens on the road-facing side
      const rg2 = boxG(0.036, 0.065, L - 0.14); uvShift(rg2, k * 0.17, 0.3);
      fb.add('fence.rail', railMat, place(rg2, mx + nx * 0.052, 0.62, mz + nz * 0.052, 0, yaw, 0));
      const rg3 = boxG(0.032, 0.055, L - 0.14); uvShift(rg3, k * 0.31 + 0.5, 0.2);
      fb.add('fence.rail', railMat, place(rg3, mx + nx * 0.05, 1.46, mz + nz * 0.05, 0, yaw, 0));
      // batten bolts at the posts
      for (const e of [-1, 1]) {
        const bx = mx + nx * 0.070 + Math.sin(yaw) * e * (L / 2 - 0.115);
        const bz = mz + nz * 0.070 + Math.cos(yaw) * e * (L / 2 - 0.115);
        for (const by of [0.62, 1.46]) {
          fb.add('fence.bolts', boltMat, place(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 6), bx, by, bz, 0, 0, Math.PI / 2));
        }
      }
    }
    fb.flush(group);
  }

  // ---- recycle bin (can bin) beside the machine ---------------------------------
  {
    const bz = 11.7, bx = roadX(bz) + 3.95;
    const bg = new THREE.Group();
    bg.name = 'recycleBin';
    bg.position.set(bx, APRON_Y, bz);
    bg.rotation.y = -Math.PI / 2 + roadYaw(bz);
    group.add(bg);
    // sun-faded blue-grey painted steel with subtle streaks / orange peel
    const binMaps = makePaintPBR(951, [0.68, 0.74, 0.765], { rough: 0.34, dirt: 0.4, streak: 0.5, nStr: 1.0, bump: 0.4 });
    setRepeat(binMaps, 2.2, 2.2);
    const binMat = new THREE.MeshStandardMaterial({
      map: binMaps.map, normalMap: binMaps.normalMap, roughnessMap: binMaps.roughnessMap,
      roughness: 1.0, metalness: 0.32, envMapIntensity: 0.65, normalScale: new THREE.Vector2(0.8, 0.8),
    });
    const holeMat = new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.95, metalness: 0.0 });
    const innerMat = new THREE.MeshStandardMaterial({ color: 0x2a3034, roughness: 0.65, metalness: 0.35, envMapIntensity: 0.4, side: THREE.BackSide });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xc4c9cc, roughness: 0.22, metalness: 0.95, envMapIntensity: 1.0 });
    const bb = new Bag();
    // base plinth ring + body
    bb.add('bin.body', binMat, place(cylG(0.212, 0.224, 0.05, 32), 0, 0.025, 0));
    bb.add('bin.ring', ringMat, place(cylG(0.213, 0.213, 0.012, 32, true), 0, 0.014, 0));
    bb.add('bin.body', binMat, place(cylG(0.198, 0.196, 0.68, 32), 0, 0.38, 0));
    // pressed stiffening ribs
    for (const ry of [0.21, 0.585]) bb.add('bin.body', binMat, place(new THREE.TorusGeometry(0.1985, 0.006, 6, 36), 0, ry, 0, Math.PI / 2, 0, 0));
    // tapered shoulder + top collar
    bb.add('bin.body', binMat, place(cylG(0.128, 0.200, 0.085, 32), 0, 0.7625, 0));
    bb.add('bin.body', binMat, place(cylG(0.132, 0.132, 0.016, 32), 0, 0.812, 0));
    bb.add('bin.ring', ringMat, place(new THREE.TorusGeometry(0.134, 0.011, 8, 36), 0, 0.818, 0, Math.PI / 2, 0, 0));
    // inner throat (so the opening reads as a real hole with depth)
    bb.add('bin.inner', innerMat, place(cylG(0.116, 0.112, 0.10, 28, true), 0, 0.765, 0));
    bb.add('bin.hole', holeMat, place(new THREE.CircleGeometry(0.114, 28), 0, 0.716, 0, -Math.PI / 2, 0, 0));
    bb.flush(bg);
    const labelMat = new THREE.MeshStandardMaterial({ map: tex.binLabel, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.45, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.152, 0.19), labelMat);
    label.position.set(0, 0.43, 0.2012); label.name = 'recycleBin.label';
    bg.add(label);
    // rust + grime decals
    addDecal(bg, tex.grimeSplash, 0.30, 0.15, 0, 0.085, 0.2016, 0, 0, 0, 0.85);
    addDecal(bg, tex.rustStreak, 0.075, 0.24, 0.062, 0.245, 0.1912, 0.33, 0, 0, 0.85);
    addDecal(bg, tex.rustStreak, 0.06, 0.17, -0.085, 0.275, 0.184, -0.46, 0, 0, 0.7);
    for (const m of bg.children) { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }
    for (const m of bg.children) if (m.material && m.material.transparent) { m.castShadow = false; }
    addColliderAt(bx, bz, 0.22, 0.22, 'recycle bin');
  }
  // =========================================================================
  // 3) GUARDRAIL along the irrigation channel (z -16 .. -70, lateral 3.02)
  // =========================================================================
  {
    const railLat = 3.02;
    const seq = (start, count, step) => Array.from({ length: count }, (_, k) => start + k * step);
    // three runs; 1.6 m gaps centred on the footbridges at z=-30.5 and z=-50.5
    const runs = [
      [...seq(-16, 7, -2), -29.7],
      [...seq(-31.3, 9, -2), -49.7],
      [...seq(-51.3, 9, -2), -70.0],
    ];
    // chipped ivory paint over rusting steel (procedural tileable PBR, metric UVs on every pipe)
    const railMaps = makeChippedPaintPBR(811);
    const railMat = new THREE.MeshStandardMaterial({
      map: railMaps.map, normalMap: railMaps.normalMap, roughnessMap: railMaps.roughnessMap,
      roughness: 1.0, metalness: 0.34, envMapIntensity: 0.68, normalScale: new THREE.Vector2(0.8, 0.8),
    });
    // rusty joint collars + bolts (procedural rusted-steel PBR)
    const rustMaps = makeRustPBR(829); setRepeat(rustMaps, 2.2, 2.2);
    const jointMat = new THREE.MeshStandardMaterial({ map: rustMaps.map, normalMap: rustMaps.normalMap, roughnessMap: rustMaps.roughnessMap, roughness: 1.0, metalness: 0.3, envMapIntensity: 0.5 });
    const boltMat = new THREE.MeshStandardMaterial({ color: 0x4c463e, roughness: 0.5, metalness: 0.78, envMapIntensity: 0.7 });
    const gb = new Bag();
    const Y_TOP = 0.68, Y_MID = 0.38, POST_BASE = -0.08, POST_TOP = 0.74;
    const pAt = (z, y) => new THREE.Vector3(roadX(z) + railLat, y, z);
    for (const rawRun of runs) {
      // posts that would collide with a utility pole are dropped; the rail is broken around each pole
      const run = rawRun.filter((z) => poleZ.every((pz) => Math.abs(pz - z) > 0.55));
      for (const z of run) {
        const x = roadX(z) + railLat;
        gb.add('guardrail', railMat, place(cylG(0.034, 0.036, POST_TOP - POST_BASE, 12), x, (POST_TOP + POST_BASE) / 2, z));
        gb.add('guardrail', railMat, place(sphereMetric(0.046, 12, 8), x, POST_TOP, z));
        gb.add('guardrail', railMat, place(cylG(0.050, 0.060, 0.052, 12), x, 0.004, z));
        // bolt heads where the rails clamp to the post (facing the road)
        for (const [ry, rr] of [[Y_TOP, 0.030], [Y_MID, 0.024]]) {
          gb.add('guardrail.bolts', boltMat, place(new THREE.CylinderGeometry(0.0105, 0.0105, 0.016, 6), x - rr - 0.036, ry, z, 0, 0, Math.PI / 2));
          gb.add('guardrail.joints', jointMat, place(cylG(rr + 0.007, rr + 0.007, 0.07, 12, true), x, ry, z, 0, 0, Math.PI / 2));
        }
      }
      const segs = [], capZ = [run[0], run[run.length - 1]];
      const POLE_GAP = 0.32;
      for (let k = 0; k < run.length - 1; k++) {
        const zA = run[k], zB = run[k + 1];
        const through = poleZ.filter((pz) => pz < zA && pz > zB).sort((p, q) => q - p);
        let cur = zA;
        for (const pz of through) {
          segs.push([cur, pz + POLE_GAP]);
          cur = pz - POLE_GAP;
          capZ.push(pz + POLE_GAP, pz - POLE_GAP);
        }
        segs.push([cur, zB]);
      }
      for (const [zA, zB] of segs) {
        if (zA - zB < 0.06) continue;
        for (const [ry, rr] of [[Y_TOP, 0.030], [Y_MID, 0.024]]) {
          const a = pAt(zA, ry), b = pAt(zB, ry);
          gb.add('guardrail', railMat, pipeBetween(a, b, rr, 12));
          const dir = new THREE.Vector3().subVectors(b, a).normalize();
          for (const [p0, sgn] of [[a, 1], [b, -1]]) {
            // expanded joint collar (rusty scanned metal) + end socket
            const c0 = new THREE.Vector3().copy(p0).addScaledVector(dir, sgn * 0.085);
            const c1 = new THREE.Vector3().copy(p0).addScaledVector(dir, sgn * 0.175);
            gb.add('guardrail.joints', jointMat, pipeBetween(c0, c1, rr + 0.011, 12));
            gb.add('guardrail', railMat, pipeBetween(p0.clone().addScaledVector(dir, sgn * 0.012), c0, rr + 0.004, 12));
            // collar bolt visible on the roadside
            const bc = new THREE.Vector3().copy(p0).addScaledVector(dir, sgn * 0.13);
            gb.add('guardrail.bolts', boltMat, place(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 6), bc.x, bc.y + rr + 0.012, bc.z));
          }
        }
      }
      // rounded end caps on open rail ends (run ends + breaks around poles)
      for (const z of capZ) {
        const x = roadX(z) + railLat;
        gb.add('guardrail', railMat, place(sphereMetric(0.036, 12, 8), x, Y_TOP, z));
        gb.add('guardrail', railMat, place(sphereMetric(0.030, 10, 8), x, Y_MID, z));
      }
    }
    gb.flush(group);
  }

  // =========================================================================
  // 4) SMALL ROADSIDE DETAILS
  // =========================================================================
  // galvanized steel sign posts: procedural painted-steel PBR with slight streaks
  const postMaps = makePaintPBR(863, [0.60, 0.62, 0.625], { rough: 0.4, dirt: 0.45, streak: 0.5, nStr: 1.0, size: 256 });
  setRepeat(postMaps, 2.0, 1.0);
  const signPostMat = new THREE.MeshStandardMaterial({
    map: postMaps.map, normalMap: postMaps.normalMap, roughnessMap: postMaps.roughnessMap,
    roughness: 1.0, metalness: 0.55, envMapIntensity: 0.7, normalScale: new THREE.Vector2(0.7, 0.7),
  });
  const signBackMat = new THREE.MeshStandardMaterial({ color: 0x989c9a, roughness: 0.4, metalness: 0.68, envMapIntensity: 0.75 });
  const signBoltMat = new THREE.MeshStandardMaterial({ color: 0x3f4346, roughness: 0.42, metalness: 0.85, envMapIntensity: 0.75 });

  // ---- curve mirror (convex) on an orange pole, facing +Z / slightly toward the road
  {
    const mz = -13.5, mx = roadX(mz) + 2.95;
    const mg = new THREE.Group();
    mg.name = 'curveMirror';
    group.add(mg);
    // sun-faded orange painted pole (procedural PBR: streaks, orange peel, scuffs)
    const orangeMaps = makePaintPBR(933, [0.86, 0.37, 0.10], { rough: 0.42, dirt: 0.45, streak: 0.5, nStr: 1.1, size: 256 });
    setRepeat(orangeMaps, 2.4, 2.4);
    const orangeMat = new THREE.MeshStandardMaterial({ map: orangeMaps.map, normalMap: orangeMaps.normalMap, roughnessMap: orangeMaps.roughnessMap, roughness: 1.0, metalness: 0.16, envMapIntensity: 0.6, normalScale: new THREE.Vector2(0.8, 0.8) });
    const orangeHeadMat = new THREE.MeshStandardMaterial({ color: 0xe25a18, roughness: 0.4, metalness: 0.14, envMapIntensity: 0.65 });
    const orangeBackMat = new THREE.MeshStandardMaterial({ color: 0xd95618, roughness: 0.5, metalness: 0.1, envMapIntensity: 0.5 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xe8e5dc, roughness: 0.42, metalness: 0.18, envMapIntensity: 0.65 });
    const gasketMat = new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.85, metalness: 0.0 });
    const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.025, metalness: 1.0, envMapIntensity: 2.4 });

    // mirror head sits clear in front of the pole (dome apex ~1.5 cm off the pole surface)
    const headPos = new THREE.Vector3(mx - 0.03, 2.72, mz + 0.405);
    const mb = new Bag();
    // pole + reflective bands + top cap
    mb.add('mirror.orange', orangeMat, place(cylG(0.036, 0.041, 3.12, 16), mx, 1.47, mz));
    mb.add('mirror.orange', orangeMat, place(cylG(0.058, 0.064, 0.07, 16), mx, 0.01, mz));
    mb.add('mirror.band', bandMat, place(cylG(0.0418, 0.0418, 0.13, 16, true), mx, 1.40, mz));
    mb.add('mirror.band', bandMat, place(cylG(0.0418, 0.0418, 0.13, 16, true), mx, 1.66, mz));
    mb.add('mirror.band', bandMat, place(sphereMetric(0.046, 12, 8), mx, 3.03, mz));
    // short mounting arm from the pole to the mirror bracket + clamp bands
    mb.add('mirror.orange', orangeMat, pipeBetween(new THREE.Vector3(mx, 2.63, mz), new THREE.Vector3(mx - 0.008, 2.70, mz + 0.085), 0.028, 12));
    for (const cy of [2.60, 2.80]) mb.add('mirror.clamp', darkSteelMat, place(cylG(0.047, 0.047, 0.05, 14, true), mx, cy, mz));
    mb.add('mirror.clamp', darkSteelMat, place(new THREE.BoxGeometry(0.016, 0.07, 0.05), mx + 0.045, 2.70, mz));
    mb.flush(mg);

    // mirror head (local +Z = viewing direction, convex glass bulging toward the viewer)
    const head = new THREE.Group();
    head.name = 'curveMirror.head';
    head.position.copy(headPos);
    head.rotation.order = 'YXZ';
    head.rotation.y = Math.atan2(-0.30, 0.95);
    head.rotation.x = 0.07;
    mg.add(head);
    const glass = new THREE.Mesh(convexDisc(0.30, 0.05, 8, 56), mirrorMat);
    glass.name = 'curveMirror.glass';
    glass.position.z = 0.004;
    head.add(glass);
    // dark rubber gasket ring between glass and frame
    const gasket = new THREE.Mesh(new THREE.TorusGeometry(0.290, 0.010, 8, 56), gasketMat);
    gasket.position.z = 0.010; head.add(gasket);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.307, 0.027, 14, 56), orangeHeadMat);
    rim.position.z = 0.014;
    head.add(rim);
    // thin inner lip of the hood
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.279, 0.008, 8, 56), orangeHeadMat);
    lip.position.z = 0.028; head.add(lip);
    const backCap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2), orangeBackMat);
    backCap.rotation.x = -Math.PI / 2;
    backCap.position.z = -0.024;
    head.add(backCap);
    // rear hub bracket with bolt heads (bolts the head to the arm)
    const hub = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.14, 0.13, 3, 0.026), orangeHeadMat);
    hub.position.z = -0.345;
    head.add(hub);
    for (const [sx, sy] of [[-0.032, -0.045], [0.032, -0.045], [-0.032, 0.045], [0.032, 0.045]]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 6), signBoltMat);
      b.rotation.x = Math.PI / 2; b.position.set(sx, sy, -0.413); head.add(b);
    }
    for (const m of [glass, rim, lip, gasket, backCap, hub]) { m.castShadow = true; m.receiveShadow = true; }
    addColliderAt(mx, mz, 0.09, 0.09, 'curve mirror pole');
  }

  // ---- "30" speed-limit sign + supplementary plate (right, z=24.5, facing +Z)
  {
    const sz = 24.5, sx = roadX(sz) + 2.92;
    const sg = new THREE.Group();
    sg.name = 'speedSign30';
    sg.position.set(sx, 0, sz);
    sg.rotation.y = roadYaw(sz);
    group.add(sg);
    const sb = new Bag();
    sb.add('sign.post', signPostMat, place(cylG(0.031, 0.034, 2.95, 14), 0, 1.355, 0));
    sb.add('sign.post', signPostMat, place(sphereMetric(0.034, 12, 8), 0, 2.83, 0));
    sb.add('sign.post', signPostMat, place(cylG(0.056, 0.064, 0.03, 14), 0, 0.004, 0));
    const sy = 2.44;
    const faceMat = new THREE.MeshStandardMaterial({ map: tex.sign30, roughness: 0.46, metalness: 0.14, envMapIntensity: 0.65 });
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.30, 48), faceMat);
    face.position.set(0, sy, 0.050); face.name = 'speedSign30.face';
    sg.add(face);
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.30, 48), signBackMat);
    back.rotation.y = Math.PI; back.position.set(0, sy, 0.044);
    sg.add(back);
    sb.add('sign.back', signBackMat, place(new THREE.TorusGeometry(0.302, 0.012, 8, 48), 0, sy, 0.046));
    // mounting brackets + U-clamps around the post
    sb.add('sign.back', signBackMat, place(boxG(0.11, 0.034, 0.032), 0, sy + 0.14, 0.036));
    sb.add('sign.back', signBackMat, place(boxG(0.11, 0.034, 0.032), 0, sy - 0.14, 0.036));
    for (const yy of [sy + 0.14, sy - 0.14, 1.95]) {
      sb.add('sign.band', darkSteelMat, place(cylG(0.038, 0.038, 0.03, 14, true), 0, yy, 0));
    }
    // rim bolts on the printed face
    for (const a of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      sb.add('sign.bolts', signBoltMat, place(new THREE.CylinderGeometry(0.0085, 0.0085, 0.007, 6), Math.cos(a) * 0.279, sy + Math.sin(a) * 0.279, 0.0525, Math.PI / 2, 0, 0));
    }
    // supplementary plate
    const py = 1.95;
    const subMat = new THREE.MeshStandardMaterial({ map: tex.subPlate, roughness: 0.46, metalness: 0.12, envMapIntensity: 0.6 });
    const sub = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.16), subMat);
    sub.position.set(0, py, 0.050); sub.name = 'speedSign30.sub';
    sg.add(sub);
    const subBack = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.16), signBackMat);
    subBack.rotation.y = Math.PI; subBack.position.set(0, py, 0.044);
    sg.add(subBack);
    sb.add('sign.back', signBackMat, place(boxG(0.08, 0.03, 0.028), 0, py, 0.036));
    sb.add('sign.back', signBackMat, place(boxG(0.08, 0.03, 0.028), 0, sy - 0.30, 0.036));
    sb.add('sign.back', signBackMat, place(boxG(0.30, 0.026, 0.026), 0, py + 0.0, 0.030));
    for (const [bx, by] of [[-0.198, py - 0.06], [0.198, py - 0.06], [-0.198, py + 0.06], [0.198, py + 0.06]]) {
      sb.add('sign.bolts', signBoltMat, place(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 6), bx, by, 0.0522, Math.PI / 2, 0, 0));
    }
    sb.flush(sg);
    addColliderAt(sx, sz, 0.08, 0.08, 'speed limit sign');
  }

  // ---- yellow diamond school-route sign (left, just past the block-wall end, facing +Z)
  {
    const sz = 0.55, sx = roadX(sz) - 2.92;
    const sg = new THREE.Group();
    sg.name = 'schoolRouteSign';
    sg.position.set(sx, 0, sz);
    sg.rotation.y = roadYaw(sz);
    group.add(sg);
    const sb = new Bag();
    sb.add('school.post', signPostMat, place(cylG(0.031, 0.034, 2.95, 14), 0, 1.355, 0));
    sb.add('school.post', signPostMat, place(sphereMetric(0.034, 12, 8), 0, 2.83, 0));
    sb.add('school.post', signPostMat, place(cylG(0.056, 0.064, 0.03, 14), 0, 0.004, 0));
    // diamond backer plate (galvanized, rotated 45 deg), slightly smaller than the printed face
    sb.add('school.back', signBackMat, place(rboxG(0.455, 0.455, 0.010, 0.004, 2), 0, 2.42, 0.040, 0, 0, Math.PI / 4));
    sb.add('school.back', signBackMat, place(boxG(0.08, 0.032, 0.026), 0, 2.56, 0.028));
    sb.add('school.back', signBackMat, place(boxG(0.08, 0.032, 0.026), 0, 2.28, 0.028));
    for (const yy of [2.56, 2.28]) sb.add('school.band', darkSteelMat, place(cylG(0.038, 0.038, 0.03, 14, true), 0, yy, 0));
    sb.flush(sg);
    const schoolMat = new THREE.MeshStandardMaterial({ map: tex.school, roughness: 0.46, metalness: 0.08, envMapIntensity: 0.55, alphaTest: 0.4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.70, 0.70), schoolMat);
    face.position.set(0, 2.42, 0.0505); face.name = 'schoolRouteSign.face';
    sg.add(face);
    // bolts at the diamond tips
    const sb2 = new Bag();
    for (const [bx, by] of [[0, 2.42 + 0.215], [0, 2.42 - 0.215], [0.215, 2.42], [-0.215, 2.42]]) {
      sb2.add('bolts', signBoltMat, place(new THREE.CylinderGeometry(0.008, 0.008, 0.007, 6), bx, by, 0.0522, Math.PI / 2, 0, 0));
    }
    sb2.flush(sg);
    addColliderAt(sx, sz, 0.08, 0.08, 'school route sign');
  }

  // ---- traffic cones -----------------------------------------------------------
  {
    const cleanCol = new THREE.MeshStandardMaterial({ color: 0xe9571a, roughness: 0.46, metalness: 0.0, envMapIntensity: 0.6, vertexColors: true });
    const fadedCol = new THREE.MeshStandardMaterial({ color: 0xc98a5c, roughness: 0.56, metalness: 0.0, envMapIntensity: 0.45, vertexColors: true });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xeceae2, roughness: 0.34, metalness: 0.05, envMapIntensity: 0.7, emissive: 0x1a1a18, emissiveIntensity: 0.25 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.3 });
    // smooth lathe cone with rounded tip, moulded base flange, white reflective sleeve, weighted rubber base
    const lathe = (pts, seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
    const coneG = lathe([
      [0.0, 0.028], [0.152, 0.028], [0.154, 0.034], [0.154, 0.046], [0.145, 0.060],
      [0.1003, 0.300], [0.0790, 0.420], [0.0542, 0.560], [0.0400, 0.640], [0.0350, 0.655],
      [0.0260, 0.665], [0.0120, 0.6695], [0.0, 0.6695],
    ], 32);
    // vertex dirt: darker/dustier near the ground and on one scuffed side
    {
      const p = coneG.attributes.position, n = p.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const low = smoothstep(0.03, 0.38, y);
        const ang = Math.atan2(z, x);
        const scuff = 0.5 + 0.5 * Math.sin(ang * 3 + 1.3);
        let k = lerp(0.62, 1.0, low) * (1 - 0.14 * smoothstep(0.55, 0.9, pfbm(x * 4 + 0.5, y * 5 + 0.2, 4, 2, 611)) * (1 - low * 0.5));
        k *= 1 - 0.08 * scuff * (1 - low);
        k = clamp(k, 0.45, 1.0);
        col[i * 3] = k; col[i * 3 + 1] = k * 0.985; col[i * 3 + 2] = k * 0.97;
      }
      coneG.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    const bandG = lathe([[0.1038, 0.290], [0.1034, 0.295], [0.0812, 0.415], [0.0796, 0.420]], 32);
    const baseG = mergeAll([
      place(rboxG(0.36, 0.030, 0.36, 0.020, 3), 0, 0.015, 0),
      place(rboxG(0.27, 0.014, 0.27, 0.022, 2), 0, 0.035, 0),
    ]);
    const baseG2 = mergeAll([
      place(new RoundedBoxGeometry(0.36, 0.030, 0.36, 3, 0.020), 0, 0.015, 0),
      place(new RoundedBoxGeometry(0.27, 0.014, 0.27, 2, 0.022), 0, 0.035, 0),
    ]);
    const cones = [
      { z: 7.35, lat: 3.10, yaw: 0.5, tilt: 0.0, mat: cleanCol, label: 'traffic cone' },      // on the concrete apron
      { z: 4.75, lat: 2.99, yaw: -0.8, tilt: 0.045, mat: fadedCol, label: 'traffic cone' },  // on the grass bank
    ];
    for (const c of cones) {
      const cg = new THREE.Group();
      cg.name = 'trafficCone';
      const x = roadX(c.z) + c.lat;
      // R11: seat each cone on the real surface (the bank cone used to be buried 4 cm).
      cg.position.set(x, surfaceY(x, c.z), c.z);
      cg.rotation.set(0, c.yaw, c.tilt);
      group.add(cg);
      for (const [geo, mat] of [[coneG, c.mat], [bandG, bandMat], [baseG2, rubberMat]]) {
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = true; m.receiveShadow = true;
        cg.add(m);
      }
      addColliderAt(x, c.z, 0.19, 0.19, c.label);
    }
  }

  // =========================================================================
  // update + return
  // =========================================================================
  function update(time) {
    windUniform.value = time;
  }

  return { group, colliders, update, vending, polePositions };
}

// slightly convex mirror disc (CircleGeometry-like fan/ring disc bulging toward +Z)
function convexDisc(R, bulge, rings = 6, segs = 48) {
  const pos = [], uv = [], idx = [];
  for (let r = 0; r <= rings; r++) {
    const rr = (r / rings) * R;
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      pos.push(x, y, bulge * (1 - (rr / R) * (rr / R)));
      uv.push(0.5 + x / (2 * R), 0.5 + y / (2 * R));
    }
  }
  // winding chosen so the face normals point toward +Z (the viewing side)
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * (segs + 1) + s, b = a + 1, c = a + segs + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}