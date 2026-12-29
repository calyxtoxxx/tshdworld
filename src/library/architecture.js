// TSHDWORLD Architecture Kit — reusable Japanese rural building components.
//
// Pure builder functions on top of the scanned material library (./materials.js).
// Every component returns a THREE.Group of merged meshes (few draw calls), uses
// real-world metre dimensions, and bakes all UVs in METRES so the material
// library applies its repeat = 1 / tile-size mapping (see Materials.get).
//
// Conventions
//   - Units: metres, +Y up. Each builder documents its origin and facing.
//   - Call after "await Materials.load()". Before load, Materials.get() returns
//     the flat grey fallback and caches it under the same key.
//   - Craft materials (aluminium frames, glass, steel) are cached plain PBR
//     materials; scanned surfaces come from Materials.get().
//   - Static parts are merged per material with BufferGeometryUtils; vertex
//     colours carry damp / moss / board-to-board variation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Materials } from './materials.js';

const PI = Math.PI;
const TAU = PI * 2;

/* ========================================================================== */
/* Scan calibration                                                            */
/* ========================================================================== */

/**
 * Corrected texture repeats (metres of surface covered by ONE full texture
 * tile) for scans whose native physical size does not match the building
 * module they are used on. Measured from the published diff maps.
 *
 *   cmuBlock    concrete_block_wall_03 (native 1.81 m) shows 5 blocks x 6
 *               courses -> mapped to 5 x 0.39 m by 6 x 0.19 m (CMU module).
 *   roofTiles   grey_roof_tiles (native 3.0 m) shows 16 tile columns x 10
 *               courses -> columns widened from 0.19 m to 0.30 m (tile U
 *               4.8 m; V 3.0 m keeps the 0.30 m course exposure).
 *               grey_roof_tiles_02 (native 1.5 m) shows ~10 x 11 small tiles.
 *   corrugated  worn_corrugated_iron (native 1.8 m) shows 16 ribs -> tile U
 *               1.22 m gives the standard ~76 mm corrugation pitch.
 */
export const SCAN_TILE = {
  cmuBlock: [1.95, 1.14],
  roofTiles: {
    grey_roof_tiles: { tile: [4.8, 3.0], cols: 16, rows: 10 },
    grey_roof_tiles_02: { tile: [1.65, 1.5], cols: 10, rows: 11 },
  },
  corrugated: [1.22, 1.8],
};

/* ========================================================================== */
/* Small maths / geometry helpers                                              */
/* ========================================================================== */

function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function sstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function linspace(a, b, n) {
  if (n <= 1) return [(a + b) / 2];
  const out = [];
  for (let i = 0; i < n; i++) out.push(a + ((b - a) * i) / (n - 1));
  return out;
}

/** Matrix from position (+ optional YXZ euler angles). */
function xform(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
}

/**
 * Rewrites a BoxGeometry's UVs into metres using the vertex normal to pick the
 * projection plane, so the texture never stretches with box size or segment
 * count. offset adds a texture-space shift in metres (U, V, U-for-top).
 * grain 'x' lays the texture V (grain direction of plank scans) along local X.
 */
function projectBoxUV(geo, { offset = [0, 0, 0], grain = 'z' } = {}) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  const ox = offset[0] || 0, oy = offset[1] || 0, oz = offset[2] || 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) {
      // top / bottom: texture V runs along local Z (or X for grain 'x')
      if (grain === 'x') { u = z + oz; v = x + ox; } else { u = x + ox; v = z + oz; }
    } else if (ax >= az) {
      // +/-X end faces
      if (grain === 'x') { u = z + oz; v = y + oy; } else { u = z + oz; v = y + oy; }
    } else {
      // +/-Z faces
      if (grain === 'x') { u = y + oy; v = x + ox; } else { u = x + ox; v = y + oy; }
    }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geo;
}

/** Cylinder helper with UVs scaled to metres (u around, v along the axis). */
function uvCylinder(geo, radius, height) {
  const uv = geo.attributes.uv;
  const circ = TAU * radius;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * height);
  uv.needsUpdate = true;
  return geo;
}

/**
 * Half-round gutter / pipe shell running along X (centred), open side up.
 * Builds outer skin, inner skin, both rim lips and both end caps as one
 * indexed geometry with creased normals.
 */
function pipeShellGeometry(length, radius, thickness, segs = 10, scale = 1) {
  const pos = [], uv = [], idx = [];
  const hx = length / 2, ri = Math.max(0.001, radius - thickness);
  const push = (x, y, z, u, v) => { pos.push(x * scale, y * scale, z * scale); uv.push(u * scale, v * scale); return pos.length / 3 - 1; };
  const ring = (rad, x) => {
    const a = [];
    for (let j = 0; j <= segs; j++) {
      const th = (j / segs) * PI;
      a.push(push(x, -rad * Math.sin(th), rad * Math.cos(th), x, th * rad));
    }
    return a;
  };
  const o0 = ring(radius, -hx), o1 = ring(radius, hx), i0 = ring(ri, -hx), i1 = ring(ri, hx);
  for (let j = 0; j < segs; j++) {
    // outer skin (normal outward)
    idx.push(o0[j], o0[j + 1], o1[j + 1], o0[j], o1[j + 1], o1[j]);
    // inner skin (normal inward)
    idx.push(i0[j], i1[j], i1[j + 1], i0[j], i1[j + 1], i0[j + 1]);
    // end caps
    idx.push(o1[j], o1[j + 1], i1[j + 1], o1[j], i1[j + 1], i1[j]);
    idx.push(o0[j], i0[j], i0[j + 1], o0[j], i0[j + 1], o0[j + 1]);
  }
  // rim lips at theta = 0 (z = +r) and theta = PI (z = -r)
  const a0 = push(-hx, 0, radius, -hx, 0), b0 = push(hx, 0, radius, hx, 0), c0 = push(hx, 0, ri, hx, 0.02), d0 = push(-hx, 0, ri, -hx, 0.02);
  idx.push(a0, b0, c0, a0, c0, d0);
  const a1 = push(-hx, 0, -radius, -hx, 0), b1 = push(-hx, 0, -ri, -hx, 0.02), c1 = push(hx, 0, -ri, hx, 0.02), d1 = push(hx, 0, -radius, hx, 0);
  idx.push(a1, b1, c1, a1, c1, d1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ========================================================================== */
/* Geometry batching                                                           */
/* ========================================================================== */

/**
 * Collects transformed geometry per material and merges it into one mesh per
 * material. Vertex-coloured materials get a 'color' attribute built from
 * colourFn(x, y, z) evaluated in the component's local space.
 */
class GeoBatch {
  constructor() { this.buckets = new Map(); }
  add(material, geometry, matrix = null, colorFn = null) {
    const vc = !!material.vertexColors;
    const key = material.uuid + (vc ? '|vc' : '');
    let b = this.buckets.get(key);
    if (!b) { b = { material, list: [], vc, indexed: null }; this.buckets.set(key, b); }
    let g = geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    // keep one index convention per bucket so mergeGeometries never sees a mix
    const hasIndex = !!g.index;
    if (b.indexed === null) b.indexed = hasIndex;
    if (b.indexed && !hasIndex) {
      b.indexed = false;
      b.list = b.list.map((old) => (old.index ? old.toNonIndexed() : old));
    } else if (!b.indexed && hasIndex) {
      g = g.toNonIndexed();
    }
    if (vc) {
      const p = g.attributes.position;
      const arr = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const c = colorFn ? colorFn(p.getX(i), p.getY(i), p.getZ(i)) : null;
        arr[i * 3] = c ? c[0] : 1; arr[i * 3 + 1] = c ? c[1] : 1; arr[i * 3 + 2] = c ? c[2] : 1;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    b.list.push(g);
    return this;
  }
  build(group, { castShadow = true, receiveShadow = true, prefix = '' } = {}) {
    for (const b of this.buckets.values()) {
      let merged;
      if (b.list.length === 1) merged = b.list[0];
      else {
        merged = mergeGeometries(b.list, false);
        if (!merged) { console.warn('[architecture] merge failed for', b.material.name); continue; }
        for (const g of b.list) g.dispose();
      }
      const mesh = new THREE.Mesh(merged, b.material);
      mesh.name = (prefix ? prefix + ':' : '') + (b.material.name || 'mesh');
      const ud = b.material.userData || {};
      mesh.castShadow = ud.noCast ? false : castShadow;
      mesh.receiveShadow = ud.noReceive ? false : receiveShadow;
      if (ud.renderOrder) mesh.renderOrder = ud.renderOrder;
      group.add(mesh);
    }
    return group;
  }
}

/* ========================================================================== */
/* Shared craft materials (cached plain PBR)                                   */
/* ========================================================================== */

const _plain = new Map();
function plain(key, make) {
  let m = _plain.get(key);
  if (!m) { m = make(); m.name = key; _plain.set(key, m); }
  return m;
}

/** Aluminium / timber window-frame finishes accepted by the "frame" option. */
export const FRAME_STYLES = {
  aluBronze: { color: 0x3a2f27, metalness: 0.85, roughness: 0.40 },
  aluChampagne: { color: 0x8f8069, metalness: 0.85, roughness: 0.38 },
  aluSilver: { color: 0xb4b8ba, metalness: 0.90, roughness: 0.32 },
  aluWhite: { color: 0xdedad1, metalness: 0.20, roughness: 0.50 },
  aluBlack: { color: 0x1b1c1e, metalness: 0.70, roughness: 0.42 },
};

/** Returns a cached frame material for a FRAME_STYLES key, 'wood', or a Material. */
export function frameMaterial(style = 'aluBronze') {
  if (style && style.isMaterial) return style;
  if (style === 'wood') return Materials.get('dark_wooden_planks', { tile: [0.5, 0.5], tint: 0x8d6c4d, env: 0.45 });
  const key = FRAME_STYLES[style] ? style : 'aluBronze';
  const s = FRAME_STYLES[key];
  return plain('frame_' + key, () => new THREE.MeshStandardMaterial({ color: s.color, metalness: s.metalness, roughness: s.roughness, envMapIntensity: 1.0 }));
}

/** Cached architectural glass (MeshPhysicalMaterial). frosted = translucent satin glass. */
export function glassMaterial(frosted = false) {
  return frosted
    ? plain('glass_frosted', () => new THREE.MeshPhysicalMaterial({
        color: 0xc6d3d2, roughness: 0.34, metalness: 0.0, transparent: true, opacity: 0.74, clearcoat: 0.5, clearcoatRoughness: 0.18,
        envMapIntensity: 1.35, specularIntensity: 0.8, side: THREE.DoubleSide, depthWrite: false,
      }))
    : plain('glass_clear', () => new THREE.MeshPhysicalMaterial({
        color: 0xb9d0cf, roughness: 0.045, metalness: 0.0, transparent: true, opacity: 0.24, clearcoat: 1.0, clearcoatRoughness: 0.03,
        ior: 1.5, envMapIntensity: 1.6, specularIntensity: 1.0, side: THREE.DoubleSide, depthWrite: false,
      }));
}

/** Shared steel / wood helpers used by several components. */
function steelMaterial(color = 0x4b4d4a, roughness = 0.55, metalness = 0.55) {
  return plain('steel_' + color.toString(16) + '_' + roughness + '_' + metalness, () => new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.8 }));
}
function roofWoodMaterial() {
  return Materials.get('dark_wooden_planks', { tile: [0.8, 0.8], tint: 0xb9a48c, env: 0.4 });
}

/** Applies optional position / rotation options to a completed component group. */
function applyPlacement(group, { position = null, rotation = null, ry = null } = {}) {
  if (position) {
    if (Array.isArray(position)) group.position.set(position[0] || 0, position[1] || 0, position[2] || 0);
    else group.position.copy(position);
  }
  if (rotation) {
    if (Array.isArray(rotation)) group.rotation.set(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0);
    else group.rotation.copy(rotation);
  } else if (ry != null) group.rotation.y = ry;
  return group;
}

/** Normal-based metre UV projection for arbitrary shapes (gables, extrusions). */
function projectUVByNormal(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  let uv = geo.attributes.uv;
  if (!uv) { uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2); geo.setAttribute('uv', uv); }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, x, z);
    else if (ax >= az) uv.setXY(i, z, y);
    else uv.setXY(i, x, y);
  }
  uv.needsUpdate = true;
  return geo;
}

/** Cached scanned material with an optional linear RGB exposure gain (cloned, uncached in Materials). */
const _gainMatCache = new Map();
function gainScanMaterial(id, opts, gain) {
  if (!gain) return Materials.get(id, opts);
  const key = id + '|' + JSON.stringify(opts) + '|' + gain.join(',');
  let m = _gainMatCache.get(key);
  if (!m) {
    m = Materials.clone(id, opts);
    m.color.multiply(new THREE.Color().setRGB(gain[0], gain[1], gain[2]));
    m.name = id + (opts.tint != null ? '_' + Number(opts.tint).toString(16) : '') + '_gain';
    _gainMatCache.set(key, m);
  }
  return m;
}

function hexToRgb(hex, fallback = 0xffffff) {
  let n = fallback;
  if (typeof hex === 'number') n = hex >>> 0;
  else if (typeof hex === 'string') { const v = parseInt(hex.replace('#', ''), 16); if (Number.isFinite(v)) n = v >>> 0; }
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (c(r) << 16) | (c(g) << 8) | c(b);
}

/** Resolves either a supplied material or a scanned material recipe (optional exposure gain). */
function resolveScanMaterial({ material = null, materialId = 'white_plaster_rough_01', tile = 2.1, tint = 0xffffff, env = 0.42, gain = null, vertexColors = false, offsetX, offsetY, rotation, roughness, normalScale, macro = null } = {}) {
  if (material && material.isMaterial) return material;
  const opts = { tile, tint, env };
  if (macro) opts.macro = macro;
  if (vertexColors) opts.vertexColors = true;
  if (offsetX != null) opts.offsetX = offsetX;
  if (offsetY != null) opts.offsetY = offsetY;
  if (rotation != null) opts.rotation = rotation;
  if (roughness != null) opts.roughness = roughness;
  if (normalScale != null) opts.normalScale = normalScale;
  return gain ? gainScanMaterial(materialId, opts, gain) : Materials.get(materialId, opts);
}

/**
 * Warm woven linen curtain material. The raw rough_linen scan is strongly blue;
 * this desaturates a copy of its albedo and recolours it to the requested tint
 * (same approach as Scene 01's fabric helper) while keeping the scanned weave
 * and normal map. Falls back to a plain tinted cloth before the scan loads.
 */
const _curtainMatCache = new Map();
function curtainLinenMaterial(color = 0xe6d6b8) {
  const [tr0, tg0, tb0] = hexToRgb(color, 0xe6d6b8);
  const num = (tr0 << 16) | (tg0 << 8) | tb0;
  const key = num.toString(16);
  const cached = _curtainMatCache.get(key);
  if (cached) return cached;
  const base = Materials.get('rough_linen', {});
  let map = null;
  const img = base && base.map && base.map.image;
  try {
    if (img && img.width && img.height && typeof document !== 'undefined') {
      const w = img.width, h = img.height;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      const d = ctx.getImageData(0, 0, w, h), a = d.data;
      let sum = 0;
      for (let i = 0; i < a.length; i += 4) { const l = 0.30 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]; a[i] = l; a[i + 1] = l; a[i + 2] = l; sum += l; }
      const mean = sum / (w * h) || 1, k = 240 / mean;
      const tr = tr0 / 240, tg = tg0 / 240, tb = tb0 / 240;
      for (let i = 0; i < a.length; i += 4) {
        const v = Math.min(255, a[i] * k);
        a[i] = Math.min(255, v * tr); a[i + 1] = Math.min(255, v * tg); a[i + 2] = Math.min(255, v * tb); a[i + 3] = 255;
      }
      ctx.putImageData(d, 0, 0);
      map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(1 / 0.27, 1 / 0.27);
      map.anisotropy = 8;
      map.needsUpdate = true;
    }
  } catch (e) { map = null; }
  const opts = { color: map ? 0xffffff : num, roughness: 0.95, metalness: 0, vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 0.36 };
  if (map) opts.map = map;
  if (base && base.normalMap) {
    const nm = base.normalMap.clone();
    nm.wrapS = nm.wrapT = THREE.RepeatWrapping;
    nm.repeat.set(1 / 0.27, 1 / 0.27);
    nm.needsUpdate = true;
    opts.normalMap = nm;
  }
  const m = new THREE.MeshStandardMaterial(opts);
  m.name = 'curtain_linen_' + key;
  _curtainMatCache.set(key, m);
  return m;
}

/* ========================================================================== */
/* 1. Concrete block wall                                                      */
/* ========================================================================== */

/**
 * Vertex-colour field for the CMU wall: damp rising from the base, streaking
 * under the cap and patchy green moss / algae films. Values multiply the
 * scanned albedo (1 = untouched, < 1 = darker, low R/B = greener).
 */
function blockColorFn(blockBottom, blockH, seed) {
  return (x, y, z) => {
    const h = y - blockBottom;
    const n1 = hash1(x * 0.83 + z * 1.9 + seed * 3.17);
    const n2 = hash1(x * 3.1 + y * 1.7 + z * 2.3 + seed * 5.3);
    const n3 = hash1(x * 9.7 + z * 4.1 + seed * 1.9);
    const low = 1 - sstep(0.0, 0.32 + n1 * 0.5, h);
    const top = sstep(blockH - 0.2, blockH, h) * (0.45 + 0.55 * n2);
    const mossBase = (1 - sstep(0.02, 0.13 + n1 * 0.17, h)) * (0.5 + 0.5 * n2);
    const mossPatch = sstep(0.54, 0.9, n1 * 0.52 + n2 * 0.3 + n3 * 0.18 + low * 0.2);
    const moss = Math.min(1, mossBase * (0.25 + 0.8 * n1) + mossPatch * 0.42 * (0.2 + top));
    const damp = 0.16 * low + 0.12 * top + 0.05 * n3 * (low + top);
    const tone = 1.04 + 0.11 * n3;
    return [
      (1 - damp) * (1 - 0.22 * moss) * tone,
      (1 - damp * 0.92) * (1 - 0.04 * moss) * tone,
      (1 - damp * 0.95) * (1 - 0.34 * moss) * (tone - 0.01),
    ];
  };
}

/**
 * Concrete block (CMU) wall builder.
 *
 * Straight mode (legacy): wall runs along X from -length/2..+length/2, bottom-centre
 * at the group origin, thickness centred on Z, front face toward +Z.
 * Curved / tangent mode: pass curve: { zMin, zMax, lateral, roadX, segLen } to
 * follow a road (roadX(z) is the road centreline x; the wall sits at roadX(z)+lateral)
 * or transforms: [{ x, z, ry, length }] for explicit world-space tangent segments
 * (local +X along the wall, local +Z the right-hand face). Geometry is world-space.
 * Height is total height incl. footing + cap. Blocks use the scanned CMU courses
 * (0.39 x 0.19 m) with a cool-grey gain and per-segment tint variation.
 *
 * @param {object} [opts] see parameter defaults; material overrides accept THREE.Material.
 * @returns {THREE.Group} userData: { mode, length, height, topY, thickness, blockBottom, blockTop, segments, footprint, pilasters, cap, footing, mossSide }
 */
export function buildBlockWall({
  length = 8, height = 1.35, thickness = 0.15,
  pilasterEvery = 3.2, pilasterSize = 0.21, pilasterDepth = null,
  pilasterAtStart = true, pilasterAtEnd = true, endPilaster = false,
  cap = true, capThickness = 0.06, capProud = 0.03,
  footing = true, footingHeight = 0.30, footingProud = 0.045, footingSink = 0.05,
  tint = null, tints = null, blockMaterials = null, blockMaterial = null,
  capMaterial = null, footingMaterial = null, pilasterMaterial = null, mossMaterial = null,
  pillarMaterial = null, pillarBaseMaterial = null, pillarCapMaterial = null,
  moss = true, tufts = null, mossSide = 0, mossBandHeight = 0.44, mossBandY = null,
  seed = 1, materialId = 'concrete_block_wall_03', gain = [2.45, 3.15, 4.30],
  env = 0.38, roughness = 0.98,
  curve = null, transforms = null, segLen = 1.5,
  pillar = null, position = null, rotation = null, ry = null,
} = {}) {
  const group = new THREE.Group();
  group.name = pillar ? 'GatePillar' : 'BlockWall';
  const T = Math.max(0.06, thickness);
  const L0 = Math.max(0.6, length);
  const H = Math.max(0.45, height);
  const concreteCapMat = capMaterial || gainScanMaterial('brushed_concrete', { tile: [1.7, 1.7], tint: 0xf4f0e6, env: 0.38 }, [2.05, 2.15, 2.7]);
  const concreteFootMat = footingMaterial || gainScanMaterial('brushed_concrete', { tile: [2.2, 2.2], tint: 0xc9c4b8, env: 0.34, offsetX: 0.3, offsetY: 0.17 }, [1.5, 1.6, 2.05]);
  const concretePilMat = pilasterMaterial || gainScanMaterial('brushed_concrete', { tile: [1.7, 1.7], tint: 0xd8d3c7, env: 0.35 }, [1.5, 1.6, 2.05]);

  // ---- optional gate pillar mode (solid capped pillar, matches Scene 01 gate pillar)
  if (pillar) {
    const P = typeof pillar === 'object' ? pillar : {};
    const pw = P.width ?? 0.36, pd = P.depth ?? 0.36, ph = P.height ?? 1.2, pBot = P.bottom ?? 0.02;
    const base = P.base === false ? null : Object.assign({ width: pw + 0.08, depth: pd + 0.08, height: 0.14, y: 0 }, P.base || {});
    const capP = P.cap === false ? null : Object.assign({ width: pw + 0.10, depth: pd + 0.10, height: 0.075, y: pBot + ph + 0.04 }, P.cap || {});
    const pMat = pillarMaterial || concreteFootMat;
    const bMat = pillarBaseMaterial || gainScanMaterial('brushed_concrete', { tile: [2.2, 2.2], tint: 0xb0ada4, env: 0.3, offsetX: 0.3, offsetY: 0.17 }, [1.35, 1.5, 1.9]);
    const cMat = pillarCapMaterial || concreteCapMat;
    const pb = new GeoBatch();
    const addBox = (m, w, h, d, y) => {
      const g = new THREE.BoxGeometry(w, h, d);
      projectBoxUV(g, { offset: [0, y, 0] });
      pb.add(m, g, new THREE.Matrix4().makeTranslation(0, y, 0));
    };
    addBox(pMat, pw, ph, pd, pBot + ph / 2);
    if (base) addBox(bMat, base.width, base.height, base.depth, base.y);
    if (capP) addBox(cMat, capP.width, capP.height, capP.depth, capP.y);
    pb.build(group, { prefix: 'pillar' });
    applyPlacement(group, { position, rotation, ry });
    const topY = capP ? capP.y + capP.height / 2 : pBot + ph;
    group.userData = { mode: 'pillar', width: pw, depth: pd, height: ph, topY, bottom: pBot,
      footprint: [{ minX: -pw / 2 - 0.04, maxX: pw / 2 + 0.04, minZ: -pd / 2 - 0.04, maxZ: pd / 2 + 0.04 }] };
    return group;
  }

  const capH = cap ? Math.min(capThickness, H * 0.2) : 0;
  const footH = footing ? Math.min(footingHeight, H * 0.45) : 0;
  const blockBottom = footH;
  const blockH = Math.max(0.12, H - capH - blockBottom);
  const blockTop = blockBottom + blockH;
  const curved = !!(curve || transforms);

  // ---- block material variants (cool grey + per-segment tint variation)
  let variants;
  if (Array.isArray(blockMaterials) && blockMaterials.length) variants = blockMaterials.filter(Boolean);
  else if (blockMaterial) variants = [blockMaterial];
  else {
    const spec = tints || (tint != null ? [{ tint }] : [{ tint: null }, { tint: 0xd2d6dc, offsetX: 0.37 }, { tint: 0xbcc2c8, offsetX: 0.11 }]);
    variants = spec.map((s) => {
      const t = (typeof s === 'object' && s) ? s : { tint: s };
      const opts = { tile: SCAN_TILE.cmuBlock, env, roughness, macro: { scale: 0.42, contrast: 0.11, rough: 0.10, moss: 0.55, streak: 0.35 } };
      if (t.tint != null) opts.tint = t.tint;
      if (t.offsetX) opts.offsetX = t.offsetX;
      if (t.offsetY) opts.offsetY = t.offsetY;
      if (moss) opts.vertexColors = true;
      return gainScanMaterial(materialId, opts, gain);
    });
  }

  // ---- segment runs
  const segs = [];
  let totalLen = 0;
  const pilasterEntries = [];
  let straightPilX = null;
  if (curve) {
    const zMin = curve.zMin, zMax = curve.zMax, lat = curve.lateral || 0, rx = curve.roadX;
    const zSpan = Math.max(0.2, zMax - zMin);
    const n = Math.max(1, Math.round(zSpan / Math.max(0.25, curve.segLen ?? segLen)));
    const dz = zSpan / n;
    let arc = 0;
    for (let i = 0; i < n; i++) {
      const za = zMin + i * dz, zb = za + dz, zc = (za + zb) / 2;
      const xa = rx(za) + lat, xb = rx(zb) + lat;
      const dx = xb - xa, chord = Math.hypot(dx, dz);
      segs.push({ x: (xa + xb) / 2, y: 0, z: zc, yaw: Math.atan2(-dz, dx), len: chord + 0.01, uStart: arc });
      arc += chord;
    }
    totalLen = arc;
    if (pilasterEvery > 0) {
      const cnt = Math.floor((zMax - zMin) / pilasterEvery + 1e-6);
      for (let k = pilasterAtStart ? 0 : 1; k <= cnt; k++) {
        const zp = k === 0 ? zMin + 0.10 : Math.min(zMax - 0.10, zMin + k * pilasterEvery);
        const dxs = rx(zp + 0.1) - rx(zp - 0.1);
        pilasterEntries.push({ x: rx(zp) + lat, z: zp, yaw: Math.atan2(-0.2, dxs) });
      }
    }
    if (endPilaster) {
      const zp = zMax - 0.10;
      const dxs = rx(zp + 0.1) - rx(zp - 0.1);
      pilasterEntries.push({ x: rx(zp) + lat, z: zp, yaw: Math.atan2(-0.2, dxs) });
    }
  } else if (Array.isArray(transforms) && transforms.length) {
    let arc = 0;
    for (const t of transforms) {
      const len = Math.max(0.1, t.length ?? t.len ?? L0);
      const pyaw = t.ry ?? t.yaw ?? 0;
      segs.push({ x: t.x || 0, y: t.y || 0, z: t.z || 0, yaw: pyaw, len, uStart: arc });
      if (endPilaster) {
        const lx = len / 2 - pilasterSize / 2;
        pilasterEntries.push({ x: (t.x || 0) + lx * Math.cos(pyaw), z: (t.z || 0) - lx * Math.sin(pyaw), yaw: pyaw });
      }
      arc += len;
    }
    totalLen = arc;
  } else {
    segs.push({ x: 0, y: 0, z: 0, yaw: 0, len: L0, uStart: 0 });
    totalLen = L0;
  }

  // ---- block panels (bays between pilasters in straight mode; one per segment otherwise)
  const panels = [];
  if (!curved) {
    if (pilasterEvery > 0) {
      const n = Math.max(1, Math.round(Math.max(0.2, L0 - pilasterSize) / pilasterEvery));
      const bayW = (L0 - pilasterSize) / n;
      straightPilX = [];
      for (let k = 0; k <= n; k++) {
        const px = -L0 / 2 + pilasterSize / 2 + k * bayW;
        straightPilX.push(px);
        pilasterEntries.push({ x: px, z: 0, yaw: 0 });
      }
      for (let k = 0; k < n; k++) {
        const x0 = straightPilX[k] + pilasterSize / 2;
        const bw = bayW - pilasterSize;
        if (bw < 0.02) continue;
        const cx = x0 + bw / 2;
        const shift = Math.floor(hash1(k * 3.71 + seed * 1.37) * 5) * 0.39;
        panels.push({ x: cx, y: 0, z: 0, yaw: 0, len: bw, uStart: x0 + shift, uOffset: true });
      }
      if (!panels.length) panels.push({ x: 0, y: 0, z: 0, yaw: 0, len: L0, uStart: 0 });
    } else {
      panels.push({ x: 0, y: 0, z: 0, yaw: 0, len: L0, uStart: Math.floor(hash1(seed * 1.37) * 5) * 0.39, uOffset: true });
    }
  } else {
    for (const s of segs) panels.push({ ...s });
  }

  const batch = new GeoBatch();
  const colorFn = moss ? blockColorFn(blockBottom, blockH, seed) : null;
  const matAt = (k) => variants[Math.min(variants.length - 1, Math.floor(hash1((k + 1) * 4.71 + seed * 1.37) * variants.length))];
  const segMatrix = (p) => new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y || 0, p.z);

  // ---- block bodies (subdivided for a smooth vertex-colour gradient)
  panels.forEach((p, k) => {
    const segX = Math.max(1, Math.ceil(p.len / 0.39));
    const g = new THREE.BoxGeometry(p.len, blockH, T, segX, 8, 1);
    projectBoxUV(g, { offset: [p.uStart + p.len / 2, blockH / 2, 0] });
    const M = segMatrix(p).multiply(new THREE.Matrix4().makeTranslation(0, blockBottom + blockH / 2, 0));
    batch.add(matAt(k), g, M, colorFn);
  });

  // ---- pilasters (proud of both faces, flush with the cap top - 4 mm)
  const pDepth = pilasterDepth != null ? pilasterDepth : T + 0.04;
  pilasterEntries.forEach((pe, k) => {
    const ph = H - 0.004;
    const g = new THREE.BoxGeometry(pilasterSize, ph, pDepth);
    projectBoxUV(g, { offset: [Math.floor(hash1(k * 5.9 + seed) * 5) * 0.39, ph / 2, 0] });
    const M = new THREE.Matrix4().makeRotationY(pe.yaw).setPosition(pe.x, 0, pe.z).multiply(new THREE.Matrix4().makeTranslation(0, ph / 2, 0));
    batch.add(concretePilMat, g, M);
  });

  // ---- footing strip (sunk slightly below grade so terrain dips never expose a gap)
  if (footing && footH > 0.01) {
    const fw = T + 2 * footingProud;
    const sink = Math.max(0, footingSink);
    const fh = footH + sink, fy = (footH - sink) / 2;
    if (!curved) {
      const fg = new THREE.BoxGeometry(L0 + 0.04, fh, fw, Math.max(1, Math.ceil(L0 / 0.8)), 2, 1);
      projectBoxUV(fg, { offset: [0, fh / 2, 0] });
      batch.add(concreteFootMat, fg, new THREE.Matrix4().makeTranslation(0, fy, 0));
    } else {
      for (const p of panels) {
        const fg = new THREE.BoxGeometry(p.len + 0.004, fh, fw, Math.max(1, Math.ceil(p.len / 0.8)), 2, 1);
        projectBoxUV(fg, { offset: [p.uStart, fh / 2, 0] });
        batch.add(concreteFootMat, fg, segMatrix(p).multiply(new THREE.Matrix4().makeTranslation(0, fy, 0)));
      }
    }
  }

  // ---- cap stones
  if (cap && capH > 0.005) {
    const cw = T + 2 * capProud;
    const cy = H - capH / 2;
    if (!curved) {
      const nc = Math.max(1, Math.round(L0 / 0.39));
      const sl = L0 / nc;
      for (let i = 0; i < nc; i++) {
        const x = -L0 / 2 + (i + 0.5) * sl;
        const cg = new THREE.BoxGeometry(sl - 0.008, capH, cw, 1, 1, 1);
        projectBoxUV(cg, { offset: [x + hash1(i * 2.1 + seed) * 0.9, capH / 2, 0] });
        batch.add(concreteCapMat, cg, new THREE.Matrix4().makeTranslation(x, cy, 0));
      }
    } else {
      for (const p of panels) {
        const cg = new THREE.BoxGeometry(p.len + 0.004, capH, cw, 1, 1, 1);
        projectBoxUV(cg, { offset: [p.uStart + hash1((p.z || 0) * 1.7 + seed) * 0.9, capH / 2, 0] });
        batch.add(concreteCapMat, cg, segMatrix(p).multiply(new THREE.Matrix4().makeTranslation(0, cy, 0)));
      }
    }
  }

  // ---- optional moss / damp decal planes using an external material (e.g. Scene 01 moss)
  const sides = mossSide === 0 ? [1, -1] : [mossSide > 0 ? 1 : -1];
  if (mossMaterial) {
    const bandH = Math.max(0.1, mossBandHeight);
    const bandY = mossBandY != null ? mossBandY : 0.30;
    panels.forEach((p, k) => {
      for (const side of sides) {
        const w = p.len * 0.995;
        const m = new THREE.PlaneGeometry(w, bandH);
        const uv = m.attributes.uv;
        const uOff = hash1(k * 2.9 + (p.z || 0) * 0.31 + seed * 0.7 + (side > 0 ? 1.3 : 4.7)) * 5;
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (w / 1.2) + uOff);
        const Tm = new THREE.Matrix4().makeTranslation(0, bandY, side * (T / 2 + 0.006));
        if (side < 0) Tm.multiply(new THREE.Matrix4().makeRotationY(PI));
        batch.add(mossMaterial, m, segMatrix(p).multiply(Tm));
      }
    });
  }

  batch.build(group, { prefix: 'wall' });

  // ---- small moss tufts hugging the base (kit vertex-colour / showcase mode)
  const wantTufts = tufts == null ? (moss && !mossMaterial) : tufts;
  if (moss && wantTufts) {
    const tuftMat = plain('moss_tuft', () => new THREE.MeshStandardMaterial({ color: 0x4c5a29, roughness: 0.95, metalness: 0.0, vertexColors: true, envMapIntensity: 0.35 }));
    const tb = new GeoBatch();
    panels.forEach((p, pi) => {
      const nT = Math.max(1, Math.round(p.len * 2.1));
      for (let i = 0; i < nT; i++) {
        const t = (i + 0.5) / nT;
        const side = mossSide === 0 ? (i % 2 === 0 ? 1 : -1) : (mossSide > 0 ? 1 : -1);
        const r1 = hash1(i * 1.7 + pi * 2.3 + seed);
        const s = 0.35 + r1 * r1 * 1.0;
        const lx = -p.len / 2 + 0.1 + t * (p.len - 0.2) + (hash1(i * 2.3 + seed) - 0.5) * 0.34;
        const g = new THREE.IcosahedronGeometry(0.058, 1);
        g.scale((1.5 + r1 * 0.9) * s, 0.24 * s + 0.012, (0.58 + r1 * 0.3) * s);
        const loc = xform(lx, footH + 0.004 + 0.006 * s, side * (T / 2 + 0.045 + 0.004 * s), 0, hash1(i * 2.9) * 0.6 - 0.3, 0);
        tb.add(tuftMat, g, segMatrix(p).multiply(loc), (px, py, pz) => {
          const v = 0.4 + 0.34 * hash1(px * 3.1 + pz * 2.7 + py * 3.3);
          return [v * 0.86, v, v * 0.6];
        });
      }
    });
    tb.build(group, { prefix: 'wall:tufts', receiveShadow: true });
  }

  applyPlacement(group, { position, rotation, ry });

  const segInfo = panels.map((p) => {
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const lx of [-p.len / 2, p.len / 2]) for (const lz of [-T / 2, T / 2]) {
      const wx = p.x + lx * c + lz * s, wz = p.z - lx * s + lz * c;
      minX = Math.min(minX, wx); maxX = Math.max(maxX, wx); minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
    }
    return {
      x: p.x, y: p.y || 0, z: p.z, yaw: p.yaw, length: p.len,
      x0: p.x - c * p.len / 2, z0: p.z + s * p.len / 2, x1: p.x + c * p.len / 2, z1: p.z - s * p.len / 2,
      aabb: { minX, maxX, minZ, maxZ },
    };
  });
  group.userData = {
    mode: curve ? 'curve' : (transforms ? 'transforms' : 'straight'),
    length: totalLen, height: H, topY: H, thickness: T, blockBottom, blockTop,
    pilasterXs: straightPilX, pilasters: pilasterEntries.map((e) => ({ x: e.x, z: e.z, yaw: e.yaw })),
    segments: segInfo, footprint: segInfo.map((s) => ({ ...s.aabb })),
    cap: !!cap, footing: !!footing, mossSide: mossSide || 0,
    curve: curve ? { zMin: curve.zMin, zMax: curve.zMax, lateral: curve.lateral || 0, segLen: curve.segLen ?? segLen } : null,
  };
  return group;
}

/**
 * Collider / bounds helper matching buildBlockWall placement.
 * pad is extra clearance beyond half the wall thickness.
 * Returns a single { minX, maxX, minZ, maxZ, label } or, when chunk > 0, an
 * array of chunks (road-curve chunks are split evenly along z exactly like the
 * Scene 01 wall colliders: n = max(1, round((zMax-zMin)/chunk))).
 */
export function wallCollider({
  curve = null, transforms = null, length = 8, thickness = 0.15, pad = 0,
  x = 0, z = 0, ry = 0, label = 'wall', chunk = 0, yMin = null, yMax = null,
} = {}) {
  const T = Math.max(0.02, thickness), padV = Math.max(0, pad), halfW = T / 2 + padV;
  const withY = (c) => (yMin != null || yMax != null ? { ...c, yMin, yMax } : c);
  if (curve) {
    const { zMin, zMax, lateral = 0, roadX } = curve;
    const sample = (za, zb, close) => {
      let minX = Infinity, maxX = -Infinity;
      for (let zz = za; zz <= zb + 1e-6; zz += 0.4) { const wx = roadX(zz) + lateral; if (wx < minX) minX = wx; if (wx > maxX) maxX = wx; }
      if (close) { const wx = roadX(zb) + lateral; if (wx < minX) minX = wx; if (wx > maxX) maxX = wx; }
      return { minX: minX - halfW, maxX: maxX + halfW, minZ: za, maxZ: zb };
    };
    if (chunk > 0) {
      const nC = Math.max(1, Math.round((zMax - zMin) / chunk));
      const dzc = (zMax - zMin) / nC;
      const out = [];
      for (let i = 0; i < nC; i++) out.push(withY({ ...sample(zMin + i * dzc, zMin + (i + 1) * dzc, false), label }));
      return out;
    }
    return withY({ ...sample(zMin, zMax, true), label });
  }
  const one = (s) => {
    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const lx of [-s.len / 2, s.len / 2]) for (const lz of [-halfW, halfW]) {
      const wx = s.x + lx * c + lz * sn, wz = s.z - lx * sn + lz * c;
      if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
      if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
    }
    return { minX, maxX, minZ, maxZ };
  };
  if (Array.isArray(transforms) && transforms.length) {
    const res = transforms.map((t) => withY({ ...one({ x: t.x || 0, z: t.z || 0, yaw: t.ry ?? t.yaw ?? 0, len: Math.max(0.1, t.length ?? t.len ?? length) }), label }));
    return res.length === 1 ? res[0] : res;
  }
  if (chunk > 0) {
    const nC = Math.max(1, Math.round(length / chunk));
    const dl = length / nC, out = [];
    const c = Math.cos(ry), sn = Math.sin(ry);
    for (let i = 0; i < nC; i++) {
      const lx = -length / 2 + (i + 0.5) * dl;
      out.push(withY({ ...one({ x: x + lx * c, z: z - lx * sn, yaw: ry, len: dl }), label }));
    }
    return out;
  }
  return withY({ ...one({ x, z, yaw: ry, len: length }), label });
}

/**
 * Scanned plaster / rendered wall panel with optional rectangular openings.
 * Origin bottom-centre; wall spans local X (-width/2..+width/2), Y 0..height,
 * thickness centred on Z and faces +/-Z. UVs are in metres; optional vertex
 * colours add a damp / streak gradient tuned for weathered plaster.
 *
 * @param {object} [opts]
 * @param {number} [opts.width=6] @param {number} [opts.height=2.7] @param {number} [opts.thickness=0.16]
 * @param {string} [opts.materialId='white_plaster_rough_01'] @param {THREE.Material|null} [opts.material]
 * @param {number|string} [opts.tint=0xecd8b2] @param {number} [opts.tile=2.1] @param {number[]} [opts.gain=[2.55,2.65,3.2]]
 * @param {boolean} [opts.vertexColors=false]
 * @param {Array<{x:number,y:number,w:number,h:number}>|null} [opts.openings] x = centre from wall centre, y = bottom from wall bottom
 * @returns {THREE.Group} userData: { width, height, thickness, openings, material }
 */
export function buildPlasterWall({
  width = 6, height = 2.7, thickness = 0.16,
  materialId = 'white_plaster_rough_01', material = null,
  tile = 2.1, tint = 0xecd8b2, env = 0.38, gain = [2.55, 2.65, 3.2], offsetX, offsetY,
  vertexColors = false, openings = null, colorFn = null, seed = 1,
  position = null, rotation = null, ry = null,
} = {}) {
  const group = new THREE.Group();
  group.name = 'PlasterWall';
  const W = Math.max(0.1, width), H = Math.max(0.1, height), T = Math.max(0.04, thickness);
  let mat = material;
  if (!mat) {
    const opts = { tile, tint, env };
    if (offsetX != null) opts.offsetX = offsetX;
    if (offsetY != null) opts.offsetY = offsetY;
    if (vertexColors) opts.vertexColors = true;
    mat = gainScanMaterial(materialId, opts, gain);
  }
  const vc = !!(mat && mat.vertexColors);
  const cfn = vc ? (colorFn || ((x, y, z) => {
    const n = hash1(x * 1.7 + y * 0.9 + z * 2.1 + seed * 0.77);
    const damp = 1 - sstep(0.20, 0.85 + n * 0.3, y);
    const k = (1 - 0.10 * damp) * (0.975 + 0.045 * n);
    return [k, k * 0.985, k * 0.955];
  })) : null;
  const batch = new GeoBatch();
  const addPanel = (x0, x1, y0, y1) => {
    const w = x1 - x0, h = y1 - y0;
    if (w < 0.01 || h < 0.01) return;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const g = new THREE.BoxGeometry(w, h, T, 1, Math.max(1, Math.round(h / 0.3)), 1);
    projectBoxUV(g, { offset: [cx, cy, 0] });
    batch.add(mat, g, new THREE.Matrix4().makeTranslation(cx - W / 2, cy, 0), cfn);
  };
  const ops = (openings || []).map((o) => ({
    x0: Math.max(0, o.x - o.w / 2 + W / 2), x1: Math.min(W, o.x + o.w / 2 + W / 2),
    y0: Math.max(0, o.y), y1: Math.min(H, o.y + o.h),
  })).filter((o) => o.x1 - o.x0 > 0.02 && o.y1 - o.y0 > 0.02).sort((a, b) => a.x0 - b.x0);
  let cursor = 0;
  for (const o of ops) {
    if (o.x0 > cursor + 0.005) addPanel(cursor, o.x0, 0, H);
    if (o.y0 > 0.005) addPanel(o.x0, o.x1, 0, o.y0);
    if (o.y1 < H - 0.005) addPanel(o.x0, o.x1, o.y1, H);
    cursor = Math.max(cursor, o.x1);
  }
  if (ops.length === 0) addPanel(0, W, 0, H);
  else if (cursor < W - 0.005) addPanel(cursor, W, 0, H);
  batch.build(group, { prefix: 'plaster' });
  applyPlacement(group, { position, rotation, ry });
  group.userData = { width: W, height: H, thickness: T, openings: ops, material: mat };
  return group;
}

/**
 * Extruded triangular gable infill. Origin bottom-centre (base at y=0, apex at
 * y=height); spans local X (-width/2..+width/2), extruded thickness centred on Z.
 *
 * @param {object} [opts] same material recipe options as buildPlasterWall plus width, height, thickness.
 * @returns {THREE.Group} userData: { width, height, thickness, material }
 */
export function buildGableWall({
  width = 6, height = 1.8, thickness = 0.12,
  materialId = 'white_plaster_rough_01', material = null,
  tile = 2.1, tint = 0xecd8b2, env = 0.38, gain = [2.55, 2.65, 3.2], offsetX, offsetY,
  vertexColors = false, colorFn = null, seed = 1,
  position = null, rotation = null, ry = null,
} = {}) {
  const group = new THREE.Group();
  group.name = 'GableWall';
  const W = Math.max(0.2, width), H = Math.max(0.1, height), T = Math.max(0.02, thickness);
  let mat = material;
  if (!mat) {
    const opts = { tile, tint, env };
    if (offsetX != null) opts.offsetX = offsetX;
    if (offsetY != null) opts.offsetY = offsetY;
    if (vertexColors) opts.vertexColors = true;
    mat = gainScanMaterial(materialId, opts, gain);
  }
  const vc = !!(mat && mat.vertexColors);
  const cfn = vc ? (colorFn || ((x, y, z) => {
    const n = hash1(x * 1.7 + y * 0.9 + z * 2.1 + seed);
    const k = 0.96 + 0.06 * n;
    return [k, k * 0.985, k * 0.955];
  })) : null;
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2, 0); shape.lineTo(W / 2, 0); shape.lineTo(0, H); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, steps: 1, curveSegments: 1 });
  g.translate(0, 0, -T / 2);
  projectUVByNormal(g);
  if (offsetX || offsetY) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + (offsetX || 0), uv.getY(i) + (offsetY || 0));
  }
  const batch = new GeoBatch();
  batch.add(mat, g, null, cfn);
  batch.build(group, { prefix: 'gable' });
  applyPlacement(group, { position, rotation, ry });
  group.userData = { width: W, height: H, thickness: T, material: mat };
  return group;
}


/* ========================================================================== */
/* 2. Kawara tile roof                                                         */
/* ========================================================================== */

/**
 * Builds a Japanese kawara (pantile) roof with corrected scanned-tile UVs:
 * eave course of individual round tile ends, round verge rolls, ridge tiles
 * with collars/end caps, timber fascia, soffit and rafter tails. Both slopes,
 * verge, eave tiles and ridge are merged per material into a few meshes.
 *
 * Origin: ridge line at z = 0 for 'gable'; y = 0 is the eave top surface.
 * Place at y = wallTopY - userData.rafterUnderAtWallY for rafter tails to meet
 * the wall plate. Optional position / rotation / ry place the group.
 *
 * @param {object} [opts]
 * @param {number} [opts.width=8] Total roof width along X incl. verges (m).
 * @param {number} [opts.depth=5] Building depth along Z (m).
 * @param {number} [opts.pitchDeg=25.5] @param {number} [opts.overhang=0.65]
 * @param {boolean} [opts.ridge=true] @param {boolean} [opts.eaveTiles=true]
 * @param {string} [opts.materialId='grey_roof_tiles'] @param {'gable'|'shed'} [opts.type='gable']
 * @param {number} [opts.thickness=0.09] @param {boolean} [opts.rafters=true] @param {number} [opts.rafterSpacing=0.45]
 * @param {boolean} [opts.verge=true] @param {boolean} [opts.fascia=true] @param {boolean} [opts.soffit=true]
 * @param {number|string} [opts.tint] Optional tile tint when not passing materials.
 * @param {THREE.Material|null} [opts.tileMaterial] Override slope tile material (e.g. Scene 01 roofTile).
 * @param {THREE.Material|null} [opts.trimMaterial] Override eave/verge/ridge material (e.g. Scene 01 roofCap).
 * @param {THREE.Material|null} [opts.woodMaterial] Override fascia/soffit/rafter timber.
 * @param {THREE.Material|null} [opts.fasciaMaterial] @param {THREE.Material|null} [opts.soffitMaterial] @param {THREE.Material|null} [opts.rafterMaterial]
 * @returns {THREE.Group} userData: { eaveY, ridgeY, ridgeTopY, pitch, run, rise, slopeLength, thickness, width, depth, tileColumns, tilePitch, type, overhang, rafterUnderAtWallY }
 */
export function buildKawaraRoof({
  width = 8, depth = 5, pitchDeg = 25.5, overhang = 0.65, ridge = true, eaveTiles = true,
  materialId = 'grey_roof_tiles', type = 'gable', thickness = 0.09,
  rafters = true, rafterSpacing = 0.45, verge = true, fascia = true, soffit = true, tint,
  tileMaterial = null, trimMaterial = null, woodMaterial = null,
  fasciaMaterial = null, soffitMaterial = null, rafterMaterial = null,
  position = null, rotation = null, ry = null,
} = {}) {
  const group = new THREE.Group();
  group.name = 'KawaraRoof';
  const W = Math.max(1.2, width), D = Math.max(1.0, depth);
  const pitch = THREE.MathUtils.degToRad(Math.min(68, Math.max(2, pitchDeg)));
  const sinP = Math.sin(pitch), cosP = Math.cos(pitch), tanP = Math.tan(pitch);
  const gable = type !== 'shed';
  const run = gable ? D / 2 + overhang : D + overhang;
  const rise = run * tanP;
  const slopeLen = run / cosP;
  const T = Math.max(0.03, thickness);

  const tileInfo = SCAN_TILE.roofTiles[materialId] || SCAN_TILE.roofTiles.grey_roof_tiles;
  const nominalPitch = tileInfo.tile[0] / tileInfo.cols;
  const nc = Math.max(2, Math.round(W / nominalPitch));
  const pitchX = W / nc;
  const tileOpts = { tile: [pitchX * tileInfo.cols, tileInfo.tile[1]], env: 0.55 };
  if (materialId.indexOf('roof_tiles') >= 0) tileOpts.macro = { scale: 0.28, contrast: 0.14, rough: 0.12, moss: 0.60, streak: 0.22 };
  if (tint != null) tileOpts.tint = tint;
  const tileMat = tileMaterial || Materials.get(materialId, tileOpts);
  const trimOpts = { tile: [0.9, 0.9], env: 0.6, tint: tint ?? 0xcfcfcd, macro: { scale: 0.6, contrast: 0.09, rough: 0.08 } };
  const trimMat = trimMaterial || Materials.get(materialId, trimOpts);
  const woodMat = woodMaterial || roofWoodMaterial();
  const fasciaMat = fasciaMaterial || woodMat;
  const soffitMat = soffitMaterial || woodMat;
  const rafterMat = rafterMaterial || woodMat;

  const N = new THREE.Vector3(0, cosP, sinP);
  const down = new THREE.Vector3(0, -sinP, cosP);
  const up = down.clone().negate();
  const Pe = new THREE.Vector3(0, 0, run);
  const Pm = new THREE.Vector3(0, rise / 2, run / 2);
  const alongSlope = new THREE.Matrix4().makeRotationX(pitch + PI / 2);
  const batch = new GeoBatch();

  // ---- one slope (front +Z; optional pre-transform mirrors it to the back)
  function addSlope(pre) {
    const put = (mat, g, m, cfn) => batch.add(mat, g, m ? pre.clone().multiply(m) : pre, cfn);
    // tile deck
    const deck = new THREE.BoxGeometry(W, T, slopeLen);
    projectBoxUV(deck, { offset: [W / 2, 0, slopeLen / 2] });
    const deckPos = Pm.clone().addScaledVector(N, -T / 2);
    put(tileMat, deck, xform(deckPos.x, deckPos.y, deckPos.z, pitch));
    // soffit boards over the overhang (eave -> 0.08 m inside the wall line)
    if (soffit) {
      const cover = Math.min(run, Math.max(0.12, overhang + 0.08));
      const Ls = cover / cosP;
      const c = Pe.clone().addScaledVector(up, Ls / 2).addScaledVector(N, -(T + 0.012));
      const sg = new THREE.BoxGeometry(W - 0.03, 0.024, Ls);
      projectBoxUV(sg, { offset: [W / 2, 0, Ls / 2] });
      put(soffitMat, sg, xform(c.x, c.y, c.z, pitch));
    }
    // rafter tails
    if (rafters) {
      const rLen = (overhang + 0.36) / cosP;
      const usable = W - 0.26;
      const n = Math.max(2, Math.round(usable / Math.max(0.15, rafterSpacing)) + 1);
      for (let i = 0; i < n; i++) {
        const x = -usable / 2 + (usable * i) / (n - 1);
        const c = Pe.clone().setX(x).addScaledVector(up, rLen / 2 - 0.018).addScaledVector(N, -(T + 0.024 + 0.03));
        const rg = new THREE.BoxGeometry(0.045, 0.06, rLen);
        projectBoxUV(rg, { offset: [x, 0, 0] });
        put(rafterMat, rg, xform(c.x, c.y, c.z, pitch));
      }
    }
    // fascia board at the eave
    if (fascia) {
      const fg = new THREE.BoxGeometry(W, 0.12, 0.028);
      projectBoxUV(fg, { offset: [W / 2, 0, 0] });
      put(fasciaMat, fg, new THREE.Matrix4().makeTranslation(0, -T * cosP - 0.045, run + 0.016));
    }
    // eave course: individual round tile ends (barrel + mouth disc + boss)
    if (eaveTiles) {
      const rBarrel = 0.056, lenBarrel = 0.11, rDisc = 0.066, rBoss = 0.027;
      const eaveFace = Pe.clone().addScaledVector(N, -T * 0.56);
      for (let k = 0; k < nc; k++) {
        const base = eaveFace.clone().setX(-W / 2 + (k + 0.5) * pitchX);
        const cB = base.clone().addScaledVector(down, lenBarrel / 2 - 0.045);
        const gB = uvCylinder(new THREE.CylinderGeometry(rBarrel * 0.93, rBarrel, lenBarrel, 12, 1), rBarrel, lenBarrel);
        put(trimMat, gB, xform(cB.x, cB.y, cB.z, 0, 0, 0).multiply(alongSlope));
        const cD = base.clone().addScaledVector(down, lenBarrel - 0.045 + 0.008);
        const gD = uvCylinder(new THREE.CylinderGeometry(rDisc, rDisc, 0.016, 14, 1), rDisc, 0.016);
        put(trimMat, gD, xform(cD.x, cD.y, cD.z, 0, 0, 0).multiply(alongSlope));
        const cS = base.clone().addScaledVector(down, lenBarrel - 0.045 + 0.016 + 0.009);
        const gS = uvCylinder(new THREE.CylinderGeometry(rBoss * 0.78, rBoss, 0.018, 8, 1), rBoss, 0.018);
        put(trimMat, gS, xform(cS.x, cS.y, cS.z, 0, 0, 0).multiply(alongSlope));
      }
    }
    // verge rolls (thick round tiles along both gable edges) + corner end tiles
    if (verge) {
      for (const sx of [-1, 1]) {
        const vx = sx * (W / 2 - 0.075);
        const vLen = slopeLen + 0.02;
        const vg = uvCylinder(new THREE.CylinderGeometry(0.094, 0.094, vLen, 12, 1), 0.094, vLen);
        const vc = Pm.clone().setX(vx).addScaledVector(N, 0.022);
        put(trimMat, vg, xform(vc.x, vc.y, vc.z, 0, 0, 0).multiply(alongSlope));
        const ec = Pe.clone().addScaledVector(N, -T * 0.2).setX(vx).addScaledVector(down, 0.028);
        const eg = uvCylinder(new THREE.CylinderGeometry(0.112, 0.112, 0.05, 14, 1), 0.112, 0.05);
        put(trimMat, eg, xform(ec.x, ec.y, ec.z, 0, 0, 0).multiply(alongSlope));
      }
    }
  }

  // ---- round ridge with stacked courses, crown, collars and end caps
  function addRoundRidge(yBase) {
    const Lr = W + 0.06;
    const c1 = new THREE.BoxGeometry(Lr, 0.075, 0.30);
    projectBoxUV(c1, { offset: [W / 2, 0, 0.15] });
    batch.add(trimMat, c1, xform(0, yBase + 0.02, 0));
    const c2 = new THREE.BoxGeometry(Lr + 0.02, 0.06, 0.235);
    projectBoxUV(c2, { offset: [W / 2, 0, 0.1175] });
    batch.add(trimMat, c2, xform(0, yBase + 0.082, 0));
    const rCrown = 0.078, crownLen = W + 0.12, crownY = yBase + 0.158;
    const rotX = new THREE.Matrix4().makeRotationZ(-PI / 2);
    const crown = uvCylinder(new THREE.CylinderGeometry(rCrown, rCrown, crownLen, 14, 1), rCrown, crownLen);
    batch.add(trimMat, crown, new THREE.Matrix4().makeTranslation(0, crownY, 0).multiply(rotX));
    const nCol = Math.max(1, Math.floor(W / 0.62));
    for (let i = 1; i <= nCol; i++) {
      const x = -W / 2 + (W * i) / (nCol + 1);
      const col = uvCylinder(new THREE.CylinderGeometry(rCrown + 0.014, rCrown + 0.014, 0.05, 14, 1), rCrown + 0.014, 0.05);
      batch.add(trimMat, col, new THREE.Matrix4().makeTranslation(x, crownY, 0).multiply(rotX));
    }
    for (const sx of [-1, 1]) {
      const xp = sx * (W / 2 + 0.078);
      const plate = new THREE.BoxGeometry(0.034, 0.21, 0.21);
      projectBoxUV(plate, { offset: [0, 0, 0] });
      batch.add(trimMat, plate, xform(xp, crownY + 0.005, 0, PI / 4, 0, 0));
      const xd = sx * (W / 2 + 0.108);
      const disc = uvCylinder(new THREE.CylinderGeometry(0.104, 0.104, 0.05, 16, 1), 0.104, 0.05);
      batch.add(trimMat, disc, new THREE.Matrix4().makeTranslation(xd, crownY, 0).multiply(rotX));
      const xb = sx * (W / 2 + 0.148);
      const boss = uvCylinder(new THREE.CylinderGeometry(0.03, 0.036, 0.03, 10, 1), 0.036, 0.03);
      batch.add(trimMat, boss, new THREE.Matrix4().makeTranslation(xb, crownY, 0).multiply(rotX));
    }
  }
  function addShedEdge(yBase) {
    const board = new THREE.BoxGeometry(W, 0.16, 0.03);
    projectBoxUV(board, { offset: [W / 2, 0, 0] });
    batch.add(fasciaMat, board, xform(0, yBase - T / cosP - 0.055, -0.02));
    const capE = new THREE.BoxGeometry(W + 0.02, 0.05, 0.26);
    projectBoxUV(capE, { offset: [W / 2, 0, 0.13] });
    batch.add(trimMat, capE, xform(0, yBase + 0.022, -0.035));
  }

  addSlope(new THREE.Matrix4());
  if (gable) {
    addSlope(new THREE.Matrix4().makeRotationY(PI));
    if (ridge) addRoundRidge(rise);
  } else if (ridge) addShedEdge(rise);

  batch.build(group, { prefix: 'roof' });
  applyPlacement(group, { position, rotation, ry });
  const rafterUnderAtWallY = overhang * tanP - (T + (rafters ? 0.084 : 0.024)) * cosP;
  group.userData = {
    eaveY: 0, ridgeY: rise, ridgeTopY: rise + (ridge ? 0.236 : 0.05),
    pitch: pitchDeg, pitchRad: pitch, run, rise, slopeLength: slopeLen, thickness: T, width: W, depth: D,
    tileColumns: nc, tilePitch: pitchX, type: gable ? 'gable' : 'shed', overhang, rafterUnderAtWallY,
  };
  return group;
}

/* ========================================================================== */
/* 3 + 4. Sliding windows and doors                                            */
/* ========================================================================== */

function boxAt(material, w, h, d, x, y, z, batch, uvOffset) {
  const g = new THREE.BoxGeometry(w, h, d);
  projectBoxUV(g, { offset: uvOffset || [x, y, 0] });
  batch.add(material, g, new THREE.Matrix4().makeTranslation(x, y, z));
}

/**
 * Shared builder for aluminium sliding windows / doors (hikidashi sashes).
 * Origin: bottom-centre of the outer frame, facing +Z (exterior = +Z).
 */
function buildSlidingOpening({
  kind = 'window', width = 1.6, height = 1.2, panes = 2, frame = 'aluBronze',
  frosted = false, curtain = false, curtainColor = 0xe6d6b8, curtainWidth = 0.82,
  curtain2 = false, curtain2Color = 0xcbb994, curtain2Width = 0.42,
  sill = true, kickPanel = false, threshold = false, backingMaterial = null,
  position = null, rotation = null, ry = null,
} = {}) {
  const group = new THREE.Group();
  group.name = kind === 'door' ? 'SlidingDoor' : 'SlidingWindow';
  const W = Math.max(0.3, width), H = Math.max(0.3, height);
  const P = Math.max(1, Math.round(panes));
  const fm = frameMaterial(frame);
  const gm = glassMaterial(frosted);

  const fb = new GeoBatch();   // frame members + threshold
  const gb = new GeoBatch();   // glass panes
  const sb = new GeoBatch();   // sill / panels
  const cb = new GeoBatch();   // curtains (merged per curtain material)

  const face = 0.048, depth = 0.064;
  const y0 = kind === 'door' ? 0.032 : face;
  const y1 = H - face;
  const gw = W - 2 * face;
  const gh = y1 - y0;

  // ---- outer frame
  boxAt(fm, W, face, depth, 0, H - face / 2, 0, fb);
  boxAt(fm, W, y0, depth, 0, y0 / 2, 0, fb);
  boxAt(fm, face, gh, depth, -(W / 2 - face / 2), (y0 + y1) / 2, 0, fb);
  boxAt(fm, face, gh, depth, W / 2 - face / 2, (y0 + y1) / 2, 0, fb);

  // ---- sliding sashes
  const stile = 0.032, sashDepth = 0.03;
  const overlap = P > 1 ? 0.032 : 0;
  const sw = gw / P + overlap;
  const kickH = kickPanel ? Math.min(0.32, gh * 0.28) : 0.034;
  const railHi = 0.034;
  const glassY0 = y0 + kickH;
  const glassY1 = y1 - railHi;
  for (let i = 0; i < P; i++) {
    const ci = -gw / 2 + (i + 0.5) * (gw / P);
    const zi = P > 1 ? (i % 2 === 0 ? 0.015 : -0.015) : 0;
    const xL = ci - sw / 2 + stile / 2, xR = ci + sw / 2 - stile / 2;
    boxAt(fm, stile, gh, sashDepth, xL, (y0 + y1) / 2, zi, fb);
    boxAt(fm, stile, gh, sashDepth, xR, (y0 + y1) / 2, zi, fb);
    boxAt(fm, sw - stile * 2, railHi, sashDepth, ci, y1 - railHi / 2, zi, fb);
    boxAt(fm, sw - stile * 2, kickH, sashDepth, ci, y0 + kickH / 2, zi, fb);
    const vgW = sw - stile * 2, vgH = glassY1 - glassY0;
    if (vgW > 0.02 && vgH > 0.02) {
      const pg = new THREE.PlaneGeometry(vgW, vgH);
      const uv = pg.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * vgW, uv.getY(k) * vgH);
      gb.add(gm, pg, new THREE.Matrix4().makeTranslation(ci, (glassY0 + glassY1) / 2, zi));
    }
    if (kind === 'door' || H > 1.35) {
      const my = glassY0 + (glassY1 - glassY0) * (kind === 'door' ? 0.62 : 0.5);
      boxAt(fm, sw - stile * 2, 0.022, sashDepth * 0.8, ci, my, zi + 0.004, fb);
    }
  }

  // ---- stone sill (windows) / metal threshold (doors) merged into the frame bucket
  if (sill && kind !== 'door') {
    const sm = Materials.get('brushed_concrete', { tile: [0.9, 0.9], tint: 0xc4bfb5, env: 0.55 });
    boxAt(sm, W + 0.10, 0.046, 0.125, 0, -0.025, 0.03, sb, [W / 2, 0, 0.06]);
  }
  if (threshold || kind === 'door') {
    boxAt(fm, W + 0.02, 0.02, 0.12, 0, -0.012, 0.012, fb);
  }

  // ---- dark interior backing behind the glass (for solid Scene 01 walls)
  if (backingMaterial) {
    const bg = new THREE.PlaneGeometry(W - 0.015, H - 0.015);
    const uv = bg.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (W - 0.015), uv.getY(k) * (H - 0.015));
    sb.add(backingMaterial, bg, new THREE.Matrix4().makeTranslation(0, H / 2, -0.070));
  }

  // ---- pleated curtains behind the glass (warm woven linen, baked fold shading)
  const curtainMats = [];
  const addCurtain = (cw, color, side, zc, phase, lam) => {
    const w = Math.max(0.08, cw);
    const ch = gh + 0.04;
    const lambda = 0.078, amp = 0.017;
    const segs = Math.max(24, Math.round(w / 0.011));
    const cg = new THREE.PlaneGeometry(w, ch, segs, 1);
    const p = cg.attributes.position, uv = cg.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i), ly = p.getY(i);
      const ph = (lx / lambda) * TAU + phase;
      p.setZ(i, Math.sin(ph) * amp + Math.sin(ph * 0.5 + 1.3) * 0.004);
      uv.setXY(i, lx + 0.06 + phase * 0.37, ly + ch / 2);
    }
    cg.computeVertexNormals();
    const xc = side === 'right' ? (gw / 2 - 0.006 - w / 2) : (-gw / 2 + 0.006 + w / 2);
    const yc = (y0 + y1) / 2;
    const cm = curtainLinenMaterial(color);
    curtainMats.push(cm);
    cb.add(cm, cg, new THREE.Matrix4().makeTranslation(xc, yc, zc), (x, y, z) => {
      const ph = ((x - xc) / lam) * TAU + phase;
      const k = 0.84 + 0.16 * (0.5 + 0.5 * Math.sin(ph + 0.7));
      return [k, k * 0.985, k * 0.955];
    });
  };
  if (curtain) {
    const cw = Math.min(gw - 0.01, gw * Math.min(1, Math.max(0.15, curtainWidth)));
    addCurtain(cw, curtainColor, 'left', -0.046, 0, 0.078);
  }
  if (curtain2) {
    const cw2 = Math.min(gw - 0.01, gw * Math.min(1, Math.max(0.15, curtain2Width)));
    addCurtain(cw2, curtain2Color, 'right', -0.044, 1.9, 0.074);
  }

  fb.build(group, { prefix: 'frame' });
  if (sb.buckets.size) sb.build(group, { prefix: 'sill' });
  const glassGroup = new THREE.Group();
  gb.build(glassGroup, { castShadow: false, receiveShadow: false, prefix: 'glass' });
  glassGroup.traverse((o) => { if (o.isMesh) o.renderOrder = 4; });
  group.add(glassGroup);
  if (cb.buckets.size) {
    const cgOut = new THREE.Group();
    cb.build(cgOut, { castShadow: false, receiveShadow: false, prefix: 'curtain' });
    cgOut.traverse((o) => { if (o.isMesh) o.renderOrder = 2; });
    group.add(cgOut);
  }
  applyPlacement(group, { position, rotation, ry });

  group.userData = {
    width: W, height: H, panes: P, kind, frosted: !!frosted, curtain: !!curtain, curtain2: !!curtain2,
    sill: !!sill, backing: !!backingMaterial, frame: typeof frame === 'string' ? frame : 'custom',
    glassMaterial: gm, curtainMaterials: curtainMats,
  };
  return group;
}

/**
 * Sliding aluminium window (hikidashi mado) with optional pleated curtain.
 * Origin: bottom-centre of the outer frame, facing +Z; outer size = width x height.
 *
 * @param {object} [opts]
 * @param {number} [opts.width=1.6]        Outer width (m).
 * @param {number} [opts.height=1.2]       Outer height (m).
 * @param {number} [opts.panes=2]          Number of sliding sashes / glass panes.
 * @param {string|THREE.Material} [opts.frame='aluBronze'] Key of FRAME_STYLES, 'wood', or a Material.
 * @param {boolean} [opts.curtain=true]    Pleated linen curtain behind the glass.
 * @param {number|string} [opts.curtainColor=0xe6d6b8] Tint for the curtain linen.
 * @param {number} [opts.curtainWidth=0.82] Fraction of the opening the curtain covers (drawn from the left).
 * @param {boolean} [opts.frosted=false]   Frosted satin glass instead of clear glass.
 * @param {boolean} [opts.sill=true]       Concrete exterior sill.
 * @returns {THREE.Group}
 */
export function buildSlidingWindow({
  width = 1.6, height = 1.2, panes = 2, frame = 'aluBronze', curtain = true,
  curtainColor = 0xe6d6b8, frosted = false, sill = true, curtainWidth = 0.82,
  curtain2 = false, curtain2Color = 0xcbb994, curtain2Width = 0.42,
  backingMaterial = null, position = null, rotation = null, ry = null,
} = {}) {
  return buildSlidingOpening({ kind: 'window', width, height, panes, frame, frosted, curtain, curtainColor, curtainWidth,
    curtain2, curtain2Color, curtain2Width, sill, backingMaterial, position, rotation, ry });
}

/**
 * Sliding aluminium door (hikidashi do) with glass and kick panels.
 * Origin: bottom-centre of the outer frame, facing +Z; outer size = width x height.
 *
 * @param {object} [opts]
 * @param {number} [opts.width=1.7] @param {number} [opts.height=2.0] @param {number} [opts.panels=2]
 * @param {boolean} [opts.frosted=true] @param {string|THREE.Material} [opts.frame='aluBronze']
 * @param {boolean} [opts.kickPanel=true] @param {boolean} [opts.curtain=false]
 * @param {number|string} [opts.curtainColor=0xe6d6b8] @param {number} [opts.curtainWidth=0.82]
 * @param {boolean} [opts.curtain2=false] @param {number|string} [opts.curtain2Color=0xcbb994] @param {number} [opts.curtain2Width=0.42]
 * @param {THREE.Material|null} [opts.backingMaterial] Dark interior backing for solid walls.
 * @param {number[]|THREE.Vector3|null} [opts.position] @param {number[]|THREE.Euler|null} [opts.rotation] @param {number|null} [opts.ry]
 * @param {boolean} [opts.threshold=true]
 * @returns {THREE.Group}
 */
export function buildSlidingDoor({
  width = 1.7, height = 2.0, panels = 2, frosted = true, frame = 'aluBronze',
  kickPanel = true, curtain = false, curtainColor = 0xe6d6b8, curtainWidth = 0.82,
  curtain2 = false, curtain2Color = 0xcbb994, curtain2Width = 0.42,
  backingMaterial = null, position = null, rotation = null, ry = null, threshold = true,
} = {}) {
  return buildSlidingOpening({ kind: 'door', width, height, panes: panels, frame, frosted, curtain, curtainColor, curtainWidth,
    curtain2, curtain2Color, curtain2Width, threshold, kickPanel, sill: false, backingMaterial, position, rotation, ry });
}

/* ========================================================================== */
/* 5. Engawa (wooden veranda)                                                  */
/* ========================================================================== */

/**
 * Builds a timber engawa deck: individual cedar boards with per-board UV
 * offsets and tone variation, dark edge beams, joists, front posts on concrete
 * footing stones. Boards run along X (the length).
 *
 * Origin: ground level, plan centre (x = 0, z = 0). Deck top at y = height;
 * length along X, depth along Z. Put the back edge (z = -depth/2) against the
 * house wall.
 *
 * @param {object} [opts]
 * @param {number} [opts.length=4.0]       Deck length along X (m).
 * @param {number} [opts.depth=1.0]        Deck depth along Z (m).
 * @param {number} [opts.height=0.42]      Deck top height above ground (m).
 * @param {string} [opts.materialId='japanese_cedar_planks'] Board texture.
 * @param {number} [opts.posts=3]          Number of front support posts (0 = none).
 * @param {number} [opts.boardWidth=0.195] Nominal board width (m).
 * @param {boolean} [opts.joists=true]     Joists under the boards.
 * @param {number|string} [opts.tint=0xc6b399] Board albedo multiplier (weathers the bright cedar).
 * @param {number} [opts.seed=1]           Tone / UV variation seed.
 * @returns {THREE.Group} userData: { topY, length, depth, posts }
 */
export function buildEngawa({
  length = 4.0, depth = 1.0, height = 0.42, materialId = 'japanese_cedar_planks',
  posts = 3, boardWidth = 0.195, joists = true, tint = 0xc6b399, seed = 1,
} = {}) {
  const group = new THREE.Group();
  group.name = 'Engawa';
  const L = Math.max(0.6, length), D = Math.max(0.4, depth), H = Math.max(0.12, height);
  const boardT = 0.032;
  const woodMat = Materials.get(materialId, { tint, vertexColors: true, env: 0.5 });
  const darkWood = Materials.get('dark_wooden_planks', { tile: [1.0, 1.0], tint: 0xa8947d, env: 0.42 });
  const stoneMat = Materials.get('brushed_concrete', { tile: [1.2, 1.2], tint: 0x9d9890, env: 0.45 });

  const batch = new GeoBatch();
  const db = new GeoBatch(); // dark timber
  const sb = new GeoBatch(); // concrete

  // ---- deck boards
  const nB = Math.max(1, Math.round(D / Math.max(0.08, boardWidth)));
  const bw = D / nB;
  const boardTop = H;
  for (let i = 0; i < nB; i++) {
    const zc = -D / 2 + (i + 0.5) * bw;
    const g = new THREE.BoxGeometry(L - 0.012, boardT, bw - 0.007, 1, 1, 1);
    // grain along X: texture U across the board (Z), V along the board (X)
    const oz = i * bw + hash1(i * 1.93 + seed * 0.7) * 0.55;
    const ox = hash1(i * 3.17 + seed * 2.3) * 2.6;
    projectBoxUV(g, { offset: [ox, 0, oz], grain: 'x' });
    const b0 = 0.84 + hash1(i * 2.71 + seed) * 0.16;
    const warm = hash1(i * 5.1 + seed * 3.3) * 0.05;
    batch.add(woodMat, g, new THREE.Matrix4().makeTranslation(0, boardTop - boardT / 2, zc), (x, y, z) => {
      // darker toward the wall (z = -D/2) and at the board ends; subtle per-board tone
      const wall = 1 - 0.14 * (1 - sstep(-D / 2, -D / 2 + 0.28, z));
      const ends = 1 - 0.06 * (1 - sstep(L / 2 - 0.35, L / 2, Math.abs(x)));
      const k = b0 * wall * ends;
      return [k * (1 + warm), k, k * (1 - warm * 1.4 - 0.03)];
    });
  }

  // ---- edge beam (front), back ledger, joists
  const beamH = 0.12, beamT = 0.09;
  const beamY = boardTop - boardT - beamH / 2;
  const fg = new THREE.BoxGeometry(L, beamH, beamT); projectBoxUV(fg, { offset: [0, 0, 0] });
  db.add(darkWood, fg, new THREE.Matrix4().makeTranslation(0, beamY, D / 2 - beamT / 2 - 0.015));
  const bg = new THREE.BoxGeometry(L, beamH, beamT); projectBoxUV(bg, { offset: [0.4, 0, 0] });
  db.add(darkWood, bg, new THREE.Matrix4().makeTranslation(0, beamY, -D / 2 + beamT / 2 + 0.02));

  if (joists) {
    const nJ = Math.max(2, Math.round(L / 0.45) + 1);
    const jH = 0.085, jW = 0.045;
    for (const x of linspace(-L / 2 + 0.12, L / 2 - 0.12, nJ)) {
      const jg = new THREE.BoxGeometry(jW, jH, D - 0.08);
      projectBoxUV(jg, { offset: [x, 0, 0] });
      db.add(darkWood, jg, new THREE.Matrix4().makeTranslation(x, boardTop - boardT - jH / 2, 0));
    }
  }

  // ---- posts on footing stones
  const nP = Math.max(0, Math.round(posts));
  if (nP > 0 && H > 0.2) {
    const pS = 0.10, footH = 0.085;
    const pTop = boardTop - boardT - beamH;
    const pBot = footH;
    const pz = D / 2 - 0.075;
    for (const x of linspace(-L / 2 + 0.12, L / 2 - 0.12, nP)) {
      if (pTop - pBot > 0.05) {
        const pg = new THREE.BoxGeometry(pS, pTop - pBot, pS);
        projectBoxUV(pg, { offset: [x, 0, 0] });
        db.add(darkWood, pg, new THREE.Matrix4().makeTranslation(x, (pTop + pBot) / 2, pz));
      }
      const sg = new THREE.BoxGeometry(0.24, footH, 0.24);
      projectBoxUV(sg, { offset: [x, 0, 0] });
      sb.add(stoneMat, sg, new THREE.Matrix4().makeTranslation(x, footH / 2, pz));
    }
  }

  batch.build(group, { prefix: 'engawa:boards' });
  db.build(group, { prefix: 'engawa:frame' });
  sb.build(group, { prefix: 'engawa:stones' });

  group.userData = { topY: H, length: L, depth: D, posts: nP, boards: nB };
  return group;
}

/* ========================================================================== */
/* 6. Rain gutter + downpipe                                                   */
/* ========================================================================== */

/**
 * Builds a half-round eaves gutter (amadoi) with hanger brackets and an
 * optional downpipe with two swept elbows and wall clips.
 *
 * Origin: centre of the gutter rim (open top at y = 0, no translation of the
 * axis), gutter runs along X from -length/2 to +length/2. The trough hangs
 * below y = 0 (bottom at y = -radius). The downpipe leaves through the bottom,
 * sweeps toward -Z (the wall side) by 2*elbowRadius + downpipeRun and then runs
 * straight down to y = -downpipeHeight.
 *
 * @param {object} [opts]
 * @param {number} [opts.length=6]          Gutter length along X (m).
 * @param {number|string} [opts.color=0x4a3f36] Painted metal colour.
 * @param {boolean} [opts.downpipe=false]   Add an outlet + downpipe assembly.
 * @param {number} [opts.downpipeHeight=3.0] Vertical drop from the gutter bottom to the pipe end (m).
 * @param {number} [opts.downpipeX]         X position of the outlet (default: length/2 - 0.35).
 * @param {number} [opts.downpipeRun=0.12]  Horizontal run toward -Z between the two elbows (m).
 * @param {number} [opts.radius=0.055]      Gutter radius (m); trough is 2*radius wide.
 * @param {number} [opts.bracketEvery=0.9]  Hanger strap spacing (m); 0 disables.
 * @returns {THREE.Group} userData: { length, radius, topY: 0, bottomY: -radius, downpipeBottomY, downpipeZ }
 */
export function buildRainGutter({
  length = 6, color = 0x4a3f36, downpipe = false, downpipeHeight = 3.0,
  radius = 0.055, bracketEvery = 0.9, downpipeX, downpipeRun = 0.12,
  downpipeRadius = 0.038, metalness = 0.55, roughness = 0.45,
  material = null, position = null, rotation = null, ry = null,
} = {}) {
  const group = new THREE.Group();
  group.name = 'RainGutter';
  const L = Math.max(0.4, length), R = Math.max(0.03, radius), t = 0.0055;
  const mat = material || plain('gutter_' + color.toString(16) + '_' + metalness + '_' + roughness, () => new THREE.MeshStandardMaterial({ color, metalness, roughness, envMapIntensity: 0.9 }));
  const batch = new GeoBatch();

  // trough
  batch.add(mat, pipeShellGeometry(L, R, t, 10));

  // hanger straps
  if (bracketEvery > 0) {
    const n = Math.max(2, Math.floor(L / bracketEvery) + 1);
    for (const x of linspace(-L / 2 + 0.06, L / 2 - 0.06, n)) {
      const strap = pipeShellGeometry(0.034, R + 0.007, 0.008, 10);
      batch.add(mat, strap, new THREE.Matrix4().makeTranslation(x, 0, 0));
    }
  }

  let downpipeBottomY = null, downpipeZ = null;
  if (downpipe) {
    const rp = Math.max(0.02, downpipeRadius);
    const xd = downpipeX != null ? downpipeX : L / 2 - 0.35;
    const eR = 0.085;                       // elbow bend radius
    const yStart = -R + 0.012;              // outlet top (embedded in the trough floor)
    const yS1 = yStart - 0.055;             // elbow 1 start
    const yHoriz = yS1 - eR;                // horizontal run height
    const zEnd = -(2 * eR + Math.max(0, downpipeRun));
    const yPipeTop = yHoriz - eR;
    const yPipeBot = -Math.max(R + 0.2, downpipeHeight);

    // outlet stub
    const stubLen = 0.075;
    const stub = uvCylinder(new THREE.CylinderGeometry(rp, rp, stubLen, 12, 1), rp, stubLen);
    batch.add(mat, stub, new THREE.Matrix4().makeTranslation(xd, yStart - stubLen / 2 + 0.012, 0));

    // elbows: torus arc in local XY mapped to world (x: localZ, y: localX, z: -localY)
    const elbowBasis = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0));
    const e1c = new THREE.Vector3(xd, yS1 - eR, -eR);
    const e2c = new THREE.Vector3(xd, yHoriz - eR, zEnd + eR);
    for (const c of [e1c, e2c]) {
      const tg = new THREE.TorusGeometry(eR, rp, 9, 9, PI / 2);
      uvCylinder(tg, rp, 1.0);
      batch.add(mat, tg, new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(elbowBasis));
    }
    // horizontal run between elbows
    if (downpipeRun > 0.01) {
      const hg = uvCylinder(new THREE.CylinderGeometry(rp, rp, downpipeRun + 0.01, 12, 1), rp, downpipeRun);
      batch.add(mat, hg, xform(xd, yHoriz, -eR - downpipeRun / 2, PI / 2, 0, 0));
    }
    // vertical downpipe
    const vLen = Math.max(0.1, yPipeTop - yPipeBot);
    const vg = uvCylinder(new THREE.CylinderGeometry(rp, rp, vLen, 12, 1), rp, vLen);
    batch.add(mat, vg, new THREE.Matrix4().makeTranslation(xd, yPipeTop - vLen / 2, zEnd));
    // wall clips (ring + arm toward the wall at -Z)
    for (const f of [0.28, 0.68]) {
      const y = yPipeTop - vLen * f;
      const ring = uvCylinder(new THREE.CylinderGeometry(rp + 0.009, rp + 0.009, 0.032, 12, 1), rp + 0.009, 0.032);
      batch.add(mat, ring, new THREE.Matrix4().makeTranslation(xd, y, zEnd));
      const arm = new THREE.BoxGeometry(0.03, 0.028, 0.17);
      projectBoxUV(arm, { offset: [0, 0, 0] });
      batch.add(mat, arm, new THREE.Matrix4().makeTranslation(xd, y, zEnd - 0.075));
    }
    downpipeBottomY = yPipeBot;
    downpipeZ = zEnd;
  }

  batch.build(group, { prefix: 'gutter' });
  applyPlacement(group, { position, rotation, ry });
  group.userData = { length: L, radius: R, topY: 0, bottomY: -R, downpipeBottomY, downpipeZ };
  return group;
}

/* ========================================================================== */
/* 8. Eave rafters (stand-alone helper; also built into buildKawaraRoof)       */
/* ========================================================================== */

/**
 * Stand-alone row of eave rafter tails (taruki) for sheds, porches and
 * lean-tos. Origin: centre of the wall line at the top of the rafters,
 * rafters run toward +Z (projection) and may drop by "rise" at the eave.
 *
 * @param {object} [opts]
 * @param {number} [opts.length=6]        Span along X (m).
 * @param {number} [opts.spacing=0.45]    Rafter spacing (m).
 * @param {number} [opts.projection=0.65] Horizontal reach from the wall line (m).
 * @param {number} [opts.rise=0]          Vertical drop at the eave (m); 0 = level.
 * @param {number} [opts.sectionWidth=0.045] Rafter width (m).
 * @param {number} [opts.sectionHeight=0.06] Rafter depth (m).
 * @param {string} [opts.materialId='dark_wooden_planks'] Timber texture.
 * @param {number|string} [opts.tint=0xb9a48c] Albedo multiplier.
 * @returns {THREE.Group} userData: { count, projection, rise, length }
 */
export function buildEaveRafters({
  length = 6, spacing = 0.45, projection = 0.65, rise = 0.0,
  sectionWidth = 0.045, sectionHeight = 0.06, materialId = 'dark_wooden_planks', tint = 0xb9a48c,
} = {}) {
  const group = new THREE.Group();
  group.name = 'EaveRafters';
  const L = Math.max(0.5, length), P = Math.max(0.1, projection), Rz = rise || 0;
  const rLen = Math.hypot(P, Rz) + 0.02;
  const ang = Math.atan2(Rz, P); // positive rotation.x tilts local +Z downward
  const wood = Materials.get(materialId, { tile: [0.8, 0.8], tint, env: 0.42 });
  const batch = new GeoBatch();
  const usable = Math.max(0.1, L - 0.12);
  const n = Math.max(2, Math.round(usable / Math.max(0.12, spacing)) + 1);
  const xs = linspace(-usable / 2, usable / 2, n);
  for (const x of xs) {
    const g = new THREE.BoxGeometry(sectionWidth, sectionHeight, rLen);
    projectBoxUV(g, { offset: [x, 0, 0] });
    const zc = P / 2 - 0.01, yc = -Rz / 2 - sectionHeight / 2 + 0.005;
    batch.add(wood, g, xform(x, yc, zc, ang, 0, 0));
  }
  batch.build(group, { prefix: 'rafters' });
  group.userData = { count: n, projection: P, rise: Rz, length: L, xs };
  return group;
}

/* ========================================================================== */
/* 7. Corrugated / fabric awning                                               */
/* ========================================================================== */

/**
 * Builds a lean-to awning: corrugated iron sheet (or a draped linen canvas)
 * on steel purlins, wall brackets with diagonal struts and optional posts
 * standing on concrete pads.
 *
 * Origin: centre of the wall attachment line at the TOP of the awning
 * (x = 0 along the width, y = 0 at the wall plate, z = 0 on the wall face).
 * The awning projects toward +Z and falls by "drop" at the outer edge. When
 * posts=true the posts reach down to y = -drop - postHeight, so mount the
 * group at groundY + drop + postHeight for the posts to stand on the ground.
 *
 * @param {object} [opts]
 * @param {number} [opts.width=5]          Width along X (m).
 * @param {number} [opts.depth=1.5]        Horizontal projection from the wall (m).
 * @param {number|null} [opts.drop=0.35]   Vertical fall at the outer edge (m). If null, computed from pitchDeg.
 * @param {number} [opts.pitchDeg=12]      Fallback pitch used when drop is null.
 * @param {boolean} [opts.posts=true]      Steel posts down to the ground.
 * @param {number} [opts.postHeight=2.4]   Post length below the outer edge (m).
 * @param {number} [opts.postEvery=2.6]    Nominal post spacing (m); both ends always get a post.
 * @param {boolean} [opts.fabric=false]    Use a draped linen canvas instead of corrugated metal.
 * @param {number|string} [opts.fabricColor=0x3f6b57] Canvas tint.
 * @param {number} [opts.valance=0.2]      Front valance drop for the fabric variant (m).
 * @param {string} [opts.materialId='worn_corrugated_iron'] Metal sheet texture.
 * @param {number|string} [opts.tint]      Optional albedo multiplier for the metal sheet.
 * @param {boolean} [opts.arms=true]       Wall brackets + diagonal struts.
 * @param {number} [opts.armEvery=2.2]     Nominal bracket spacing (m).
 * @param {boolean} [opts.purlins=true]    Purlins under the sheet.
 * @param {boolean} [opts.footing=true]    Concrete pads under the posts.
 * @param {number} [opts.postSize=0.06]    Square hollow-section post size (m).
 * @returns {THREE.Group} userData: { width, depth, drop, pitchDeg, slopeLength, outerY, postBaseY, fabric, postXs }
 */
export function buildCorrugatedAwning({
  width = 5, depth = 1.5, drop = 0.35, pitchDeg = 12, posts = true, fabric = false, fabricColor = 0x3f6b57,
  postHeight = 2.4, postEvery = 2.6, materialId = 'worn_corrugated_iron', tint,
  arms = true, armEvery = 2.2, purlins = true, footing = true, postSize = 0.06, valance = 0.2,
} = {}) {
  const group = new THREE.Group();
  group.name = 'CorrugatedAwning';
  const W = Math.max(0.6, width), D = Math.max(0.35, depth);
  const dropV = drop != null ? Math.max(0, drop) : D * Math.tan(THREE.MathUtils.degToRad(pitchDeg));
  const pitch = Math.atan2(dropV, D);
  const sinP = Math.sin(pitch), cosP = Math.cos(pitch);
  const slopeLen = Math.hypot(D, dropV);
  const N = new THREE.Vector3(0, cosP, sinP);
  const down = new THREE.Vector3(0, -sinP, cosP);
  const up = down.clone().negate();
  const Pm = new THREE.Vector3(0, -dropV / 2, D / 2);
  const Pe = new THREE.Vector3(0, -dropV, D);
  const rxM = new THREE.Matrix4().makeRotationX(pitch);
  const sheetT = 0.014;

  const steel = steelMaterial(0x4b4d4a, 0.55, 0.55);
  const concrete = Materials.get('brushed_concrete', { tile: [1.0, 1.0], tint: 0x9a968f, env: 0.45 });
  const fb = new GeoBatch(); // sheet
  const sb = new GeoBatch(); // steel
  const cb = new GeoBatch(); // concrete pads

  // ---- sheet
  if (!fabric) {
    const opts = { tile: SCAN_TILE.corrugated, env: 0.6 };
    if (tint != null) opts.tint = tint;
    const metalMat = Materials.get(materialId, opts);
    const g = new THREE.BoxGeometry(W, sheetT, slopeLen);
    projectBoxUV(g, { offset: [W / 2, 0, slopeLen / 2] });
    const c = Pm.clone().addScaledVector(N, -sheetT / 2);
    fb.add(metalMat, g, xform(c.x, c.y, c.z, pitch));
  } else {
    const fabricMat = Materials.get('rough_linen', { tint: fabricColor, vertexColors: true, side: THREE.DoubleSide, env: 0.4 });
    const rib = 0.72, sag = 0.034;
    // draped canvas in slope space (local X across, local Y up-slope, +Z normal)
    const cols = Math.max(24, Math.round(W / 0.09));
    const drape = new THREE.PlaneGeometry(W, slopeLen, cols, 6);
    drape.setAttribute('color', new THREE.BufferAttribute(new Float32Array(drape.attributes.position.count * 3).fill(1), 3));
    {
      const p = drape.attributes.position, uv = drape.attributes.uv, col = drape.attributes.color;
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i), ly = p.getY(i);
        const v = (ly + slopeLen / 2) / slopeLen;
        const m = (((lx + W / 2) % rib) + rib) % rib;
        const s = 0.5 - 0.5 * Math.cos((TAU * m) / rib);
        const dz = -sag * s * Math.sin(PI * v) + 0.0035 * Math.sin(lx * 17 + v * 9);
        p.setZ(i, dz);
        uv.setXY(i, lx + W / 2, ly + slopeLen / 2);
        const k = 1 - 0.13 * s * Math.sin(PI * v);
        col.setXYZ(i, k, k * 0.985, k * 0.95);
      }
      drape.computeVertexNormals();
      drape.applyMatrix4(xform(Pm.x, Pm.y, Pm.z, pitch));
    }
    // vertical valance hanging from the eave edge (built in final space)
    const vCols = Math.max(24, Math.round(W / 0.09));
    const val = new THREE.PlaneGeometry(W, Math.max(0.001, valance), vCols, 1);
    val.setAttribute('color', new THREE.BufferAttribute(new Float32Array(val.attributes.position.count * 3).fill(1), 3));
    {
      const p = val.attributes.position, uv = val.attributes.uv, col = val.attributes.color;
      const vH = Math.max(0.001, valance);
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i), ly = p.getY(i);
        const below = vH / 2 - ly; // 0 at the attached top edge, vH at the hanging hem
        const scallop = 0.5 - 0.5 * Math.cos((TAU * (lx + W / 2)) / 0.16);
        const drop = below * (1 - 0.24 * scallop * (below / vH)); // hem rises between the tabs
        p.setXYZ(i, lx, Pe.y - drop, Pe.z + 0.008 + 0.006 * Math.sin(lx * 13 + 0.8));
        uv.setXY(i, lx + W / 2, slopeLen + below);
        const k = 0.93 + 0.07 * (1 - scallop);
        col.setXYZ(i, k, k * 0.985, k * 0.95);
      }
      val.computeVertexNormals();
    }
    const merged = mergeGeometries([drape, val], false);
    fb.add(fabricMat, merged);
  }

  // ---- purlins under the sheet
  if (purlins) {
    for (const t of [0.14, 0.5, 0.86]) {
      const c = new THREE.Vector3(0, -dropV * t, D * t).addScaledVector(N, -(sheetT + 0.018 + 0.0175));
      const g = new THREE.BoxGeometry(W - 0.04, 0.035, 0.035);
      projectBoxUV(g, { offset: [0, 0, 0] });
      sb.add(steel, g, new THREE.Matrix4().makeTranslation(c.x, c.y, c.z));
    }
  }

  // ---- wall brackets + diagonal struts
  const strutWallY = -(dropV + 0.5);
  if (arms) {
    const nBr = Math.max(2, Math.round(W / Math.max(0.5, armEvery)) + 1);
    const brXs = linspace(-(W / 2 - 0.05), W / 2 - 0.05, nBr);
    const q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
    for (const x of brXs) {
      // sloped arm along the sheet
      const armC = Pm.clone().setX(x).addScaledVector(N, -(sheetT + 0.07));
      const arm = new THREE.BoxGeometry(0.04, 0.05, slopeLen - 0.04);
      projectBoxUV(arm, { offset: [x, 0, 0] });
      sb.add(steel, arm, xform(armC.x, armC.y, armC.z, pitch));
      // wall plate
      const wp = new THREE.BoxGeometry(0.055, 0.20, 0.024);
      projectBoxUV(wp, { offset: [x, 0, 0] });
      sb.add(steel, wp, new THREE.Matrix4().makeTranslation(x, -0.08, 0.012));
      // diagonal strut
      const A = new THREE.Vector3(x, strutWallY, 0.03);
      const B = new THREE.Vector3(x, -dropV * 0.8, D * 0.8).addScaledVector(N, -(sheetT + 0.1));
      const dir = new THREE.Vector3().subVectors(B, A);
      const len = dir.length();
      q.setFromUnitVectors(Z, dir.normalize());
      const strut = new THREE.BoxGeometry(0.035, 0.035, len);
      projectBoxUV(strut, { offset: [x, 0, 0] });
      sb.add(steel, strut, new THREE.Matrix4().compose(new THREE.Vector3().addVectors(A, B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
      // wall anchor plate
      const ap = new THREE.BoxGeometry(0.075, 0.075, 0.02);
      projectBoxUV(ap, { offset: [x, 0, 0] });
      sb.add(steel, ap, new THREE.Matrix4().makeTranslation(x, strutWallY, 0.012));
    }
  }

  // ---- posts (+ pads + braces)
  const postXs = [];
  if (posts) {
    const nP = Math.max(2, Math.round(W / Math.max(0.6, postEvery)) + 1);
    const ps = Math.max(0.04, postSize);
    for (const x of linspace(-(W / 2 - ps / 2 - 0.03), W / 2 - ps / 2 - 0.03, nP)) {
      postXs.push(x);
      const pz = D - 0.075;
      const yTop = -dropV + 0.015;
      const yBot = -dropV - postHeight;
      const h = Math.max(0.2, yTop - yBot);
      const pg = new THREE.BoxGeometry(ps, h, ps);
      projectBoxUV(pg, { offset: [x, 0, 0] });
      sb.add(steel, pg, new THREE.Matrix4().makeTranslation(x, yTop - h / 2, pz));
      // top cap plate under the purlin
      const cap = new THREE.BoxGeometry(ps + 0.07, 0.014, ps + 0.07);
      projectBoxUV(cap, { offset: [x, 0, 0] });
      sb.add(steel, cap, new THREE.Matrix4().makeTranslation(x, yTop + 0.007, pz));
      if (footing) {
        const pad = new THREE.BoxGeometry(0.24, 0.085, 0.24);
        projectBoxUV(pad, { offset: [x, 0, 0] });
        cb.add(concrete, pad, new THREE.Matrix4().makeTranslation(x, yBot + 0.03, pz));
      }
      // knee brace up to the sheet
      if (postHeight > 1.0) {
        const A = new THREE.Vector3(x, yTop - Math.min(0.62, postHeight * 0.42), pz);
        const B = new THREE.Vector3(x, -dropV * 0.62, D * 0.62).addScaledVector(N, -(sheetT + 0.075));
        const dir = new THREE.Vector3().subVectors(B, A);
        const len = dir.length();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
        const br = new THREE.BoxGeometry(0.034, 0.034, len);
        projectBoxUV(br, { offset: [x, 0, 0] });
        sb.add(steel, br, new THREE.Matrix4().compose(new THREE.Vector3().addVectors(A, B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
      }
    }
  }

  fb.build(group, { prefix: 'awning:sheet' });
  sb.build(group, { prefix: 'awning:steel' });
  cb.build(group, { prefix: 'awning:pads' });

  group.userData = {
    width: W, depth: D, drop: dropV, pitchDeg: THREE.MathUtils.radToDeg(pitch), slopeLength: slopeLen,
    outerY: -dropV, postBaseY: posts ? -dropV - postHeight : null, fabric: !!fabric, postXs,
  };
  return group;
}

/* ========================================================================== */
/* Kit metadata                                                                */
/* ========================================================================== */

/**
 * Machine-readable catalogue of the architecture kit, consumed by the showcase
 * page (library.html), docs and any future placement tooling.
 * license: textures CC0-1.0 (Poly Haven); geometry is original project code.
 */
export const KIT_COMPONENTS = [
  {
    name: 'buildBlockWall',
    title: 'Concrete block wall',
    description: 'CMU wall for straight, road-curve or explicit tangent-transform placements, plus a solid capped gate-pillar mode. Scanned concrete blocks retiled to real CMU courses (0.39 x 0.19 m) with a cool-grey exposure gain and per-segment tint variation, flush pilasters, precast cap stones, concrete footing and an optional damp band / base moss (vertex-colour gradient + tufts, or external moss-decal planes). Scene 01: block walls, return wall and gate pillar.',
    dimensions: 'length 8 m (default), height 1.35 m incl. cap, thickness 0.15 m, pilasters every 3.2 m, cap 0.06 m, footing 0.10-0.30 m; curve / transforms world-space segments; pillar 0.36 x 1.2 m',
    materials: ['concrete_block_wall_03 (tile 1.95 x 1.14 m, cool-grey gain [2.45, 3.15, 4.30])', 'brushed_concrete (cap + footing / pilasters)'],
    license: 'Textures CC0-1.0 (Poly Haven); code original',
  },
  {
    name: 'buildPlasterWall',
    title: 'Plaster wall panel',
    description: 'Scanned plaster / render wall panel with optional rectangular openings (for real doors and windows), vertex-colour damp gradient, UVs in metres and optional exposure gain. Origin bottom-centre, faces +/-Z. Companion to buildGableWall.',
    dimensions: 'width 6 m, height 2.7 m, thickness 0.16 m; openings [{ x, y, w, h }]',
    materials: ['white_plaster_rough_01 (tile 2.1 m, sand/ochre tint + gain) or any scanned plaster material'],
    license: 'Textures CC0-1.0 (Poly Haven); code original',
  },
  {
    name: 'buildGableWall',
    title: 'Gable wall infill',
    description: 'Extruded triangular gable infill with normal-projected metre UVs and optional damp gradient, sized to a buildKawaraRoof gable end. Origin bottom-centre (base at y = 0, apex at y = height).',
    dimensions: 'width 6 m, height 1.8 m, thickness 0.12 m',
    materials: ['white_plaster_rough_01 or any scanned plaster material'],
    license: 'Textures CC0-1.0 (Poly Haven); code original',
  },
  {
    name: 'buildKawaraRoof',
    title: 'Kawara tile roof',
    description: 'Gable or shed roof with corrected scanned pantile UVs, an eave course of individual round tile ends (barrel + mouth disc + boss), round verge rolls, ridge tiles with collars and end caps, timber fascia, soffit and rafter tails. Materials can be overridden with the host scene recipes; merges all geometry per material.',
    dimensions: 'width 8 m, depth 5 m, pitch 25.5 deg, overhang 0.65 m, deck 0.09 m; rake ~0.30 m tile columns',
    materials: ['grey_roof_tiles or grey_roof_tiles_02 (overridable)', 'dark_wooden_planks / host fascia, soffit, rafter materials'],
    license: 'Textures CC0-1.0 (Poly Haven); code original',
  },
  {
    name: 'buildSlidingWindow',
    title: 'Sliding aluminium window',
    description: 'Hikidashi-style sliding window: aluminium outer frame and overlapping sashes, clear or frosted MeshPhysicalMaterial glass, optional pleated warm-linen curtain with baked fold shading (recoloured from the rough_linen scan), optional dark backing plane for solid-wall installs, and an exterior sill. Origin bottom-centre, faces +Z; optional position / rotation / ry.',
    dimensions: 'width 1.6 m, height 1.2 m, frame face 0.048 m, depth 0.064 m, 2 panes; curtain ~z -0.046, backing ~z -0.070',
    materials: ['aluBronze finish (plain PBR) or aluChampagne / aluSilver / aluWhite / aluBlack / wood', 'MeshPhysicalMaterial glass', 'warm linen curtain (rough_linen recolour)', 'brushed_concrete sill'],
    license: 'Textures CC0-1.0 (Poly Haven); code original',
  },
  {
    name: 'buildSlidingDoor',
    title: 'Sliding aluminium door',
    description: 'Multi-panel sliding door with clear or frosted glass, kick panels, mid rails and an aluminium threshold. Shares the sash builder with the window (backing plane, warm linen curtains, placement options). Origin bottom-centre, faces +Z.',
    dimensions: 'width 1.7 m, height 2.0 m, frame face 0.048 m, depth 0.064 m, 2 panels (panels option)',
    materials: ['aluBronze finish (plain PBR) or other FRAME_STYLES / wood', 'MeshPhysicalMaterial glass / frosted glass', 'warm linen curtain (optional)'],
    license: 'Textures CC0-1.0 (Poly Haven); code original',
  },
  {
    name: 'buildEngawa',
    title: 'Engawa veranda',
    description: 'Timber veranda deck: individual cedar boards with per-board UV offsets and tone variation, dark edge beam + ledger + joists, front posts on concrete footing stones.',
    dimensions: 'length 4.0 m, depth 1.0 m, deck top 0.42 m, boards ~0.195 m wide, 3 posts',
    materials: ['japanese_cedar_planks (vertex colours, tinted weathered)', 'dark_wooden_planks (frame)', 'brushed_concrete (footing stones)'],
    license: 'Textures CC0-1.0 (Poly Haven); code original',
  },
  {
    name: 'buildRainGutter',
    title: 'Half-round rain gutter',
    description: 'Half-round painted-metal gutter with hanger straps and an optional downpipe: outlet stub, two swept elbows toward the wall, horizontal run, vertical pipe and two wall clips. Accepts an external material and placement options. Scene 01: House C road-side eave gutter + downpipe.',
    dimensions: 'length 6 m, radius 0.055 m; downpipe 3.0 m drop, pipe radius 0.038 m, returns 0.17 m + downpipeRun toward -Z',
    materials: ['plain painted-metal PBR (default 0x4a3f36) or host scene gutter material'],
    license: 'Code original (no scanned textures required)',
  },
  {
    name: 'buildCorrugatedAwning',
    title: 'Corrugated / fabric awning',
    description: 'Lean-to awning in corrugated iron (rib pitch ~76 mm) or a draped linen canvas with scalloped valance, on steel purlins, wall brackets with diagonal struts, and optional posts on concrete pads.',
    dimensions: 'width 5 m, depth 1.5 m, drop 0.35 m (~13 deg), posts 2.4 m below the outer edge',
    materials: ['worn_corrugated_iron (tile 1.22 x 1.8 m)', 'rough_linen (fabric variant)', 'plain painted steel', 'brushed_concrete pads'],
    license: 'Textures CC0-1.0 (Poly Haven); code original',
  },
  {
    name: 'buildEaveRafters',
    title: 'Eave rafter tails',
    description: 'Stand-alone row of timber rafter tails for sheds, porches and lean-tos; also integrated into buildKawaraRoof. Origin at the wall line, rafters reach toward +Z.',
    dimensions: 'length 6 m, spacing 0.45 m, projection 0.65 m, section 0.045 x 0.06 m, optional rise',
    materials: ['dark_wooden_planks (tint 0xb9a48c)'],
    license: 'Textures CC0-1.0 (Poly Haven); code original',
  },
];

/** Notes on components intentionally owned by other modules and production placement in Scene 01. */
export const KIT_NOTES = [
  'Utility poles and overhead wires are owned by src/world/props.js (not part of this kit) — buildUtilityPole is intentionally not exported here.',
  'Sound, vegetation wind and sky/lighting presets live in src/audio/soundscape.js, src/world/vegetation.js and src/core/sky.js.',
  'Scene 01 production usage (src/world/buildings.js): buildBlockWall -> curved road-side block walls (left/right), gate return wall + gate pillar; buildPlasterWall -> House C plinth + plaster shell; buildGableWall -> House C gable ends; buildKawaraRoof -> House C roof + 3 distant filler-house roofs; buildSlidingWindow / buildSlidingDoor -> House C openings + filler-house windows/doors; buildRainGutter -> House C eave gutter + downpipe; wallCollider -> wall colliders.',
  'buildEngawa, buildCorrugatedAwning and buildEaveRafters remain showcase / standalone components (Scene 01 keeps its existing veranda, awnings and rafter code for House A/B and the shop).',
];

/** Low-level helpers shared with the showcase page (geometry batching + metre UV projection). */
export { GeoBatch, projectBoxUV };

export default {
  buildBlockWall, buildPlasterWall, buildGableWall, buildKawaraRoof, buildSlidingWindow, buildSlidingDoor, buildEngawa,
  buildRainGutter, buildCorrugatedAwning, buildEaveRafters, wallCollider, KIT_COMPONENTS, KIT_NOTES,
  SCAN_TILE, FRAME_STYLES, frameMaterial, glassMaterial,
};





