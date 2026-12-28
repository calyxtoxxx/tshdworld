// Procedural Japanese "mamachari" city bicycle. Local space: origin on the ground under the
// bottom-bracket midpoint, FRONT wheel toward -Z, rear wheel toward +Z, up +Y, rider's right +X.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V3(0, 1, 0);
const TAU = Math.PI * 2;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// Shared key dimensions (metres) so riders can solve their IK against the exact bike.
export const BIKE = {
  wheelR: 0.345, tireTube: 0.026, rimR: 0.301, wheelbase: 1.08,
  frontHub: V3(0, 0.345, -0.54), rearHub: V3(0, 0.345, 0.54),
  bb: V3(0, 0.29, 0.08), crankLen: 0.17, pedalX: 0.105,
  headBottom: V3(0, 0.67, -0.38), headTop: V3(0, 0.846, -0.309),
  steerPivot: V3(0, 0.846, -0.309),
  saddle: V3(0, 0.925, 0.33),
  gripL: V3(-0.29, 1.012, -0.174), gripR: V3(0.29, 1.012, -0.174),
  barCenter: V3(0, 1.030, -0.399),
  basket: { cx: 0, top: 0.93, bottom: 0.69, halfW: 0.17, zFront: -0.77, zBack: -0.51 },
  // Pedal axle position for crank angle a (rotation.x = a) and side (+1 right, -1 left).
  pedalPos(a, side, out = V3(0, 0, 0)) {
    const s = side >= 0 ? 1 : -1;
    return out.set(s * BIKE.pedalX, BIKE.bb.y - s * BIKE.crankLen * Math.cos(a), BIKE.bb.z - s * BIKE.crankLen * Math.sin(a));
  },
};

// ---------------------------------------------------------------------------
// Geometry helpers (all return geometries ready for merging: non-indexed,
// position + normal + uv, transformed into bike-local space unless noted).
// ---------------------------------------------------------------------------
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
function segGeo(a, b, r, radial = 8, r2 = r) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r2, r, len, radial, 1, false);
  _q.setFromUnitVectors(UP, d.multiplyScalar(1 / Math.max(len, 1e-6)));
  g.applyQuaternion(_q);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
function tubePts(points, r, radial = 8, segs = 24, closed = false, tension = 0.5) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : V3(p[0], p[1], p[2]))), closed, 'catmullrom', tension);
  return new THREE.TubeGeometry(curve, segs, r, radial, closed);
}
function latheX(profile, segs = 24) {
  // profile: [[radius, x], ...] revolved around the X axis.
  const pts = profile.map((p) => new THREE.Vector2(p[0], p[1]));
  const g = new THREE.LatheGeometry(pts, segs);
  g.rotateZ(-Math.PI / 2);
  return g;
}
function xform(g, { pos, rot, scale, quat } = {}) {
  if (scale) g.scale(scale[0], scale[1], scale[2]);
  if (rot) { g.rotateX(rot[0] || 0); g.rotateY(rot[1] || 0); g.rotateZ(rot[2] || 0); }
  if (quat) g.applyQuaternion(quat);
  if (pos) g.translate(pos[0], pos[1], pos[2]);
  return g;
}
// Orient an object/geometry so local +Z -> normal, local +Y -> up.
function basisQuat(up, normal) {
  const z = normal.clone().normalize();
  const y = up.clone().addScaledVector(z, -up.dot(z)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
// Collects geometries per material and merges each material into one mesh.
class Parts {
  constructor() { this.buckets = new Map(); }
  add(mat, geo) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    let a = this.buckets.get(mat);
    if (!a) { a = []; this.buckets.set(mat, a); }
    a.push(g);
    return g;
  }
  flush(parent, { cast = true, recv = true, name = '' } = {}) {
    for (const [mat, arr] of this.buckets) {
      const merged = arr.length === 1 ? arr[0] : mergeGeometries(arr, false);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = cast; mesh.receiveShadow = recv;
      if (name) mesh.name = name + ':' + (mat.name || 'part');
      parent.add(mesh);
    }
    this.buckets.clear();
  }
}
// Rounded rectangle shape centred at origin (w x h) for ShapeGeometry / Extrude.
function roundedRectShape(w, h, r, cx = 0, cy = 0) {
  const s = new THREE.Shape(), x = cx - w / 2, y = cy - h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function roundedBox(w, h, d, r = 0.004, bevel = 0.0015, seg = 2) {
  const g = new THREE.ExtrudeGeometry(roundedRectShape(w, h, r), {
    depth: Math.max(d - bevel * 2, 0.0005), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: seg, curveSegments: 3,
  });
  g.translate(0, 0, -(d - bevel * 2) / 2);
  return g;
}
const _hexCache = new Map();
function hexGeo(flatR, h) {
  const key = flatR.toFixed(4) + ':' + h.toFixed(4);
  let g = _hexCache.get(key);
  if (!g) { g = new THREE.CylinderGeometry(flatR, flatR, h, 6, 1); _hexCache.set(key, g); }
  return g.clone();
}
// Small hex bolt along an axis (x axis default): head + washer.
function boltX(parts, mat, pos, dir = 1, r = 0.006, h = 0.006) {
  const g = hexGeo(r, h); g.rotateZ(Math.PI / 2);
  g.translate(pos[0] + dir * h * 0.5, pos[1], pos[2]);
  parts.add(mat, g);
}

// ---------------------------------------------------------------------------
// Cached procedural textures (generated once, shared by hero + standard bikes)
// ---------------------------------------------------------------------------
let _TEX = null;
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y, period) {
  // tileable value noise; period in cells
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = (a, b) => hash2(((a % period) + period) % period, ((b % period) + period) % period);
  return lerp(lerp(w(xi, yi), w(xi + 1, yi), u), lerp(w(xi, yi + 1), w(xi + 1, yi + 1), u), v);
}
function fbm2(x, y, period, oct = 3) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, period * f); n += a; a *= 0.5; f *= 2; }
  return s / n;
}
function dataTexture(w, h, fn, { srgb = false, repeat = false, aniso = 4 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, px = fn(x, y, (x + 0.5) / w, (y + 0.5) / h);
    d[o] = px[0]; d[o + 1] = px[1]; d[o + 2] = px[2]; d[o + 3] = px.length > 3 ? px[3] : 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return { tex: t, canvas: c, ctx };
}
function normalFromHeight(w, h, hf, strength, { repeat = true } = {}) {
  // hf(x,y) returns height for integer pixel; periodic in x,y.
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = hf(x, y);
  const at = (x, y) => H[((y % h + h) % h) * w + ((x % w + w) % w)];
  const { tex } = dataTexture(w, h, (x, y) => {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), nx = -dx / l, ny = dy / l, nz = 1 / l;
    return [Math.round((nx * 0.5 + 0.5) * 255), Math.round((ny * 0.5 + 0.5) * 255), Math.round((nz * 0.5 + 0.5) * 255)];
  }, { repeat });
  return tex;
}
function getTextures() {
  if (_TEX) return _TEX;
  const tx = {};
  // --- paint roughness variation (subtle orange-peel / polish streaks) ---
  tx.paintRough = dataTexture(128, 128, (x, y) => {
    const n = fbm2(x / 32, y / 32, 4, 3) * 0.6 + fbm2(x / 8, y / 22, 16, 2) * 0.4;
    const v = Math.round(150 + n * 105);
    return [v, v, v];
  }, { repeat: true }).tex;
  // --- weathered metal roughness (smudges / water spots) ---
  tx.metalRough = dataTexture(128, 128, (x, y) => {
    const n = fbm2(x / 26, y / 26, 5, 4), sp = fbm2(x / 5, y / 5, 26, 2);
    const v = Math.round(120 + n * 95 + (sp > 0.72 ? 30 : 0));
    return [Math.min(255, v), Math.min(255, v), Math.min(255, v)];
  }, { repeat: true }).tex;
  // --- tyre: tread + sidewall normal / roughness / color with lettering ---
  {
    const W = 512, H = 128;
    const heightAt = (u, v) => {
      const dt = Math.min(v, 1 - v);
      if (dt < 0.150) {
        const ph = u * 46 + dt * 26; const f = ph - Math.floor(ph);
        const lug = smooth(0.05, 0.22, f) * (1 - smooth(0.60, 0.80, f));
        const cg = 1 - 0.55 * (1 - smooth(0.0, 0.022, dt));
        return lug * cg;
      }
      if (dt < 0.195) return 0.30 + 0.14 * Math.sin(u * TAU * 128);
      return 0.10 * Math.sin(u * TAU * 96) * smooth(0.195, 0.23, dt) * (1 - smooth(0.34, 0.42, dt));
    };
    tx.tireNormal = normalFromHeight(W, H, (x, y) => heightAt((x + 0.5) / W, 1 - (y + 0.5) / H), 3.2);
    tx.tireRough = dataTexture(W, H, (x, y, u, vv) => {
      const v = 1 - vv, dt = Math.min(v, 1 - v);
      const side = smooth(0.16, 0.21, dt);
      const n = vnoise(u * 64, v * 12, 64) * 0.5 + vnoise(u * 128, v * 24, 128) * 0.5;
      const r = 0.90 - 0.16 * side + (n - 0.5) * 0.10;
      const g = Math.round(clamp01(r) * 255); return [g, g, g];
    }, { repeat: true }).tex;
    // color map: dark rubber + subtle tread shading + sidewall lettering
    const { tex, ctx } = dataTexture(W, H, (x, y, u, vv) => {
      const v = 1 - vv, dt = Math.min(v, 1 - v), h = heightAt(u, v);
      const n = fbm2(x / 9, y / 9, 57, 2);
      let base = 22 + h * 15 + (n - 0.5) * 9;
      if (dt > 0.21 && dt < 0.32) base += 9; // dusty sidewall
      const g = Math.round(clamp01(base / 255) * 255);
      return [g, g, Math.min(255, g + 2)];
    }, { srgb: true, repeat: true });
    const drawText = (txt, cx, cy, size, col) => {
      ctx.save(); ctx.translate(cx, cy); ctx.scale(1, 1.35);
      ctx.font = '700 ' + size + 'px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = col; ctx.fillText(txt, 0, 0); ctx.restore();
    };
    for (const yc of [H * 0.265, H * 0.735]) {
      for (const xc of [W * 0.14, W * 0.64]) {
        drawText('CITY  26 × 1 3/8', xc, yc, 11, 'rgba(196,188,170,0.72)');
        drawText('SAKURA', xc + W * 0.20, yc, 9, 'rgba(180,174,160,0.55)');
      }
    }
    tex.needsUpdate = true;
    tx.tireColor = tex;
  }
  // --- vinyl / leather grain (saddle, grips) ---
  {
    const W = 128, H = 128;
    tx.vinylNormal = normalFromHeight(W, H, (x, y) => {
      const u = x / W, v = y / H;
      return fbm2(x / 5, y / 5, 26, 3) * 0.7 + 0.3 * Math.abs(Math.sin((x * 0.9 + y * 1.3) * 0.5 + fbm2(x / 11, y / 11, 12, 2) * 6));
    }, 2.4);
    tx.vinylRough = dataTexture(W, H, (x, y) => {
      const n = fbm2(x / 14, y / 14, 9, 3); const v = Math.round(120 + n * 95); return [v, v, v];
    }, { repeat: true }).tex;
    tx.vinylColor = dataTexture(W, H, (x, y) => {
      const n = fbm2(x / 6, y / 6, 21, 3); const v = Math.round(178 + n * 52); return [v, v, Math.max(0, v - 6)];
    }, { srgb: true, repeat: true }).tex;
  }
  // --- head badge (oval, cream + gold + teal lettering, transparent outside) ---
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    g.save(); g.translate(128, 128); g.scale(0.86, 1.0);
    const grd = g.createLinearGradient(-128, -128, 128, 128);
    grd.addColorStop(0, '#d8c58e'); grd.addColorStop(0.35, '#f1e6c2'); grd.addColorStop(0.65, '#cbb075'); grd.addColorStop(1, '#8f7a47');
    g.beginPath(); g.arc(0, 0, 120, 0, TAU); g.fillStyle = grd; g.fill();
    g.lineWidth = 10; g.strokeStyle = '#6d5a2e'; g.stroke();
    g.beginPath(); g.arc(0, 0, 100, 0, TAU); g.lineWidth = 3; g.strokeStyle = '#2c4a45'; g.stroke();
    // small sakura emblem
    g.fillStyle = '#b0453d';
    for (let i = 0; i < 5; i++) { g.save(); g.rotate((i / 5) * TAU); g.beginPath(); g.ellipse(0, -48, 12, 22, 0, 0, TAU); g.fill(); g.restore(); }
    g.beginPath(); g.arc(0, 0, 8, 0, TAU); g.fillStyle = '#f1e6c2'; g.fill();
    g.fillStyle = '#22403b'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 30px Georgia, serif'; g.fillText('SAKURA', 0, 44);
    g.font = '600 17px Georgia, serif'; g.fillText('CYCLE WORKS', 0, 70);
    g.restore();
    tx.badge = new THREE.CanvasTexture(c); tx.badge.colorSpace = THREE.SRGBColorSpace; tx.badge.anisotropy = 8;
  }
  // --- faded bicycle registration plate ---
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d');
    g.fillStyle = '#d9d2b8'; g.fillRect(0, 0, 256, 160);
    for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(110,96,70,' + (Math.random() * 0.06) + ')'; g.fillRect(Math.random() * 256, Math.random() * 160, 2 + Math.random() * 6, 1 + Math.random() * 3); }
    g.strokeStyle = '#4b5f58'; g.lineWidth = 5; g.strokeRect(9, 9, 238, 142);
    g.fillStyle = '#33453f'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 34px "Yu Gothic", "MS Gothic", sans-serif'; g.fillText('自転車登録', 128, 42);
    g.font = '700 44px monospace'; g.fillText('No. 0428-615', 128, 92);
    g.font = '600 20px sans-serif'; g.fillText('SAKURA CITY', 128, 131);
    tx.plate = new THREE.CanvasTexture(c); tx.plate.colorSpace = THREE.SRGBColorSpace; tx.plate.anisotropy = 8;
  }
  // --- fender decal (small gold/cream oval sticker) ---
  {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
    g.clearRect(0, 0, 128, 64);
    g.fillStyle = 'rgba(226,214,180,0.9)'; g.beginPath(); g.ellipse(64, 32, 58, 26, 0, 0, TAU); g.fill();
    g.lineWidth = 4; g.strokeStyle = '#6b5a30'; g.stroke();
    g.fillStyle = '#3d3a2c'; g.font = '700 24px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SAKURA', 64, 33);
    tx.sticker = new THREE.CanvasTexture(c); tx.sticker.colorSpace = THREE.SRGBColorSpace; tx.sticker.anisotropy = 8;
  }
  _TEX = tx;
  return tx;
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------
function makeMaterials(frameColor) {
  const tx = getTextures();
  const std = (name, o) => { const m = new THREE.MeshStandardMaterial(o); m.name = name; return m; };
  const mats = {
    paint: new THREE.MeshPhysicalMaterial({
      name: 'paint', color: frameColor, metalness: 0.28, roughness: 0.40, roughnessMap: tx.paintRough,
      clearcoat: 0.85, clearcoatRoughness: 0.16, clearcoatRoughnessMap: tx.paintRough, envMapIntensity: 0.85,
    }),
    paintDark: new THREE.MeshPhysicalMaterial({
      name: 'paintDark', color: new THREE.Color(frameColor).multiplyScalar(0.72), metalness: 0.25, roughness: 0.5, clearcoat: 0.4, envMapIntensity: 0.7,
    }),
    chrome: std('chrome', { color: 0xa7adb4, roughness: 0.26, metalness: 1.0, roughnessMap: tx.metalRough, envMapIntensity: 0.86 }),
    chromeSoft: std('chromeSoft', { color: 0x9299a0, roughness: 0.38, metalness: 0.95, roughnessMap: tx.metalRough, envMapIntensity: 0.78 }),
    alloy: std('alloy', { color: 0xa4aab0, roughness: 0.28, metalness: 1.0, roughnessMap: tx.metalRough, envMapIntensity: 0.86 }),
    steel: std('steel', { color: 0x6a6f74, roughness: 0.38, metalness: 0.9, envMapIntensity: 0.8 }),
    steelDark: std('steelDark', { color: 0x3a3d40, roughness: 0.46, metalness: 0.85, envMapIntensity: 0.7 }),
    chain: std('chain', { color: 0x55585b, roughness: 0.36, metalness: 0.9, roughnessMap: tx.metalRough, envMapIntensity: 0.8 }),
    spoke: std('spoke', { color: 0xaeb3b8, roughness: 0.26, metalness: 1.0, envMapIntensity: 0.85 }),
    rubber: std('rubber', {
      color: 0xffffff, map: tx.tireColor, normalMap: tx.tireNormal, normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: tx.tireRough, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.45,
    }),
    rubberDark: std('rubberDark', { color: 0x151617, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.35 }),
    grip: std('grip', {
      color: 0x1b1917, roughnessMap: tx.vinylRough, roughness: 0.82, normalMap: tx.vinylNormal, normalScale: new THREE.Vector2(0.5, 0.5),
      metalness: 0.0, envMapIntensity: 0.35,
    }),
    saddle: std('saddle', {
      color: 0x9a8878, map: tx.vinylColor, normalMap: tx.vinylNormal, normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: tx.vinylRough, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.55,
    }),
    saddlePipe: std('saddlePipe', { color: 0x231a15, roughness: 0.6, metalness: 0.05, envMapIntensity: 0.45 }),
    saddleBase: std('saddleBase', { color: 0x24211f, roughness: 0.6, metalness: 0.35, envMapIntensity: 0.5 }),
    cable: std('cable', { color: 0x161718, roughness: 0.55, metalness: 0.1, envMapIntensity: 0.45 }),
    pad: std('pad', { color: 0x1a1816, roughness: 0.85, metalness: 0.0 }),
    reflector: std('reflector', { color: 0xb0140f, roughness: 0.22, metalness: 0.15, emissive: 0x5a0806, emissiveIntensity: 0.55, envMapIntensity: 1.0 }),
    reflectorAmber: std('reflectorAmber', { color: 0xe8952a, roughness: 0.2, metalness: 0.1, emissive: 0x5a3208, emissiveIntensity: 0.45, envMapIntensity: 1.0 }),
    lens: new THREE.MeshPhysicalMaterial({
      name: 'lens', color: 0xf3ecd6, roughness: 0.08, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.04,
      emissive: 0x3a321c, emissiveIntensity: 0.35, envMapIntensity: 1.4, transparent: true, opacity: 0.92,
    }),
    rust: std('rust', { color: 0x6e3b1e, roughness: 0.92, metalness: 0.2, envMapIntensity: 0.4 }),
    badge: Object.assign(new THREE.MeshPhysicalMaterial({
      map: tx.badge, transparent: true, alphaTest: 0.45, roughness: 0.3, metalness: 0.55, envMapIntensity: 1.0,
      clearcoat: 0.6, clearcoatRoughness: 0.15, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }), { name: 'badge' }),
    plate: std('plate', { map: tx.plate, roughness: 0.72, metalness: 0.05, envMapIntensity: 0.5, side: THREE.DoubleSide }),
    sticker: std('sticker', { map: tx.sticker, transparent: true, alphaTest: 0.4, roughness: 0.4, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  return mats;
}

// ---------------------------------------------------------------------------
// Wheels
// ---------------------------------------------------------------------------
const RIM_PROFILE = [
  [0.2785, -0.0035], [0.2805, -0.0075], [0.288, -0.0102], [0.3005, -0.0112], [0.3036, -0.0106],
  [0.3036, -0.0091], [0.299, -0.0088], [0.2962, -0.0015], [0.2962, 0.0015], [0.299, 0.0088],
  [0.3036, 0.0091], [0.3036, 0.0106], [0.3005, 0.0112], [0.288, 0.0102], [0.2805, 0.0075], [0.2785, 0.0035], [0.2785, -0.0035],
];
function buildWheel(mats, isFront, detail) {
  const hero = detail === 'hero';
  const pivot = new THREE.Group();
  pivot.name = isFront ? 'wheelFront' : 'wheelRear';
  const P = new Parts();
  const R = BIKE.wheelR, tr = BIKE.tireTube;

  // --- tyre (torus with canvas tread normal/roughness + sidewall lettering) ---
  const tireG = new THREE.TorusGeometry(R - tr, tr, hero ? 18 : 12, hero ? 96 : 56);
  tireG.rotateY(Math.PI / 2);
  P.add(mats.rubber, tireG);

  // --- alloy box-section rim ---
  const rim = latheX(RIM_PROFILE, hero ? 64 : 28);
  P.add(mats.alloy, rim);
  // thin machined brake-track bands on both sides + spoke bed ring
  if (hero) {
    const band = new THREE.CylinderGeometry(0.3028, 0.3028, 0.0018, 56, 1, true); band.rotateZ(Math.PI / 2);
    for (const s of [-1, 1]) { const b = band.clone(); b.translate(s * 0.0097, 0, 0); P.add(mats.chrome, b); }
    const bed = new THREE.TorusGeometry(0.2785, 0.0032, 6, 56); bed.rotateY(Math.PI / 2);
    P.add(mats.alloy, bed);
  }

  // --- hub ---
  const half = isFront ? 0.045 : 0.050, fx = isFront ? 0.025 : 0.027;
  const hubProf = [
    [0.0075, -half - 0.006], [0.0095, -half - 0.003], [0.0105, -half], [0.012, -half + 0.006], [0.0138, -fx - 0.008],
    [0.015, -fx - 0.0035], [0.0275, -fx - 0.0018], [0.028, -fx], [0.0275, -fx + 0.0018], [0.015, -fx + 0.0035],
    [0.0142, 0], [0.015, fx - 0.0035], [0.0275, fx - 0.0018], [0.028, fx], [0.0275, fx + 0.0018], [0.015, fx + 0.0035],
    [0.0138, fx + 0.008], [0.012, half - 0.006], [0.0105, half], [0.0095, half + 0.003], [0.0075, half + 0.006],
  ];
  P.add(mats.chromeSoft, latheX(hubProf, hero ? 24 : 12));
  // hub flange ribs (thin rings for machined look)
  if (hero) for (const s of [-1, 1]) {
    const ring = new THREE.TorusGeometry(0.0278, 0.0012, 5, 24); ring.rotateY(Math.PI / 2); ring.translate(s * fx, 0, 0);
    P.add(mats.alloy, ring);
  }
  // axle + bearing cones
  const axleLen = isFront ? 0.128 : 0.14;
  const axle = new THREE.CylinderGeometry(0.0045, 0.0045, axleLen, 8); axle.rotateZ(Math.PI / 2);
  P.add(mats.steel, axle);
  for (const s of [-1, 1]) {
    const cone = new THREE.CylinderGeometry(0.0115, 0.008, 0.008, 12); cone.rotateZ(Math.PI / 2); cone.translate(s * (half + 0.0075), 0, 0);
    P.add(mats.chrome, cone);
    // spoke protector / dust ring
    const dust = new THREE.TorusGeometry(0.020, 0.0018, 5, 20); dust.rotateY(Math.PI / 2); dust.translate(s * (fx - 0.0025), 0, 0);
    P.add(mats.steelDark, dust);
  }

  // --- spokes + nipples (3-cross lacing) ---
  const nSides = hero ? 16 : 10; // per side
  const rimR = 0.2785, flangeR = 0.0245;
  for (const s of [-1, 1]) {
    for (let i = 0; i < nSides; i++) {
      const a = (i / nSides) * TAU + (s > 0 ? 0 : Math.PI / nSides);
      const ha = a + (i % 2 ? 0.62 : -0.62) * (hero ? 1 : 0.8);
      const hubP = V3(s * fx, Math.cos(ha) * flangeR, Math.sin(ha) * flangeR);
      const rimP = V3(s * 0.0028, Math.cos(a) * rimR, Math.sin(a) * rimR);
      // spoke: cylinder (4-sided for standard cheap, 6 for hero)
      P.add(mats.spoke, segGeo(hubP, rimP, 0.00095, hero ? 6 : 4));
      // nipple at rim end
      const dir = new THREE.Vector3().subVectors(hubP, rimP).normalize();
      P.add(mats.chrome, segGeo(rimP.clone(), rimP.clone().addScaledVector(dir, 0.014), 0.0023, hero ? 6 : 5));
      // spoke elbow at flange
      if (hero) P.add(mats.spoke, segGeo(hubP.clone().addScaledVector(dir, -0.004), hubP, 0.0015, 5));
    }
  }

  // --- valve stem (Presta) near rim ---
  {
    const a = isFront ? 2.15 : 0.95;
    const dir = V3(0, Math.cos(a), Math.sin(a));
    const base = dir.clone().multiplyScalar(0.279), tip = dir.clone().multiplyScalar(0.243);
    P.add(mats.chromeSoft, segGeo(base, tip, 0.0032, 6));
    P.add(mats.steelDark, segGeo(lerpV(base, tip, 0.78), tip, 0.0042, 6)); // valve cap
    P.add(mats.steelDark, segGeo(base, lerpV(base, tip, 0.1), 0.0052, 8)); // nut
  }

  // --- spoke reflector (front amber, rear red) ---
  {
    const a = isFront ? 0.62 : 2.5, rr = 0.195;
    const refl = roundedBox(0.022, 0.017, 0.088, 0.007, 0.003, 2);
    refl.rotateX(a - Math.PI / 2);
    refl.translate(0, Math.cos(a) * rr, Math.sin(a) * rr);
    P.add(isFront ? mats.reflectorAmber : mats.reflector, refl);
    const clip = roundedBox(0.026, 0.024, 0.020, 0.004, 0.0015, 1);
    clip.rotateX(a - Math.PI / 2); clip.translate(0, Math.cos(a) * rr, Math.sin(a) * rr);
    P.add(mats.chromeSoft, clip);
  }
  P.flush(pivot, { cast: true, recv: true });
  // spoke meshes don't need shadows (keeps shadow pass light)
  pivot.traverse((o) => { if (o.isMesh && o.material === mats.spoke) { o.castShadow = false; o.receiveShadow = false; } });
  return pivot;
}
function lerpV(a, b, t) { return new THREE.Vector3().lerpVectors(a, b, t); }

// ---------------------------------------------------------------------------
// Frame, fork, brakes, cables
// ---------------------------------------------------------------------------
const CHAIN_X = 0.048, RING_PITCH_R = 0.090, RING_TEETH = 44, COG_PITCH_R = 0.034, COG_TEETH = 16;
const TOP_TUBE_PTS = [[0, 0.793, -0.332], [0, 0.772, -0.22], [0, 0.72, -0.07], [0, 0.652, 0.065], [0, 0.60, 0.15], [0, 0.567, 0.19]];
const DOWN_TUBE_PTS = [[0, 0.70, -0.365], [0, 0.665, -0.29], [0, 0.585, -0.15], [0, 0.48, -0.01], [0, 0.385, 0.045], [0, 0.315, 0.068], [0, 0.292, 0.082]];

function buildFrame(mats, detail, group, frameStyle = 'stepthrough') {
  const hero = detail === 'hero';
  const topPts = frameStyle === 'diamond' ? [[0, 0.798, -0.332], [0, 0.742, -0.10], [0, 0.652, 0.11], [0, 0.578, 0.188]] : TOP_TUBE_PTS;
  const P = new Parts();
  const rad = hero ? 14 : 8, seg = hero ? 30 : 12;
  const { bb, headBottom, headTop, rearHub } = BIKE;
  const a = new THREE.Vector3().subVectors(headTop, headBottom).normalize();
  const frontN = V3(0, a.z, -a.y); // perpendicular to head axis, pointing forward/up
  const hbMid = new THREE.Vector3().addVectors(headBottom, headTop).multiplyScalar(0.5);

  // --- head tube + lugs + badge ---
  P.add(mats.paint, segGeo(headBottom, headTop, 0.0215, rad));
  for (const t of [0.022, 0.132, 0.186]) {
    const c = headBottom.clone().addScaledVector(a, t);
    P.add(mats.paint, segGeo(c.clone().addScaledVector(a, -0.014), c.clone().addScaledVector(a, 0.014), 0.0245, rad, 0.0252));
  }
  // headset cups + locknut
  const hbCup = (pos, len, r) => { const g = new THREE.CylinderGeometry(r, r, len, hero ? 20 : 12); const c = pos.clone(); _q.setFromUnitVectors(UP, a); g.applyQuaternion(_q); g.translate(c.x, c.y, c.z); return g; };
  P.add(mats.chrome, hbCup(headBottom.clone().addScaledVector(a, -0.004), 0.014, 0.0252));
  P.add(mats.chrome, hbCup(headBottom.clone().addScaledVector(a, -0.013), 0.008, 0.0262));
  P.add(mats.chrome, hbCup(headTop.clone().addScaledVector(a, 0.002), 0.012, 0.0248));
  P.add(mats.chromeSoft, hbCup(headTop.clone().addScaledVector(a, 0.011), 0.009, 0.0232));
  // head badge (oval decal on front of head tube)
  {
    const c = headBottom.clone().addScaledVector(a, 0.092).addScaledVector(frontN, 0.0222);
    const right = new THREE.Vector3().crossVectors(a, frontN).normalize(); // points -X? make +X
    if (right.x < 0) right.negate();
    const up = a.clone();
    const nrm = frontN.clone();
    const bg = new THREE.CircleGeometry(0.0148, hero ? 24 : 12);
    bg.scale(1, 1.28, 1);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, nrm));
    bg.applyQuaternion(q);
    bg.translate(c.x, c.y, c.z);
    P.add(mats.badge, bg);
  }

  // --- main tubes ---
  P.add(mats.paint, tubePts(DOWN_TUBE_PTS, 0.0208, rad, seg));
  P.add(mats.paint, tubePts(topPts, 0.0168, rad, seg));
  P.add(mats.paint, tubePts([[0, 0.735, -0.345], [0, 0.70, -0.225], [0, 0.645, -0.07], [0, 0.575, 0.075], [0, 0.505, 0.162]], 0.0088, hero ? 10 : 7, seg));
  // seat tube
  const seatBot = V3(0, 0.288, 0.083), seatTop = V3(0, 0.800, 0.276);
  P.add(mats.paint, segGeo(seatBot, seatTop, 0.0176, rad));
  const sdir = new THREE.Vector3().subVectors(seatTop, seatBot).normalize();
  for (const t of [0.50, 0.955]) {
    const c = new THREE.Vector3().lerpVectors(seatBot, seatTop, t);
    P.add(mats.paint, segGeo(c.clone().addScaledVector(sdir, -0.016), c.clone().addScaledVector(sdir, 0.016), 0.0212, rad, 0.0216));
  }
  // seat tube collar + pinch bolt
  const collarC = seatTop.clone().addScaledVector(sdir, -0.004);
  P.add(mats.chrome, segGeo(collarC.clone().addScaledVector(sdir, -0.012), collarC.clone().addScaledVector(sdir, 0.012), 0.0208, hero ? 18 : 10));
  P.add(mats.chrome, roundedBox(0.016, 0.026, 0.016, 0.004, 0.002).rotateY(Math.PI / 2).translate(0.021, collarC.y, collarC.z + 0.002));
  P.add(mats.steel, hexGeo(0.006, 0.008).rotateX(Math.PI / 2).translate(0.021, collarC.y, collarC.z + 0.016));
  P.add(mats.steel, segGeo(V3(0.021, collarC.y, collarC.z - 0.012), V3(0.021, collarC.y, collarC.z + 0.016), 0.0034, 6));

  // --- BB shell + bearing cups ---
  P.add(mats.paint, segGeo(V3(-0.036, bb.y, bb.z), V3(0.036, bb.y, bb.z), 0.0242, hero ? 22 : 12));
  for (const s of [-1, 1]) {
    P.add(mats.chrome, segGeo(V3(s * 0.036, bb.y, bb.z), V3(s * 0.043, bb.y, bb.z), 0.0255, hero ? 20 : 12));
    P.add(mats.steelDark, segGeo(V3(s * 0.043, bb.y, bb.z), V3(s * 0.045, bb.y, bb.z), 0.014, 10));
  }

  // --- rear triangle ---
  const dropX = 0.058;
  for (const s of [-1, 1]) {
    P.add(mats.paint, tubePts([[s * 0.030, bb.y, bb.z + 0.006], [s * 0.042, 0.296, 0.17], [s * 0.052, 0.315, 0.33], [s * dropX, 0.345, 0.532]], 0.0102, hero ? 10 : 7, hero ? 18 : 8));
    P.add(mats.paint, tubePts([[s * 0.016, 0.772, 0.268], [s * 0.032, 0.68, 0.33], [s * 0.047, 0.56, 0.42], [s * dropX, 0.345, 0.535]], 0.0082, hero ? 10 : 7, hero ? 18 : 8));
    // dropout plate + axle nut + eyelet
    P.add(mats.chromeSoft, roundedBox(0.050, 0.052, 0.005, 0.016, 0.0012, 2).rotateY(Math.PI / 2).translate(s * (dropX + 0.002), 0.345, 0.546));
    P.add(mats.steelDark, roundedBox(0.011, 0.026, 0.007, 0.004, 0.001, 1).rotateY(Math.PI / 2).translate(s * (dropX + 0.004), 0.345, 0.546));
    const washer = new THREE.CylinderGeometry(0.0135, 0.0135, 0.0025, hero ? 16 : 8); washer.rotateZ(Math.PI / 2); washer.translate(s * (dropX + 0.007), 0.345, 0.54); P.add(mats.chrome, washer);
    P.add(mats.chrome, hexGeo(0.0105, 0.007).rotateZ(Math.PI / 2).translate(s * (dropX + 0.012), 0.345, 0.54));
    P.add(mats.steel, segGeo(V3(s * (dropX - 0.008), 0.345, 0.54), V3(s * (dropX - 0.003), 0.345, 0.54), 0.0055, 8));
    // fender / rack eyelet tab + bolt
    P.add(mats.chromeSoft, roundedBox(0.018, 0.022, 0.004, 0.006, 0.001, 1).rotateY(Math.PI / 2).translate(s * (dropX + 0.003), 0.322, 0.568));
    boltX(P, mats.steel, [s * (dropX + 0.004), 0.322, 0.568], s, 0.0045, 0.005);
    // chainstay / seatstay lug rings
    P.add(mats.paint, segGeo(V3(s * 0.028, bb.y, bb.z + 0.004), V3(s * 0.036, bb.y - 0.001, bb.z + 0.05), 0.0122, hero ? 10 : 7));
  }
  // chainstay bridge + seatstay bridge + caliper mount
  P.add(mats.paint, segGeo(V3(-0.046, 0.305, 0.245), V3(0.046, 0.305, 0.245), 0.0052, 7));
  P.add(mats.paint, segGeo(V3(-0.040, 0.612, 0.381), V3(0.040, 0.612, 0.381), 0.0072, hero ? 10 : 7));
  P.add(mats.steelDark, roundedBox(0.026, 0.05, 0.007, 0.006, 0.002).rotateX(0.22).translate(0, 0.63, 0.392));
  P.add(mats.steel, hexGeo(0.0075, 0.008).rotateX(Math.PI / 2).translate(0, 0.634, 0.386));
  // rear dropout right hanger tab
  P.add(mats.chromeSoft, roundedBox(0.018, 0.034, 0.005, 0.006, 0.001, 1).rotateY(Math.PI / 2).translate(0.0625, 0.318, 0.548));
  boltX(P, mats.steel, [0.064, 0.312, 0.554], 1, 0.0045, 0.005);

  // --- rear caliper (side-pull) ---
  const rc = { pivot: V3(0, 0.636, 0.392), pads: V3(0, 0.632, 0.400) };
  {
    // contact point on rear rim towards caliper mount
    const dir = V3(0, 0.632 - rearHub.y, 0.400 - rearHub.z).normalize();
    const rimP = rearHub.clone().addScaledVector(dir, 0.302);
    const piv = V3(0, 0.638, 0.385);
    for (const s of [-1, 1]) {
      const mid = V3(s * 0.026, rimP.y + 0.014, rimP.z - 0.004);
      const end = V3(s * 0.024, rimP.y - 0.004, rimP.z + 0.002);
      P.add(mats.chrome, tubePts([V3(s * 0.006, piv.y + 0.002, piv.z), mid, end], 0.0042, hero ? 8 : 5, hero ? 12 : 6));
      // brake pad + holder
      P.add(mats.pad, roundedBox(0.007, 0.034, 0.014, 0.003, 0.0012, 1).rotateX(-0.42).translate(s * 0.0155, rimP.y, rimP.z));
      P.add(mats.chrome, roundedBox(0.003, 0.038, 0.012, 0.0012, 0.0006, 1).rotateX(-0.42).translate(s * 0.021, rimP.y, rimP.z));
    }
    P.add(mats.chrome, segGeo(V3(-0.008, piv.y, piv.z - 0.004), V3(0.008, piv.y, piv.z - 0.004), 0.0068, 10));
    P.add(mats.chrome, segGeo(V3(0, 0.668, piv.z - 0.006), V3(0, 0.668, piv.z + 0.004), 0.0048, 8)); // cable anchor
    P.add(mats.steel, segGeo(V3(-0.016, 0.665, piv.z), V3(0.018, 0.662, piv.z - 0.004), 0.0018, 5)); // straddle wire
    P.add(mats.steel, segGeo(V3(0.010, 0.663, piv.z - 0.002), V3(0.022, 0.663, piv.z - 0.002), 0.0032, 6)); // anchor bolt
  }

  return { P, seatTop, sdir, a, frontN };
}

function buildFork(mats, detail, group) {
  const hero = detail === 'hero';
  const P = new Parts();
  const rad = hero ? 12 : 8, seg = hero ? 30 : 12;
  const { frontHub, headBottom } = BIKE;
  const a = new THREE.Vector3().subVectors(BIKE.headTop, headBottom).normalize();
  // crown + race
  const crown = roundedBox(0.126, 0.03, 0.036, 0.011, 0.0045, 2);
  crown.rotateX(Math.atan2(a.z, a.y));
  crown.translate(0, 0.641, -0.387);
  P.add(mats.paint, crown);
  P.add(mats.chrome, segGeo(headBottom.clone().addScaledVector(a, -0.021), headBottom.clone().addScaledVector(a, -0.012), 0.0235, hero ? 18 : 10));
  // fork blades
  for (const s of [-1, 1]) {
    P.add(mats.paint, tubePts([[s * 0.048, 0.642, -0.387], [s * 0.052, 0.602, -0.408], [s * 0.055, 0.52, -0.462], [s * 0.052, 0.43, -0.515], [s * 0.050, 0.352, -0.537], [s * 0.050, 0.345, -0.540]], 0.0102, rad, seg));
    // fork tip plate + eyelet + axle nut
    P.add(mats.chromeSoft, roundedBox(0.036, 0.04, 0.005, 0.012, 0.0012, 2).rotateY(Math.PI / 2).translate(s * 0.0505, 0.345, -0.541));
    const washer = new THREE.CylinderGeometry(0.0125, 0.0125, 0.0025, hero ? 16 : 8); washer.rotateZ(Math.PI / 2); washer.translate(s * 0.0545, 0.345, -0.54); P.add(mats.chrome, washer);
    P.add(mats.chrome, hexGeo(0.0098, 0.007).rotateZ(Math.PI / 2).translate(s * 0.0595, 0.345, -0.54));
    // fender eyelet
    boltX(P, mats.steel, [s * 0.051, 0.323, -0.556], s, 0.0042, 0.005);
    P.add(mats.chromeSoft, roundedBox(0.014, 0.018, 0.004, 0.005, 0.001, 1).rotateY(Math.PI / 2).translate(s * 0.0515, 0.323, -0.556));
  }
  // front brake caliper (side-pull on crown front)
  {
    const c = V3(0, 0.648, -0.408);
    P.add(mats.chrome, segGeo(V3(-0.007, 0.656, c.z - 0.004), V3(0.007, 0.656, c.z - 0.004), 0.0068, 10));
    P.add(mats.steel, hexGeo(0.0085, 0.008).rotateX(Math.PI / 2).translate(0, 0.652, -0.368)); // recessed nut behind crown
    P.add(mats.steel, segGeo(V3(0, 0.652, -0.374), V3(0, 0.652, -0.414), 0.0052, 8));
    // rim contact computed from crown direction
    const dir = V3(0, 0.625 - frontHub.y, -0.405 - frontHub.z).normalize();
    const rimP = frontHub.clone().addScaledVector(dir, 0.302);
    for (const s of [-1, 1]) {
      P.add(mats.chrome, tubePts([V3(s * 0.006, 0.657, c.z - 0.003), V3(s * 0.027, rimP.y + 0.016, rimP.z - 0.002), V3(s * 0.025, rimP.y - 0.004, rimP.z)], 0.0042, hero ? 8 : 5, hero ? 12 : 6));
      P.add(mats.pad, roundedBox(0.007, 0.034, 0.014, 0.003, 0.0012, 1).rotateX(0.38).translate(s * 0.016, rimP.y, rimP.z));
      P.add(mats.chrome, roundedBox(0.003, 0.038, 0.012, 0.0012, 0.0006, 1).rotateX(0.38).translate(s * 0.0215, rimP.y, rimP.z));
    }
    // cable adjuster barrel + straddle wire
    P.add(mats.chrome, segGeo(V3(0.004, 0.668, c.z + 0.006), V3(0.004, 0.690, c.z + 0.012), 0.0052, 8));
    P.add(mats.steel, segGeo(V3(0.004, 0.692, c.z + 0.013), V3(0.004, 0.702, c.z + 0.016), 0.0032, 6));
    P.add(mats.steel, segGeo(V3(-0.016, 0.686, c.z - 0.006), V3(0.018, 0.684, c.z - 0.004), 0.0018, 5));
    P.add(mats.chrome, segGeo(V3(0.010, 0.682, c.z - 0.002), V3(0.020, 0.682, c.z - 0.002), 0.0032, 6));
  }
  return { P };
}

function buildCables(mats, detail, group, handlebar) {
  const hero = detail === 'hero';
  const rad = hero ? 8 : 5, seg = hero ? 44 : 18;
  const PF = new Parts(), PH = new Parts();
  const P = BIKE.steerPivot;
  const loc = (x, y, z) => V3(x - P.x, y - P.y, z - P.z);
  const ferrule = (parts, a, b, r = 0.0058) => { parts.add(mats.chromeSoft, segGeo(a, b, r, hero ? 10 : 6)); };

  // --- handlebar-side housing (attached to steering assembly, ends near steer axis) ---
  // right lever -> front brake junction
  const hR = [[0.214, 0.193, 0.03], [0.262, 0.214, -0.025], [0.245, 0.195, -0.115], [0.165, 0.128, -0.175], [0.078, 0.055, -0.125], [0.022, 0.012, -0.045], [0.010, 0.0, -0.022]];
  PH.add(mats.cable, tubePts(hR, 0.0031, rad, seg));
  ferrule(PH, V3(hR[0][0], hR[0][1], hR[0][2]), V3(hR[0][0] + 0.012, hR[0][1] + 0.002, hR[0][2] + 0.006));
  // left lever -> rear brake junction
  const hL = [[-0.214, 0.193, 0.03], [-0.258, 0.212, -0.035], [-0.228, 0.188, -0.13], [-0.14, 0.115, -0.17], [-0.058, 0.048, -0.11], [-0.016, 0.01, -0.036], [-0.008, 0.0, -0.014]];
  PH.add(mats.cable, tubePts(hL, 0.0031, rad, seg));
  ferrule(PH, V3(hL[0][0], hL[0][1], hL[0][2]), V3(hL[0][0] - 0.012, hL[0][1] + 0.002, hL[0][2] + 0.006));
  PH.flush(handlebar, { cast: true, recv: false, name: 'hbCables' });

  // --- frame-side housing ---
  // front brake: junction at head tube -> along fork down to caliper
  const fpts = [[0.010, 0.846, -0.331], [0.034, 0.80, -0.352], [0.043, 0.748, -0.378], [0.040, 0.708, -0.398], [0.022, 0.692, -0.407], [0.006, 0.698, -0.398]];
  PF.add(mats.cable, tubePts(fpts, 0.0031, rad, seg));
  ferrule(PF, V3(fpts[0][0], fpts[0][1], fpts[0][2]), V3(fpts[1][0], fpts[1][1], fpts[1][2]), 0.0048);
  // zip-tie style clip on fork
  PF.add(mats.cable, roundedBox(0.012, 0.005, 0.014, 0.002, 0.0006, 1).translate(0.040, 0.748, -0.378));
  // rear brake: head tube -> along top tube -> seat cluster -> rear caliper
  const rpts = [[-0.010, 0.846, -0.323], [-0.024, 0.824, -0.262], [-0.028, 0.782, -0.15], [-0.027, 0.737, -0.015], [-0.026, 0.688, 0.105], [-0.028, 0.638, 0.215], [-0.030, 0.622, 0.30], [-0.024, 0.634, 0.362], [-0.008, 0.648, 0.386], [0.002, 0.668, 0.381]];
  PF.add(mats.cable, tubePts(rpts, 0.0031, rad, seg));
  ferrule(PF, V3(rpts[0][0], rpts[0][1], rpts[0][2]), V3(rpts[1][0], rpts[1][1], rpts[1][2]), 0.0048);
  // cable clips around top tube
  for (const t of [0.30, 0.70]) {
    const p = new THREE.CatmullRomCurve3(TOP_TUBE_PTS.map((q) => V3(q[0], q[1], q[2]))).getPoint(t);
    const tan = new THREE.CatmullRomCurve3(TOP_TUBE_PTS.map((q) => V3(q[0], q[1], q[2]))).getTangent(t);
    const g = new THREE.TorusGeometry(0.0195, 0.0026, 5, hero ? 16 : 8); g.rotateY(Math.PI / 2);
    const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), tan.clone().cross(V3(1, 0, 0)).normalize());
    // orient torus (axis X after rotateY) onto tube tangent
    const q2 = new THREE.Quaternion().setFromUnitVectors(V3(1, 0, 0), tan);
    g.applyQuaternion(q2); g.translate(p.x, p.y, p.z);
    PF.add(mats.chromeSoft, g);
  }
  PF.flush(group, { cast: true, recv: false, name: 'frameCables' });
}

// ---------------------------------------------------------------------------
// Drivetrain: chainring, cog, chain, chain guard, cranks, pedals
// ---------------------------------------------------------------------------
const RING_PLANE_X = 0.0455, ARM_X = 0.0695, GUARD_X = 0.060;
function gearGeo(pitchR, teeth, toothH, innerR, thick) {
  const rT = pitchR + toothH * 0.55, rR = pitchR - toothH * 0.55;
  const sh = new THREE.Shape(), step = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [[a - 0.30 * step, rR], [a - 0.15 * step, rT], [a + 0.15 * step, rT], [a + 0.30 * step, rR]];
    pts.forEach(([ang, r], j) => {
      const x = Math.cos(ang) * r, y = Math.sin(ang) * r;
      if (i === 0 && j === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
    });
  }
  sh.closePath();
  if (innerR > 0) {
    const hole = new THREE.Path(); hole.absarc(0, 0, innerR, 0, TAU, true); sh.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, -thick / 2);
  g.rotateY(Math.PI / 2); // axis along X
  return g;
}
function chainLayout(pitch) {
  const bb = BIKE.bb, rh = BIKE.rearHub;
  // dense polyline around the full chain loop (y,z), then resample at link pitch
  const pts = []; const add = (y, z) => pts.push(y, z);
  const N = 18;
  for (let i = 0; i < N; i++) { const t = i / N; add(lerp(bb.y + RING_PITCH_R, rh.y + COG_PITCH_R, t) - 0.003 * Math.sin(Math.PI * t), lerp(bb.z, rh.z, t)); }
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI; add(rh.y + COG_PITCH_R * Math.cos(a), rh.z + COG_PITCH_R * Math.sin(a)); }
  for (let i = 0; i < N; i++) { const t = i / N; add(lerp(rh.y - COG_PITCH_R, bb.y - RING_PITCH_R, t) - 0.011 * Math.sin(Math.PI * t), lerp(rh.z, bb.z, t)); }
  for (let i = 0; i < 26; i++) { const a = Math.PI + (i / 26) * Math.PI; add(bb.y + RING_PITCH_R * Math.cos(a), bb.z + RING_PITCH_R * Math.sin(a)); }
  const cum = [0]; let L = 0;
  for (let i = 0; i < pts.length / 2; i++) {
    const j = (i + 1) % (pts.length / 2);
    L += Math.hypot(pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]); cum.push(L);
  }
  const NP = pts.length / 2, count = Math.max(8, Math.round(L / pitch)), p = L / count;
  const links = [];
  for (let k = 0; k < count; k++) {
    const s = (k + 0.5) * p;
    let i = 0; while (i < NP - 1 && cum[i + 1] < s) i++;
    const t = (s - cum[i]) / Math.max(1e-9, cum[i + 1] - cum[i]);
    const j = (i + 1) % NP;
    const y0 = pts[i * 2], z0 = pts[i * 2 + 1], y1 = pts[j * 2], z1 = pts[j * 2 + 1];
    const ty = y1 - y0, tz = z1 - z0, l = Math.hypot(ty, tz) || 1;
    links.push({ y: lerp(y0, y1, t), z: lerp(z0, z1, t), ty: ty / l, tz: tz / l });
  }
  return { links, pitch: p, length: L };
}
function linkTemplate(pitch, outer, hi) {
  // plates in local YZ plane, chain runs along +Z, centre at x=0
  const plates = [], metal = [];
  const w = outer ? 0.0041 : 0.0028, th = outer ? 0.0011 : 0.0009;
  const yh = outer ? 0.0084 : 0.0070, len = pitch * 1.28;
  for (const s of [-1, 1]) {
    const g = roundedBox(yh, len, th, yh * 0.42, 0.00025, hi ? 1 : 1).rotateY(Math.PI / 2);
    g.translate(s * w, 0, 0); plates.push(g);
  }
  const pinR = hi ? 0.0021 : 0.0024, sides = hi ? 6 : 4;
  const zEnd = pitch / 2;
  if (outer) {
    for (const z of [-zEnd, zEnd]) {
      const pin = new THREE.CylinderGeometry(pinR, pinR, w * 2 + 0.0012, sides); pin.rotateZ(Math.PI / 2); pin.translate(0, 0, z); metal.push(pin);
    }
  } else {
    for (const z of [-zEnd, zEnd]) {
      const roller = new THREE.CylinderGeometry(0.0034, 0.0034, 0.0056, hi ? 8 : 5); roller.rotateZ(Math.PI / 2); roller.translate(0, 0, z); metal.push(roller);
      const pin = new THREE.CylinderGeometry(pinR * 0.8, pinR * 0.8, 0.0115, sides); pin.rotateZ(Math.PI / 2); pin.translate(0, 0, z); metal.push(pin);
    }
    // end bushes
    for (const s of [-1, 1]) {
      const bush = new THREE.CylinderGeometry(0.0042, 0.0042, 0.0012, hi ? 8 : 5); bush.rotateZ(Math.PI / 2); bush.translate(s * (w + 0.0006), 0, 0); metal.push(bush);
    }
  }
  return { plates, metal };
}
function mergeAll(arr) { return arr.length === 1 ? arr[0] : mergeGeometries(arr, false); }

function buildChain(mats, detail, group) {
  const hero = detail === 'hero';
  const pitch0 = hero ? 0.0127 : 0.0254;
  const { links } = chainLayout(pitch0);
  const tOut = linkTemplate(pitch0, true, hero), tIn = linkTemplate(pitch0, false, hero);
  const plateGeos = [], metalGeos = [];
  const toFull = (g) => (g.index ? g.toNonIndexed() : g);
  const outPlates = tOut.plates.map(toFull), inPlates = hero ? tIn.plates.map(toFull) : outPlates;
  const outMetal = tOut.metal.map(toFull), inMetal = hero ? tIn.metal.map(toFull) : outMetal;
  for (let i = 0; i < links.length; i++) {
    const l = links[i], ang = Math.atan2(-l.ty, l.tz);
    const even = i % 2 === 0;
    for (const g of (even ? outPlates : inPlates)) { const c = g.clone(); c.rotateX(ang); c.translate(CHAIN_X, l.y, l.z); plateGeos.push(c); }
    for (const g of (even ? outMetal : inMetal)) { const c = g.clone(); c.rotateX(ang); c.translate(CHAIN_X, l.y, l.z); metalGeos.push(c); }
  }
  const P = new Parts();
  P.add(mats.chain, mergeAll(plateGeos));
  P.add(mats.steel, mergeAll(metalGeos));
  P.flush(group, { cast: false, recv: false, name: 'chain' });
  return links.length;
}

function buildDrivetrain(mats, detail, group, crank, rearPivot) {
  const hero = detail === 'hero';
  const { bb, rearHub } = BIKE;

  // ---------- rear cog / freewheel (rotates with the rear wheel) ----------
  {
    const C = new Parts();
    const cog = gearGeo(COG_PITCH_R, COG_TEETH, 0.0072, 0.012, 0.0028);
    cog.translate(CHAIN_X, 0, 0); C.add(mats.chain, cog);
    const body = latheX([[0.011, CHAIN_X - 0.008], [0.017, CHAIN_X - 0.007], [0.0175, CHAIN_X - 0.003], [0.0165, CHAIN_X + 0.006], [0.019, CHAIN_X + 0.007], [0.019, CHAIN_X + 0.011], [0.012, CHAIN_X + 0.012]], hero ? 20 : 10);
    C.add(mats.steel, body);
    const lock = new THREE.CylinderGeometry(0.0115, 0.0115, 0.003, 12); lock.rotateZ(Math.PI / 2); lock.translate(CHAIN_X + 0.012, 0, 0); C.add(mats.chrome, lock);
    // freewheel notches
    C.add(mats.chromeSoft, new THREE.TorusGeometry(0.0165, 0.0016, 5, hero ? 20 : 10).rotateY(Math.PI / 2).translate(CHAIN_X + 0.0068, 0, 0));
    C.flush(rearPivot, { cast: true, recv: false, name: 'cog' });
  }

  // ---------- chain ----------
  buildChain(mats, detail, group);

  // ---------- chainring + spider (on crank) ----------
  const ringGeo = gearGeo(RING_PITCH_R, RING_TEETH, 0.0082, 0.069, 0.0028);
  ringGeo.translate(RING_PLANE_X, 0, 0);
  {
    const C = new Parts();
    C.add(mats.alloy, ringGeo);
    // outer chainring lip / wear ring
    const lip = new THREE.TorusGeometry(0.081, 0.0022, 5, hero ? 44 : 22); lip.rotateY(Math.PI / 2); lip.translate(RING_PLANE_X, 0, 0); C.add(mats.chrome, lip);
    // 5-arm spider
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.25;
      const arm = roundedBox(0.064, 0.0125, 0.005, 0.0058, 0.0012, 1).rotateY(Math.PI / 2).rotateX(a - Math.PI / 2);
      arm.translate(RING_PLANE_X + 0.002, Math.cos(a) * 0.046, Math.sin(a) * 0.046); C.add(mats.alloy, arm);
      for (const zx of [0.074]) {
        const b = hexGeo(0.0042, 0.006); b.rotateZ(Math.PI / 2); b.translate(RING_PLANE_X + 0.0035, Math.cos(a) * zx, Math.sin(a) * zx); C.add(mats.chrome, b);
        const w = new THREE.CylinderGeometry(0.0062, 0.0062, 0.0016, 10); w.rotateZ(Math.PI / 2); w.translate(RING_PLANE_X + 0.0005, Math.cos(a) * zx, Math.sin(a) * zx); C.add(mats.chromeSoft, w);
      }
    }
    // centre boss
    const hub = latheX([[0.012, RING_PLANE_X - 0.008], [0.023, RING_PLANE_X - 0.006], [0.0245, RING_PLANE_X], [0.023, RING_PLANE_X + 0.006], [0.016, RING_PLANE_X + 0.012]], hero ? 20 : 10);
    C.add(mats.alloy, hub);
    C.flush(crank, { cast: true, recv: true, name: 'chainring' });
  }

  // ---------- chain guard (frame-fixed half case covering ring + top run) ----------
  {
    const G = new Parts();
    const sh = new THREE.Shape();
    const Rg = 0.109;
    const pt = (b) => [Math.cos(b) * Rg, Math.sin(b) * Rg];
    let [x0, y0] = pt(0.35); // ~20 deg
    sh.moveTo(x0, y0);
    for (let k = 1; k <= 25; k++) { const b = 0.35 - k * 0.228; const [x, y] = pt(b); sh.lineTo(x, y); }
    // top arm extending rearwards over the chain
    const armTop = [[0.10, 0.113], [0.18, 0.118], [0.27, 0.115], [0.35, 0.109], [0.41, 0.103], [0.432, 0.092], [0.434, 0.078], [0.412, 0.066], [0.35, 0.062], [0.26, 0.060], [0.17, 0.056], [0.105, 0.048]];
    for (const [x, y] of armTop) sh.lineTo(x, y);
    sh.closePath();
    const thick = 0.004;
    const guard = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0022, bevelSegments: hero ? 2 : 1, curveSegments: 6 });
    guard.rotateY(-Math.PI / 2); // shape X -> +Z, extrusion -> -X
    guard.translate(GUARD_X, bb.y, bb.z);
    G.add(mats.paint, guard);
    // stamped raised rib following the front of the ring
    const rib = new THREE.TorusGeometry(0.092, 0.0032, 5, hero ? 34 : 14, 4.1); rib.rotateZ(Math.PI * 0.15); rib.rotateY(-Math.PI / 2);
    // torus lies in XY (axis Z); rotateY(PI/2) maps to YZ plane (axis X)
    const rib2 = new THREE.TorusGeometry(0.091, 0.003, 5, hero ? 34 : 14, 4.1);
    rib2.rotateZ(Math.PI * 0.32); rib2.rotateY(Math.PI / 2); rib2.scale(1, 1, 1); rib2.translate(GUARD_X - thick - 0.001, bb.y, bb.z);
    G.add(mats.paint, rib2);
    // mounting tabs: to BB/chainstay & to seat tube
    G.add(mats.steelDark, roundedBox(0.022, 0.02, 0.006, 0.004, 0.001, 1).rotateY(Math.PI / 2).translate(GUARD_X - 0.009, bb.y + 0.085, bb.z + 0.062));
    boltX(G, mats.chrome, [GUARD_X - 0.006, bb.y + 0.085, bb.z + 0.062], 1, 0.005, 0.005);
    // little brand plate on guard
    const plateG = roundedBox(0.055, 0.02, 0.002, 0.006, 0.0008, 1).rotateY(-Math.PI / 2).translate(GUARD_X - thick - 0.0035, bb.y + 0.075, bb.z + 0.225);
    G.add(mats.sticker, plateG);
    G.flush(group, { cast: true, recv: true, name: 'chainguard' });
  }

  // ---------- crank arms (on crank group, origin at BB) ----------
  {
    const C = new Parts();
    const L = BIKE.crankLen;
    const buildArm = (dir) => {
      // dir = -1: right arm points down (-Y); dir = +1: left arm points up
      const g = [];
      // tapered arm plate (shape XY, thick along Z -> rotateY(PI/2) => thick along X)
      const sh = new THREE.Shape();
      sh.moveTo(-0.0125, 0.004); sh.lineTo(0.0125, 0.004);
      sh.quadraticCurveTo(0.0118, -L * 0.55, 0.0088, -L + 0.006);
      sh.lineTo(-0.0088, -L + 0.006);
      sh.quadraticCurveTo(-0.0118, -L * 0.55, -0.0125, 0.004);
      const arm = new THREE.ExtrudeGeometry(sh, { depth: 0.010, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: hero ? 2 : 1, curveSegments: 2 });
      arm.translate(0, 0, -0.005); arm.rotateY(Math.PI / 2);
      // boss + pedal eye
      const boss = new THREE.CylinderGeometry(0.019, 0.019, 0.015, hero ? 22 : 12); boss.rotateZ(Math.PI / 2);
      const eye = new THREE.CylinderGeometry(0.0122, 0.0122, 0.015, hero ? 18 : 10); eye.rotateZ(Math.PI / 2); eye.translate(0, -L, 0);
      const flute = roundedBox(0.0065, L * 0.62, 0.002, 0.0028, 0.0006, 1).rotateY(Math.PI / 2).translate(0.0085, -L * 0.5, 0);
      // dust cap
      const cap = latheX([[0.0, 0.0115], [0.006, 0.0115], [0.0108, 0.008], [0.0112, 0.0], [0.0, 0.0]], hero ? 16 : 8);
      cap.translate(0.0085, 0, 0);
      const capRing = new THREE.TorusGeometry(0.0112, 0.0016, 5, hero ? 18 : 8); capRing.rotateY(Math.PI / 2); capRing.translate(0.0105, 0, 0);
      if (dir > 0) {
        // mirror the arm for the left crank (rotate 180 deg about X -> +Y)
        for (const gg of [arm, eye, flute]) gg.rotateX(Math.PI);
        // the cap must stay on the outboard side after mirroring
        for (const gg of [cap, capRing]) gg.rotateX(Math.PI);
      }
      g.push([mats.chrome, arm], [mats.chrome, boss], [mats.chrome, eye], [mats.chromeSoft, flute], [mats.chrome, cap], [mats.chrome, capRing]);
      return g;
    };
    for (const [mat, gg] of buildArm(-1)) { gg.translate(ARM_X, 0, 0); C.add(mat, gg); }
    for (const [mat, gg] of buildArm(1)) { gg.translate(-ARM_X, 0, 0); C.add(mat, gg); }
    // square-taper spindle + BB bearings visible between crank and cup
    const sp = new THREE.CylinderGeometry(0.0085, 0.0085, 0.128, 10); sp.rotateZ(Math.PI / 2); C.add(mats.steel, sp);
    for (const s of [-1, 1]) { const w = new THREE.CylinderGeometry(0.012, 0.012, 0.004, 12); w.rotateZ(Math.PI / 2); w.translate(s * (ARM_X + 0.0085), 0, 0); C.add(mats.chrome, w); }
    C.flush(crank, { cast: true, recv: true, name: 'crankArms' });
  }

  // ---------- pedals (children of crank, counter-rotated) ----------
  const mkPedal = (side) => {
    const p = new THREE.Group(); p.name = side > 0 ? 'pedalRight' : 'pedalLeft';
    p.position.set(side * BIKE.pedalX, -side * BIKE.crankLen, 0);
    const D = new Parts();
    // spindle + threaded shoulder
    const ax = new THREE.CylinderGeometry(0.0055, 0.0055, 0.068, 8); ax.rotateZ(Math.PI / 2); ax.translate(side * 0.002, 0, 0); D.add(mats.steel, ax);
    const th = new THREE.CylinderGeometry(0.0072, 0.0072, 0.012, 8); th.rotateZ(Math.PI / 2); th.translate(-side * 0.028, 0, 0); D.add(mats.steelDark, th);
    // rubber block
    const body = roundedBox(0.074, 0.019, 0.054, 0.004, 0.002, 2); body.rotateY(Math.PI / 2); D.add(mats.rubberDark, body);
    // ribs top & bottom
    for (const y of [-1, 1]) for (const z of [-0.022, 0, 0.022]) {
      D.add(mats.rubberDark, new THREE.BoxGeometry(0.050, 0.0026, 0.011).translate(0, y * 0.0108, z));
    }
    // chrome end plates
    for (const s of [1, -1]) {
      const pl = roundedBox(0.084, 0.028, 0.0045, 0.009, 0.0015, 2).rotateY(Math.PI / 2);
      pl.translate(s * 0.030, 0, 0); D.add(mats.chrome, pl);
    }
    // through bolts
    for (const z of [-0.031, 0.031]) {
      const b = new THREE.CylinderGeometry(0.0026, 0.0026, 0.068, 6); b.rotateZ(Math.PI / 2); b.translate(0, 0, z); D.add(mats.steel, b);
      const n = hexGeo(0.0045, 0.0035); n.rotateZ(Math.PI / 2); n.translate(side * 0.0335, 0, z); D.add(mats.chrome, n);
    }
    // amber reflectors: outer end + front/back
    const rEnd = roundedBox(0.038, 0.015, 0.0035, 0.005, 0.001, 1).rotateY(Math.PI / 2); rEnd.translate(side * 0.033, 0, 0); D.add(mats.reflectorAmber, rEnd);
    for (const z of [-0.0368, 0.0368]) {
      const r = roundedBox(0.032, 0.012, 0.003, 0.004, 0.0008, 1); r.translate(0, 0, z); D.add(mats.reflectorAmber, r);
    }
    // axle end cap
    const cap = new THREE.CylinderGeometry(0.0075, 0.0075, 0.003, 8); cap.rotateZ(Math.PI / 2); cap.translate(side * 0.0355, 0, 0); D.add(mats.chromeSoft, cap);
    D.flush(p, { cast: true, recv: true, name: 'pedal' });
    crank.add(p);
    return p;
  };
  const rightPedal = mkPedal(1), leftPedal = mkPedal(-1);
  return { rightPedal, leftPedal };
}

// ---------------------------------------------------------------------------
// Handlebar: stem, quill, swept-back bar, ribbed grips, brake levers, bell
// ---------------------------------------------------------------------------
const BAR_PTS = [[-0.318, 0.156, 0.148], [-0.285, 0.166, 0.125], [-0.245, 0.176, 0.055], [-0.15, 0.184, -0.035], [0, 0.184, -0.09], [0.15, 0.184, -0.035], [0.245, 0.176, 0.055], [0.285, 0.166, 0.125], [0.318, 0.156, 0.148]];
function buildHandlebar(mats, detail, handlebar) {
  const hero = detail === 'hero';
  const P = new Parts();
  const rad = hero ? 12 : 7, seg = hero ? 64 : 26;
  const a = new THREE.Vector3().subVectors(BIKE.headTop, BIKE.headBottom).normalize();
  // quill: rises along the steering axis from inside the head tube
  P.add(mats.chrome, segGeo(a.clone().multiplyScalar(-0.04), a.clone().multiplyScalar(0.122), 0.0122, hero ? 16 : 10));
  // expander bolt / quill top cap
  P.add(mats.chrome, segGeo(a.clone().multiplyScalar(0.122), a.clone().multiplyScalar(0.132), 0.0095, 10));
  P.add(mats.steelDark, hexGeo(0.006, 0.006).rotateX(Math.PI / 2).translate(0, 0.13, -0.052));
  // stem extension: from quill top forward/up to the bar clamp
  P.add(mats.chrome, tubePts([[0, 0.110, -0.0446], [0, 0.124, -0.040], [0, 0.148, -0.050], [0, 0.170, -0.073], [0, 0.184, -0.090]], 0.0124, hero ? 12 : 8, hero ? 18 : 8));
  // bar clamp collar + face plate + pinch bolts
  const collar = new THREE.CylinderGeometry(0.0195, 0.0195, 0.048, hero ? 20 : 10); collar.rotateZ(Math.PI / 2); collar.translate(0, 0.184, -0.09); P.add(mats.chrome, collar);
  P.add(mats.chrome, roundedBox(0.034, 0.012, 0.004, 0.003, 0.001, 1).translate(0, 0.184, -0.1115));
  for (const s of [-1, 1]) {
    const b = hexGeo(0.0048, 0.006); b.rotateX(Math.PI / 2); b.translate(s * 0.011, 0.198, -0.093); P.add(mats.steel, b);
  }
  // handlebar
  P.add(mats.chrome, tubePts(BAR_PTS, 0.0112, rad, seg));
  // grips (ribbed rubber, flange, end cap) + brake levers + bell
  for (const s of [-1, 1]) {
    const g0 = V3(s * 0.214, 0.178, 0.083), g1 = V3(s * 0.326, 0.155, 0.152);
    const dir = new THREE.Vector3().subVectors(g1, g0).normalize();
    const gc = g0.clone().addScaledVector(dir, 0.062);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
    // grip sleeve
    const sleeve = new THREE.CylinderGeometry(0.0182, 0.0192, 0.124, hero ? 18 : 10, 1); sleeve.applyQuaternion(q); sleeve.translate(gc.x, gc.y, gc.z); P.add(mats.grip, sleeve);
    // inner & outer flanges
    for (const [t, r, w] of [[-0.060, 0.0228, 0.007], [0.058, 0.0215, 0.006]]) {
      const fl = new THREE.CylinderGeometry(r, r, w, hero ? 18 : 10); fl.applyQuaternion(q); const c = gc.clone().addScaledVector(dir, t); fl.translate(c.x, c.y, c.z); P.add(mats.grip, fl);
    }
    // ribbed rings
    if (hero) for (let i = -4; i <= 4; i++) {
      const c = gc.clone().addScaledVector(dir, i * 0.012);
      const ring = new THREE.TorusGeometry(0.0188, 0.0013, 5, 16); ring.applyQuaternion(q); ring.translate(c.x, c.y, c.z); P.add(mats.grip, ring);
    }
    // end cap
    const endC = g1.clone().addScaledVector(dir, 0.006);
    const cap = new THREE.LatheGeometry([[0.0, 0.0], [0.0205, 0.0], [0.021, 0.003], [0.019, 0.008], [0.011, 0.011], [0.0, 0.0115]].map((p) => new THREE.Vector2(p[0], p[1])), hero ? 16 : 8);
    cap.applyQuaternion(q); cap.translate(endC.x, endC.y, endC.z); P.add(mats.grip, cap);
    // brake lever clamp on the bar just inboard of the grip
    const barC = new THREE.CatmullRomCurve3(BAR_PTS.map((p) => V3(p[0], p[1], p[2])));
    // find bar point nearest x = s*0.19
    const bp = V3(s * 0.190, 0.181, s > 0 ? 0.004 : 0.004);
    const tan = V3(s * 0.74, -0.06, 0.67).normalize();
    const band = new THREE.CylinderGeometry(0.0158, 0.0158, 0.02, hero ? 16 : 8); band.rotateZ(Math.PI / 2); band.rotateY(s > 0 ? 0.74 : -0.74);
    // orient band along bar tangent
    const bandQ = new THREE.Quaternion().setFromUnitVectors(UP, tan); band.applyQuaternion(bandQ); band.translate(bp.x, bp.y, bp.z); P.add(mats.chromeSoft, band);
    // lever perch + pivot
    const perch = roundedBox(0.024, 0.024, 0.024, 0.006, 0.002, 1); perch.translate(bp.x + s * 0.004, bp.y - 0.004, bp.z - 0.014); P.add(mats.chrome, perch);
    // lever blade
    const lpts = [[0.204, 0.180, 0.004], [0.236, 0.173, 0.044], [0.278, 0.162, 0.073], [0.312, 0.151, 0.088]].map(([x, y, z]) => V3(s * x, y, z));
    P.add(mats.chrome, tubePts(lpts, 0.0048, hero ? 8 : 5, hero ? 14 : 6));
    const tipS = new THREE.SphereGeometry(0.0062, hero ? 10 : 6, hero ? 8 : 5); tipS.scale(1, 0.7, 1.3); tipS.translate(lpts[3].x + s * 0.006, lpts[3].y - 0.001, lpts[3].z + 0.004); P.add(mats.chrome, tipS);
    const pivot = new THREE.CylinderGeometry(0.0062, 0.0062, 0.03, hero ? 12 : 6); pivot.rotateX(Math.PI / 2); pivot.translate(bp.x + s * 0.003, bp.y - 0.004, bp.z - 0.012); P.add(mats.chrome, pivot);
    // cable adjuster barrel on perch
    const adj = new THREE.CylinderGeometry(0.0058, 0.0052, 0.014, hero ? 10 : 6); adj.rotateX(0.9); adj.translate(bp.x + s * 0.008, bp.y + 0.007, bp.z - 0.002); P.add(mats.chrome, adj);
    // return spring nub
    const nub = new THREE.SphereGeometry(0.006, 8, 6); nub.translate(bp.x + s * 0.008, bp.y - 0.013, bp.z - 0.008); P.add(mats.steelDark, nub);
  }
  // --- bell on the left (chrome dome, base, thumb lever, mount) ---
  {
    const bx = -0.108, by = 0.184, bz = -0.050;
    // band clamp around bar
    const band = new THREE.TorusGeometry(0.0138, 0.0026, 6, hero ? 18 : 8); band.rotateY(Math.PI / 2); band.rotateZ(0.35); band.translate(bx, by, bz); P.add(mats.chromeSoft, band);
    const stem = new THREE.CylinderGeometry(0.006, 0.008, 0.012, 8); stem.translate(bx, by + 0.013, bz); P.add(mats.chromeSoft, stem);
    const base = new THREE.CylinderGeometry(0.0265, 0.0275, 0.007, hero ? 22 : 12); base.translate(bx, by + 0.022, bz); P.add(mats.chromeSoft, base);
    const dome = new THREE.SphereGeometry(0.0275, hero ? 22 : 12, hero ? 12 : 7, 0, TAU, 0, Math.PI * 0.56);
    dome.scale(1, 0.9, 1); dome.translate(bx, by + 0.025, bz); P.add(mats.chrome, dome);
    const rim = new THREE.TorusGeometry(0.0272, 0.0022, 6, hero ? 22 : 12); rim.rotateX(Math.PI / 2); rim.translate(bx, by + 0.0255, bz); P.add(mats.chrome, rim);
    const screw = new THREE.SphereGeometry(0.004, 8, 6); screw.translate(bx, by + 0.0512, bz); P.add(mats.chromeSoft, screw);
    // thumb lever
    const lever = roundedBox(0.026, 0.007, 0.008, 0.0025, 0.001, 1); lever.rotateY(-0.5); lever.rotateZ(-0.25); lever.translate(bx + 0.032, by + 0.024, bz + 0.014); P.add(mats.steelDark, lever);
    const knob = new THREE.SphereGeometry(0.0062, 8, 6); knob.translate(bx + 0.045, by + 0.022, bz + 0.024); P.add(mats.steelDark, knob);
  }
  P.flush(handlebar, { cast: true, recv: true, name: 'handlebar' });
}

// ---------------------------------------------------------------------------
// Saddle + seatpost clamp + springs
// ---------------------------------------------------------------------------
function helixGeo(coilR, wireR, turns, height, radial = 6, perTurn = 10) {
  const pts = [], n = Math.round(turns * perTurn);
  for (let i = 0; i <= n; i++) { const t = i / n, a = t * turns * TAU; pts.push(V3(Math.cos(a) * coilR, -t * height, Math.sin(a) * coilR)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, wireR, radial, false);
}
const SADDLE_STATIONS = [
  // z, halfWidth, topH, botH
  [-0.158, 0.007, 0.008, 0.007], [-0.150, 0.017, 0.014, 0.011], [-0.128, 0.024, 0.019, 0.015], [-0.095, 0.029, 0.023, 0.018],
  [-0.055, 0.036, 0.027, 0.021], [-0.012, 0.050, 0.031, 0.024], [0.028, 0.070, 0.034, 0.026], [0.062, 0.090, 0.037, 0.027],
  [0.088, 0.103, 0.038, 0.028], [0.107, 0.101, 0.036, 0.026], [0.121, 0.083, 0.030, 0.022], [0.130, 0.052, 0.021, 0.015], [0.134, 0.014, 0.007, 0.005],
];
const SADDLE_YMID = -0.007;
function buildSaddle(mats, detail, seat, root) {
  const hero = detail === 'hero';
  const P = new Parts();
  const RING = hero ? 18 : 10, ST = SADDLE_STATIONS.length;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < ST; i++) {
    const [z, w, ht, hb] = SADDLE_STATIONS[i];
    for (let j = 0; j < RING; j++) {
      const th = (j / RING) * TAU, c = Math.cos(th), s = Math.sin(th);
      const x = w * Math.sign(c) * Math.pow(Math.abs(c), 0.82);
      const y = SADDLE_YMID + (s >= 0 ? ht * Math.pow(s, 0.74) : -hb * Math.pow(-s, 0.86));
      pos.push(x, y, z); uv.push(j / RING * 2, (z + 0.16) / 0.30 * 2.2);
    }
  }
  for (let i = 0; i < ST - 1; i++) for (let j = 0; j < RING; j++) {
    const a = i * RING + j, b = i * RING + ((j + 1) % RING), c = (i + 1) * RING + j, d = (i + 1) * RING + ((j + 1) % RING);
    idx.push(a, c, b, b, c, d);
  }
  // end caps (nose & tail)
  for (const [i, flip] of [[0, true], [ST - 1, false]]) {
    const ci = pos.length / 3, [z] = SADDLE_STATIONS[i];
    pos.push(0, SADDLE_YMID, z + (flip ? -0.002 : 0.002)); uv.push(0.5, 0.5);
    for (let j = 0; j < RING; j++) { const a = i * RING + j, b = i * RING + ((j + 1) % RING); if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
  }
  const topG = new THREE.BufferGeometry();
  topG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  topG.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  topG.setIndex(idx);
  // make sure normals point outward
  topG.computeVertexNormals();
  {
    const p = topG.attributes.position, n = topG.attributes.normal;
    // sample top-centre vertex (station 6, ring index ~RING/4): check normal.y > 0
    let flipped = 0;
    for (let k = 0; k < n.count; k++) if (n.getY(k) > 0.3 && p.getY(k) > 0.02) flipped++;
    if (flipped < 10) {
      for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
      topG.setIndex(idx.slice()); topG.computeVertexNormals();
    }
  }
  P.add(mats.saddle, topG);
  // piping along the skirt line (world-z loop both sides)
  {
    const pts = [];
    for (let i = 0; i < ST; i++) { const [z, w] = SADDLE_STATIONS[i]; pts.push(V3(w + 0.0008, SADDLE_YMID + 0.0022, z)); }
    for (let i = ST - 1; i >= 0; i--) { const [z, w] = SADDLE_STATIONS[i]; pts.push(V3(-w - 0.0008, SADDLE_YMID + 0.0022, z)); }
    P.add(mats.saddlePipe, tubePts(pts, hero ? 0.0027 : 0.0023, hero ? 7 : 5, hero ? 96 : 40, true));
  }
  // top centre stitch seam (subtle)
  if (hero) {
    const pts = []; for (let i = 1; i < ST - 1; i++) { const [z, w, ht] = SADDLE_STATIONS[i]; pts.push(V3(0, SADDLE_YMID + ht * 0.985, z)); }
    P.add(mats.saddlePipe, tubePts(pts, 0.0014, 5, 30));
  }
  // chrome tacks along the rear skirt
  if (hero) for (const s of [-1, 1]) for (const [z, t] of [[0.068, 0.35], [0.088, 0.62], [0.107, 0.60]]) {
    // interpolate station width near z
    let w = 0.1; for (let i = 0; i < ST - 1; i++) { if (z >= SADDLE_STATIONS[i][0] && z <= SADDLE_STATIONS[i + 1][0]) { const a = SADDLE_STATIONS[i], b = SADDLE_STATIONS[i + 1]; w = lerp(a[1], b[1], (z - a[0]) / (b[0] - a[0])); break; } }
    const rv = new THREE.SphereGeometry(0.0028, 7, 5); rv.scale(1, 1, 1); rv.translate(s * (w * 0.985), SADDLE_YMID + 0.0005, z); P.add(mats.chrome, rv);
  }
  // plastic/fibre base pan + rails + springs + clamp
  for (const s of [-1, 1]) {
    // rails
    P.add(mats.chrome, tubePts([[s * 0.008, -0.030, -0.128], [s * 0.012, -0.040, -0.085], [s * 0.0135, -0.046, -0.03], [s * 0.014, -0.046, 0.012]], hero ? 0.0042 : 0.0036, hero ? 8 : 5, hero ? 16 : 6));
    P.add(mats.chrome, tubePts([[s * 0.014, -0.046, 0.012], [s * 0.030, -0.050, 0.048], [s * 0.050, -0.052, 0.078]], hero ? 0.0042 : 0.0036, hero ? 8 : 5, hero ? 14 : 6));
    // spring coil + end caps + lower support rod
    const spr = helixGeo(0.0125, hero ? 0.0027 : 0.0032, 5, 0.040, hero ? 7 : 5, hero ? 12 : 7);
    spr.translate(s * 0.050, -0.042, 0.080); P.add(mats.chrome, spr);
    for (const yy of [-0.041, -0.083]) {
      const cup = new THREE.CylinderGeometry(0.0138, 0.0138, 0.0045, hero ? 14 : 7); cup.translate(s * 0.050, yy, 0.080); P.add(mats.chromeSoft, cup);
    }
    P.add(mats.chromeSoft, segGeo(V3(s * 0.050, -0.085, 0.080), V3(s * 0.020, -0.058, 0.022), 0.0042, hero ? 8 : 5));
    // pan support arm
    P.add(mats.steelDark, segGeo(V3(s * 0.030, -0.030, 0.03), V3(s * 0.014, -0.044, 0.01), 0.004, 6));
  }
  // seatpost clamp block + bolts
  P.add(mats.chromeSoft, roundedBox(0.054, 0.026, 0.046, 0.006, 0.0025, 2).translate(0, -0.046, -0.018));
  P.add(mats.chrome, roundedBox(0.030, 0.022, 0.02, 0.005, 0.002, 2).translate(0, -0.040, -0.032));
  for (const s of [-1, 1]) {
    P.add(mats.steel, hexGeo(0.0055, 0.007).rotateZ(Math.PI / 2).translate(s * 0.030, -0.050, -0.018));
    P.add(mats.chrome, segGeo(V3(-0.035, -0.052, -0.018), V3(0.035, -0.052, -0.018), 0.0035, 6));
    const nut = hexGeo(0.007, 0.007); nut.rotateZ(Math.PI / 2); nut.translate(s * 0.033, -0.052, -0.018); P.add(mats.chromeSoft, nut);
  }
  P.flush(seat, { cast: true, recv: true, name: 'saddle' });
  // seatpost (chrome, from seat tube into clamp)
  const SP = new Parts();
  SP.add(mats.chrome, segGeo(V3(0, 0.786, 0.270), V3(0, 0.887, 0.3105), 0.0122, hero ? 18 : 10));
  SP.add(mats.steelDark, segGeo(V3(0, 0.800, 0.2755), V3(0, 0.812, 0.2805), 0.0127, hero ? 18 : 10)); // seatpost collar line
  SP.flush(root, { cast: true, recv: true, name: 'seatpost' });
}

// ---------------------------------------------------------------------------
// Fenders (swept double-wall sheet with rolled edges, centre rib, stays)
// ---------------------------------------------------------------------------
function fenderSurface(center, Rf, halfW, crown, t0, t1, arcN, acrossN, off, flip) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= arcN; i++) {
    const t = lerp(t0, t1, i / arcN);
    for (let j = 0; j <= acrossN; j++) {
      const u = -1 + (2 * j) / acrossN;
      const r = Rf + crown * Math.cos(u * Math.PI * 0.5) + off;
      pos.push(halfW * u, center.y + r * Math.sin(t), center.z - r * Math.cos(t));
      uv.push(u * 0.25 + 0.5, i / arcN);
    }
  }
  for (let i = 0; i < arcN; i++) for (let j = 0; j < acrossN; j++) {
    const a = i * (acrossN + 1) + j, b = (i + 1) * (acrossN + 1) + j, c = i * (acrossN + 1) + j + 1, d = (i + 1) * (acrossN + 1) + j + 1;
    if (!flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const FENDER = { Rf: 0.364, halfW: 0.033, crown: 0.011, thick: 0.0026 };
function fenderPoint(center, t, u, extra = 0) {
  const r = FENDER.Rf + FENDER.crown * Math.cos(u * Math.PI * 0.5) + extra;
  return V3(FENDER.halfW * u, center.y + r * Math.sin(t), center.z - r * Math.cos(t));
}
function buildFenders(mats, detail, group, frontHub, rearHub) {
  const hero = detail === 'hero';
  const P = new Parts();
  const arcN = hero ? 44 : 16, acrossN = hero ? 8 : 4;
  const F = FENDER;
  // ---- front fender ----
  const ft0 = -0.42, ft1 = 2.58;
  P.add(mats.paint, fenderSurface(frontHub, F.Rf, F.halfW, F.crown, ft0, ft1, arcN, acrossN, 0, false));
  P.add(mats.paintDark, fenderSurface(frontHub, F.Rf, F.halfW, F.crown, ft0, ft1, arcN, acrossN, -F.thick, true));
  // ---- rear fender ----
  const rt0 = -0.30, rt1 = 3.42;
  P.add(mats.paint, fenderSurface(rearHub, F.Rf, F.halfW, F.crown, rt0, rt1, arcN, acrossN, 0, false));
  P.add(mats.paintDark, fenderSurface(rearHub, F.Rf, F.halfW, F.crown, rt0, rt1, arcN, acrossN, -F.thick, true));
  // rolled edges + centre rib (hero gets fine tubes; standard fewer segments)
  for (const [center, t0, t1] of [[frontHub, ft0, ft1], [rearHub, rt0, rt1]]) {
    const n = hero ? 26 : 9;
    for (const u of [-1, 1]) {
      const pts = []; for (let i = 0; i <= n; i++) pts.push(fenderPoint(center, lerp(t0, t1, i / n), u, -0.0006));
      P.add(mats.paint, tubePts(pts, 0.0023, hero ? 6 : 4, n * 2));
    }
    const ribPts = []; for (let i = 0; i <= n; i++) ribPts.push(fenderPoint(center, lerp(t0 + 0.04, t1 - 0.04, i / n), 0, 0.0008));
    P.add(mats.paint, tubePts(ribPts, 0.0028, hero ? 7 : 4, n * 2));
    // rolled end lips
    for (const t of [t0, t1]) {
      const pts = []; for (let j = 0; j <= 6; j++) pts.push(fenderPoint(center, t, -1 + j / 3, -0.0005));
      P.add(mats.paint, tubePts(pts, 0.0024, hero ? 6 : 4, 8));
    }
  }
  // front fender stays (from fork eyelets to front edge) + bolts/rivets
  for (const s of [-1, 1]) {
    const tip = fenderPoint(frontHub, -0.30, s * 0.90, -0.002);
    P.add(mats.steel, segGeo(V3(s * 0.051, 0.323, -0.556), tip, 0.0026, hero ? 7 : 5));
    const bolt = hexGeo(0.0055, 0.005); bolt.rotateZ(Math.PI / 2); bolt.translate(s * (0.0535), 0.323, -0.556); P.add(mats.chrome, bolt);
    P.add(mats.chromeSoft, segGeo(tip.clone().add(V3(-s * 0.006, 0, 0)), tip.clone().add(V3(s * 0.002, 0, 0)), 0.004, 7));
    // rear stays (two per side: front-upper and rear)
    for (const t of [1.12, 2.56]) {
      const tipR = fenderPoint(rearHub, t, s * 0.93, -0.002);
      P.add(mats.steel, segGeo(V3(s * 0.062, 0.322, 0.568), tipR, 0.0026, hero ? 7 : 5));
      P.add(mats.chromeSoft, segGeo(tipR.clone().add(V3(-s * 0.006, 0, 0)), tipR.clone().add(V3(s * 0.002, 0, 0)), 0.004, 7));
    }
    const boltR = hexGeo(0.0055, 0.005); boltR.rotateZ(Math.PI / 2); boltR.translate(s * 0.0645, 0.322, 0.568); P.add(mats.chrome, boltR);
  }
  // small oval sticker on the rear fender (subtle)
  {
    const t = 1.82, rdir = V3(0, Math.sin(t), -Math.cos(t)), tang = V3(0, Math.cos(t), Math.sin(t));
    const p = fenderPoint(rearHub, t, 0, F.crown + 0.0008);
    const g = new THREE.PlaneGeometry(0.052, 0.026);
    g.applyQuaternion(basisQuat(tang, rdir)); g.translate(p.x + 0.003, p.y, p.z);
    // face outward on the +X side? sticker lies on top centre, facing radial
    P.add(mats.sticker, g);
  }
  P.flush(group, { cast: true, recv: true, name: 'fenders' });
}

// ---------------------------------------------------------------------------
// Rear rack (flat rails, legs, struts, spring clamp), reflector, plate
// ---------------------------------------------------------------------------
function buildRack(mats, detail, group) {
  const hero = detail === 'hero';
  const P = new Parts();
  const rad = hero ? 8 : 5;
  const yT = 0.742, xr = 0.072, z0 = 0.435, z1 = 0.895;
  for (const s of [-1, 1]) {
    // outer side rails
    P.add(mats.chrome, tubePts([[s * xr, yT - 0.010, z0 - 0.01], [s * xr, yT - 0.002, z0 + 0.05], [s * xr, yT, 0.60], [s * xr, yT, z1 - 0.01], [s * (xr - 0.006), yT + 0.005, z1 + 0.022]], 0.0056, rad, hero ? 22 : 8));
    // legs down to rear axle eyelets
    P.add(mats.chrome, tubePts([[s * 0.070, 0.352, 0.556], [s * 0.070, 0.46, 0.552], [s * 0.070, 0.60, 0.565], [s * 0.070, yT - 0.004, 0.605]], 0.0056, rad, hero ? 18 : 7));
    // front mount struts to seat cluster
    P.add(mats.chrome, tubePts([[s * xr, yT - 0.003, 0.452], [s * 0.058, yT + 0.014, 0.36], [s * 0.030, 0.778, 0.278]], 0.0048, rad, hero ? 16 : 6));
    // flat top rails (longitudinal)
    for (const x of [0.022, 0.058]) {
      P.add(mats.chrome, new THREE.BoxGeometry(0.015, 0.0042, 0.485).translate(s * x, yT + 0.0025, (z0 + z1) / 2 - 0.004));
    }
    // small vertical hangers between side rail & outer flat bar
    for (const z of [0.47, 0.60, 0.74, 0.86]) P.add(mats.chrome, segGeo(V3(s * xr, yT, z), V3(s * 0.058, yT + 0.002, z), 0.0036, 5));
    // axle mounting tabs
    P.add(mats.chromeSoft, roundedBox(0.022, 0.02, 0.005, 0.005, 0.0012, 1).rotateY(Math.PI / 2).translate(s * 0.0625, 0.352, 0.56));
    boltX(P, mats.chrome, [s * 0.065, 0.352, 0.56], s, 0.005, 0.005);
  }
  // rear curved loop (two tubes: upper & lower)
  for (const [yy, zz, r] of [[yT + 0.005, z1 + 0.044, 0.0056], [yT - 0.028, z1 + 0.018, 0.0046]]) {
    P.add(mats.chrome, tubePts([[-xr + 0.006, yy, z1 - 0.006], [-xr * 0.74, yy, zz - 0.006], [-xr * 0.38, yy, zz], [0, yy, zz + 0.002], [xr * 0.38, yy, zz], [xr * 0.74, yy, zz - 0.006], [xr - 0.006, yy, z1 - 0.006]], r, rad, hero ? 20 : 8));
  }
  // cross tubes
  for (const [z, y, r] of [[0.452, yT - 0.004, 0.0048], [0.535, yT - 0.002, 0.0042], [0.66, yT - 0.002, 0.0042], [0.79, yT - 0.002, 0.0042], [0.888, yT, 0.0048], [0.72, yT - 0.028, 0.0042], [0.56, yT - 0.028, 0.0042]]) {
    P.add(mats.chrome, segGeo(V3(-xr, y, z), V3(xr, y, z), r, hero ? 7 : 5));
  }
  // vertical rods at the rear loop corners
  for (const s of [-1, 1]) {
    P.add(mats.chrome, segGeo(V3(s * (xr - 0.006), yT - 0.028, z1 + 0.01), V3(s * (xr - 0.008), yT + 0.005, z1 + 0.02), 0.004, 6));
    P.add(mats.chrome, segGeo(V3(s * (xr - 0.004), yT - 0.026, 0.60), V3(s * xr, yT, 0.60), 0.0048, 6));
  }
  // spring clamp: flat plate hinged at rear, coil spring in the middle
  {
    const yC = yT + 0.013, zC = 0.846;
    const plate = roundedBox(0.054, 0.118, 0.005, 0.014, 0.0015, 2).rotateX(-Math.PI / 2);
    plate.translate(0, yC, zC);
    P.add(mats.chrome, plate);
    // hinge barrel + pin
    const hinge = new THREE.CylinderGeometry(0.006, 0.006, 0.062, 10); hinge.rotateZ(Math.PI / 2); hinge.translate(0, yC + 0.001, zC + 0.056); P.add(mats.chrome, hinge);
    P.add(mats.steel, segGeo(V3(-0.038, yC + 0.001, zC + 0.056), V3(0.038, yC + 0.001, zC + 0.056), 0.003, 6));
    // hinge brackets down to rails
    for (const s of [-1, 1]) P.add(mats.chromeSoft, segGeo(V3(s * 0.024, yC, zC + 0.056), V3(s * 0.03, yT, zC + 0.056), 0.004, 6));
    // coil spring under plate around cross tube (axis X)
    const spr = helixGeo(0.0078, hero ? 0.0022 : 0.0026, 6, 0.044, hero ? 6 : 4, hero ? 10 : 6);
    spr.rotateZ(-Math.PI / 2); spr.translate(0.022, yT + 0.017, 0.812); P.add(mats.steel, spr);
    // grip loop at front of clamp
    P.add(mats.chrome, tubePts([[-0.020, yC + 0.004, zC - 0.056], [-0.018, yC + 0.015, zC - 0.072], [0, yC + 0.018, zC - 0.078], [0.018, yC + 0.015, zC - 0.072], [0.020, yC + 0.004, zC - 0.056]], 0.0032, hero ? 7 : 4, hero ? 14 : 6));
    // rubber pads under plate
    for (const s of [-1, 1]) P.add(mats.rubberDark, new THREE.BoxGeometry(0.018, 0.004, 0.085).translate(s * 0.032, yT + 0.007, zC));
  }
  // mounting bracket bolts to seat stay bridge / seat collar
  for (const s of [-1, 1]) boltX(P, mats.chrome, [s * 0.029, 0.778, 0.272], s, 0.0045, 0.005);

  // ---- rear reflector (red, subtle emissive) with bezel + bracket ----
  {
    const y = 0.698, z = 0.945, tilt = -0.14;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0));
    const body = roundedBox(0.074, 0.048, 0.012, 0.009, 0.004, 2); body.applyQuaternion(q); body.translate(0, y, z); P.add(mats.chromeSoft, body);
    const lens = roundedBox(0.062, 0.036, 0.008, 0.007, 0.003, 2); lens.applyQuaternion(q); lens.translate(0, y + 0.001, z + 0.006); P.add(mats.reflector, lens);
    // lens prism bars
    for (const dx of [-0.018, 0, 0.018]) {
      const bar = new THREE.BoxGeometry(0.004, 0.03, 0.002); bar.applyQuaternion(q); bar.translate(dx, y + 0.001, z + 0.0105); P.add(mats.reflector, bar);
    }
    // bracket arm up to rack rear loop
    P.add(mats.steel, segGeo(V3(0, y + 0.022, z - 0.004), V3(0, 0.722, 0.925), 0.0042, 6));
    P.add(mats.chrome, segGeo(V3(-0.03, 0.722, 0.928), V3(0.03, 0.722, 0.928), 0.0042, 6));
    boltX(P, mats.chrome, [0.026, 0.722, 0.928], 1, 0.005, 0.004);
  }

  // ---- registration plate (faded, hanging behind the seat tube below the rack) ----
  {
    const y = 0.565, z = 0.875;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.16, 0, 0));
    const frame = roundedBox(0.126, 0.086, 0.005, 0.008, 0.002, 2); frame.applyQuaternion(q); frame.translate(0, y, z - 0.003); P.add(mats.rubberDark, frame);
    const plate = new THREE.PlaneGeometry(0.118, 0.077); plate.applyQuaternion(q); plate.translate(0, y, z + 0.001);
    P.add(mats.plate, plate);
    // hanger wires to rack
    for (const s of [-1, 1]) P.add(mats.steel, segGeo(V3(s * 0.036, y + 0.034, z - 0.011), V3(s * 0.052, 0.728, 0.835), 0.0022, 5));
    P.add(mats.chrome, segGeo(V3(-0.056, 0.728, 0.835), V3(0.056, 0.728, 0.835), 0.003, 6));
  }
  P.flush(group, { cast: true, recv: true, name: 'rack' });
}

// ---------------------------------------------------------------------------
// Front wire basket (rounded-rect welded wire, raised on a front rack above the fender)
// ---------------------------------------------------------------------------
function rrectPerimeter(N, hw, hz, r) {
  const ax = hw - r, az = hz - r, arc = r * Math.PI / 2;
  const segs = [
    { len: 2 * az, f: (s) => [hw, -az + s] },
    { len: arc, f: (s) => { const a = s / r; return [ax + r * Math.cos(a), az + r * Math.sin(a)]; } },
    { len: 2 * ax, f: (s) => [ax - s, hz] },
    { len: arc, f: (s) => { const a = Math.PI / 2 + s / r; return [-ax + r * Math.cos(a), az + r * Math.sin(a)]; } },
    { len: 2 * az, f: (s) => [-hw, az - s] },
    { len: arc, f: (s) => { const a = Math.PI + s / r; return [-ax + r * Math.cos(a), -az + r * Math.sin(a)]; } },
    { len: 2 * ax, f: (s) => [-ax + s, -hz] },
    { len: arc, f: (s) => { const a = 1.5 * Math.PI + s / r; return [ax + r * Math.cos(a), -az + r * Math.sin(a)]; } },
  ];
  const L = segs.reduce((a, b) => a + b.len, 0), out = [];
  for (let i = 0; i < N; i++) {
    let s = (i / N) * L;
    for (const sg of segs) { if (s <= sg.len) { out.push(sg.f(s)); break; } s -= sg.len; }
  }
  return { pts: out, L };
}
function buildBasket(mats, detail, group) {
  const hero = detail === 'hero';
  const P = new Parts();
  const B = BIKE.basket;
  // The wire floor sits on the front rack, above the fender crown (BIKE.basket.bottom is the tyre-top datum).
  const yB = 0.740, yT = B.top, cz = (B.zFront + B.zBack) / 2;
  const hwT = B.halfW, hzT = (B.zBack - B.zFront) / 2, hwB = hwT * 0.84, hzB = hzT * 0.84;
  const rT = 0.036, rB = 0.026;
  const prof = (v) => ({ hw: lerp(hwB, hwT, v), hz: lerp(hzB, hzT, v), r: lerp(rB, rT, v), y: lerp(yB, yT, v) });

  // vertical wires
  const nV = hero ? 46 : 26;
  const topP = rrectPerimeter(nV, hwT, hzT, rT).pts, botP = rrectPerimeter(nV, hwB, hzB, rB).pts;
  for (let i = 0; i < nV; i++) {
    P.add(mats.chromeSoft, segGeo(V3(botP[i][0], yB, cz + botP[i][1]), V3(topP[i][0], yT, cz + topP[i][1]), 0.0021, hero ? 5 : 4));
  }
  // horizontal rings (bottom ring, 6 rings, reinforced top rim)
  const levels = hero ? [0, 0.13, 0.27, 0.41, 0.55, 0.69, 0.82, 0.93] : [0, 0.25, 0.5, 0.75, 0.93];
  const nR = hero ? 56 : 28;
  for (const v of levels) {
    const pr = prof(v), pts = rrectPerimeter(nR, pr.hw, pr.hz, pr.r).pts;
    const rr = v === 0 ? 0.0034 : 0.0021;
    for (let i = 0; i < nR; i++) {
      const a = pts[i], b = pts[(i + 1) % nR];
      P.add(mats.chromeSoft, segGeo(V3(a[0], pr.y, cz + a[1]), V3(b[0], pr.y, cz + b[1]), rr, hero ? 5 : 4));
    }
  }
  // top rolled rim wire (thicker)
  {
    const nRim = hero ? 72 : 36, pts = rrectPerimeter(nRim, hwT, hzT, rT).pts;
    for (let i = 0; i < nRim; i++) {
      const a = pts[i], b = pts[(i + 1) % nRim];
      P.add(mats.chrome, segGeo(V3(a[0], yT, cz + a[1]), V3(b[0], yT, cz + b[1]), 0.0050, hero ? 8 : 5));
    }
    // second decorative wire just below rim
    const pts2 = rrectPerimeter(hero ? 40 : 20, lerp(hwB, hwT, 0.965), lerp(hzB, hzT, 0.965), lerp(rB, rT, 0.965)).pts;
    for (let i = 0; i < pts2.length; i++) {
      const a = pts2[i], b = pts2[(i + 1) % pts2.length];
      P.add(mats.chromeSoft, segGeo(V3(a[0], lerp(yB, yT, 0.965), cz + a[1]), V3(b[0], lerp(yB, yT, 0.965), cz + b[1]), 0.0028, hero ? 5 : 4));
    }
  }
  // floor grid
  const nx = hero ? 9 : 5, nz = hero ? 7 : 4;
  for (let i = 0; i < nx; i++) {
    const x = lerp(-hwB + 0.012, hwB - 0.012, i / (nx - 1));
    const dx = Math.abs(x) - (hwB - rB), zMax = dx > 0 ? (hzB - rB) + Math.sqrt(Math.max(0, rB * rB - dx * dx)) : hzB;
    P.add(mats.chromeSoft, segGeo(V3(x, yB + 0.001, cz - zMax + 0.004), V3(x, yB + 0.001, cz + zMax - 0.004), 0.0020, hero ? 5 : 4));
  }
  for (let i = 0; i < nz; i++) {
    const z = lerp(-hzB + 0.012, hzB - 0.012, i / (nz - 1));
    const dz = Math.abs(z) - (hzB - rB), xMax = dz > 0 ? (hwB - rB) + Math.sqrt(Math.max(0, rB * rB - dz * dz)) : hwB;
    P.add(mats.chromeSoft, segGeo(V3(-xMax + 0.004, yB + 0.0028, cz + z), V3(xMax - 0.004, yB + 0.0028, cz + z), 0.0020, hero ? 5 : 4));
  }
  // flat support straps under floor
  for (const s of [-1, 1]) P.add(mats.chromeSoft, new THREE.BoxGeometry(0.014, 0.003, 2 * hzB - 0.02).translate(s * 0.048, yB - 0.004, cz));

  // --- front rack platform under the basket + brackets to fork crown / head tube / fork struts ---
  const yP = yB - 0.014;
  for (const s of [-1, 1]) {
    // side rails of the mini rack
    P.add(mats.chromeSoft, tubePts([[s * 0.088, yP - 0.008, -0.50], [s * 0.090, yP, -0.535], [s * 0.090, yP, -0.70], [s * 0.082, yP + 0.003, -0.752]], 0.0042, hero ? 7 : 4, hero ? 14 : 6));
    // platform cross bars
    for (const z of [-0.735, -0.64, -0.545]) P.add(mats.chromeSoft, new THREE.BoxGeometry(0.182, 0.004, 0.016).translate(0, yP, z));
    // struts from fork blade clamps up to platform sides
    P.add(mats.chromeSoft, tubePts([[s * 0.052, 0.405, -0.506], [s * 0.080, 0.52, -0.56], [s * 0.096, 0.66, -0.63], [s * 0.090, yP, -0.66]], 0.0042, hero ? 7 : 4, hero ? 18 : 7));
    // clamp collar on fork blade + bolt
    P.add(mats.chromeSoft, roundedBox(0.03, 0.014, 0.024, 0.005, 0.0012, 1).rotateY(Math.PI / 2).translate(s * 0.0535, 0.405, -0.506));
    boltX(P, mats.chrome, [s * 0.056, 0.405, -0.496], s, 0.0048, 0.004);
    // bolts joining platform to basket bottom straps
    for (const z of [-0.72, -0.56]) {
      const b = hexGeo(0.0045, 0.004).rotateX(Math.PI / 2); b.translate(s * 0.048, yP + 0.003, z); P.add(mats.chrome, b);
    }
  }
  // centre bracket from fork crown bolt up to platform rear edge
  P.add(mats.chromeSoft, tubePts([[0, 0.647, -0.405], [0, 0.655, -0.432], [0, 0.688, -0.472], [0, 0.716, -0.505], [0, yP - 0.002, -0.532]], 0.0056, hero ? 8 : 5, hero ? 16 : 7));
  P.add(mats.chromeSoft, roundedBox(0.06, 0.02, 0.006, 0.005, 0.0015, 1).rotateX(0.4).translate(0, 0.648, -0.407));
  P.add(mats.chrome, hexGeo(0.0072, 0.006).rotateX(Math.PI / 2).translate(0, 0.648, -0.412));
  // small U-shaped top hooks from basket rear rim to stem/head area? (deck stays on rack)
  P.flush(group, { cast: true, recv: true, name: 'basket' });
  // basket wires shouldn't throw heavy shadows: merged mesh cast=true only for rim/platform is fine (keep cast).
}

// ---------------------------------------------------------------------------
// Front dynamo lamp + bottle dynamo on the fork
// ---------------------------------------------------------------------------
function buildLamp(mats, detail, group) {
  const hero = detail === 'hero';
  const P = new Parts();
  const lx = 0.050, ly = 0.674, lz = -0.450;
  // bullet body
  const prof = [[0.004, 0.0], [0.014, 0.003], [0.024, 0.010], [0.029, 0.024], [0.032, 0.046], [0.035, 0.062], [0.037, 0.069], [0.037, 0.076], [0.034, 0.079], [0.0318, 0.076], [0.031, 0.068]];
  const body = latheX(prof, hero ? 24 : 12); body.rotateY(Math.PI / 2); body.translate(lx, ly, lz); P.add(mats.chrome, body);
  // slight highlight band around body
  const band = new THREE.TorusGeometry(0.0305, 0.0022, 6, hero ? 22 : 10); band.translate(lx, ly, lz - 0.030); P.add(mats.chromeSoft, band);
  // lens bezel + glass dome + reflector bowl + bulb
  const bez = new THREE.TorusGeometry(0.0345, 0.0034, 7, hero ? 24 : 12); bez.translate(lx, ly, lz - 0.079); P.add(mats.chrome, bez);
  const lens = new THREE.SphereGeometry(0.0315, hero ? 24 : 12, hero ? 10 : 6, 0, TAU, 0, Math.PI * 0.36);
  lens.rotateX(-Math.PI / 2); lens.scale(1, 0.62, 1); lens.translate(lx, ly, lz - 0.074); P.add(mats.lens, lens);
  // parabolic reflector inside (visible through lens)
  const bowl = latheX([[0.0, 0.014], [0.012, 0.010], [0.022, 0.004], [0.028, 0.0]], hero ? 20 : 10); bowl.rotateY(Math.PI / 2); bowl.translate(lx, ly, lz - 0.064); P.add(mats.chrome, bowl);
  const bulb = new THREE.SphereGeometry(0.0062, 10, 7); bulb.scale(1, 1, 1.35); bulb.translate(lx, ly, lz - 0.062); P.add(mats.lens, bulb);
  // bracket strap from fork crown bolt to lamp + clamp band
  P.add(mats.steelDark, tubePts([[0.008, 0.649, -0.401], [0.026, 0.651, -0.426], [0.045, 0.656, -0.446], [lx, 0.660, -0.460]], 0.0044, hero ? 7 : 4, hero ? 14 : 6));
  const clamp = new THREE.TorusGeometry(0.0288, 0.0030, 6, hero ? 20 : 10); clamp.translate(lx, ly, lz - 0.016); P.add(mats.steelDark, clamp);
  P.add(mats.steelDark, new THREE.BoxGeometry(0.012, 0.016, 0.012).translate(lx, ly - 0.030, lz - 0.016));
  boltX(P, mats.steel, [lx + 0.008, ly - 0.034, lz - 0.016], 1, 0.004, 0.004);
  // bottle dynamo on right fork blade touching the tyre sidewall
  {
    const dBody = segGeo(V3(0.071, 0.585, -0.412), V3(0.071, 0.655, -0.426), 0.0125, hero ? 14 : 8); P.add(mats.chrome, dBody);
    P.add(mats.chromeSoft, segGeo(V3(0.071, 0.582, -0.411), V3(0.071, 0.588, -0.4125), 0.0142, hero ? 14 : 8));
    P.add(mats.chromeSoft, segGeo(V3(0.071, 0.652, -0.425), V3(0.071, 0.660, -0.427), 0.0142, hero ? 14 : 8));
    // shaft + knurled roller wheel on the tyre
    const shaft = new THREE.CylinderGeometry(0.0032, 0.0032, 0.036, 6); shaft.rotateZ(Math.PI / 2); shaft.translate(0.044, 0.621, -0.419); P.add(mats.steel, shaft);
    const roll = new THREE.CylinderGeometry(0.0115, 0.0115, 0.011, hero ? 16 : 8); roll.rotateZ(Math.PI / 2); roll.translate(0.0325, 0.621, -0.419); P.add(mats.steelDark, roll);
    // clamp to fork blade + bolt
    P.add(mats.chromeSoft, roundedBox(0.03, 0.03, 0.016, 0.006, 0.0015, 1).rotateY(Math.PI / 2).translate(0.061, 0.62, -0.417));
    boltX(P, mats.chrome, [0.066, 0.62, -0.404], 1, 0.0045, 0.004);
    // dynamo wire to lamp
    P.add(mats.cable, tubePts([[0.071, 0.658, -0.427], [0.073, 0.676, -0.436], [0.066, 0.686, -0.446], [0.056, 0.682, -0.452]], 0.0021, 5, hero ? 12 : 5));
  }
  P.flush(group, { cast: true, recv: true, name: 'lamp' });
}

// ---------------------------------------------------------------------------
// Kickstand (left chainstay, flat steel leg with foot; folded / half-down)
// ---------------------------------------------------------------------------
function buildKickstand(mats, detail) {
  const hero = detail === 'hero';
  const g = new THREE.Group(); g.name = 'kickstand';
  g.position.set(-0.064, 0.292, 0.315);
  const P = new Parts();
  // clamp bracket around the left chainstay + pivot bolt
  P.add(mats.steelDark, roundedBox(0.036, 0.032, 0.022, 0.008, 0.002, 1).translate(0.004, 0.004, 0.004));
  const piv = new THREE.CylinderGeometry(0.0145, 0.0145, 0.026, hero ? 18 : 10); piv.rotateZ(Math.PI / 2); piv.translate(-0.004, 0, 0); P.add(mats.chromeSoft, piv);
  const pb = hexGeo(0.0075, 0.006); pb.rotateZ(Math.PI / 2); pb.translate(-0.019, 0, 0); P.add(mats.chrome, pb);
  const pb2 = hexGeo(0.0075, 0.006); pb2.rotateZ(Math.PI / 2); pb2.translate(0.013, 0, 0); P.add(mats.chrome, pb2);
  // flat steel leg with slight taper
  const leg = roundedBox(0.026, 0.322, 0.0075, 0.009, 0.0018, 2).rotateY(Math.PI / 2);
  leg.translate(0, -0.160, 0); P.add(mats.steelDark, leg);
  // raised centre rib on leg
  P.add(mats.steel, roundedBox(0.008, 0.255, 0.003, 0.003, 0.0008, 1).rotateY(Math.PI / 2).translate(-0.005, -0.148, 0));
  // foot (rubber shoe + steel cap)
  P.add(mats.steel, roundedBox(0.03, 0.026, 0.02, 0.006, 0.002, 1).translate(0, -0.310, 0.002));
  P.add(mats.rubberDark, roundedBox(0.034, 0.014, 0.026, 0.005, 0.002, 2).translate(0, -0.326, 0.004));
  // folding spring nub
  P.add(mats.steel, new THREE.CylinderGeometry(0.005, 0.005, 0.018, 8).rotateX(Math.PI / 2).translate(0.006, 0.012, -0.016));
  P.flush(g, { cast: true, recv: true, name: 'kickstand' });
  return g;
}

// ---------------------------------------------------------------------------
// Subtle wear: small rust specks at joints + tiny paint chips (hero mostly)
// ---------------------------------------------------------------------------
function addWear(mats, group, detail) {
  const hero = detail === 'hero';
  const P = new Parts();
  const specks = [
    // x, y, z, radius, kind (0 rust, 1 paint chip)
    [0.041, 0.272, 0.095, 0.0035, 0], [0.024, 0.300, 0.050, 0.0028, 0], [-0.036, 0.276, 0.105, 0.0030, 0],
    [0.061, 0.352, 0.566, 0.0038, 0], [-0.061, 0.356, 0.572, 0.0032, 0], [0.058, 0.330, 0.540, 0.0030, 0],
    [0.055, 0.372, -0.506, 0.0034, 0], [-0.055, 0.364, -0.508, 0.0030, 0], [0.061, 0.340, -0.556, 0.0028, 0],
    [0.021, 0.655, -0.386, 0.0030, 0], [-0.022, 0.640, -0.390, 0.0026, 0], [0.018, 0.779, 0.264, 0.0028, 0],
    [0.030, 0.742, 0.252, 0.0032, 1], [-0.029, 0.742, 0.250, 0.0028, 1], [0.045, 0.298, 0.048, 0.0030, 1],
    [0.060, 0.742, 0.470, 0.0028, 0], [-0.078, 0.742, 0.888, 0.0026, 0], [0.063, 0.420, 0.550, 0.0024, 0],
    [0.150, 0.752, -0.62, 0.0022, 0], [-0.135, 0.742, -0.60, 0.0022, 0], [0.02, 0.672, -0.515, 0.0022, 0],
  ];
  const list = hero ? specks : specks.filter((_, i) => i % 3 === 0);
  for (const [x, y, z, r, kind] of list) {
    const g = new THREE.SphereGeometry(r, 6, 4); g.scale(1.25, 0.55, 1.25); g.rotateZ(kind ? 0.4 : 0.1); g.translate(x, y, z);
    P.add(kind ? mats.steel : mats.rust, g);
  }
  P.flush(group, { cast: false, recv: false, name: 'wear' });
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------
export function buildBicycle({ frameColor = 0x2c4a45, basket = true, fenders = true, frameStyle = 'stepthrough', detail = 'standard' } = {}) {
  const d = detail === 'hero' ? 'hero' : 'standard';
  const mats = makeMaterials(frameColor);
  const group = new THREE.Group(); group.name = 'bicycle';
  const { frontHub, rearHub, bb, steerPivot, saddle } = BIKE;

  // wheels (+ freewheel cog on the rear wheel)
  const rear = buildWheel(mats, false, d); rear.position.copy(rearHub); group.add(rear);
  const front = buildWheel(mats, true, d); front.position.copy(frontHub); group.add(front);

  // frame
  const frameG = new THREE.Group(); frameG.name = 'frame'; group.add(frameG);
  const { P: frameP } = buildFrame(mats, d, frameG, frameStyle);
  frameP.flush(frameG, { cast: true, recv: true, name: 'frame' });

  // fork
  const forkG = new THREE.Group(); forkG.name = 'fork'; group.add(forkG);
  const { P: forkP } = buildFork(mats, d, forkG);
  forkP.flush(forkG, { cast: true, recv: true, name: 'fork' });

  // handlebar + cables
  const handlebar = new THREE.Group(); handlebar.name = 'handlebar'; handlebar.position.copy(steerPivot); group.add(handlebar);
  buildHandlebar(mats, d, handlebar);
  buildCables(mats, d, group, handlebar);

  // drivetrain
  const crank = new THREE.Group(); crank.name = 'crank'; crank.position.copy(bb); group.add(crank);
  const { rightPedal, leftPedal } = buildDrivetrain(mats, d, group, crank, rear);

  // saddle + seatpost
  const seat = new THREE.Group(); seat.name = 'saddle'; seat.position.copy(saddle); group.add(seat);
  buildSaddle(mats, d, seat, group);

  // kickstand
  const kickstand = buildKickstand(mats, d);
  kickstand.rotation.x = -1.2;
  group.add(kickstand);

  // fenders, rack, basket, lamp, wear
  if (fenders) buildFenders(mats, d, group, frontHub, rearHub);
  buildRack(mats, d, group);
  if (basket) buildBasket(mats, d, group);
  buildLamp(mats, d, group);
  addWear(mats, group, d);

  return {
    group, wheels: { front, rear }, crank, pedals: [leftPedal, rightPedal], handlebar, handlebarSteer: handlebar,
    seat, kickstand, materials: mats, detail: d,
    setCrankAngle(a) { crank.rotation.x = a; leftPedal.rotation.x = -a; rightPedal.rotation.x = -a; },
    setWheelAngle(a) { front.rotation.x = a; rear.rotation.x = a; },
  };
}

// Parked, leaning pose for the present-day scene. Outer group origin stays on the ground contact.
export function createParkedBicycle(opts = {}) {
  const built = buildBicycle({ frameColor: 0x2c4a45, basket: true, fenders: true, ...opts, detail: 'hero' });
  const group = new THREE.Group();
  group.name = 'parkedBicycle';
  const inner = built.group;
  inner.rotation.order = 'YXZ';
  inner.rotation.z = 0.16;          // lean toward local -X (against the block wall)
  inner.rotation.y = 0.10;          // front wheel turned ever so slightly toward the wall
  inner.position.y = -0.0045;       // keep tire contact on the ground after the lean
  built.handlebar.rotation.y = 0.22;
  built.kickstand.rotation.x = 0.02; built.kickstand.rotation.z = 0.3;
  built.setCrankAngle(0.32);
  group.add(inner);
  return { group, built };
}
