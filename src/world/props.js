// Procedural roadside props for the summer countryside scene.
// Owns: utility poles + catenary wires, vending machine + nook (apron, fence, recycle bin),
// pipe guardrail along the irrigation channel, curve mirror, road signs, traffic cones.
// Everything is generated procedurally (canvas textures + geometry); no external assets.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadX, roadYaw, LANDMARKS } from '../core/layout.js';
import { T, tiled, canvasTex, makeCanvas } from '../core/textures.js';
import { RNG, clamp, lerp, pfbm, hash2 } from '../core/rng.js';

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

// ---------------------------------------------------------------------------
// textures
// ---------------------------------------------------------------------------
let _tex = null;
function propsTextures() {
  if (_tex) return _tex;
  const rnd = new RNG(90210);
  _tex = {};

  // yellow / black diagonal protective sleeve (tileable in x, weathered at the bottom)
  {
    const S = 256, c = makeCanvas(S), ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S, v = 1 - y / S;
      const stripe = (((x + y) / 64) % 1 + 1) % 1 < 0.5;
      const n = pfbm(u, v, 4, 3, 77), f = pfbm(u, v, 28, 2, 81);
      const grime = clamp((0.10 + Math.pow(1 - v, 2.2) * 0.95) * (0.55 + n), 0, 0.9);
      const scuff = pfbm(u, v, 9, 2, 97) > 0.70 ? 0.16 : 0;
      let r, g, b;
      if (stripe) { r = 0.10; g = 0.10; b = 0.105; } else { r = 0.84; g = 0.65; b = 0.11; }
      const fade = 0.84 + n * 0.22 + (f - 0.5) * 0.16 + scuff;
      r *= fade; g *= fade; b *= fade;
      r = lerp(r, 0.27, grime * 0.6); g = lerp(g, 0.25, grime * 0.6); b = lerp(b, 0.19, grime * 0.55);
      const chip = hash2(x >> 1, y >> 1, 5) > 0.988 ? 0.55 : 0;
      r = lerp(r, 0.66, chip); g = lerp(g, 0.64, chip); b = lerp(b, 0.58, chip);
      const i = (y * S + x) * 4;
      d[i] = clamp(r, 0, 1) * 255; d[i + 1] = clamp(g, 0, 1) * 255; d[i + 2] = clamp(b, 0, 1) * 255; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    _tex.sleeve = canvasTex(c, { srgb: true, repeat: [2, 1] });
  }

  // pole number plates atlas: 3 cols x 2 rows, each cell 128x256
  {
    const names = ['31', '30', '29', '28', '27', '26'];
    const W = 384, H = 512, c = makeCanvas(W, H), ctx = c.getContext('2d');
    const r2 = new RNG(5150);
    names.forEach((nm, i) => {
      const col = i % 3, row = (i / 3) | 0, x0 = col * 128, y0 = row * 256;
      ctx.fillStyle = '#e6e3d8'; ctx.fillRect(x0, y0, 128, 256);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 10; ctx.strokeRect(x0 + 5, y0 + 5, 118, 246);
      ctx.strokeStyle = '#1d3a78'; ctx.lineWidth = 5; ctx.strokeRect(x0 + 11, y0 + 11, 106, 234);
      ctx.fillStyle = '#16306a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 76px "Yu Gothic","Meiryo","MS Gothic",sans-serif';
      ctx.fillText('幹', x0 + 64, y0 + 56);
      ctx.font = 'bold 62px Arial,sans-serif';
      ctx.fillText(nm[0], x0 + 64, y0 + 122);
      ctx.fillText(nm[1], x0 + 64, y0 + 176);
      ctx.fillStyle = '#b32820'; ctx.fillRect(x0 + 22, y0 + 214, 84, 6);
      ctx.fillStyle = '#31435e'; ctx.font = 'bold 19px Arial,sans-serif';
      ctx.fillText('No.' + nm, x0 + 64, y0 + 235);
      // weathering
      ctx.fillStyle = 'rgba(80,68,48,0.14)';
      for (let s = 0; s < 12; s++) ctx.fillRect(x0 + 10 + r2.next() * 100, y0 + 10 + r2.next() * 230, 2 + r2.next() * 8, 4 + r2.next() * 20);
      const gg = ctx.createLinearGradient(0, y0 + 190, 0, y0 + 256);
      gg.addColorStop(0, 'rgba(70,58,40,0)'); gg.addColorStop(1, 'rgba(70,58,40,0.28)');
      ctx.fillStyle = gg; ctx.fillRect(x0, y0, 128, 256);
    });
    _tex.plates = canvasTex(c, { srgb: true, wrap: false });
  }

  // ---------------- vending machine textures -------------------------------
  // main backlit display: 896 x 640, 3 rows x 6 drinks
  {
    const W = 896, H = 640, c = makeCanvas(W, H), ctx = c.getContext('2d');
    const rv = new RNG(4242);
    const cols = 6, rows = 3, cw = W / cols, rh = H / rows;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#b6d9f7'); bg.addColorStop(0.5, '#e0f1ff'); bg.addColorStop(1, '#b0d4f4');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const L = [
      { n: 'CIDER', lab: '#d8332c', lab2: '#a91f1c', liq: '#e7c98f', cap: '#f1f1ee', tc: '#ffffff', band: '#ffffff', sub: 'すっきり' },
      { n: 'COLA', lab: '#b7201f', lab2: '#6e1212', liq: '#3a2016', cap: '#c9302c', tc: '#ffffff', band: '#f4f0e6', sub: 'carbonated' },
      { n: 'ORANGE', lab: '#f08a1a', lab2: '#c8640c', liq: '#f39a1d', cap: '#f08a1a', tc: '#ffffff', band: '#fff3c4', sub: 'みかん' },
      { n: 'TEA', lab: '#2f9a58', lab2: '#1c6f3d', liq: '#b5772a', cap: '#2f9a58', tc: '#ffffff', band: '#eaf7ec', sub: '緑茶' },
      { n: 'MILK', lab: '#2a6fc4', lab2: '#1b4f96', liq: '#f1ead8', cap: '#f1f1ee', tc: '#ffffff', band: '#ffffff', sub: 'CALCIUM' },
      { n: 'SPORTS', lab: '#1f8fc9', lab2: '#146a9c', liq: '#cfe9f4', cap: '#e9f4fb', tc: '#ffffff', band: '#ffffff', sub: 'ION' },
      { n: 'LEMON', lab: '#f2c62d', lab2: '#d4a414', liq: '#f3e38c', cap: '#f2c62d', tc: '#3a3410', band: '#ffffff', sub: 'はちみつ' },
      { n: 'PEACH', lab: '#e8669a', lab2: '#c2447a', liq: '#f6d2c2', cap: '#e8669a', tc: '#ffffff', band: '#ffe9f1', sub: 'もも' },
      { n: 'COFFEE', lab: '#5a3a24', lab2: '#33200f', liq: '#3b2415', cap: '#2b1c12', tc: '#f2e2c4', band: '#c9a26b', sub: 'BLACK' },
      { n: 'GREEN', lab: '#5a9b2e', lab2: '#3c711c', liq: '#c7b23c', cap: '#5a9b2e', tc: '#ffffff', band: '#f0f6df', sub: 'TEA' },
      { n: 'SODA', lab: '#57b7e8', lab2: '#2f8cc4', liq: '#d9f1fb', cap: '#ffffff', tc: '#ffffff', band: '#ffffff', sub: 'blue' },
      { n: 'MINERAL', lab: '#3a8fb0', lab2: '#256c88', liq: '#d3eef7', cap: '#2f7f9a', tc: '#ffffff', band: '#ffffff', sub: '天然水' },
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
      const w = 58, h = 106, x = cx - w / 2, top = baseY - h;
      const sh = ctx.createLinearGradient(x, 0, x + w, 0);
      sh.addColorStop(0, s.lab2); sh.addColorStop(0.28, s.lab); sh.addColorStop(0.62, s.lab2); sh.addColorStop(0.76, s.lab); sh.addColorStop(1, s.lab2);
      ctx.fillStyle = sh; rrect(ctx, x, top, w, h, 9); ctx.fill();
      ctx.save(); rrect(ctx, x, top, w, h, 9); ctx.clip();
      ctx.fillStyle = s.band; ctx.fillRect(x, top + h * 0.34, w, h * 0.30);
      ctx.fillStyle = s.lab; ctx.fillRect(x, top + h * 0.58, w, 5); ctx.fillRect(x, top + h * 0.40, w, 2);
      ctx.fillStyle = s.lab2; ctx.font = 'bold 15px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.n, cx, top + h * 0.49 - 8);
      ctx.font = 'bold 9px "Yu Gothic","Meiryo",Arial,sans-serif'; ctx.fillText(s.sub, cx, top + h * 0.49 + 9);
      ctx.restore();
      const rimg = ctx.createLinearGradient(x, 0, x + w, 0);
      rimg.addColorStop(0, '#7c8288'); rimg.addColorStop(0.3, '#f0f3f5'); rimg.addColorStop(0.55, '#aab0b5'); rimg.addColorStop(0.8, '#e4e8ea'); rimg.addColorStop(1, '#6e747a');
      ctx.fillStyle = rimg; rrect(ctx, x - 1, top, w + 2, 8, 4); ctx.fill();
      ctx.fillStyle = rimg; rrect(ctx, x - 1, baseY - 8, w + 2, 8, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(x + 8, top + 2, w - 16, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.30)'; rrect(ctx, x + 7, top + 10, 6, h - 20, 3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; rrect(ctx, x + 16, top + 12, 3, h - 24, 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < 10; i++) { ctx.beginPath(); ctx.arc(x + 10 + rv.next() * (w - 20), top + 12 + rv.next() * (h - 24), 0.8 + rv.next() * 1.2, 0, 6.283); ctx.fill(); }
    }

    function bodyPath(bx, top, bodyTop, baseY) {
      const hw = 24;
      ctx.beginPath();
      ctx.moveTo(bx - 14, top + 22);
      ctx.lineTo(bx - hw, bodyTop);
      ctx.quadraticCurveTo(bx - hw, bodyTop + 6, bx - hw, bodyTop + 16);
      ctx.lineTo(bx - hw, baseY - 8);
      ctx.quadraticCurveTo(bx - hw, baseY, bx - hw + 8, baseY);
      ctx.lineTo(bx + hw - 8, baseY);
      ctx.quadraticCurveTo(bx + hw, baseY, bx + hw, baseY - 8);
      ctx.lineTo(bx + hw, bodyTop + 16);
      ctx.quadraticCurveTo(bx + hw, bodyTop + 6, bx + hw, bodyTop);
      ctx.lineTo(bx + 14, top + 22);
      ctx.closePath();
    }

    function drawBottle(cx, baseY, s) {
      const bw = 48, top = baseY - 150, bodyTop = baseY - 104;
      bodyPath(cx, top, bodyTop, baseY);
      const gg = ctx.createLinearGradient(cx - 24, 0, cx + 24, 0);
      gg.addColorStop(0, '#a9c3d2'); gg.addColorStop(0.22, '#eef7fb'); gg.addColorStop(0.55, '#d5e7f0'); gg.addColorStop(0.8, '#f6fbfd'); gg.addColorStop(1, '#93aebe');
      ctx.fillStyle = gg; ctx.fill();
      ctx.save(); bodyPath(cx, top, bodyTop, baseY); ctx.clip();
      const lg = ctx.createLinearGradient(cx - 24, 0, cx + 24, 0);
      lg.addColorStop(0, shade(s.liq, 0.70)); lg.addColorStop(0.3, shade(s.liq, 1.14)); lg.addColorStop(0.65, s.liq); lg.addColorStop(1, shade(s.liq, 0.68));
      ctx.fillStyle = lg; ctx.fillRect(cx - 30, bodyTop + 4, 60, baseY - bodyTop);
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(cx - 30, bodyTop + 4, 60, 3);
      const labTop = baseY - 86, labH = 50;
      const labg = ctx.createLinearGradient(cx - 24, 0, cx + 24, 0);
      labg.addColorStop(0, s.lab2); labg.addColorStop(0.3, s.lab); labg.addColorStop(0.62, s.lab2); labg.addColorStop(0.82, s.lab); labg.addColorStop(1, s.lab2);
      ctx.fillStyle = labg; ctx.fillRect(cx - 30, labTop, 60, labH);
      ctx.fillStyle = s.band; ctx.fillRect(cx - 30, labTop + 5, 60, 8); ctx.fillRect(cx - 30, labTop + labH - 8, 60, 3);
      ctx.fillStyle = s.tc; ctx.font = 'bold 15px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(s.n, cx, labTop + 26);
      ctx.font = 'bold 9px "Yu Gothic","Meiryo",Arial,sans-serif'; ctx.fillText(s.sub, cx, labTop + 39);
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(cx - 30, baseY - 30, 60, 2); ctx.fillRect(cx - 30, baseY - 22, 60, 2);
      ctx.restore();
      bodyPath(cx, top, bodyTop, baseY); ctx.strokeStyle = 'rgba(110,140,160,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.42)'; rrect(ctx, cx - 19, bodyTop + 14, 5, baseY - bodyTop - 24, 2.5); ctx.fill();
      ctx.fillStyle = 'rgba(205,220,230,0.95)'; rrect(ctx, cx - 15, top + 20, 30, 4, 2); ctx.fill();
      const capg = ctx.createLinearGradient(cx - 14, 0, cx + 14, 0);
      capg.addColorStop(0, shade(s.cap, 0.62)); capg.addColorStop(0.35, s.cap); capg.addColorStop(0.7, shade(s.cap, 0.82)); capg.addColorStop(1, shade(s.cap, 0.58));
      ctx.fillStyle = capg; rrect(ctx, cx - 13, top, 26, 20, 4); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; for (let k = 0; k < 6; k++) ctx.fillRect(cx - 12 + k * 4.4, top + 3, 1.4, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(cx - 8, top + 2, 3, 15);
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(cx - 18 + rv.next() * 36, bodyTop + 16 + rv.next() * (baseY - bodyTop - 24), 0.8 + rv.next() * 1.2, 0, 6.283); ctx.fill(); }
    }

    for (let r = 0; r < rows; r++) {
      const y0 = r * rh;
      rrect(ctx, 10, y0 + 8, W - 20, rh - 14, 14);
      const g = ctx.createLinearGradient(0, y0, 0, y0 + rh);
      g.addColorStop(0, '#cfe8ff'); g.addColorStop(0.38, '#f3faff'); g.addColorStop(1, '#bedcf8');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = '#4d8bcc'; ctx.lineWidth = 4; ctx.stroke();
      const gl = ctx.createLinearGradient(0, y0 + 8, 0, y0 + 74);
      gl.addColorStop(0, 'rgba(255,255,255,0.92)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl; rrect(ctx, 16, y0 + 10, W - 32, 64, 10); ctx.fill();
      // shelf / price strip
      const sg = ctx.createLinearGradient(0, y0 + rh - 48, 0, y0 + rh - 8);
      sg.addColorStop(0, '#5f93c9'); sg.addColorStop(0.22, '#9cc3ea'); sg.addColorStop(0.3, '#3c6ba0'); sg.addColorStop(1, '#2a4f7c');
      ctx.fillStyle = sg; ctx.fillRect(14, y0 + rh - 48, W - 28, 42);
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(14, y0 + rh - 48, W - 28, 2);
      for (let ci = 0; ci < cols; ci++) {
        const idx = r * cols + ci, spec = L[idx % L.length], hot = r === 2 && ci >= 3;
        const cx = ci * cw + cw / 2, baseY = y0 + rh - 54;
        if (ci > 0) { ctx.fillStyle = 'rgba(60,110,170,0.20)'; ctx.fillRect(ci * cw - 1, y0 + 18, 2, rh - 70); }
        const type = (idx % 5 === 1 || idx % 5 === 3) ? 'can' : 'bottle';
        if (type === 'can') drawCan(cx, baseY - 8, spec); else drawBottle(cx, baseY, spec);
        // price button
        const px = ci * cw + 20, py = y0 + rh - 42, pw = cw - 40, ph = 28;
        rrect(ctx, px, py, pw, ph, 7);
        ctx.fillStyle = hot ? '#ffe1d8' : '#f2faff'; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = hot ? '#c0392b' : '#2f6db3'; ctx.stroke();
        ctx.fillStyle = hot ? '#d0392b' : '#2a7fd0'; rrect(ctx, px + 5, py + 7, 9, 14, 3); ctx.fill();
        ctx.fillStyle = hot ? '#9c2218' : '#12306e'; ctx.font = 'bold 19px Arial,sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText(priceList[idx], px + pw - 8, py + ph / 2 + 1);
        ctx.font = 'bold 9px Arial,sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(hot ? 'HOT' : 'COLD', px + 17, py + ph / 2 + 1);
        if (soldOut[r + ',' + ci]) {
          ctx.fillStyle = 'rgba(16,24,38,0.50)'; rrect(ctx, ci * cw + 10, y0 + 14, cw - 20, rh - 68, 8); ctx.fill();
          ctx.save(); ctx.translate(cx, baseY - 66); ctx.rotate(-0.32);
          ctx.fillStyle = '#ff4a3a'; ctx.font = 'bold 36px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('売切', 0, 0); ctx.restore();
          ctx.fillStyle = 'rgba(150,165,185,0.8)'; rrect(ctx, px, py, pw, ph, 7); ctx.fill();
          ctx.fillStyle = '#4b5563'; ctx.font = 'bold 19px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('売切', px + pw / 2, py + ph / 2 + 1);
        }
      }
    }
    // glass reflection streaks
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath(); ctx.moveTo(70, 0); ctx.lineTo(210, 0); ctx.lineTo(40, H); ctx.lineTo(-100, H); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(260, 0); ctx.lineTo(312, 0); ctx.lineTo(142, H); ctx.lineTo(90, H); ctx.closePath(); ctx.fill();
    _tex.display = canvasTex(c, { srgb: true, wrap: false });
  }

  // red brand header band
  {
    const W = 512, H = 96, c = makeCanvas(W, H), ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#d23a30'); g.addColorStop(0.5, '#c22c24'); g.addColorStop(1, '#a8221c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(0, 6, W, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(0, H - 8, W, 8);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff'; ctx.font = 'italic bold 62px Arial,sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('DRINK', 26, 50);
    ctx.fillStyle = '#ffd9d2'; ctx.font = 'bold 38px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('つめた〜い', 486, 52);
    // snow dots
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [sx, sy, sr] of [[214, 24, 4], [232, 66, 3], [418, 18, 3], [196, 70, 2.5]]) { ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 6.283); ctx.fill(); }
    weather(ctx, W, H, 31, 0.12);
    _tex.header = canvasTex(c, { srgb: true, wrap: false });
  }

  // LCD strip
  {
    const W = 160, H = 64, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = '#0a1a12'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#3fd48a'; ctx.font = 'bold 12px Arial,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('MONEY', 8, 6);
    ctx.fillStyle = '#8dffc0'; ctx.font = 'bold 36px "Courier New",monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText('¥130', 152, 38);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
    _tex.lcd = canvasTex(c, { srgb: true, wrap: false });
  }

  // POINT CARD sticker
  {
    const W = 160, H = 112, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = '#f4f3ee'; rrect(ctx, 0, 0, W, H, 10); ctx.fill();
    ctx.strokeStyle = '#8b8f8c'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#1f8a5a'; ctx.fillRect(6, 6, W - 12, 30);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('POINT CARD', W / 2, 22);
    ctx.fillStyle = '#23405e'; ctx.font = 'bold 17px "Yu Gothic","Meiryo",sans-serif';
    ctx.fillText('ポイントカード', W / 2, 52);
    ctx.fillStyle = '#1c1c1c';
    let bx = 16; const r3 = new RNG(88);
    while (bx < W - 18) { const bw = 2 + ((r3.next() * 4) | 0); ctx.fillRect(bx, 70, bw, 26); bx += bw + 2 + ((r3.next() * 3) | 0); }
    weather(ctx, W, H, 41, 0.15);
    _tex.sticker = canvasTex(c, { srgb: true, wrap: false });
  }

  // speed limit "30" sign (square canvas read through a CircleGeometry)
  {
    const S = 256, c = makeCanvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = '#e9e8e2'; ctx.fillRect(0, 0, S, S);
    ctx.beginPath(); ctx.arc(128, 128, 120, 0, 6.283); ctx.fillStyle = '#f2f1ec'; ctx.fill();
    ctx.beginPath(); ctx.arc(128, 128, 104, 0, 6.283); ctx.lineWidth = 25; ctx.strokeStyle = '#c4231c'; ctx.stroke();
    ctx.fillStyle = '#1a3b8f'; ctx.font = 'bold 122px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('30', 128, 137);
    // weathering: pale scratches and a dusty bottom
    const r4 = new RNG(303);
    for (let i = 0; i < 22; i++) { ctx.fillStyle = `rgba(120,110,96,${0.05 + r4.next() * 0.1})`; ctx.fillRect(r4.range(0, S), r4.range(0, S), r4.range(6, 46), r4.range(1, 3)); }
    const g = ctx.createLinearGradient(0, 120, 0, 256); g.addColorStop(0, 'rgba(90,80,62,0)'); g.addColorStop(1, 'rgba(90,80,62,0.30)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    _tex.sign30 = canvasTex(c, { srgb: true, wrap: false });
  }

  // supplementary plate for the 30 sign
  {
    const W = 256, H = 96, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = '#eceae2'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#1d3d86'; ctx.lineWidth = 7; ctx.strokeRect(7, 7, W - 14, H - 14);
    ctx.fillStyle = '#1c2c58'; ctx.font = 'bold 46px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('速度落とせ', W / 2, H / 2 + 2);
    weather(ctx, W, H, 33, 0.3);
    _tex.subPlate = canvasTex(c, { srgb: true, wrap: false });
  }

  // yellow diamond school-route sign with alpha corners
  {
    const S = 384, c = makeCanvas(S), ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const dia = (inset) => { ctx.beginPath(); ctx.moveTo(192, 12 + inset * 1.4); ctx.lineTo(372 - inset * 1.4, 192); ctx.lineTo(192, 372 - inset * 1.4); ctx.lineTo(12 + inset * 1.4, 192); ctx.closePath(); };
    ctx.lineJoin = 'round';
    dia(0); ctx.fillStyle = '#1c1b18'; ctx.fill();
    dia(13); ctx.fillStyle = '#f2c20e'; ctx.fill();
    dia(26); ctx.lineWidth = 5; ctx.strokeStyle = '#1c1b18'; ctx.stroke();
    // walking children silhouettes
    ctx.fillStyle = '#171614';
    const kid = (x, y, s, lean) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(lean);
      ctx.beginPath(); ctx.arc(0, -46, 10, 0, 6.283); ctx.fill();                // head
      ctx.beginPath(); ctx.moveTo(-15, -40); ctx.lineTo(15, -40); ctx.lineTo(9, -43); ctx.lineTo(-9, -43); ctx.closePath(); ctx.fill(); // hat brim
      ctx.beginPath(); ctx.moveTo(-10, -34); ctx.lineTo(10, -34); ctx.lineTo(12, 2); ctx.lineTo(-12, 2); ctx.closePath(); ctx.fill();  // body
      ctx.lineWidth = 7; ctx.strokeStyle = '#171614'; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-5, 2); ctx.lineTo(-9, 30); ctx.moveTo(5, 2); ctx.lineTo(11, 28); ctx.stroke(); // legs
      ctx.beginPath(); ctx.moveTo(-10, -28); ctx.lineTo(-19, -8); ctx.stroke(); // arm
      ctx.beginPath(); ctx.moveTo(10, -28); ctx.lineTo(20, -12); ctx.stroke();
      ctx.restore();
    };
    kid(147, 208, 1.25, -0.05);
    kid(228, 214, 1.05, 0.06);
    ctx.fillStyle = '#171614'; ctx.font = 'bold 52px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('通学路', 192, 286);
    // weathering
    const r5 = new RNG(404);
    for (let i = 0; i < 16; i++) { ctx.fillStyle = `rgba(80,70,50,${0.05 + r5.next() * 0.08})`; ctx.fillRect(r5.range(60, 320), r5.range(60, 330), r5.range(4, 26), r5.range(1, 4)); }
    _tex.school = canvasTex(c, { srgb: true, wrap: false });
  }

  // recycle bin label
  {
    const W = 128, H = 160, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = '#eef1f0'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#2b7d6a'; ctx.fillRect(0, 0, W, 34);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('かん・びん', W / 2, 18);
    // recycle triangle arrows
    ctx.strokeStyle = '#2b7d6a'; ctx.lineWidth = 8; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(64, 52); ctx.lineTo(96, 104); ctx.lineTo(32, 104); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#1f4f5c'; ctx.font = 'bold 22px Arial,sans-serif'; ctx.fillText('CAN', W / 2, 132);
    weather(ctx, W, H, 55, 0.3);
    _tex.binLabel = canvasTex(c, { srgb: true, wrap: false });
  }

  return _tex;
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

  // ---- materials -----------------------------------------------------------
  const ct = T.concrete();
  const poleConcreteMat = new THREE.MeshStandardMaterial({
    map: tiled(ct.map, 2, 3), normalMap: tiled(ct.normalMap, 2, 3), roughnessMap: tiled(ct.roughnessMap, 2, 3),
    color: 0xb4b2a8, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.35,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({ map: tex.sleeve, roughness: 0.62, metalness: 0.05, envMapIntensity: 0.45 });
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x47463f, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide });
  const poleTrimMat = new THREE.MeshStandardMaterial({ color: 0x86857c, roughness: 0.92, metalness: 0.0 });
  const armTex = T.paintedMetal([0.50, 0.52, 0.53], 861);
  const armSteelMat = new THREE.MeshStandardMaterial({ map: armTex.map, normalMap: armTex.normalMap, roughnessMap: armTex.roughnessMap, roughness: 1.0, metalness: 0.55, envMapIntensity: 0.7 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x3b3e41, roughness: 0.5, metalness: 0.72, envMapIntensity: 0.7 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xdcdcd4, roughness: 0.26, metalness: 0.0, envMapIntensity: 0.9 });
  const plateMat = new THREE.MeshStandardMaterial({ map: tex.plates, roughness: 0.5, metalness: 0.12, envMapIntensity: 0.5 });
  const trafoTex = T.paintedMetal([0.56, 0.585, 0.585], 871);
  const trafoMat = new THREE.MeshStandardMaterial({ map: trafoTex.map, normalMap: trafoTex.normalMap, roughnessMap: trafoTex.roughnessMap, roughness: 1.0, metalness: 0.45, envMapIntensity: 0.65 });
  const finMat = new THREE.MeshStandardMaterial({ color: 0x7c8183, roughness: 0.55, metalness: 0.55, envMapIntensity: 0.6 });
  const fuseTex = T.paintedMetal([0.66, 0.67, 0.64], 873);
  const fuseMat = new THREE.MeshStandardMaterial({ map: fuseTex.map, normalMap: fuseTex.normalMap, roughnessMap: fuseTex.roughnessMap, roughness: 1.0, metalness: 0.3, envMapIntensity: 0.55 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xc6cac9, roughness: 0.42, metalness: 0.45, envMapIntensity: 0.7 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0xdde4e4, roughness: 0.22, metalness: 0.0, envMapIntensity: 0.8 });
  const coilMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.55, metalness: 0.2, envMapIntensity: 0.4 });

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
    const g = new THREE.BoxGeometry(w, len, w);
    return place(g, (x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, Math.atan2(-dx, dy));
  }

  // ceramic pin insulator profile (lathe, ~0.24 m tall, 0.064 m max radius)
  const insProfile = [
    [0.020, 0.0], [0.038, 0.008], [0.060, 0.026], [0.064, 0.042], [0.040, 0.060], [0.033, 0.070],
    [0.056, 0.086], [0.060, 0.102], [0.038, 0.120], [0.032, 0.130], [0.052, 0.146], [0.055, 0.162],
    [0.032, 0.180], [0.022, 0.192], [0.022, 0.220], [0.016, 0.230], [0.0, 0.236],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const insGeo = new THREE.LatheGeometry(insProfile, 10);
  const INS_H = 0.236, ARM_T = 0.0375;

  // crossarm layout (local x = lateral from pole axis, arm along local X)
  const ARM_A = { y: 9.48, len: 1.56, cx: -0.04, ins: [-0.62, 0.62] };
  const ARM_B = { y: 8.84, len: 1.96, cx: 0.0, ins: [-0.86, 0.0, 0.86] };
  const ARM_C = { y: 8.20, len: 1.36, cx: -0.06, ins: [-0.50, 0.50] };

  for (let i = 0; i < poleZ.length; i++) {
    // shaft
    pb.add('poles.concrete', poleConcreteMat, atPole(i, new THREE.CylinderGeometry(POLE_R1, POLE_R0, POLE_SEG, 10, 1, false), 0, POLE_BOT + POLE_SEG / 2, 0));
    // top cap dome (slightly darker)
    pb.add('poles.trim', poleTrimMat, atPole(i, new THREE.CylinderGeometry(0.09, 0.112, 0.05, 10), 0, POLE_H + 0.02, 0));

    // striped protective sleeve on the bottom 1.4-1.5 m
    const hs = 1.38 + (i % 3) * 0.065;
    pb.add('poles.sleeve', sleeveMat, atPole(i, new THREE.CylinderGeometry(poleR(hs) + 0.014, poleR(0) + 0.014, hs, 14, 1, true), 0, hs / 2, 0, 0, i * 1.37 + 0.4, 0));
    pb.add('poles.trim', poleTrimMat, atPole(i, new THREE.CylinderGeometry(poleR(hs) + 0.018, poleR(hs) + 0.018, 0.028, 14, 1, true), 0, hs + 0.004, 0));

    // subtle vertical casting seam + form joint rings
    pb.add('poles.seam', seamMat, atPole(i, seamRibbon(hs + 0.03, 9.55, 0.34 + (i % 2) * 0.22, 0.045, 0.0028)));
    for (const ry of [3.3, 6.5]) {
      pb.add('poles.trim', poleTrimMat, atPole(i, new THREE.CylinderGeometry(poleR(ry) + 0.0045, poleR(ry) + 0.0045, 0.024, 10, 1, true), 0, ry, 0));
    }

    // climbing step bolts (first 3 m), alternating sides
    for (let k = 0; k < 5; k++) {
      const y = 1.62 + k * 0.42;
      const side = k % 2 === 0 ? 1 : -1;
      const dir = new THREE.Vector3(-0.28, 0.10, side * 0.95).normalize();
      const org = new THREE.Vector3(dir.x * (poleR(y) - 0.03), y + dir.y * (poleR(y) - 0.03), dir.z * (poleR(y) - 0.03));
      pb.add('poles.dark', darkSteelMat, atPole(i, rod(org, dir, 0.185, 0.011, 6)));
    }

    // pole number plate (atlas cell i), facing the road (-X local)
    {
      const pg = new THREE.PlaneGeometry(0.11, 0.20);
      const col = i % 3, row = (i / 3) | 0, u0 = col / 3, u1 = (col + 1) / 3, v1 = 1 - row * 0.5, v0 = v1 - 0.5;
      const uv = pg.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * (u1 - u0), v0 + uv.getY(k) * (v1 - v0));
      const py = 2.38;
      atPole(i, pg, -(poleR(py) + 0.012), py, 0, 0, -Math.PI / 2, 0);
      pb.add('poles.plates', plateMat, pg);
    }

    // steel crossarms + braces + U-bands + insulators
    const arms = [ARM_A, ARM_B, ARM_C];
    for (const arm of arms) {
      pb.add('poles.armSteel', armSteelMat, atPole(i, new THREE.BoxGeometry(arm.len, 0.075, 0.075), arm.cx, arm.y, 0));
      pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.CylinderGeometry(poleR(arm.y) + 0.010, poleR(arm.y) + 0.010, 0.06, 10, 1, true), 0, arm.y, 0));
      // washer plates where insulators bolt through
      for (const ix of arm.ins) {
        pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.CylinderGeometry(0.032, 0.032, 0.014, 8), arm.cx + ix, arm.y + ARM_T + 0.004, 0));
        pb.add('poles.ceramic', ceramicMat, atPole(i, insGeo.clone(), arm.cx + ix, arm.y + ARM_T + 0.008, 0));
      }
      // diagonal braces
      const half = arm.len / 2;
      for (const sgn of [-1, 1]) {
        const ex = arm.cx + sgn * (half - 0.14), px0 = sgn * 0.035;
        if (Math.abs(ex) < 0.2) continue;
        pb.add('poles.armSteel', armSteelMat, atPole(i, braceLocal(px0, arm.y - 0.46, ex, arm.y - 0.035), 0, 0, 0));
      }
      // bolt heads along arm
      for (const bx of [-half + 0.08, half - 0.08]) {
        pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.CylinderGeometry(0.014, 0.014, 0.095, 6), arm.cx + bx, arm.y, 0, 0, 0, Math.PI / 2));
      }
    }

    // --- pole-specific hardware -------------------------------------------
    if (i === 2) {
      // pole transformer (0.45 dia x 0.85 tall) on the road-facing side of the pole
      const tx = -0.47, ty = 7.46;
      pb.add('poles.trafo', trafoMat, atPole(i, new THREE.CylinderGeometry(0.225, 0.225, 0.85, 20), tx, ty, 0));
      pb.add('poles.trafo', trafoMat, atPole(i, new THREE.CylinderGeometry(0.236, 0.236, 0.045, 20), tx, ty + 0.4475, 0));
      pb.add('poles.trafo', trafoMat, atPole(i, new THREE.CylinderGeometry(0.236, 0.236, 0.035, 20), tx, ty - 0.4425, 0));
      // cooling fins
      for (let k = 0; k < 14; k++) {
        const phi = (k / 14) * Math.PI * 2 + 0.12;
        const fin = new THREE.BoxGeometry(0.014, 0.64, 0.052);
        place(fin, Math.cos(phi) * 0.252, 0, Math.sin(phi) * 0.252, 0, -phi, 0);
        atPole(i, fin, tx, ty, 0);
        pb.add('poles.fins', finMat, fin);
      }
      // bushings on the lid
      for (const bz of [-0.10, 0, 0.10]) {
        pb.add('poles.ceramic', ceramicMat, atPole(i, new THREE.CylinderGeometry(0.024, 0.032, 0.12, 8), tx, ty + 0.47 + 0.06, bz));
        pb.add('poles.ceramic', ceramicMat, atPole(i, new THREE.SphereGeometry(0.026, 8, 6), tx, ty + 0.47 + 0.125, bz));
      }
      // mounting brackets + bands around pole
      for (const by of [ty - 0.24, ty + 0.24]) {
        pb.add('poles.armSteel', armSteelMat, atPole(i, new THREE.BoxGeometry(0.42, 0.055, 0.075), -0.26, by, 0));
        pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.CylinderGeometry(poleR(by) + 0.012, poleR(by) + 0.012, 0.062, 10, 1, true), 0, by, 0));
      }
      // fusible cutout box lower on the pole, facing the road
      const fy = 6.34, fx = -(poleR(fy) + 0.075);
      pb.add('poles.fuseBox', fuseMat, atPole(i, new RoundedBoxGeometry(0.135, 0.34, 0.22, 2, 0.018), fx, fy, 0));
      pb.add('poles.fuseBox', fuseMat, atPole(i, new THREE.BoxGeometry(0.012, 0.27, 0.16), fx - 0.07, fy, 0));
      pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.BoxGeometry(0.016, 0.035, 0.035), fx - 0.078, fy + 0.01, 0.05));
      for (const fz of [-0.065, 0, 0.065]) {
        pb.add('poles.ceramic', ceramicMat, atPole(i, new THREE.CylinderGeometry(0.02, 0.024, 0.10, 8), fx, fy + 0.17 + 0.05, fz));
        pb.add('poles.ceramic', ceramicMat, atPole(i, new THREE.SphereGeometry(0.021, 8, 6), fx, fy + 0.17 + 0.105, fz));
      }
      // conduit running down from the cutout
      const cx1 = -(poleR(5.8) + 0.035);
      pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.CylinderGeometry(0.018, 0.018, 1.25, 8), cx1, 5.15, 0.055));
    }

    if (i === 1) {
      // curved streetlight arm + cobra-head fixture (off in daytime)
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.03, 7.12, 0), new THREE.Vector3(-0.08, 7.62, 0), new THREE.Vector3(-0.30, 8.10, 0),
        new THREE.Vector3(-0.76, 8.42, 0), new THREE.Vector3(-1.30, 8.51, 0), new THREE.Vector3(-1.86, 8.43, 0),
      ]);
      pb.add('poles.lamp', lampMat, atPole(i, new THREE.TubeGeometry(curve, 28, 0.038, 8, false)));
      pb.add('poles.lamp', lampMat, atPole(i, new THREE.CylinderGeometry(poleR(7.2) + 0.016, poleR(7.2) + 0.016, 0.07, 10), 0, 7.2, 0));
      pb.add('poles.lamp', lampMat, atPole(i, new THREE.CylinderGeometry(poleR(7.62) + 0.014, poleR(7.62) + 0.014, 0.06, 10), -0.04, 7.62, 0));
      // collar + cobra head
      pb.add('poles.lamp', lampMat, atPole(i, new THREE.CylinderGeometry(0.056, 0.05, 0.14, 10), -1.87, 8.43, 0, 0, 0, Math.PI / 2 - 0.05));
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
      pb.add('poles.junc', fuseMat, atPole(i, new RoundedBoxGeometry(0.14, 0.38, 0.28, 2, 0.02), jx, jy, 0));
      pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.BoxGeometry(0.012, 0.30, 0.034), jx - 0.072, jy, 0.085));
      pb.add('poles.dark', darkSteelMat, atPole(i, new THREE.CylinderGeometry(0.017, 0.017, 1.15, 8), -(poleR(3.8) + 0.032), 3.88, 0.06));
      // hanging coil on the +Z face of the pole
      const coilR = [0.16, 0.142, 0.125];
      for (let k = 0; k < 3; k++) {
        const tg = new THREE.TorusGeometry(coilR[k], 0.015, 6, 22);
        place(tg, 0.13 + k * 0.008, 5.05 - k * 0.02, poleR(5.0) + 0.068 + k * 0.012, 0, 0.22, 0.1 * k);
        pb.add('poles.coil', coilMat, atPole(i, tg));
      }
      pb.add('poles.dark', darkSteelMat, atPole(i, rod(new THREE.Vector3(0.05, 5.24, poleR(5.24) - 0.02), new THREE.Vector3(0.25, 0.15, 1), 0.13, 0.012, 6)));
    }

    // collider at the pole base
    addColliderAt(poleX[i], poleZ[i], 0.22, 0.22, 'utility pole');
  }
  pb.flush(group);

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
  }
  // =========================================================================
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
    const bmT = T.paintedMetal([0.89, 0.87, 0.80], 881);
    const bodyMat = new THREE.MeshStandardMaterial({
      map: tiled(bmT.map, 2, 2), normalMap: tiled(bmT.normalMap, 2, 2), roughnessMap: tiled(bmT.roughnessMap, 2, 2),
      color: 0xf7f2e6, roughness: 1.0, metalness: 0.22, envMapIntensity: 0.7,
    });
    const rmT = T.paintedMetal([0.70, 0.17, 0.14], 883);
    const redMat = new THREE.MeshStandardMaterial({ map: rmT.map, normalMap: rmT.normalMap, roughnessMap: rmT.roughnessMap, roughness: 1.0, metalness: 0.18, envMapIntensity: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x26292c, roughness: 0.5, metalness: 0.45, envMapIntensity: 0.6 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d4d6, roughness: 0.2, metalness: 1.0, envMapIntensity: 1.15 });
    const billMat = new THREE.MeshStandardMaterial({ color: 0x555c62, roughness: 0.38, metalness: 0.5, envMapIntensity: 0.7 });
    const cavityMat = new THREE.MeshStandardMaterial({ color: 0x070809, roughness: 0.92, metalness: 0.0 });
    const warmBtnMat = new THREE.MeshStandardMaterial({ color: 0xd9651f, emissive: 0xc24a12, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.1 });
    const coolBtnMat = new THREE.MeshStandardMaterial({ color: 0x2e7fd2, emissive: 0x1c5cb0, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.1 });
    const icMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.4, metalness: 0.35 });
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x36d46a, emissive: 0x2bd45f, emissiveIntensity: 1.4, roughness: 0.4 });
    const flapMat = new THREE.MeshPhysicalMaterial({
      color: 0x141a20, roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.52,
      envMapIntensity: 1.3, side: THREE.DoubleSide, depthWrite: false,
    });
    const displayMat = new THREE.MeshStandardMaterial({
      map: tex.display, emissiveMap: tex.display, emissive: 0xffffff, emissiveIntensity: 0.40,
      color: 0xffffff, roughness: 0.22, metalness: 0.0, envMapIntensity: 0.3,
    });
    const headerMat = new THREE.MeshStandardMaterial({
      map: tex.header, emissiveMap: tex.header, emissive: 0xffffff, emissiveIntensity: 0.08,
      color: 0xffffff, roughness: 0.42, metalness: 0.1, envMapIntensity: 0.5,
    });
    const lcdMat = new THREE.MeshStandardMaterial({
      map: tex.lcd, emissiveMap: tex.lcd, emissive: 0xffffff, emissiveIntensity: 1.1, color: 0xffffff, roughness: 0.25, metalness: 0.0,
    });
    const stickerMat = new THREE.MeshStandardMaterial({ map: tex.sticker, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.4 });

    // plinth + feet + rounded body (1.0 x 1.83 x 0.78, base at apron y=0)
    for (const [fx, fz] of [[-0.4, -0.28], [0.4, -0.28], [-0.4, 0.28], [0.4, 0.28]]) {
      vb.add('vending.dark', darkMat, place(new THREE.CylinderGeometry(0.032, 0.036, 0.06, 10), fx, 0.03, fz));
    }
    vb.add('vending.dark', darkMat, place(new RoundedBoxGeometry(0.93, 0.07, 0.70, 2, 0.02), 0, 0.04, 0));
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.0, 1.765, 0.78, 4, 0.04), bodyMat);
    body.position.set(0, 0.065 + 0.8825, 0);
    body.castShadow = true; body.receiveShadow = true; body.name = 'vending.body';
    vg.add(body);

    // red header band
    const header = new THREE.Mesh(new THREE.PlaneGeometry(0.90, 0.155), headerMat);
    header.position.set(0, 1.675, 0.3965);
    vg.add(header);
    // thin red trim strips framing the display sides
    vb.add('vending.red', redMat, place(new THREE.BoxGeometry(0.018, 0.80, 0.012), -0.46, 1.35, 0.392));
    vb.add('vending.red', redMat, place(new THREE.BoxGeometry(0.018, 0.80, 0.012), 0.46, 1.35, 0.392));

    // display bezel (outer 0.91 x 0.67, opening 0.84 x 0.60)
    vb.add('vending.dark', darkMat, place(new THREE.BoxGeometry(0.91, 0.035, 0.024), 0, 1.5925, 0.400));
    vb.add('vending.dark', darkMat, place(new THREE.BoxGeometry(0.91, 0.035, 0.024), 0, 0.9575, 0.400));
    vb.add('vending.dark', darkMat, place(new THREE.BoxGeometry(0.035, 0.60, 0.024), -0.4375, 1.275, 0.400));
    vb.add('vending.dark', darkMat, place(new THREE.BoxGeometry(0.035, 0.60, 0.024), 0.4375, 1.275, 0.400));
    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.60), displayMat);
    display.position.set(0, 1.275, 0.3985);
    display.name = 'vending.display';
    vg.add(display);

    // control strip housing + button row (aligned with the 6 drink columns)
    vb.add('vending.dark', darkMat, place(new RoundedBoxGeometry(0.905, 0.185, 0.018, 2, 0.01), 0, 0.862, 0.399));
    for (let ci = 0; ci < 6; ci++) {
      const bx = -0.35 + ci * 0.14;
      const warm = ci === 0 || ci === 1 || ci === 4 || ci === 5;
      vb.add(warm ? 'vending.btnWarm' : 'vending.btnCool', warm ? warmBtnMat : coolBtnMat, place(new RoundedBoxGeometry(0.072, 0.032, 0.02, 2, 0.008), bx, 0.905, 0.412, 0, 0, 0));
    }
    // coin slot unit
    vb.add('vending.chrome', chromeMat, place(new RoundedBoxGeometry(0.115, 0.062, 0.022, 2, 0.009), -0.345, 0.820, 0.414));
    vb.add('vending.dark', darkMat, place(new THREE.BoxGeometry(0.012, 0.04, 0.008), -0.335, 0.820, 0.426));
    vb.add('vending.chrome', chromeMat, place(new RoundedBoxGeometry(0.024, 0.014, 0.014, 2, 0.004), -0.376, 0.804, 0.426));
    // bill acceptor
    vb.add('vending.bill', billMat, place(new RoundedBoxGeometry(0.15, 0.065, 0.024, 2, 0.008), -0.195, 0.820, 0.414));
    vb.add('vending.dark', darkMat, place(new THREE.BoxGeometry(0.095, 0.009, 0.008), -0.195, 0.828, 0.4265));
    vb.add('vending.led', ledMat, place(new THREE.BoxGeometry(0.014, 0.012, 0.008), -0.132, 0.842, 0.4265));
    // LCD
    vb.add('vending.dark', darkMat, place(new THREE.BoxGeometry(0.118, 0.05, 0.014), -0.035, 0.822, 0.413));
    const lcd = new THREE.Mesh(new THREE.PlaneGeometry(0.106, 0.04), lcdMat);
    lcd.position.set(-0.035, 0.822, 0.423);
    vg.add(lcd);
    // coin return cup
    vb.add('vending.dark', darkMat, place(new RoundedBoxGeometry(0.082, 0.06, 0.018, 2, 0.007), 0.10, 0.820, 0.412));
    vb.add('vending.chrome', chromeMat, place(new RoundedBoxGeometry(0.064, 0.042, 0.008, 2, 0.004), 0.10, 0.822, 0.4235));
    // IC card reader
    vb.add('vending.ic', icMat, place(new RoundedBoxGeometry(0.105, 0.065, 0.02, 2, 0.008), 0.225, 0.820, 0.413));
    vb.add('vending.chrome', chromeMat, place(new THREE.BoxGeometry(0.05, 0.008, 0.006), 0.225, 0.836, 0.4235));
    // key lock
    vb.add('vending.chrome', chromeMat, place(new THREE.CylinderGeometry(0.016, 0.016, 0.014, 12), 0.372, 0.820, 0.413, Math.PI / 2, 0, 0));
    vb.add('vending.dark', darkMat, place(new THREE.BoxGeometry(0.005, 0.018, 0.005), 0.372, 0.820, 0.4205));

    // pickup bay: frame, dark cavity, hinged translucent flap
    vb.add('vending.dark', darkMat, place(new RoundedBoxGeometry(0.80, 0.34, 0.026, 2, 0.02), 0, 0.42, 0.398));
    vb.add('vending.cavity', cavityMat, place(new THREE.BoxGeometry(0.70, 0.25, 0.012), 0, 0.405, 0.409));
    vb.add('vending.cavity', cavityMat, place(new THREE.BoxGeometry(0.64, 0.02, 0.03), 0, 0.298, 0.414));
    const flap = new THREE.Mesh(new THREE.PlaneGeometry(0.70, 0.24), flapMat);
    flap.position.set(0, 0.405, 0.434);
    flap.rotation.x = 0.14;
    flap.name = 'vending.flap';
    vg.add(flap);
    vb.add('vending.chrome', chromeMat, place(new THREE.CylinderGeometry(0.01, 0.01, 0.05, 8), -0.33, 0.532, 0.418, 0, 0, Math.PI / 2));
    vb.add('vending.chrome', chromeMat, place(new THREE.CylinderGeometry(0.01, 0.01, 0.05, 8), 0.33, 0.532, 0.418, 0, 0, Math.PI / 2));

    // POINT CARD sticker
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.091), stickerMat);
    sticker.position.set(0.295, 0.672, 0.3965);
    vg.add(sticker);

    // side panels: red accent band + louvre vents
    for (const sgn of [-1, 1]) {
      vb.add('vending.red', redMat, place(new THREE.BoxGeometry(0.008, 0.11, 0.58), sgn * 0.502, 0.672, 0));
      for (let k = 0; k < 6; k++) {
        vb.add('vending.dark', darkMat, place(new THREE.BoxGeometry(0.012, 0.016, 0.34), sgn * 0.5025, 0.165 + k * 0.042, 0, 0, 0, sgn * 0.28));
      }
    }

    // soft cool spill light in front of the display
    // (declared here, repositioned after the group transform is applied)
  }
  vb.flush(vg);

  const vendingLight = new THREE.PointLight(0xcfe2ff, 0.95, 4.0, 2);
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

  // ---- concrete apron (4 segments following the road curve) -----------------
  {
    const ct = T.concrete();
    const apronMat = new THREE.MeshStandardMaterial({
      map: tiled(ct.map, 1.3, 1.25), normalMap: tiled(ct.normalMap, 1.3, 1.25), roughnessMap: tiled(ct.roughnessMap, 1.3, 1.25),
      roughness: 1.0, metalness: 0.0, color: 0xc4c1b6, envMapIntensity: 0.4,
    });
    const parts = [];
    const segLen = 1.95, zStart = 6.5;
    for (let k = 0; k < 4; k++) {
      const zc = zStart + segLen * (k + 0.5);
      const g = new THREE.BoxGeometry(2.06, 0.16, segLen - 0.008);
      place(g, roadX(zc) + 3.73, APRON_Y - 0.08, zc, 0, roadYaw(zc), 0);
      parts.push(g);
    }
    const apron = new THREE.Mesh(mergeAll(parts), apronMat);
    apron.name = 'apron'; apron.castShadow = false; apron.receiveShadow = true;
    group.add(apron);
  }

  // ---- weathered timber screen fence behind the machine ---------------------
  {
    const wT = T.woodSiding();
    const boardMat = new THREE.MeshStandardMaterial({
      map: tiled(wT.map, 1.45, 0.72), normalMap: tiled(wT.normalMap, 1.45, 0.72), roughnessMap: tiled(wT.roughnessMap, 1.45, 0.72),
      roughness: 1.0, metalness: 0.0, color: 0xd8cfc0, envMapIntensity: 0.3,
    });
    const ct = T.concrete();
    const fConcreteMat = new THREE.MeshStandardMaterial({
      map: tiled(ct.map, 0.6, 1.6), normalMap: tiled(ct.normalMap, 0.6, 1.6), roughnessMap: tiled(ct.roughnessMap, 0.6, 1.6),
      roughness: 1.0, metalness: 0.0, color: 0xaeab9f, envMapIntensity: 0.35,
    });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x57483a, roughness: 0.88, metalness: 0.0 });
    const fb = new Bag();
    const fenceLat = 4.50, fz = [7.0, 9.27, 11.54, 13.8];
    const fx = fz.map((z) => roadX(z) + fenceLat);
    for (let k = 0; k < fz.length; k++) {
      fb.add('fence.concrete', fConcreteMat, place(new THREE.BoxGeometry(0.13, 1.90, 0.13), fx[k], 0.87, fz[k], 0, roadYaw(fz[k]), 0));
      fb.add('fence.concrete', fConcreteMat, place(new THREE.BoxGeometry(0.17, 0.045, 0.17), fx[k], 1.835, fz[k], 0, roadYaw(fz[k]), 0));
    }
    for (let k = 0; k < fz.length - 1; k++) {
      const dx = fx[k + 1] - fx[k], dz = fz[k + 1] - fz[k], L = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const mx = (fx[k] + fx[k + 1]) / 2, mz = (fz[k] + fz[k + 1]) / 2;
      // bottom concrete curb
      fb.add('fence.concrete', fConcreteMat, place(new THREE.BoxGeometry(0.15, 0.30, L - 0.06), mx, 0.14, mz, 0, yaw, 0));
      // vertical cedar boards (slightly recessed toward the road side of the posts)
      fb.add('fence.boards', boardMat, place(new THREE.BoxGeometry(0.045, 1.36, L - 0.14), mx - Math.cos(yaw) * 0.01, 1.08, mz + Math.sin(yaw) * 0.01, 0, yaw, 0));
      // top cap rail
      fb.add('fence.rail', railMat, place(new THREE.BoxGeometry(0.11, 0.05, L + 0.02), mx, 1.785, mz, 0, yaw, 0));
      // mid horizontal batten on the road-facing side
      fb.add('fence.rail', railMat, place(new THREE.BoxGeometry(0.035, 0.06, L - 0.14), mx - Math.cos(yaw) * 0.04, 0.62, mz + Math.sin(yaw) * 0.04, 0, yaw, 0));
    }
    fb.flush(group);
  }

  // ---- recycle bin (can bin) beside the machine ------------------------------
  {
    const bz = 11.7, bx = roadX(bz) + 3.95;
    const bg = new THREE.Group();
    bg.name = 'recycleBin';
    bg.position.set(bx, APRON_Y, bz);
    bg.rotation.y = -Math.PI / 2 + roadYaw(bz);
    group.add(bg);
    const bt = T.paintedMetal([0.72, 0.77, 0.79], 951);
    const binMat = new THREE.MeshStandardMaterial({
      map: tiled(bt.map, 2, 1), normalMap: tiled(bt.normalMap, 2, 1), roughnessMap: tiled(bt.roughnessMap, 2, 1),
      roughness: 1.0, metalness: 0.3, envMapIntensity: 0.6,
    });
    const holeMat = new THREE.MeshStandardMaterial({ color: 0x060708, roughness: 0.9, metalness: 0.0 });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xb9bec1, roughness: 0.3, metalness: 0.85, envMapIntensity: 0.9 });
    const bb = new Bag();
    bb.add('bin.body', binMat, place(new THREE.CylinderGeometry(0.21, 0.215, 0.045, 18), 0, 0.0225, 0));
    bb.add('bin.body', binMat, place(new THREE.CylinderGeometry(0.20, 0.196, 0.68, 18), 0, 0.38, 0));
    bb.add('bin.body', binMat, place(new THREE.CylinderGeometry(0.125, 0.20, 0.085, 18), 0, 0.7625, 0));
    bb.add('bin.body', binMat, place(new THREE.CylinderGeometry(0.128, 0.128, 0.012, 18), 0, 0.806, 0));
    bb.add('bin.ring', ringMat, place(new THREE.TorusGeometry(0.132, 0.011, 6, 22), 0, 0.812, 0, Math.PI / 2, 0, 0));
    bb.add('bin.hole', holeMat, place(new THREE.CircleGeometry(0.115, 20), 0, 0.8135, 0, -Math.PI / 2, 0, 0));
    bb.flush(bg);
    const labelMat = new THREE.MeshStandardMaterial({ map: tex.binLabel, roughness: 0.6, metalness: 0.05, envMapIntensity: 0.4 });
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.19), labelMat);
    label.position.set(0, 0.44, 0.2045);
    bg.add(label);
    for (const m of bg.children) { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }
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
    const gt = T.paintedMetal([0.86, 0.86, 0.82], 811);
    const railMat = new THREE.MeshStandardMaterial({
      map: tiled(gt.map, 1, 2), normalMap: tiled(gt.normalMap, 1, 2), roughnessMap: tiled(gt.roughnessMap, 1, 2),
      roughness: 1.0, metalness: 0.32, envMapIntensity: 0.6,
    });
    const gb = new Bag();
    const Y_TOP = 0.68, Y_MID = 0.38, POST_BASE = -0.08, POST_TOP = 0.74;
    const pAt = (z, y) => new THREE.Vector3(roadX(z) + railLat, y, z);
    for (const rawRun of runs) {
      // posts that would collide with a utility pole are dropped; the rail is broken around each pole
      const run = rawRun.filter((z) => poleZ.every((pz) => Math.abs(pz - z) > 0.55));
      for (const z of run) {
        const x = roadX(z) + railLat;
        gb.add('guardrail', railMat, place(new THREE.CylinderGeometry(0.034, 0.036, POST_TOP - POST_BASE, 8), x, (POST_TOP + POST_BASE) / 2, z));
        gb.add('guardrail', railMat, place(new THREE.SphereGeometry(0.046, 8, 6), x, POST_TOP, z));
        gb.add('guardrail', railMat, place(new THREE.CylinderGeometry(0.052, 0.056, 0.045, 8), x, 0.005, z));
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
          gb.add('guardrail', railMat, cylBetween(a, b, rr, rr, 8));
          const dir = new THREE.Vector3().subVectors(b, a).normalize();
          for (const [p0, sgn] of [[a, 1], [b, -1]]) {
            const c0 = new THREE.Vector3().copy(p0).addScaledVector(dir, sgn * 0.11);
            const c1 = new THREE.Vector3().copy(p0).addScaledVector(dir, sgn * 0.18);
            gb.add('guardrail', railMat, cylBetween(c0, c1, rr + 0.011, rr + 0.011, 8));
          }
        }
      }
      // rounded end caps on open rail ends (run ends + breaks around poles)
      for (const z of capZ) {
        const x = roadX(z) + railLat;
        gb.add('guardrail', railMat, place(new THREE.SphereGeometry(0.036, 8, 6), x, Y_TOP, z));
        gb.add('guardrail', railMat, place(new THREE.SphereGeometry(0.030, 8, 6), x, Y_MID, z));
      }
    }
    gb.flush(group);
  }

  // =========================================================================
  // 4) SMALL ROADSIDE DETAILS
  // =========================================================================
  const postTex = T.paintedMetal([0.58, 0.60, 0.60], 863);
  const signPostMat = new THREE.MeshStandardMaterial({
    map: tiled(postTex.map, 1, 3), normalMap: tiled(postTex.normalMap, 1, 3), roughnessMap: tiled(postTex.roughnessMap, 1, 3),
    roughness: 1.0, metalness: 0.55, envMapIntensity: 0.65,
  });
  const signBackMat = new THREE.MeshStandardMaterial({ color: 0x9a9d9b, roughness: 0.5, metalness: 0.55, envMapIntensity: 0.55 });

  // ---- curve mirror (convex) on an orange pole, facing +Z / slightly toward the road
  {
    const mz = -13.5, mx = roadX(mz) + 2.95;
    const mg = new THREE.Group();
    mg.name = 'curveMirror';
    group.add(mg);
    const ot = T.paintedMetal([0.88, 0.40, 0.10], 933);
    const orangeMat = new THREE.MeshStandardMaterial({
      map: tiled(ot.map, 1, 2.5), normalMap: tiled(ot.normalMap, 1, 2.5), roughnessMap: tiled(ot.roughnessMap, 1, 2.5),
      roughness: 1.0, metalness: 0.2, envMapIntensity: 0.6,
    });
    const orangeHeadMat = new THREE.MeshStandardMaterial({ color: 0xe0661a, roughness: 0.46, metalness: 0.1, envMapIntensity: 0.6, side: THREE.DoubleSide });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: 0.45, metalness: 0.25, envMapIntensity: 0.6 });
    const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xe2e8eb, roughness: 0.06, metalness: 1.0, envMapIntensity: 1.9 });

    const headPos = new THREE.Vector3(mx - 0.055, 2.72, mz + 0.085);
    const mb = new Bag();
    // pole + bands + arm + pole clamps
    mb.add('mirror.orange', orangeMat, place(new THREE.CylinderGeometry(0.036, 0.040, 3.12, 12), mx, 1.47, mz));
    mb.add('mirror.orange', orangeMat, cylBetween(new THREE.Vector3(mx, 2.66, mz), headPos.clone().add(new THREE.Vector3(0, 0, -0.06)), 0.028, 0.024, 8));
    mb.add('mirror.band', bandMat, place(new THREE.CylinderGeometry(0.0415, 0.0415, 0.12, 12, 1, true), mx, 1.42, mz));
    mb.add('mirror.band', bandMat, place(new THREE.CylinderGeometry(0.0415, 0.0415, 0.12, 12, 1, true), mx, 1.68, mz));
    mb.add('mirror.band', bandMat, place(new THREE.SphereGeometry(0.045, 10, 8), mx, 3.03, mz));
    mb.add('mirror.clamp', darkSteelMat, place(new THREE.CylinderGeometry(0.047, 0.047, 0.045, 10, 1, true), mx, 2.62, mz));
    mb.add('mirror.clamp', darkSteelMat, place(new THREE.CylinderGeometry(0.047, 0.047, 0.045, 10, 1, true), mx, 2.79, mz));
    mb.flush(mg);

    // mirror head (local +Z = viewing direction)
    const head = new THREE.Group();
    head.name = 'curveMirror.head';
    head.position.copy(headPos);
    head.rotation.order = 'YXZ';
    head.rotation.y = Math.atan2(-0.30, 0.95);
    head.rotation.x = 0.07;
    mg.add(head);
    const glass = new THREE.Mesh(convexDisc(0.30, 0.05, 6, 48), mirrorMat);
    glass.name = 'curveMirror.glass';
    glass.position.z = 0.004;
    head.add(glass);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.307, 0.026, 10, 48), orangeHeadMat);
    rim.position.z = 0.014;
    head.add(rim);
    const backCap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), orangeHeadMat);
    backCap.rotation.x = -Math.PI / 2;
    backCap.position.z = -0.024;
    head.add(backCap);
    const hub = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.12, 0.09, 2, 0.025), orangeHeadMat);
    hub.position.z = -0.24;
    head.add(hub);
    for (const m of [glass, rim, backCap, hub]) { m.castShadow = true; m.receiveShadow = true; }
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
    sb.add('sign.post', signPostMat, place(new THREE.CylinderGeometry(0.031, 0.034, 2.95, 10), 0, 1.355, 0));
    sb.add('sign.post', signPostMat, place(new THREE.SphereGeometry(0.034, 8, 6), 0, 2.83, 0));
    const sy = 2.44;
    const faceMat = new THREE.MeshStandardMaterial({ map: tex.sign30, roughness: 0.5, metalness: 0.15, envMapIntensity: 0.6 });
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.30, 40), faceMat);
    face.position.set(0, sy, 0.050); face.name = 'speedSign30.face';
    sg.add(face);
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.30, 40), signBackMat);
    back.rotation.y = Math.PI; back.position.set(0, sy, 0.044);
    sg.add(back);
    sb.add('sign.back', signBackMat, place(new THREE.TorusGeometry(0.302, 0.012, 6, 40), 0, sy, 0.046));
    sb.add('sign.back', signBackMat, place(new THREE.BoxGeometry(0.10, 0.03, 0.03), 0, sy + 0.14, 0.036));
    sb.add('sign.back', signBackMat, place(new THREE.BoxGeometry(0.10, 0.03, 0.03), 0, sy - 0.14, 0.036));
    // supplementary plate
    const py = 1.95;
    const subMat = new THREE.MeshStandardMaterial({ map: tex.subPlate, roughness: 0.5, metalness: 0.12, envMapIntensity: 0.55 });
    const sub = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.16), subMat);
    sub.position.set(0, py, 0.050); sub.name = 'speedSign30.sub';
    sg.add(sub);
    const subBack = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.16), signBackMat);
    subBack.rotation.y = Math.PI; subBack.position.set(0, py, 0.044);
    sg.add(subBack);
    sb.add('sign.back', signBackMat, place(new THREE.BoxGeometry(0.08, 0.03, 0.028), 0, py, 0.036));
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
    sb.add('school.post', signPostMat, place(new THREE.CylinderGeometry(0.031, 0.034, 2.95, 10), 0, 1.355, 0));
    sb.add('school.post', signPostMat, place(new THREE.SphereGeometry(0.034, 8, 6), 0, 2.83, 0));
    // diamond backer plate (gray, rotated 45 deg), slightly smaller than the printed face
    sb.add('school.back', signBackMat, place(new RoundedBoxGeometry(0.455, 0.455, 0.010, 2, 0.004), 0, 2.42, 0.040, 0, 0, Math.PI / 4));
    sb.add('school.back', signBackMat, place(new THREE.BoxGeometry(0.075, 0.03, 0.026), 0, 2.56, 0.028));
    sb.add('school.back', signBackMat, place(new THREE.BoxGeometry(0.075, 0.03, 0.026), 0, 2.28, 0.028));
    sb.flush(sg);
    const schoolMat = new THREE.MeshStandardMaterial({ map: tex.school, roughness: 0.5, metalness: 0.08, envMapIntensity: 0.5, alphaTest: 0.4 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.70, 0.70), schoolMat);
    face.position.set(0, 2.42, 0.0505); face.name = 'schoolRouteSign.face';
    sg.add(face);
    addColliderAt(sx, sz, 0.08, 0.08, 'school route sign');
  }

  // ---- traffic cones --------------------------------------------------------
  {
    const cleanT = T.paintedMetal([0.90, 0.34, 0.10], 941);
    const cleanMat = new THREE.MeshStandardMaterial({ map: cleanT.map, normalMap: cleanT.normalMap, roughnessMap: cleanT.roughnessMap, roughness: 1.0, metalness: 0.05, envMapIntensity: 0.55 });
    const fadedT = T.paintedMetal([0.72, 0.46, 0.30], 942);
    const fadedMat = new THREE.MeshStandardMaterial({ map: fadedT.map, normalMap: fadedT.normalMap, roughnessMap: fadedT.roughnessMap, roughness: 1.0, metalness: 0.0, color: 0xd9cfc4, envMapIntensity: 0.4 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xe4e2da, roughness: 0.42, metalness: 0.1, envMapIntensity: 0.6 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9, metalness: 0.0 });
    const coneOrange = mergeAll([
      place(new THREE.CylinderGeometry(0.102, 0.152, 0.265, 20), 0, 0.1675, 0),
      place(new THREE.CylinderGeometry(0.034, 0.080, 0.245, 20), 0, 0.5425, 0),
      place(new THREE.CircleGeometry(0.034, 16), 0, 0.6655, 0, -Math.PI / 2, 0, 0),
    ]);
    const coneBand = mergeAll([place(new THREE.CylinderGeometry(0.080, 0.102, 0.12, 20), 0, 0.36, 0)]);
    const coneBase = mergeAll([place(new RoundedBoxGeometry(0.36, 0.035, 0.36, 2, 0.012), 0, 0.0175, 0)]);
    const cones = [
      { z: 7.35, lat: 3.10, y: APRON_Y, yaw: 0.5, tilt: 0.0, mat: cleanMat, label: 'traffic cone' },
      { z: 4.75, lat: 2.99, y: -0.075, yaw: -0.8, tilt: 0.045, mat: fadedMat, label: 'traffic cone' },
    ];
    for (const c of cones) {
      const cg = new THREE.Group();
      cg.name = 'trafficCone';
      const x = roadX(c.z) + c.lat;
      cg.position.set(x, c.y, c.z);
      cg.rotation.set(0, c.yaw, c.tilt);
      group.add(cg);
      for (const [geo, mat] of [[coneOrange, c.mat], [coneBand, bandMat], [coneBase, rubberMat]]) {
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
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * (segs + 1) + s, b = a + 1, c = a + segs + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}