// Scene 01 landscape dressing: lived-in yards, ground transitions, garden plots, paths, eave gravel,
// stones, fallen leaves, twigs, firewood, clustered understory plants. Complements (does not replace)
// the terrain meadow, scanned trees and architecture. All placements respect road/apron/paddy/building
// exclusions; ground heights follow assetGroundY() so undulation matches the meadow.
import * as THREE from 'three';
import { roadX, LANDMARKS } from '../core/layout.js';
import { Materials } from '../library/materials.js';
import { Models } from '../library/models.js';
import { surfaceY as assetGroundY } from './surface.js';
import { RNG, clamp, lerp, smoothstep, vfbm, pfbm } from '../core/rng.js';
import { makeCanvas, canvasTex } from '../core/textures.js';

const PI = Math.PI, TAU = Math.PI * 2;
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

// ---- exclusions (world AABBs approximated from road coordinates) ----
const wRect = (z, lat, latHalf, zHalf, pad = 0) => { const cx = roadX(z) + lat; return { x0: cx - latHalf - pad, x1: cx + latHalf + pad, z0: z - zHalf - pad, z1: z + zHalf + pad }; };
const PADDY = (() => { const ax0 = roadX(-41.75) + 6.6, bx0 = roadX(28.25) + 5.9; return [{ x0: ax0, x1: ax0 + 46, z0: -72, z1: -11.5 }, { x0: bx0, x1: bx0 + 38, z0: 16.5, z1: 39 }]; })();
const BUILDINGS = [
  wRect(19.5, -10.6, 4.25, 5.25, 0.08),           // House A
  wRect(-10.5, -11.4, 4.25, 6.0, 0.06),           // House B
  wRect(-10.5, -6.05, 0.85, 5.35, 0.05),          // House B engawa / eaves
  wRect(-38.0, -12.5, 3.75, 4.5, 0.06),           // House C
  wRect(-36.1, -8.0, 0.85, 1.75, 0.04),           // House C steps
  wRect(-2.2, 9.2, 3.25, 3.75, 0.06),             // Shop
  { x0: -19.95, x1: -16.45, z0: -25.95, z1: -23.05 }, // field shed
];
function inRect(r, x, z) { return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1; }
export function groundsBlocked(x, z, margin = 0) {
  const lat = x - roadX(z), a = Math.abs(lat);
  if (a <= 2.72 + margin) return true;                                  // road + gutters
  if (z > 6.3 && z < 14.55 && lat > 2.6 && lat < 4.95) return true;      // vending apron
  if (z > -7.45 && z < 4.45 && lat > 2.6 && lat < 6.25) return true;     // shop forecourt
  if (z > -73.7 && z < -11.2 && lat > 3.18 - margin && lat < 4.42 + margin) return true; // irrigation channel
  for (const p of PADDY) if (x > p.x0 - margin && x < p.x1 + margin && z > p.z0 - margin && z < p.z1 + margin) return true;
  for (const b of BUILDINGS) if (x > b.x0 - margin && x < b.x1 + margin && z > b.z0 - margin && z < b.z1 + margin) return true;
  // walls (block bodies): left wall z 1..34.5 lat -2.95; right low wall z 15.2..36 lat 3.05
  if (z > 0.92 && z < 34.58 && lat > -3.06 && lat < -2.84) return true;
  if (z > 15.1 && z < 36.1 && lat > 2.93 && lat < 3.17) return true;
  return false;
}
// keep-out rectangles for garden plot / paths so plants don't spawn inside them
const NO_PLANT = [
  { z0: -45.75, z1: -42.75, lat0: -11.95, lat1: -7.55 },   // House C kitchen garden plot
  { z0: -45.0, z1: -44.0, lat0: -7.9, lat1: -3.2 },        // garden approach path
];
function inNoPlant(x, z) { const lat = x - roadX(z); for (const r of NO_PLANT) if (z > r.z0 && z < r.z1 && lat > r.lat0 && lat < r.lat1) return true; return false; }

// ---- organic ground decal patches (alpha-masked scanned-material blobs) ----
function makePatchMask(seed, ragged = 0.22) {
  const S = 192, c = makeCanvas(S), ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5) / S, v = (y + 0.5) / S;
    const dx = u - 0.5, dy = v - 0.5, r = Math.hypot(dx, dy) * 2, ang = Math.atan2(dy, dx);
    const n = vfbm(u * 4.5 + seed * 1.3, v * 4.5 + seed * 2.7, 3, seed);
    const wob = 1 + ragged * Math.sin(ang * 3 + seed * 1.1) + ragged * 0.55 * Math.sin(ang * 5 + seed * 2.3) + ragged * 0.35 * Math.sin(ang * 9 + seed * 0.7);
    const rr = r / wob + (n - 0.5) * 0.45;
    let a = 1 - smoothstep(0.48, 1.0, rr);
    a *= 1 - smoothstep(0.86, 1.0, r);
    if (a < 0.004) a = 0;
    const i = (y * S + x) * 4, g = Math.round(a * 255);
    d[i] = g; d[i + 1] = g; d[i + 2] = g; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvasTex(c, { srgb: false, wrap: false });
}
function makePatchGeometry(seed, segs = 34) {
  const pos = [0, 0, 0], uv = [0.5, 0.5], col = [1, 1, 1], idx = [];
  const rng = new RNG(seed * 977 + 31);
  const harm = [rng.range(0.05, 0.16), rng.range(0.03, 0.10), rng.range(0.015, 0.06)];
  const ph = [rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU)];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * TAU;
    let rr = 1 + harm[0] * Math.sin(a * 2 + ph[0]) + harm[1] * Math.sin(a * 3 + ph[1]) + harm[2] * Math.sin(a * 5 + ph[2]);
    rr = clamp(rr, 0.72, 1.25);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    pos.push(x, 0, z); uv.push(0.5 + x * 0.48, 0.5 + z * 0.48);
    const shade = 0.86 + 0.14 * rng.range(0, 1) * 0.7; col.push(shade, shade, shade);
  }
  for (let i = 0; i < segs; i++) idx.push(0, 1 + ((i + 1) % segs), 1 + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---- simple procedural leafy crop (rosette of 7 curved leaf blades, cheap) ----
function makeCropGeometry() {
  const pos = [], col = [], idx = [];
  const leaves = 7;
  for (let l = 0; l < leaves; l++) {
    const a = (l / leaves) * TAU + (l % 2) * 0.25;
    const tilt = 0.45 + (l % 3) * 0.22, len = 0.20 + (l % 2) * 0.05, w = 0.075;
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    const base = pos.length / 3;
    const segs = 4;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, r = t * len, y = Math.sin(t * PI * 0.62) * len * tilt * 1.25 + 0.01;
      const ww = w * Math.sin(Math.min(1, t * 1.15) * PI) * (0.55 + 0.45 * Math.cos(t * tilt));
      const cx = dx * r, cz = dz * r;
      pos.push(cx - px * ww, y, cz - pz * ww, cx + px * ww, y, cz + pz * ww);
      uvPushLater.push(t, 0, t, 1);
      const shade = 0.55 + 0.45 * t;
      col.push(shade * 0.92, shade, shade * 0.86, shade * 0.92, shade, shade * 0.86);
    }
    for (let s = 0; s < segs; s++) { const i0 = base + s * 2; idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvPushLater, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const uvPushLater = [];

// ---- safe plant variants from GLB bundles (same technique as vegetation.js) ----
function toFloatGeometry(geo) {
  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.attributes[name];
    const n = a.itemSize, arr = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) arr[i * n + k] = k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : k === 3 ? a.getW(i) : 0;
    g.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  if (geo.index) g.setIndex(geo.index.clone());
  return g;
}
function extractVariantParts(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const rel = new THREE.Matrix4();
  const out = [];
  for (const child of root.children) {
    child.updateMatrixWorld(true);
    const parts = [];
    child.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      rel.multiplyMatrices(inv, o.matrixWorld);
      const geo = toFloatGeometry(o.geometry);
      geo.applyMatrix4(rel);
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      geo.translate(-(bb.min.x + bb.max.x) * 0.5, -bb.min.y, -(bb.min.z + bb.max.z) * 0.5);
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      parts.push({ geo, origMat: o.material, matName: (o.material && o.material.name) || '' });
    });
    if (parts.length) out.push({ name: child.name || ('v' + out.length), parts });
  }
  return out;
}
function patchGroundsPlantMaterial(m, slot) {
  m.transparent = false; m.depthWrite = true;
  m.alphaTest = Math.max(m.alphaTest || 0, slot === 'fern_set' ? 0.45 : 0.42);
  m.side = THREE.DoubleSide; m.metalness = 0.0; m.roughness = 0.86; m.envMapIntensity = 0.45;
  if (m.map) { m.map.colorSpace = THREE.SRGBColorSpace; m.map.anisotropy = 8; }
  if (m.emissive) { m.emissive.setHex(0x151d0e); m.emissiveIntensity = 0.30; }
  m.needsUpdate = true;
}

// ============================================================================
export async function createGrounds(scene, opts = {}) {
  const MOBILE = !!opts.mobile; // R13: phones skip shadow casters for flush stepping stones (barely visible shadows, 250k shadow-pass tris)
  const group = new THREE.Group();
  group.name = 'grounds';
  scene.add(group);
  const rng = new RNG(20261229);
  const stats = { patches: 0, stones: 0, pebbles: 0, leaves: 0, twigs: 0, logs: 0, crops: 0, ferns: 0, shrubs: 0, nettles: 0, clumps: 0, bermuda: 0, fencePosts: 0 };
  const patchInstances = new Map();  // matKey -> [{x,y,z,sx,sz,yaw}]
  // R4: the R3 alpha-masked decal blobs are retired. All ground transitions are now authored inside the
  // continuous multi-layer PBR splat material in src/world/yard.js (yard_ground_splat). Keep the helpers as
  // no-ops so the documented placement calls remain readable history without creating flat painted ellipses.
  const addPatch = () => {};
  const addPatchW = () => {};

  // ---------------------------------------------------------------- A. ground patches
  // A1. House C yard foundation earth, gravel eave border, paths, garden plot, shade zones
  for (const z of [-42.1, -40.6, -39.1, -34.15, -33.05]) addPatch('soil', z, -8.12, 0.72, 0.95);
  for (const lat of [-15.6, -14.1, -12.6, -11.1, -9.8]) addPatch('soil', -42.95, lat, 0.85, 0.62, 0.2);
  for (const lat of [-15.4, -13.6, -11.8, -10.2]) addPatch('soil', -33.05, lat, 0.85, 0.72, -0.15);
  for (const z of [-41.9, -39.9, -37.6, -35.2, -33.9]) addPatch('gravel', z, -8.45, 0.24, 0.95);     // inubashiri gravel under front eave
  for (const z of [-27.0, -24.4, -21.8, -19.2, -16.6, -14.0, -11.4, -8.8, -6.2, -3.6, -1.2]) addPatch('gravel', z, -3.35, 0.22, 1.15); // gravel skirt along inside of left block wall (mostly hidden garden side but visible over wall)
  // entrance path (House C steps -> road)
  for (const [z, lat] of [[-36.1, -7.35], [-36.0, -6.35], [-35.8, -5.4], [-35.6, -4.5], [-35.45, -3.6]]) addPatch(lat < -5 ? 'gravel' : 'trodden', z, lat, 0.48, 0.62);
  // garden approach path (road -> kitchen garden)
  for (const [z, lat] of [[-44.55, -3.6], [-44.5, -4.6], [-44.45, -5.6], [-44.4, -6.5], [-44.3, -7.35]]) addPatch('trodden', z, lat, 0.48, 0.58);
  // kitchen garden soil (dark), plot z -45.3..-43.0, lat -11.6..-7.9
  for (const [z, lat] of [[-44.15, -10.8], [-44.15, -9.4], [-44.2, -8.2], [-44.15, -11.5], [-44.2, -7.75]]) addPatch('soilDark', z, lat, 1.28, 1.18, rng.range(-0.2, 0.2));
  // path from front path toward pine / garden south side
  for (const [z, lat] of [[-35.9, -6.4], [-35.4, -7.1], [-34.8, -7.9], [-34.15, -8.6], [-33.4, -9.2], [-32.7, -9.9]]) addPatch('trodden', z, lat, 0.38, 0.44);
  // lawn variation patches around House C
  for (const [m, z, lat, s] of [['dry', -34.4, -6.4, 0.95], ['dry', -40.8, -5.3, 0.8], ['dry', -32.6, -11.8, 0.9], ['moss', -43.6, -17.3, 1.2], ['moss', -37.2, -19.4, 1.4], ['moss', -46.4, -8.8, 0.9], ['worn', -38.4, -6.5, 0.9], ['worn', -42.9, -5.9, 0.8], ['moss', -29.8, -16.4, 1.1], ['dry', -46.6, -12.4, 0.9], ['soil', -39.6, -18.8, 1.0], ['moss', -33.8, -17.4, 1.0]]) addPatch(m, z, lat, s * rng.range(1.0, 1.3), s * rng.range(0.85, 1.15));
  // tree-base shade / litter patches (House C side + bamboo / pine)
  for (const [z, lat, s] of [[-30.1, -6.0, 1.05], [-31.2, -10.8, 1.0], [-29.0, -12.8, 1.2], [-47.6, -13.4, 1.3], [-53.6, -15.8, 1.2], [-59.2, -8.8, 1.3], [-49.8, 5.45, 1.0]]) addPatch('soil', z, lat, s, s * 0.9);

  // A2. House B yard
  for (const z of [-14.2, -12.6, -9.4, -8.0, -6.2]) addPatch('soil', z, -5.62, 0.36, 0.86, 0.05);
  for (const [z, lat] of [[-6.5, -5.25], [-6.42, -5.85], [-6.2, -4.6], [-6.0, -3.95], [-5.85, -3.35]]) addPatch('trodden', z, lat, 0.4, 0.46);
  for (const [m, z, lat, s] of [['moss', -13.2, -10.4, 1.0], ['dry', -20.6, -7.0, 1.05], ['moss', -15.6, -13.8, 1.2], ['soil', -21.8, -11.4, 1.25], ['dry', -13.4, -9.0, 0.85], ['worn', -8.6, -9.8, 0.8], ['gravel', -16.1, -6.9, 0.85], ['moss', -22.6, -16.8, 1.2], ['dry', -18.6, -20.2, 1.1], ['soil', -18.9, -5.98, 1.15], ['soil', -21.2, -12.8, 1.45], ['soil', -19.9, -14.6, 1.1], ['soil', -20.4, -19.3, 1.2], ['moss', -24.8, -21.2, 1.2]]) addPatch(m, z, lat, s * rng.range(1.0, 1.25), s * rng.range(0.85, 1.1));
  // path to field shed (behind bamboo)
  for (const [z, lat] of [[-16.9, -12.6], [-17.8, -13.2], [-18.8, -13.8], [-19.9, -14.3], [-21.0, -14.6], [-22.1, -15.2], [-23.0, -16.0]]) addPatchW('trodden', roadX(z) + lat, z, 0.36, 0.42);

  // A3. House A garden + gap garden + behind wall
  for (const z of [15.2, 16.8, 18.4, 20.2, 22.2, 23.9]) { addPatch('soil', z, -5.95, 0.62, 0.95); addPatch('gravel', z, -6.16, 0.2, 0.9); }
  for (const [z, lat] of [[19.55, -3.3], [19.6, -4.0], [19.7, -4.7], [19.8, -5.35]]) addPatch('trodden', z, lat, 0.36, 0.42);
  for (const [m, z, lat, s] of [['dry', 16.2, -8.4, 0.9], ['moss', 22.8, -9.2, 1.2], ['dry', 25.2, -12.6, 1.0], ['moss', 14.6, -12.6, 1.2], ['moss', 24.6, -16.8, 1.25], ['dry', 32.2, -9.8, 1.1], ['moss', 30.8, -14.6, 1.2], ['soil', 9.6, -10.8, 1.5], ['soil', 14.8, -20.5, 1.35], ['soil', 20.6, -19.0, 1.2], ['soil', 27.5, -25.5, 1.3], ['soil', 8.6, -5.5, 1.2], ['soil', 30.25, -5.65, 1.25], ['gravel', 11.0, -3.4, 0.22, 1.1], ['gravel', 14.0, -3.4, 0.22, 1.1], ['gravel', 17.5, -3.4, 0.22, 1.1], ['gravel', 21.0, -3.4, 0.22, 1.1]]) {
    if (m === 'gravel') addPatch('gravel', z, lat, s, 1.1); else addPatch(m, z, lat, s * rng.range(1.0, 1.25), s * rng.range(0.85, 1.1));
  }
  // gap garden (z 1..12, lat -5..-20): pines + young trees + lawn variation
  for (const [m, z, lat, s] of [['soil', 4.4, -12.3, 1.0], ['soil', 5.7, -13.9, 0.95], ['dry', 8.2, -8.2, 0.9], ['moss', 2.0, -8.4, 1.1], ['dry', 10.8, -7.2, 0.8], ['moss', 11.6, -14.2, 1.2], ['soil', 3.0, -13.8, 1.25], ['soil', 6.6, -15.6, 1.2], ['moss', 1.6, -16.6, 1.2], ['dry', 11.8, -18.6, 1.05], ['worn', 6.4, -7.0, 0.8]]) addPatch(m, z, lat, s * rng.range(1.0, 1.2), s * rng.range(0.85, 1.1));
  // right strip behind low wall
  for (const [m, z, lat, s] of [['soil', 19.6, 4.72, 0.8], ['soil', 24.6, 5.2, 0.8], ['soil', 28.9, 4.78, 0.85], ['soil', 33.6, 4.95, 0.9], ['soil', 26.4, 5.35, 0.8], ['dry', 21.8, 4.35, 0.7], ['moss', 30.8, 4.4, 0.8], ['soil', -49.8, 5.45, 0.9], ['dry', 17.6, 4.3, 0.65]]) addPatch(m, z, lat, s, s * 0.8);
  // small herb bed near House B & shop side + shed perimeter
  addPatch('soilDark', -7.2, -4.85, 0.42, 0.6, 0.1); addPatch('soilDark', -6.4, -4.9, 0.36, 0.55, -0.1);
  for (const [z, lat] of [[2.8, 6.04], [1.9, 6.08], [0.9, 6.1], [-5.9, 6.1], [-6.8, 6.0], [-23.0, -18.9], [-22.2, -19.9], [-24.4, -20.0]]) addPatch('soil', z, lat, 0.55, 0.5);

  // build instanced patch meshes
  // Patch brightness: scanned soil/gravel are dark, so each patch material uses a linear gain (like buildings.js)
  // to lift the scan into warm mid-tone earth/gravel that blends naturally with the sunlit meadow.
  const PATCH_DEFS = {
    soil:      { id: 'farm_soil', tint: 0xdccfbc, gain: [1.86, 1.76, 1.56], mask: 1, ragged: 0.32 },
    soilDark:  { id: 'farm_soil', tint: 0xd6c3a5, gain: [1.42, 1.27, 1.06], mask: 2, ragged: 0.2 },
    gravel:    { id: 'gravel_road', tint: 0xffffff, gain: [1.42, 1.36, 1.24], mask: 3, ragged: 0.22 },
    trodden:   { id: 'gravel_road', tint: 0xf1e8d6, gain: [1.30, 1.26, 1.14], mask: 4, ragged: 0.34 },
    moss:      { id: 'grass_ground', tint: 0xf2f7e6, gain: [1.06, 1.12, 0.96], mask: 5, ragged: 0.26 },
    dry:       { id: 'grass_ground', tint: 0xfff0c4, gain: [1.30, 1.22, 0.86], mask: 6, ragged: 0.24 },
    worn:      { id: 'grass_ground', tint: 0xf2eacb, gain: [1.16, 1.14, 0.96], mask: 7, ragged: 0.3 },
  };
  const patchMats = {};
  for (const [key, def] of Object.entries(PATCH_DEFS)) {
    const mask = makePatchMask(def.mask * 7 + 3, def.ragged);
    const mat = Materials.clone(def.id, { tile: 1, tint: def.tint, env: 0.3, roughness: 1.0, vertexColors: true, polygonOffset: true });
    if (def.gain) mat.color.multiply(new THREE.Color().setRGB(def.gain[0], def.gain[1], def.gain[2]));
    mat.alphaMap = mask; mat.transparent = true; mat.depthWrite = false; mat.opacity = 1.0;
    mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    mat.name = 'ground_patch_' + key;
    patchMats[key] = mat;
  }
  for (const [key, list] of patchInstances) {
    if (!list.length) continue;
    const mat = patchMats[key];
    // two shape variants per material, instanced
    for (const vI of [0, 1]) {
      const sub = list.filter((_, i) => i % 2 === vI);
      if (!sub.length) continue;
      const geo = makePatchGeometry(vI + key.length * 13 + 1);
      const mesh = new THREE.InstancedMesh(geo, mat, sub.length);
      for (let i = 0; i < sub.length; i++) {
        const it = sub[i];
        _e.set(0, it.yaw, 0); _q.setFromEuler(_e); _p.set(it.x, it.y, it.z); _s.set(it.sx, 1, it.sz);
        mesh.setMatrixAt(i, _m4.compose(_p, _q, _s));
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.receiveShadow = true; mesh.castShadow = false; mesh.renderOrder = 1;
      mesh.name = 'ground_patches_' + key + '_' + vI;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
  }

  // ---------------------------------------------------------------- B. stepping stones
  const stonePts = [];
  const addStonePath = (pts, spacing = 0.6) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [z0, l0] = pts[i], [z1, l1] = pts[i + 1];
      const x0 = roadX(z0) + l0, x1 = roadX(z1) + l1;
      const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(d / spacing));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const x = lerp(x0, x1, t) + rng.range(-0.07, 0.07), z = lerp(z0, z1, t) + rng.range(-0.08, 0.08);
        if (groundsBlocked(x, z, -0.12)) continue;
        stonePts.push({ x, z, s: rng.range(0.78, 1.12), yaw: rng.range(0, TAU) });
      }
    }
  };
  addStonePath([[-36.1, -7.45], [-36.0, -6.3], [-35.8, -5.2], [-35.6, -4.2], [-35.45, -3.25]], 0.58);
  addStonePath([[-44.55, -3.25], [-44.45, -5.3], [-44.35, -7.3]], 0.6);
  addStonePath([[-35.9, -6.5], [-34.7, -7.9], [-33.5, -9.1], [-32.6, -10.0]], 0.62);
  addStonePath([[-6.46, -6.05], [-6.4, -5.35], [-6.15, -4.45], [-5.95, -3.55]], 0.56);
  addStonePath([[-16.8, -12.4], [-18.3, -13.3], [-20.0, -14.2], [-21.6, -15.1], [-22.9, -16.3]], 0.64);
  addStonePath([[19.55, -3.3], [19.7, -4.15], [19.85, -5.0], [19.95, -5.75]], 0.58);
  addStonePath([[-28.9, -4.4], [-28.6, -5.4], [-28.2, -6.2], [-27.8, -7.0]], 0.6);   // stepping stones from road into House C yard toward pine
  {
    // R4: natural scanned stepping stones (Poly Haven rock_07 / rock_09, CC0) replace the R3 flattened 10-gon discs.
    // Alternating flat flagstones (rock_09, stretched into an irregular slab) and chunkier rocks (rock_07, squashed
    // and sunk into the soil). Per-stone yaw, tilt, scale and slight embedding break up any repetition.
    const flatT = [], chunkT = [];
    for (let i = 0; i < stonePts.length; i++) {
      const st = stonePts[i];
      const gy = assetGroundY(st.x, st.z);
      if (i % 4 === 2) {
        chunkT.push({ x: st.x + rng.range(-0.04, 0.04), y: gy - 0.045, z: st.z + rng.range(-0.04, 0.04), yaw: st.yaw + rng.range(-0.6, 0.6),
          pitch: rng.range(-0.05, 0.05), roll: rng.range(-0.05, 0.05), s: st.s * rng.range(0.42, 0.56), sx: 1.25, sy: 0.52, sz: 1.05 }); // R12: rock_07 is 2 m long at s=1 — 1.9-2.35x made 3-5 m boulders that spilled onto the road
      } else {
        flatT.push({ x: st.x, y: gy - 0.018, z: st.z, yaw: st.yaw + rng.range(-0.35, 0.35),
          pitch: rng.range(-0.025, 0.025), roll: rng.range(-0.025, 0.025), s: st.s * rng.range(3.9, 4.7), sx: rng.range(1.0, 1.3), sy: rng.range(0.72, 0.92), sz: rng.range(0.82, 1.02) });
      }
    }
    try {
      if (flatT.length) {
        const a = await Models.createInstanced('rock_09', { lod: 1, transforms: flatT, castShadow: !MOBILE, receiveShadow: true, name: 'stepping_stones_flat' });
        a.group.name = 'stepping_stones_flat'; group.add(a.group);
      }
      if (chunkT.length) {
        const b = await Models.createInstanced('rock_07', { lod: 1, transforms: chunkT, castShadow: !MOBILE, receiveShadow: true, name: 'stepping_stones_chunky' });
        b.group.name = 'stepping_stones_chunky'; group.add(b.group);
      }
      stats.stones += stonePts.length;
    } catch (e) {
      console.warn('[grounds] scanned stepping stones unavailable', e && e.message);
    }
  }

  // ---------------------------------------------------------------- C. pebbles, leaves, twigs
  // Pebbles clustered along soil patch rims and building foundations
  const pebbles = [];
  const addPebbles = (z, lat, rad, n) => {
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU), rr = rad * Math.sqrt(rng.next());
      const zz = z + Math.sin(a) * rr, xx = roadX(zz) + lat + Math.cos(a) * rr;
      if (groundsBlocked(xx, zz, -0.05)) continue;
      pebbles.push({ x: xx, z: zz, s: rng.range(0.028, 0.085), yaw: rng.range(0, TAU), t: rng.range(0.72, 1.08) });
    }
  };
  for (const z of [-42.1, -40.6, -39.1, -34.15, -33.05]) addPebbles(z, -8.45, 0.55, 5);
  for (const z of [-14.2, -12.6, -9.4, -8.0, -6.2]) addPebbles(z, -5.62, 0.45, 4);
  for (const z of [15.2, 16.8, 18.4, 20.2, 22.2, 23.9]) addPebbles(z, -6.2, 0.45, 4);
  addPebbles(-44.6, -9.2, 1.5, 9); addPebbles(-36.0, -5.4, 0.5, 6); addPebbles(-36.0, -3.6, 0.45, 6);
  addPebbles(-29.0, -12.8, 1.0, 6); addPebbles(-31.2, -10.8, 0.9, 5); addPebbles(-30.1, -6.0, 0.8, 5);
  addPebbles(-21.5, -12.6, 1.0, 6); addPebbles(-19.0, -6.0, 0.8, 5); addPebbles(-10.5, -7.0, 1.4, 6);
  addPebbles(4.5, -12.3, 0.9, 5); addPebbles(9.6, -10.8, 1.0, 5); addPebbles(8.6, -5.5, 1.0, 5); addPebbles(30.2, -5.6, 1.0, 5);
  addPebbles(-7.0, -4.9, 0.5, 5); addPebbles(2.0, 6.1, 0.4, 6);
  {
    const geo = new THREE.DodecahedronGeometry(0.5, 0);
    geo.scale(1, 0.55, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.3, vertexColors: false });
    const mesh = new THREE.InstancedMesh(geo, mat, pebbles.length);
    for (let i = 0; i < pebbles.length; i++) {
      const p = pebbles[i];
      _e.set(rng.range(-0.25, 0.25), p.yaw, rng.range(-0.25, 0.25)); _q.setFromEuler(_e);
      _p.set(p.x, assetGroundY(p.x, p.z) + p.s * 0.22, p.z); _s.set(p.s * rng.range(0.9, 1.5), p.s, p.s * rng.range(0.8, 1.2));
      mesh.setMatrixAt(i, _m4.compose(_p, _q, _s));
      const t = p.t; _c.setRGB(0.58 * t, 0.54 * t, 0.47 * t); mesh.setColorAt(i, _c);
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'pebbles';
    group.add(mesh);
    stats.pebbles = pebbles.length;
  }

  // Fallen leaves: litter under broadleaf trees, bamboo floor, wall/gutter edges
  const leaves = [];
  const LEAF_COLS = [[0.42, 0.27, 0.10], [0.52, 0.38, 0.14], [0.34, 0.22, 0.09], [0.48, 0.42, 0.16], [0.58, 0.44, 0.18], [0.30, 0.20, 0.08], [0.40, 0.34, 0.12]];
  const addLeaves = (z, lat, rx, rz, n) => {
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU), rr = Math.sqrt(rng.next());
      const zz = z + Math.sin(a) * rz * rr, xx = roadX(zz) + lat + Math.cos(a) * rx * rr;
      if (Math.abs(xx - roadX(zz)) < 2.72) continue;
      if (zz > 6.3 && zz < 14.55 && xx - roadX(zz) > 2.6 && xx - roadX(zz) < 4.95) continue;
      leaves.push({ x: xx, z: zz, s: rng.range(0.75, 1.35), yaw: rng.range(0, TAU), tilt: rng.range(-0.35, 0.35), c: LEAF_COLS[rng.int(0, LEAF_COLS.length - 1)], v: rng.range(0.8, 1.2) });
    }
  };
  addLeaves(8.6, -5.5, 3.2, 3.0, 95); addLeaves(30.25, -5.65, 3.2, 3.0, 90);
  addLeaves(-21.2, -12.8, 2.8, 2.6, 70); addLeaves(-18.9, -5.95, 2.0, 1.8, 45); addLeaves(-30.1, -6.0, 1.8, 1.8, 40);
  addLeaves(9.6, -10.8, 2.6, 2.4, 60); addLeaves(4.5, -12.6, 2.2, 2.2, 45);
  addLeaves(-19.6, -17.0, 3.4, 3.0, 80);   // bamboo floor litter
  addLeaves(-44.5, -10.4, 2.2, 1.8, 35); addLeaves(-32.0, -5.0, 2.0, 2.2, 30);
  addLeaves(20.0, -19.0, 2.4, 2.2, 45); addLeaves(14.8, -20.5, 2.4, 2.2, 45);
  // drift lines along left wall foot + gutter lip of right wall
  for (let z = 2; z < 34; z += 1.1) if (rng.chance(0.7)) addLeaves(z, -3.18 + rng.range(-0.18, 0.18), 0.35, 0.5, 3);
  for (let z = 16.4; z < 35.6; z += 1.2) if (rng.chance(0.65)) addLeaves(z, 3.35 + rng.range(-0.12, 0.2), 0.3, 0.5, 3);
  for (let z = -66; z < 34; z += 2.2) if (rng.chance(0.55)) addLeaves(z, -2.74 + rng.range(-0.04, 0.04), 0.12, 0.5, 2);
  {
    // leaf geometry: small curled double-quad
    const g = new THREE.BufferGeometry();
    const pos = [0, 0.004, -0.5, 0.32, 0.012, -0.18, 0.38, 0.0, 0.12, 0, -0.006, 0.55, -0.32, 0.012, -0.18, -0.38, 0.0, 0.12];
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex([0, 1, 3, 1, 2, 3, 0, 3, 4, 4, 3, 5]);
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.3 });
    const mesh = new THREE.InstancedMesh(g, mat, leaves.length);
    for (let i = 0; i < leaves.length; i++) {
      const l = leaves[i];
      _e.set(l.tilt, l.yaw, l.tilt * 0.6); _q.setFromEuler(_e);
      _p.set(l.x, assetGroundY(l.x, l.z) + 0.022 + rng.range(0, 0.008), l.z); _s.set(l.s * 0.085, 1, l.s * 0.065);
      mesh.setMatrixAt(i, _m4.compose(_p, _q, _s));
      _c.setRGB(l.c[0] * l.v, l.c[1] * l.v, l.c[2] * l.v); mesh.setColorAt(i, _c);
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'fallen_leaves';
    group.add(mesh);
    stats.leaves = leaves.length;
  }

  // twigs under trees / in beds
  const twigs = [];
  const addTwigs = (z, lat, r, n) => { for (let i = 0; i < n; i++) { const a = rng.range(0, TAU), rr = r * Math.sqrt(rng.next()), zz = z + Math.sin(a) * rr, xx = roadX(zz) + lat + Math.cos(a) * rr; if (groundsBlocked(xx, zz, -0.1)) continue; twigs.push({ x: xx, z: zz, len: rng.range(0.35, 0.95), r: rng.range(0.007, 0.018), yaw: rng.range(0, TAU) }); } };
  addTwigs(8.6, -5.5, 2.6, 6); addTwigs(30.25, -5.65, 2.6, 5); addTwigs(9.6, -10.8, 2.2, 5); addTwigs(-21.2, -12.8, 2.4, 6); addTwigs(-19.6, -17.0, 2.8, 5); addTwigs(-44.0, -10.2, 1.8, 4); addTwigs(20.0, -19.0, 2.0, 4); addTwigs(14.8, -20.5, 2.0, 4); addTwigs(4.5, -12.5, 2.0, 4);
  {
    const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 5, 1);
    geo.rotateZ(PI / 2); // lie along X
    const mat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.3 });
    const mesh = new THREE.InstancedMesh(geo, mat, twigs.length);
    for (let i = 0; i < twigs.length; i++) {
      const t = twigs[i];
      _e.set(0, t.yaw, rng.range(-0.06, 0.06)); _q.setFromEuler(_e);
      _p.set(t.x, assetGroundY(t.x, t.z) + t.r + 0.01, t.z); _s.set(t.len, t.r * 2, t.r * 2);
      mesh.setMatrixAt(i, _m4.compose(_p, _q, _s));
    }
    mesh.instanceMatrix.needsUpdate = true; mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'twigs';
    group.add(mesh); stats.twigs = twigs.length;
  }

  // ---------------------------------------------------------------- D. kitchen garden (House C) + herb bed (House B)
  // plot bounds in road coords: z -45.25..-43.05, lat -11.55..-7.95; plank fence with gate gap on the road-facing side
  const gp = { z0: -45.25, z1: -43.05, lat0: -11.55, lat1: -7.95 };
  const gx = (z, lat) => roadX(z) + lat;
  // fence: wooden stakes + 2 rails
  {
    const woodMat = Materials.clone('dark_wooden_planks', { tile: 0.9, tint: 0x9c8b74, env: 0.3, roughness: 1.0 });
    woodMat.color.multiply(new THREE.Color().setRGB(1.55, 1.5, 1.42));
    const posts = [];
    const edgePts = [];
    const stepP = 0.58;
    for (let z = gp.z0; z <= gp.z1 + 1e-3; z += (gp.z1 - gp.z0) / 4) { edgePts.push([z, gp.lat0], [z, gp.lat1]); }
    for (let lat = gp.lat0; lat <= gp.lat1 + 1e-3; lat += (gp.lat1 - gp.lat0) / 6) { edgePts.push([gp.z0, lat], [gp.z1, lat]); }
    for (const [z, lat] of edgePts) {
      if (z === gp.z1 && lat > -10.05 && lat < -9.35) continue; // gate gap
      if (z === gp.z1 && lat > gp.lat0 + 0.1 && lat < gp.lat0 + 0.5) continue; // gap at north corner? keep simple
      posts.push({ x: gx(z, lat), z, h: rng.range(0.42, 0.52), yaw: rng.range(-0.15, 0.15) });
    }
    const pGeo = new THREE.BoxGeometry(0.05, 1, 0.05); pGeo.translate(0, 0.5, 0);
    const pm = new THREE.InstancedMesh(pGeo, woodMat, posts.length);
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i];
      _e.set(rng.range(-0.06, 0.06), p.yaw, rng.range(-0.06, 0.06)); _q.setFromEuler(_e);
      _p.set(p.x, assetGroundY(p.x, p.z) - 0.01, p.z); _s.set(1, p.h, 1);
      pm.setMatrixAt(i, _m4.compose(_p, _q, _s));
    }
    pm.instanceMatrix.needsUpdate = true; pm.castShadow = true; pm.receiveShadow = true; pm.name = 'garden_fence_posts';
    group.add(pm); stats.fencePosts = posts.length;
    // rails: boxes between consecutive posts along each side
    const railParts = [];
    const addRail = (zA, latA, zB, latB, y) => {
      const ax = gx(zA, latA), bx = gx(zB, latB);
      const dx = bx - ax, dz = zB - zA, len = Math.hypot(dx, dz);
      const g = new THREE.BoxGeometry(len, 0.028, 0.022);
      const yaw = Math.atan2(-dz, dx);
      const ga = assetGroundY(ax, zA);
      g.rotateY(yaw); g.translate((ax + bx) / 2, ga + y, (zA + zB) / 2);
      railParts.push(g);
    };
    for (const y of [0.22, 0.38]) {
      addRail(gp.z0, gp.lat0, gp.z1, gp.lat0, y);                 // back (road side)
      addRail(gp.z0, gp.lat1, gp.z1, gp.lat1, y);                 // far side
      addRail(gp.z0, gp.lat0, gp.z0, gp.lat1, y);                 // south
      addRail(gp.z1, gp.lat0, gp.z1, -10.15, y);                  // north segment before gate
      addRail(gp.z1, -9.3, gp.z1, gp.lat1, y);                    // north segment after gate
    }
    // merge rails (non-indexed so mixed indexed/non-indexed parts cannot overflow)
    const flat = railParts.map((g) => (g.index ? g.toNonIndexed() : g));
    let total = 0; for (const g of flat) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), idx = new Uint32Array(total);
    let vo = 0, io = 0;
    for (const g of flat) {
      const cnt = g.attributes.position.count;
      pos.set(g.attributes.position.array, vo * 3); nor.set(g.attributes.normal.array, vo * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, vo * 2);
      for (let i = 0; i < cnt; i++) idx[io + i] = vo + i;
      vo += cnt; io += cnt;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, vo * 3), 3));
    rg.setAttribute('normal', new THREE.BufferAttribute(nor.subarray(0, vo * 3), 3));
    rg.setAttribute('uv', new THREE.BufferAttribute(uv.subarray(0, vo * 2), 2));
    rg.setIndex(new THREE.BufferAttribute(idx.subarray(0, io), 1));
    const rm = new THREE.Mesh(rg, woodMat); rm.castShadow = true; rm.receiveShadow = true; rm.name = 'garden_fence_rails';
    group.add(rm);
  }
  // crops: rosette instanced mesh
  {
    const crops = [];
    const cropRows = [
      ['cabbage', -44.82, [-11.15, -10.45, -9.6, -8.85, -8.25]], ['lettuce', -44.15, [-11.2, -10.4, -9.55, -8.8, -8.25]],
      ['cabbage', -43.5, [-11.15, -10.45, -9.6, -8.85, -8.25]], ['small', -44.55, [-10.8, -9.95, -9.1, -8.45]], ['small', -43.85, [-10.75, -9.9, -9.15, -8.4]],
    ];
    let ci = 0;
    for (const [kind, z, lats] of cropRows) for (const lat of lats) {
      if (ci++ === 9) continue; // a small gap / harvested spot
      const x = gx(z, lat) + rng.range(-0.06, 0.06), zz = z + rng.range(-0.05, 0.05);
      const sc = kind === 'small' ? rng.range(0.42, 0.62) : rng.range(0.85, 1.25);
      crops.push({ x, z: zz, s: sc, yaw: rng.range(0, TAU), g: rng.range(0.62, 1.0) });
    }
    // herb bed near House B
    for (const [z, lat, s] of [[-7.15, -4.85, 0.55], [-6.95, -4.5, 0.48], [-6.5, -4.95, 0.6], [-6.75, -5.2, 0.5], [-6.25, -4.55, 0.52], [-6.15, -5.0, 0.45]]) crops.push({ x: gx(z, lat), z, s, yaw: rng.range(0, TAU), g: rng.range(0.75, 1.05) });
    const geo = makeCropGeometry();
    // makeCropGeometry populated uvPushLater -> reset for reuse safety
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.82, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.4 });
    const mesh = new THREE.InstancedMesh(geo, mat, crops.length);
    for (let i = 0; i < crops.length; i++) {
      const c = crops[i];
      _e.set(0, c.yaw, 0); _q.setFromEuler(_e);
      _p.set(c.x, assetGroundY(c.x, c.z) + 0.002, c.z); _s.set(c.s, c.s * rng.range(0.9, 1.15), c.s); // R11: roots seated in soil
      mesh.setMatrixAt(i, _m4.compose(_p, _q, _s));
      _c.setRGB(0.26 * c.g, 0.50 * c.g, 0.17 * c.g); mesh.setColorAt(i, _c);
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'garden_crops';
    group.add(mesh); stats.crops = crops.length;
  }

  // ---------------------------------------------------------------- E. firewood stack at House C north wall
  {
    const logs = [];
    const zBase = -42.86;   // just outside north wall (z=-42.5) 
    for (let row = 0; row < 5; row++) {
      const nLat = 11 - (row % 2 ? 1 : 0);
      for (let i = 0; i < nLat; i++) {
        const lat = -14.35 + i * 0.17 + (row % 2 ? 0.085 : 0);
        const r = rng.range(0.062, 0.082);
        logs.push({ x: roadX(zBase) + lat, z: zBase + rng.range(-0.03, 0.03), y: 0.075 + row * 0.145 + rng.range(-0.01, 0.01), r, len: rng.range(0.38, 0.46) });
      }
    }
    const geo = new THREE.CylinderGeometry(1, 1, 1, 8, 1); geo.rotateZ(PI / 2); // axis along X (lat)
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.3 });
    const mesh = new THREE.InstancedMesh(geo, mat, logs.length);
    for (let i = 0; i < logs.length; i++) {
      const l = logs[i];
      _e.set(rng.range(-0.15, 0.15), rng.range(-0.08, 0.08), rng.range(-0.06, 0.06)); _q.setFromEuler(_e);
      _p.set(l.x, assetGroundY(l.x, l.z) + l.y - 0.01, l.z); _s.set(l.len, l.r, l.r); // R11: bottom row rests on the ground
      mesh.setMatrixAt(i, _m4.compose(_p, _q, _s));
      _c.setRGB(0.30 * rng.range(0.8, 1.15), 0.22 * rng.range(0.8, 1.1), 0.14 * rng.range(0.8, 1.1)); mesh.setColorAt(i, _c);
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'firewood_stack';
    group.add(mesh); stats.logs = logs.length;
  }

  // ---------------------------------------------------------------- F. clustered understory plants
  const plantLayers = new Map(); // key slot:lod -> { slot, lod, lists: Map(variantIndex -> items[]) }
  const addPlant = (slot, lod, variant, x, z, yaw, sx, sy) => {
    const key = slot + ':' + lod;
    if (!plantLayers.has(key)) plantLayers.set(key, { slot, lod, lists: new Map() });
    const L = plantLayers.get(key);
    if (!L.lists.has(variant)) L.lists.set(variant, []);
    L.lists.get(variant).push({ x, y: assetGroundY(x, z) - 0.012, z, yaw, sx, sy: sy ?? sx });
  };
  const plantAt = (slot, lod, nVariants, z, lat, scaleMul = 1) => {
    const x = roadX(z) + lat;
    if (groundsBlocked(x, z, 0.05) || inNoPlant(x, z)) return false;
    const vi = rng.int(0, nVariants - 1), s = (slot === 'fern_set' ? rng.range(1.0, 1.95) : slot === 'shrub_03' ? rng.range(1.25, 2.3) : slot === 'nettle_plant' ? rng.range(1.05, 1.65) : slot === 'grass_clump_set' ? rng.range(1.0, 1.75) : rng.range(1.2, 2.4)) * scaleMul;
    addPlant(slot, lod, vi, x, z, rng.range(0, TAU), s, s * rng.range(0.85, 1.18));
    return true;
  };
  const cl = (slot, n) => (slot === 'fern_set' ? 'ferns' : slot === 'shrub_03' ? 'shrubs' : slot === 'nettle_plant' ? 'nettles' : slot === 'grass_clump_set' ? 'clumps' : 'bermuda');
  const cluster = (z, lat, r, counts) => {
    const { f = 0, s = 0, n = 0, g = 0, b = 0 } = counts;
    const put = (slot, lod, vari, cnt, rad) => {
      for (let i = 0; i < cnt; i++) {
        const a = rng.range(0, TAU), rr = rad * Math.pow(rng.next(), 0.65);
        const zz = z + Math.sin(a) * rr, ll = lat + Math.cos(a) * rr;
        if (plantAt(slot, lod, vari, zz, ll)) stats[cl(slot)]++;
      }
    };
    if (f) put('fern_set', 0, 4, f, r);
    if (s) put('shrub_03', 0, 4, s, r * 0.9);
    if (n) put('nettle_plant', 0, 6, n, r * 0.8);
    if (g) put('grass_clump_set', 2, 5, g, r * 1.05);
    if (b) put('grass_bermuda', 0, 21, b, r * 1.15);
  };
  // House C foundation, garden plot corners, lawn & bamboo/pine bases
  cluster(-42.0, -8.0, 0.42, { f: 2, s: 1, g: 3, b: 5 });
  cluster(-40.5, -7.95, 0.42, { f: 2, s: 1, n: 1, g: 3, b: 4 });
  cluster(-39.0, -8.05, 0.4, { f: 2, s: 1, g: 2, b: 4 });
  cluster(-34.2, -8.0, 0.4, { f: 2, s: 1, g: 3, b: 4 });
  cluster(-32.9, -8.05, 0.42, { f: 1, s: 2, g: 2, b: 4 });
  cluster(-42.9, -9.3, 0.5, { f: 2, s: 2, n: 1, g: 3, b: 4 });     // north-west corner
  cluster(-42.9, -13.6, 0.55, { f: 3, s: 2, g: 3, b: 5 });
  cluster(-42.9, -15.4, 0.5, { f: 2, s: 2, n: 1, g: 2, b: 4 });
  cluster(-33.15, -13.2, 0.55, { f: 3, s: 2, g: 3, b: 5 });
  cluster(-33.1, -15.5, 0.5, { f: 2, s: 2, g: 2, b: 4 });
  cluster(-40.9, -7.1, 0.42, { f: 2, s: 1, g: 3, b: 5 });            // AC unit / meter corner
  cluster(-42.0, -6.6, 0.6, { f: 1, s: 1, g: 3, b: 5 });
  // garden plot perimeter outside fence
  cluster(-45.6, -9.8, 0.45, { f: 2, s: 1, g: 2, b: 4 });
  cluster(-45.55, -11.6, 0.45, { f: 2, s: 2, g: 2, b: 3 });
  cluster(-42.75, -11.8, 0.45, { f: 2, s: 1, g: 2, b: 4 });
  // pine / bamboo / trees around House C
  cluster(-31.2, -10.8, 0.85, { f: 3, s: 2, n: 1, g: 3, b: 5 });
  cluster(-29.0, -12.75, 0.9, { f: 3, s: 3, n: 1, g: 4, b: 6 });
  cluster(-30.05, -6.0, 0.8, { f: 3, s: 2, g: 4, b: 6 });
  cluster(-30.6, -7.6, 0.5, { f: 1, s: 1, g: 2, b: 4 });
  cluster(-47.3, -13.2, 0.9, { f: 3, s: 2, g: 3, b: 5 });
  cluster(-46.9, -8.9, 0.6, { s: 2, g: 2, b: 4 });
  cluster(-44.0, -5.6, 0.6, { f: 1, s: 1, g: 3, b: 4 });
  cluster(-38.6, -5.9, 0.5, { f: 1, s: 1, g: 2, b: 4 });
  cluster(-36.5, -17.4, 0.9, { f: 2, s: 2, g: 3, b: 5 });
  cluster(-41.0, -17.2, 0.8, { f: 2, s: 2, g: 2, b: 4 });
  // west / north-west garden backdrop under the added background trees
  cluster(-44.4, -22.0, 0.95, { f: 3, s: 2, g: 3, b: 5 });
  cluster(-40.3, -25.4, 0.9, { f: 2, s: 2, g: 3, b: 5 });
  cluster(-49.2, -19.2, 0.9, { f: 3, s: 2, g: 3, b: 4 });
  cluster(-35.2, -24.6, 0.85, { f: 2, s: 2, g: 3, b: 4 });
  cluster(27.8, -23.4, 0.9, { f: 3, s: 2, g: 3, b: 5 });
  cluster(33.2, -21.2, 0.85, { f: 2, s: 2, g: 3, b: 4 });
  cluster(11.6, -22.6, 0.9, { f: 2, s: 2, g: 3, b: 5 });
  cluster(-47.6, -26.8, 0.9, { f: 3, s: 2, g: 3, b: 4 });
  cluster(-54.2, -21.2, 0.9, { f: 2, s: 2, g: 3, b: 4 });
  // House B: engawa front beds, corners, bamboo, shed, trees
  cluster(-14.2, -5.75, 0.42, { f: 2, s: 1, g: 2, b: 4 });
  cluster(-12.7, -5.7, 0.4, { f: 2, s: 1, g: 3, b: 4 });
  cluster(-9.5, -5.7, 0.42, { f: 2, s: 1, n: 1, g: 3, b: 4 });
  cluster(-8.2, -5.75, 0.4, { f: 2, s: 1, g: 2, b: 4 });
  cluster(-6.1, -5.9, 0.42, { f: 1, s: 1, n: 1, g: 2, b: 4 });
  cluster(-15.9, -8.1, 0.55, { f: 2, s: 2, g: 3, b: 4 });
  cluster(-15.8, -13.0, 0.55, { f: 3, s: 2, g: 3, b: 4 });
  cluster(-6.8, -16.4, 0.55, { f: 3, s: 2, g: 3, b: 5 });
  cluster(-6.6, -11.6, 0.5, { f: 2, s: 1, g: 2, b: 4 });
  cluster(-23.2, -18.8, 0.6, { f: 2, s: 2, n: 1, g: 3, b: 4 });   // shed front
  cluster(-25.2, -19.8, 0.55, { f: 2, s: 2, g: 3, b: 4 });        // shed corner
  cluster(-18.9, -6.0, 0.8, { f: 3, s: 2, g: 4, b: 6 });
  cluster(-21.2, -12.75, 0.9, { f: 3, s: 2, n: 1, g: 4, b: 6 });
  cluster(-19.85, -14.55, 0.9, { f: 3, s: 2, g: 4, b: 5 });
  cluster(-20.4, -19.25, 0.95, { f: 4, s: 3, n: 1, g: 4, b: 6 });
  cluster(-22.6, -16.9, 0.6, { f: 2, s: 1, g: 3, b: 4 });
  cluster(-16.3, -19.0, 0.7, { f: 2, s: 2, g: 3, b: 5 });
  cluster(-8.2, -19.2, 0.7, { f: 2, s: 2, g: 3, b: 5 });
  // gap garden pines & young trees
  cluster(4.45, -12.25, 0.7, { f: 3, s: 2, g: 3, b: 5 });
  cluster(5.7, -13.85, 0.7, { f: 3, s: 2, n: 1, g: 3, b: 5 });
  cluster(9.6, -10.75, 0.9, { f: 3, s: 2, g: 4, b: 6 });
  cluster(6.6, -15.55, 0.7, { f: 2, s: 2, g: 3, b: 4 });
  cluster(8.3, -8.3, 0.55, { f: 2, s: 1, g: 3, b: 4 });
  cluster(1.6, -8.1, 0.55, { f: 2, s: 1, g: 3, b: 4 });
  cluster(11.4, -6.5, 0.5, { f: 1, s: 1, g: 2, b: 4 });
  cluster(11.8, -18.4, 0.8, { f: 2, s: 2, g: 3, b: 4 });
  // House A garden beds along facade, corners, yard
  for (const z of [15.3, 17.0, 18.6, 20.4, 22.3, 24.0]) cluster(z, -6.05, 0.36, { f: 1, s: 1, g: 2, b: 3 });
  cluster(14.4, -8.8, 0.6, { f: 2, s: 2, n: 1, g: 3, b: 4 });
  cluster(14.5, -14.3, 0.8, { f: 2, s: 2, g: 3, b: 4 });
  cluster(24.8, -10.8, 0.7, { f: 2, s: 2, g: 3, b: 4 });
  cluster(24.7, -16.4, 0.8, { f: 2, s: 2, g: 3, b: 5 });
  cluster(27.6, -25.3, 0.9, { f: 2, s: 2, g: 3, b: 5 });
  cluster(20.1, -19.0, 0.85, { f: 3, s: 2, g: 4, b: 5 });
  cluster(14.85, -20.4, 0.85, { f: 3, s: 2, g: 4, b: 5 });
  cluster(8.5, -5.6, 0.7, { f: 2, s: 1, g: 3, b: 5 });
  cluster(30.2, -5.8, 0.7, { f: 2, s: 1, g: 3, b: 5 });
  cluster(32.6, -21.0, 0.7, { f: 2, s: 2, g: 3, b: 4 });
  cluster(12.5, -24.0, 0.75, { f: 2, s: 2, g: 3, b: 4 });
  // right strip behind low wall: clusters around trees/pine, no uniform line
  cluster(19.65, 4.75, 0.45, { f: 2, s: 1, g: 2, b: 4 });
  cluster(24.65, 5.25, 0.45, { f: 2, s: 1, n: 1, g: 2, b: 4 });
  cluster(28.9, 4.8, 0.45, { f: 2, s: 1, g: 2, b: 4 });
  cluster(33.55, 5.0, 0.45, { f: 2, s: 1, g: 2, b: 4 });
  cluster(26.4, 5.35, 0.45, { f: 2, s: 1, g: 2, b: 3 });
  cluster(21.9, 4.35, 0.35, { g: 2, b: 4 });
  cluster(30.8, 4.45, 0.35, { g: 2, b: 4 });
  cluster(17.3, 4.4, 0.35, { g: 2, b: 4 });
  // shop corners / behind forecourt edge, shed, walls foot inside
  cluster(2.8, 6.25, 0.3, { f: 1, g: 2, b: 3 });
  cluster(1.2, 6.22, 0.3, { g: 2, b: 3 });
  cluster(-6.8, 6.1, 0.3, { f: 1, g: 2, b: 3 });
  for (const z of [3.0, 8.2, 12.5, 17.4, 23.6, 29.0, 32.8]) cluster(z, -3.42, 0.3, { f: 1, g: 2, b: 4 });

  // Build instanced plant meshes from variant bundles
  const plantRoots = await Promise.all([...plantLayers.values()].map(async (L) => {
    try {
      const root = await Models.loadModel(L.slot, L.lod);
      return { L, root };
    } catch (e) { console.warn('[grounds] plant model unavailable', L.slot, e && e.message); return null; }
  }));
  for (const entry of plantRoots) {
    if (!entry) continue;
    const { L, root } = entry;
    let variants;
    try { variants = extractVariantParts(root); } catch (e) { console.warn('[grounds] extract failed', L.slot, e); continue; }
    if (!variants.length) continue;
    const rec = Models.materialVariant(L.slot, L.lod, 'grounds-cutout', (m) => patchGroundsPlantMaterial(m, L.slot));
    for (const [vi, items] of L.lists) {
      const v = variants[vi % variants.length];
      for (const part of v.parts) {
        const mat = rec.materials.get(part.origMat) || part.origMat;
        // skip non-leaf auxiliary materials without maps (e.g. none in these sets) – render all
        const mesh = new THREE.InstancedMesh(part.geo, mat, items.length);
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          _e.set(0, it.yaw, 0); _q.setFromEuler(_e);
          _p.set(it.x, it.y, it.z); _s.set(it.sx, it.sy, it.sx);
          mesh.setMatrixAt(i, _m4.compose(_p, _q, _s));
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.castShadow = false; mesh.receiveShadow = true;
        mesh.name = 'grounds_' + L.slot + '_l' + L.lod + '_v' + vi + '_' + (part.matName || 'm');
        mesh.frustumCulled = false;
        group.add(mesh);
      }
    }
  }


  // ---------------------------------------------------------------- E. R4 scanned garden props (Poly Haven CC0)
  // Clay pots with weeds, mossy rock clusters, loose stones and roadside weed rosettes replace generic filler.
  try {
    const gy = (x, z) => assetGroundY(x, z);
    // clay pots (planter_pot_clay) + a weed rosette planted in each
    const potSpecs = [[-7.45, -34.35, 1.0, 0.4], [-7.35, -37.65, 0.92, 2.1], [-4.95, -7.65, 0.88, 1.3], [-5.05, -12.9, 0.95, 3.4], [-6.0, 15.8, 0.9, 5.0]];
    const potT = [], potPlantT = [];
    for (const [lat, z, s, yaw] of potSpecs) {
      const x = roadX(z) + lat; if (groundsBlocked(x, z, 0.05)) continue;
      const y = gy(x, z);
      potT.push({ x, y: y - 0.01, z, yaw, s });
      potPlantT.push({ x, y: y + 0.155 * s, z, yaw: yaw + 1.2, s: 0.42 * s, sy: 0.38 * s });
    }
    if (potT.length) {
      const p = await Models.createInstanced('planter_pot_clay', { lod: 0, transforms: potT, castShadow: true, receiveShadow: true, name: 'clay_pots' });
      group.add(p.group);
      const pp = await Models.createInstanced('weed_plant_02', { lod: 1, transforms: potPlantT, castShadow: false, receiveShadow: true, name: 'pot_weeds',
        materialVariant: { key: 'bright-r4', setup: (m) => { m.color.setRGB(5.6, 6.4, 3.4); m.roughness = 0.82; m.envMapIntensity = 0.5; m.needsUpdate = true; } } });
      group.add(pp.group);
    }
    // mossy rock clusters (rock_moss_set_01) in shady garden corners + loose stones (rock_07)
    const mossRocks = [[-15.2, -45.6, 0.42, 0.6], [-12.4, -18.2, 0.36, 2.1], [-12.8, 23.8, 0.40, 4.0], [1.0, -19.6, 0.35, 1.2], [-23.6, 8.2, 0.44, 3.0], [-24.0, -40.0, 0.40, 0.2]];
    const mrT = [];
    for (const [lat, z, s, yaw] of mossRocks) {
      const x = roadX(z) + lat; if (groundsBlocked(x, z, 0.1)) continue;
      mrT.push({ x, y: gy(x, z) - 0.05, z, yaw, s, sy: s * 0.85 });
    }
    if (mrT.length) {
      const mr = await Models.createInstanced('rock_moss_set_01', { lod: 1, transforms: mrT, castShadow: true, receiveShadow: true, name: 'mossy_rock_clusters' });
      group.add(mr.group);
    }
    const loose = [];
    const loosePts = [[-6.9, -33.6, 1.6], [-8.2, -37.9, 1.9], [-5.2, -35.2, 1.4], [-4.1, -39.2, 1.8], [-9.4, -43.8, 1.5], [-10.9, -45.5, 2.0], [-4.3, -6.2, 1.7], [-6.3, -1.2, 1.6], [-9.8, 4.8, 2.0], [-12.9, 5.8, 1.8], [-6.4, 20.2, 1.7], [-12.4, 25.0, 2.1], [25.4, 4.9, 1.6], [18.6, 4.6, 1.5], [-22.0, -27.4, 2.2], [-20.4, -35.0, 2.0]];
    for (const [lat, z, s] of loosePts) {
      const x = roadX(z) + lat + rng.range(-0.2, 0.2), zz = z + rng.range(-0.3, 0.3);
      if (groundsBlocked(x, zz, 0.05)) continue;
      // R12: rock_07 is 2 m long at s=1 — 1.4-2.2x made 3-4 m boulders beside the road; keep them as loose garden stones.
      const lsz = s * 0.3;
      loose.push({ x, y: gy(x, zz) - 0.02 * lsz, z: zz, yaw: rng.range(0, TAU), pitch: rng.range(-0.08, 0.08), s: lsz, sy: lsz * rng.range(0.65, 0.95) });
    }
    if (loose.length) {
      const ls = await Models.createInstanced('rock_07', { lod: 1, transforms: loose, castShadow: !MOBILE, receiveShadow: true, name: 'loose_garden_stones' });
      group.add(ls.group);
    }
    // roadside / wall-foot weed rosettes (weed_plant_02): clusters along the gutter edges and garden edges
    const weeds = [];
    // R12: weed_plant_02 is 1.5 x 2.0 m at s=1 — the old 1.5-2.5x rosettes were 2.4-3.7 m wide and carpeted the road; keep them as small verge plants.
    const addWeed = (x, z, s) => { if (groundsBlocked(x, z, -0.04)) return; const ws = s * 0.3; weeds.push({ x, y: gy(x, z) - 0.012, z, yaw: rng.range(0, TAU), pitch: rng.range(-0.08, 0.08), s: ws, sy: ws * rng.range(0.85, 1.25) }); };
    for (let z = -52; z <= 40; z += 2.35) {
      if (rng.chance(0.28)) continue;
      const lat = -3.72 - rng.range(0, 0.45);
      if (lat < -3.9 || rng.chance(0.5)) addWeed(roadX(z) + lat, z + rng.range(-0.7, 0.7), rng.range(1.5, 2.5));
      const latR = 3.05 + rng.range(0, 0.2);
      if (rng.chance(0.75)) addWeed(roadX(z) + latR, z + rng.range(-0.7, 0.7), rng.range(1.2, 2.0));
    }
    for (const [lat, z, s] of [[-4.05, -34.8, 2.2], [-4.1, -36.4, 2.4], [-4.0, -43.9, 2.3], [-4.2, -44.6, 2.0], [-7.6, -45.7, 2.3], [-11.8, -43.0, 2.2], [-12.1, -45.4, 2.4], [-17.0, -33.2, 2.0], [-15.6, -43.0, 2.2], [-5.9, -0.8, 2.1], [-5.5, -2.0, 1.9], [-7.0, 13.9, 2.0], [-7.1, 25.2, 2.1], [-15.4, 14.8, 2.2], [-21.0, 20.5, 2.0], [-8.0, -22.8, 2.1], [-11.0, -24.6, 2.0], [5.1, 20.0, 1.9], [5.4, 25.0, 2.1], [5.2, 29.4, 1.8], [-18.0, -3.2, 2.1], [-15.5, -1.8, 2.0]]) addWeed(roadX(z) + lat, z, s);
    if (weeds.length) {
      const wk = await Models.createInstanced('weed_plant_02', { lod: 1, transforms: weeds, castShadow: false, receiveShadow: true, name: 'weeds',
        materialVariant: { key: 'bright-r4', setup: (m) => { m.color.setRGB(5.6, 6.4, 3.4); m.roughness = 0.82; m.envMapIntensity = 0.5; m.needsUpdate = true; } } });
      group.add(wk.group);
      stats.weeds = weeds.length;
    }
    // Sculta-built Japanese stone lanterns (toro) as garden focal points in the House C and House A gardens
    const lanternT = [];
    for (const [lat, z, s, yaw] of [[-13.0, -43.9, 0.98, 0.5], [-13.6, 22.6, 0.94, 2.4]]) {
      const x = roadX(z) + lat; if (groundsBlocked(x, z, 0.25)) continue;
      lanternT.push({ x, y: gy(x, z) - 0.02, z, yaw, s });
    }
    if (lanternT.length) {
      const lt = await Models.createInstanced('stone_lantern', { lod: 0, transforms: lanternT, castShadow: true, receiveShadow: true, name: 'stone_lanterns' });
      group.add(lt.group);
    }
    stats.pots = potT.length; stats.mossRocks = mrT.length; stats.looseStones = loose.length; stats.lanterns = lanternT.length;
  } catch (e) { console.warn('[grounds] R4 scanned props unavailable', e && e.message); }

  return {
    group,
    stats,
    update() {},
  };
}