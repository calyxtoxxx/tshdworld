// Ground, curved asphalt road, concrete gutters, grates, irrigation channel, rice paddies, mountains.
// Upgraded to scanned PBR materials (Materials library) with UVs in real metres, close-up road surface
// detail (repair patches, tar crack seals, trench repair strip), reflective water and refined ridges.
import * as THREE from 'three';
import { roadX, ROAD_HALF, GUTTER_W, WORLD, LANDMARKS } from '../core/layout.js';
import { Materials } from '../library/materials.js';
import { buildPBR } from '../core/textures.js';
import { RNG, ridged, vfbm, clamp, smoothstep, pfbm, lerp, vnoise } from '../core/rng.js';

const Z_TOP = WORLD.roadZMax + 6;   // 48
const Z_BOT = WORLD.roadZMin - 4;   // -84
const CROWN = 0.035;
// gentle road crown: centre a little higher, edges at y = 0
const crownY = (lat) => CROWN * (1 - (lat / ROAD_HALF) * (lat / ROAD_HALF));

// ---------------------------------------------------------------------------
// geometry helpers
// ---------------------------------------------------------------------------

// Row z positions from zStart down to zEnd. When jointEvery > 0 a narrow double row is inserted at
// every jointEvery metres (world z) so concrete joints can be darkened in vertex colours.
function ribbonZRows(zStart, zEnd, step, jointEvery = 0, jointHalf = 0.02) {
  const zs = [zStart];
  if (!jointEvery) {
    const n = Math.max(1, Math.round((zStart - zEnd) / step));
    for (let i = 1; i <= n; i++) zs.push(zStart + (zEnd - zStart) * (i / n));
    return zs;
  }
  let k = Math.floor(zStart / jointEvery) * jointEvery;
  for (; k > zEnd; k -= jointEvery) {
    if (k >= zStart - 0.05) continue;
    const prev = zs[zs.length - 1];
    const top = k + jointHalf, bot = k - jointHalf;
    if (prev - top > 0.04) {
      const segs = Math.max(1, Math.round((prev - top) / step));
      for (let s = 1; s < segs; s++) zs.push(prev + (top - prev) * (s / segs));
      zs.push(top, bot);
    } else {
      zs.push(k);
    }
  }
  const prev = zs[zs.length - 1];
  const segs = Math.max(1, Math.round((prev - zEnd) / step));
  for (let s = 1; s <= segs; s++) zs.push(prev + (zEnd - prev) * (s / segs));
  return zs;
}

// Piecewise row list from contiguous descending segments [[zStart, zEnd, step], ...].
function zRowList(segments) {
  const zs = [];
  for (const [a, b, step] of segments) {
    const n = Math.max(1, Math.round(Math.abs(a - b) / step));
    for (let i = zs.length ? 1 : 0; i <= n; i++) zs.push(a + (b - a) * (i / n));
  }
  return zs;
}

// Swept ribbon following roadX(z). UVs are in METRES: u = cumulative profile length, v = -z.
function ribbonGeometry(zRows, profile, uvScale = 1) {
  const rows = zRows.length, cols = profile.length;
  const pos = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), idx = [];
  const cum = [0];
  for (let j = 1; j < cols; j++) {
    cum.push(cum[j - 1] + Math.hypot(profile[j].lat - profile[j - 1].lat, profile[j].y - profile[j - 1].y));
  }
  for (let i = 0; i < rows; i++) {
    const z = zRows[i], cx = roadX(z);
    for (let j = 0; j < cols; j++) {
      const k = i * cols + j;
      pos[k * 3] = cx + profile[j].lat; pos[k * 3 + 1] = profile[j].y; pos[k * 3 + 2] = z;
      uv[k * 2] = cum[j] * uvScale; uv[k * 2 + 1] = -z * uvScale;
    }
  }
  const inc = profile[0].lat <= profile[cols - 1].lat;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      if (inc) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Horizontal rectangle with UVs in world metres (u = x, v = -z). Normal points up.
function groundQuad(x0, x1, z0, z1, y) {
  const g = new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0));
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i));
  uv.needsUpdate = true;
  return g;
}

// Re-project box UVs (0..1 per face) into world metres after the geometry has been translated.
function worldUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    if (ny >= nx && ny >= nz) uv.setXY(i, p.getX(i), -p.getZ(i));
    else if (nx >= nz) uv.setXY(i, p.getZ(i), p.getY(i));
    else uv.setXY(i, p.getX(i), p.getY(i));
  }
  uv.needsUpdate = true;
  return g;
}

function setConstColor(g, c) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// Make sure indexed triangles face up (+y); used for hand-built decal strips.
function ensureUp(g) {
  const p = g.attributes.position.array, idx = g.index.array;
  let s = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = p[b] - p[a], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vz = p[c + 2] - p[a + 2];
    s += uz * vx - ux * vz;
  }
  if (s < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  return g;
}

// Merge indexed geometries sharing position / normal / uv (+ optional color) into one buffer.
function mergeParts(parts, withColor = false) {
  let vCount = 0, iCount = 0;
  for (const g of parts) {
    vCount += g.attributes.position.count;
    iCount += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const col = withColor ? new Float32Array(vCount * 3) : null;
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  let vo = 0, io = 0;
  for (const g of parts) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array, vo * 3);
    uv.set(g.attributes.uv.array, vo * 2);
    if (withColor) {
      if (g.attributes.color) col.set(g.attributes.color.array, vo * 3);
      else col.fill(1, vo * 3, (vo + c) * 3);
    }
    if (g.index) {
      const ia = g.index.array;
      for (let i = 0; i < ia.length; i++) idx[io + i] = ia[i] + vo;
      io += ia.length;
    } else {
      for (let i = 0; i < c; i++) idx[io + i] = i + vo;
      io += c;
    }
    vo += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (withColor) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// ---------------------------------------------------------------------------
// road decals: irregular repair patches following the crown
// ---------------------------------------------------------------------------
const PATCH_LAT = 2.068, PATCH_ZMIN = Z_BOT + 1.2, PATCH_ZMAX = Z_TOP - 1.2;

function buildPatch(s) {
  const n = s.n || 16, wob = s.wob ?? 0.12, p = s.p ?? 4, rot = s.rot || 0;
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const phase = (s.seed * 1.618) % 6.283;
  const ring = [];
  for (let k = 0; k < n; k++) {
    const th = (k / n) * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
    const rr = Math.pow(Math.pow(Math.abs(ct / s.a), p) + Math.pow(Math.abs(st / s.b), p), -1 / p);
    // wobbly, hand-cut / milled boundary
    const w = 1 + wob * (0.50 * Math.sin(th * 2 + phase) + 0.30 * Math.sin(th * 3 + phase * 2.1)
      + 0.42 * (vfbm(ct * 1.6 + s.seed * 0.71, st * 1.6 + s.seed * 0.37, 2, s.seed) * 2 - 1));
    const lx = rr * w * ct, ly = rr * w * st;
    const rl = lx * cr - ly * sr, rz = lx * sr + ly * cr; // lateral offset, -z offset
    ring.push([clamp(s.lat + rl, -PATCH_LAT, PATCH_LAT), clamp(s.z - rz, PATCH_ZMIN, PATCH_ZMAX)]);
  }
  const pos = [], uv = [], col = [], idx = [];
  const lift = s.lift ?? 0.0028;
  const uo = (s.seed * 0.731 + 0.17) % 3, vo = (s.seed * 1.137 + 0.43) % 3;
  // vertex colours: blotchy weathering, plus a darker grimed / tack-coated rim so the cut edge reads naturally
  const push = (lat, z, rim) => {
    // broad weathering + fine aggregate-scale tone mottling, darker grimed / tack-coated rim
    const m = 0.84 + 0.20 * vfbm(lat * 1.9 + s.seed * 0.37, z * 1.9 + s.seed * 0.13, 3, s.seed + 5)
      + 0.16 * vfbm(lat * 7.5 + 3.1, z * 7.5 + s.seed * 0.21, 2, s.seed + 9);
    const c = m * rim * (s.level ?? 1);
    pos.push(roadX(z) + lat, crownY(lat) + lift, z); uv.push(lat + 2.1 + uo, -z + vo);
    col.push(c * 1.02, c, c * 0.97);
    return pos.length / 3 - 1;
  };
  const cI = push(s.lat, s.z, 1.0);
  const iI = [], oI = [], mI = [];
  for (let k = 0; k < n; k++) iI.push(push(s.lat + (ring[k][0] - s.lat) * 0.955, s.z + (ring[k][1] - s.z) * 0.955, 0.99));
  for (let k = 0; k < n; k++) oI.push(push(ring[k][0], ring[k][1], 0.60));
  for (let k = 0; k < n; k++) {
    const A = ring[k], B = ring[(k + 1) % n];
    mI.push(push((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, 0.64));
  }
  for (let k = 0; k < n; k++) {
    const kn = (k + 1) % n;
    idx.push(cI, iI[k], iI[kn]);
    idx.push(iI[k], oI[k], mI[k], iI[k], mI[k], iI[kn]);
    idx.push(iI[kn], mI[k], oI[kn], oI[kn], mI[k], mI[kn]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  ensureUp(g);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// road decals: tar crack-seal strips (dark, slightly glossy bead following the crown)
// ---------------------------------------------------------------------------
const TAR_EDGE_LIFT = 0.0040, TAR_CENTER_LIFT = 0.0055;

function buildTarStrip(s) {
  const lat0 = s.lat0 ?? 0, lat1 = s.lat1 ?? 0, z0 = s.z0, z1 = s.z1;
  const len = s.type === 'lat' ? Math.abs(lat1 - lat0) : Math.abs(z0 - z1);
  const step = s.type === 'lat' ? 0.13 : 0.34;
  const n = Math.max(4, Math.round(len / step) + 1);
  const fr = [-0.5, -0.22, 0, 0.22, 0.5], hy = [0, 0.6, 1, 0.6, 0];
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const env = Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.45);
    const wav = s.amp * env * (Math.sin(t * Math.PI * s.freq + s.phase) + 0.55 * Math.sin(t * Math.PI * s.freq * 2.17 + s.phase * 1.9 + 1.3)) / 1.45;
    const w = s.w * (0.52 + 0.48 * Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.35)) * (0.86 + 0.28 * vnoise(t * len * 1.9 + 3, s.phase * 3.3, 7));
    for (let j = 0; j < 5; j++) {
      let z, lat;
      if (s.type === 'lat') { lat = lat0 + (lat1 - lat0) * t; z = z0 + (z1 - z0) * t + wav + fr[j] * w; }
      else { z = z0 + (z1 - z0) * t; lat = lat0 + (lat1 - lat0) * t + wav + fr[j] * w; }
      lat = clamp(lat, -ROAD_HALF + 0.01, ROAD_HALF - 0.01); z = clamp(z, Z_BOT + 0.6, Z_TOP - 0.6);
      pos.push(roadX(z) + lat, crownY(lat) + TAR_EDGE_LIFT + (TAR_CENTER_LIFT - TAR_EDGE_LIFT) * hy[j], z);
      uv.push(lat + 2.1, -z);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < 4; j++) {
      const a = i * 5 + j, b = a + 1, c = a + 5, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  ensureUp(g);
  g.computeVertexNormals();
  return g;
}

// Meadow colouring shared by the big base planes and the road-side grass aprons so they blend seamlessly:
// lush green along the lane and around the paddies, drier olive further out, with soft large-scale variation.
// Subtle yard undulation on the left (house / garden) side of the road: zero at the gutter edge and on the
// road, gently rolling further out (amplitude <= ~0.07 m, wavelengths 7-24 m). Paddies, road and banks untouched.
export function terrainYardOffset(wx, wz) {
  const lat = wx - roadX(wz);
  if (lat > -3.62) return 0;
  const ramp = smoothstep(-3.62, -6.6, lat);
  const n1 = (vfbm(wx * 0.085 + 3, wz * 0.085 + 7, 3, 301) - 0.5) * 0.11;
  const n2 = (vfbm(wx * 0.031 + 11, wz * 0.031 + 2, 2, 311) - 0.5) * 0.09;
  return ramp * (n1 + n2);
}
export function terrainGroundY(wx, wz) { return -0.09 + terrainYardOffset(wx, wz); }

function meadowColor(wx, wz, out, o) {
  const n1 = vfbm(wx * 0.010 + 7, wz * 0.010 + 3, 4, 91);
  const n2 = vfbm(wx * 0.035 + 1, wz * 0.035 + 5, 3, 47);
  const n3 = vfbm(wx * 0.09 + 4, wz * 0.09 + 9, 2, 13);
  const m1 = vfbm(wx * 0.17 + 2, wz * 0.17 + 8, 3, 701);      // local grass mottling / clumping
  const m2 = vfbm(wx * 0.58 + 5, wz * 0.58 + 1, 2, 709);      // fine speckle
  const nearFields = (1 - smoothstep(45, 170, Math.abs(wx - 28))) * (1 - smoothstep(80, 210, Math.abs(wz + 20)));
  const nearRoad = 1 - smoothstep(5, 20, Math.abs(wx - roadX(wz)));
  const green = clamp(nearFields * 0.52 + nearRoad * 0.24 + (n2 - 0.5) * 0.85 + (m1 - 0.5) * 0.45 + 0.12, 0, 1);
  const dry = clamp((n1 - 0.44) * 1.35 + (1 - nearFields) * 0.24 + (m1 - 0.5) * 0.5, 0, 1);
  // R10: deeper, cooler summer greens with restrained straw patches. The old warm (1.16, 0.99, 0.90)
  // dry end multiplied the warm sun and turned the open meadow into a flat yellow-green sheet.
  const v = 0.72 + 0.22 * n1 + 0.13 * (n3 - 0.5) + 0.11 * (m1 - 0.5) + 0.08 * n2;
  out[o] = v * lerp(0.80, 0.62, green) * (1 + dry * 0.03);
  out[o + 1] = v * lerp(0.88, 0.98, green);
  out[o + 2] = v * lerp(0.74, 0.58, green) * (1 - dry * 0.05);
  // thin dry / straw-coloured patches (worn lawns, summer heat) — keep them olive, not sand.
  const dp = smoothstep(0.62, 0.86, vfbm(wx * 0.085 + 13, wz * 0.085 + 6, 3, 733));
  out[o] = lerp(out[o], out[o] * 1.06 + 0.010, dp * 0.50);
  out[o + 1] = lerp(out[o + 1], out[o + 1] * 0.98, dp * 0.50);
  out[o + 2] = lerp(out[o + 2], out[o + 2] * 0.84, dp * 0.50);
  // fine mottling so the scanned grass texture does not read as one continuous tone
  const mm = 0.87 + 0.26 * m2;
  out[o] *= mm; out[o + 1] *= mm; out[o + 2] *= mm;
}

// ---------------------------------------------------------------------------
// water: generated ripple normal maps + two scrolling normal layers
// ---------------------------------------------------------------------------
let _ripples = null;
function rippleNormalMaps() {
  if (!_ripples) {
    const make = (seed, k) => buildPBR(256, (u, v) => {
      const h = 0.5
        + 0.25 * (Math.sin((u * 3 + v * 2) * Math.PI * 2 + 2.3 * Math.sin(v * 2 * Math.PI * 2 + seed * 1.7)) * 0.5 + 0.5)
        + 0.19 * (Math.sin((u * 2 - v * 5) * Math.PI * 2 + 1.9 * Math.sin(u * 2 * Math.PI * 2 + seed * 0.9)) * 0.5 + 0.5)
        + 0.22 * (pfbm(u, v, 6, 3, seed * 17 + 77) - 0.5);
      return [0.10, 0.14, 0.11, h, 0.1];
    }, { normalStrength: k, withRoughness: false }).normalMap;
    _ripples = [make(1, 3.1), make(2, 2.6)];
  }
  return _ripples;
}

const waterAnims = [];
let waterMatCount = 0;

function makeWaterMaterial(o) {
  const [nA, nB] = rippleNormalMaps();
  const tA = nA.clone();
  tA.wrapS = tA.wrapT = THREE.RepeatWrapping;
  tA.repeat.set(1 / o.tileA, 1 / o.tileA);
  tA.rotation = o.rotA || 0;
  tA.needsUpdate = true;
  const tB = nB.clone();
  tB.wrapS = tB.wrapT = THREE.RepeatWrapping;
  tB.needsUpdate = true;
  const mat = new THREE.MeshPhysicalMaterial({
    color: o.color, roughness: o.roughness, metalness: 0.0, transparent: true, opacity: o.opacity,
    envMapIntensity: o.env, normalMap: tA, normalScale: new THREE.Vector2(o.ns, o.ns),
    clearcoat: o.clearcoat ?? 0, clearcoatRoughness: o.clearcoatRoughness ?? 0.08, depthWrite: false,
  });
  mat.name = 'water_' + (++waterMatCount);
  // second ripple layer injected into the physical shader (world-space tangent perturbation)
  const rip2 = {
    uRipMap2: { value: tB },
    uRipScale2: { value: new THREE.Vector2(1 / o.tileB, 1 / o.tileB) },
    uRipOffset2: { value: new THREE.Vector2(0.37, 0.61) },
    uRipStrength2: { value: o.nsB ?? o.ns },
  };
  mat.userData.rip2 = rip2;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, rip2);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRipUv2;\nuniform vec2 uRipScale2;\nuniform vec2 uRipOffset2;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvRipUv2 = uv * uRipScale2 + uRipOffset2;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uRipMap2;\nuniform float uRipStrength2;\nvarying vec2 vRipUv2;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\t{\n\t\tvec3 n2 = texture2D( uRipMap2, vRipUv2 ).xyz * 2.0 - 1.0;\n\t\tnormal = normalize( normal + ( viewMatrix * vec4( n2.x * uRipStrength2, 0.0, -n2.y * uRipStrength2, 0.0 ) ).xyz );\n\t}');
  };
  mat.customProgramCacheKey = () => 'tshd-water-ripple2';
  waterAnims.push({
    texA: tA, vxA: o.vAx || 0, vyA: o.vAy || 0,
    offB: rip2.uRipOffset2.value, obx: 0.37, oby: 0.61, vxB: o.vBx || 0, vyB: o.vBy || 0,
  });
  return mat;
}

// ===========================================================================
export function createTerrain(scene) {
  const group = new THREE.Group();
  group.name = 'terrain';
  scene.add(group);
  const zTop = Z_TOP, zBot = Z_BOT;
  const add = (mesh, cast = false, receive = true) => { mesh.castShadow = cast; mesh.receiveShadow = receive; group.add(mesh); return mesh; };

  // --- asphalt road ribbon ------------------------------------------------------
  const lats = [-2.1, -1.95, -1.75, -1.55, -1.35, -1.15, -0.95, -0.76, -0.58, -0.32, 0, 0.32, 0.58, 0.76, 0.95, 1.15, 1.35, 1.55, 1.75, 1.95, 2.1];
  {
    const prof = lats.map((lat) => ({ lat, y: crownY(lat) }));
    const g = ribbonGeometry(ribbonZRows(zTop, zBot, 1.5), prof, 1.0);
    const pos = g.attributes.position, colors = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      const lat = lats[k % lats.length], z = pos.getZ(k), a = Math.abs(lat);
      // wheel tracks (two per lane) are darker / binder-rich, the crown strip is slightly bleached
      const t1 = Math.exp(-Math.pow((a - 0.82) / 0.24, 2)) * 0.125;
      const t2 = Math.exp(-Math.pow((a - 1.54) / 0.20, 2)) * 0.085;
      const mid = Math.exp(-Math.pow(lat / 0.30, 2)) * 0.03;
      const edge = smoothstep(1.70, 2.1, a);
      const drift = (vfbm(lat * 0.55 + 9, z * 0.045 + 4, 3, 15) - 0.5) * 0.11;
      const blot = (vfbm(lat * 1.7 + 2, z * 0.22 + 7, 3, 27) - 0.5) * 0.055;
      const c = clamp(0.94 - t1 - t2 + mid + drift + blot - edge * 0.10, 0.55, 1.08);
      // dusty warm edges, cooler polished tracks
      const warm = edge * 0.20 + Math.max(0, blot) * 0.5;
      colors[k * 3] = c + warm * 0.9;
      colors[k * 3 + 1] = c + warm * 0.55;
      colors[k * 3 + 2] = c - warm * 0.65 - (t1 + t2) * 0.25;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = Materials.get('asphalt_02', { vertexColors: true, tile: 3.0, env: 0.5, normalScale: 0.82, macro: { scale: 0.12, contrast: 0.08, rough: 0.06, streak: 0.10 } });
    const m = new THREE.Mesh(g, mat);
    m.name = 'road';
    add(m);
  }

  // --- road surface decals: repair patches, trench strips, faded gutter-edge patches ----------
  {
    const patchMats = {
      // patches based on asphalt_02 keep the scanned aggregate / hairline detail; their vertex-colour
      // level brightens (sun-bleached) or darkens (fresher) them relative to the main road
      pa: { id: 'asphalt_02', level: 1.26, opts: { tile: 2.1, tint: 0xf4f5f6, roughness: 0.95, env: 0.42, normalScale: 1.25, vertexColors: true, polygonOffset: true } },
      pb: { id: 'asphalt_02', level: 1.27, opts: { tile: 1.55, tint: 0xf7f4ec, roughness: 0.90, env: 0.45, normalScale: 1.2, vertexColors: true, polygonOffset: true } },
      pc: { id: 'asphalt_02', level: 0.74, opts: { tile: 2.4, tint: 0xe6e8ea, roughness: 0.82, env: 0.5, normalScale: 1.3, vertexColors: true, polygonOffset: true } },
      pd: { id: 'asphalt_06', level: 0.98, opts: { tile: 1.25, tint: 0xa8a8a2, roughness: 0.97, env: 0.4, normalScale: 1.7, vertexColors: true, polygonOffset: true } },
      pe: { id: 'asphalt_02', level: 1.16, opts: { tile: 1.9, tint: 0xeef1ee, roughness: 0.97, env: 0.4, normalScale: 1.15, vertexColors: true, polygonOffset: true } },
      pt: { id: 'asphalt_02', level: 1.22, opts: { tile: 1.6, tint: 0xf0f2f4, roughness: 0.86, env: 0.46, normalScale: 1.25, vertexColors: true, polygonOffset: true } },
    };
    const patches = [
      // regular irregular repair patches (non-overlapping, varied sizes / rotations / shapes)
      { z: 29.0, lat: -0.75, a: 0.52, b: 0.92, rot: 0.22, p: 5, seed: 11, mat: 'pa' },
      { z: 24.3, lat: 1.18, a: 0.40, b: 0.72, rot: -0.38, p: 3.2, seed: 23, mat: 'pd' },
      { z: 21.5, lat: -1.22, a: 0.48, b: 1.12, rot: 0.07, p: 6, seed: 37, mat: 'pb' },
      { z: 18.4, lat: 0.33, a: 0.66, b: 0.86, rot: 0.36, p: 6.0, wob: 0.09, seed: 41, mat: 'pa' },
      { z: 15.4, lat: -0.42, a: 0.34, b: 0.62, rot: -0.3, p: 4, seed: 53, mat: 'pc' },
      { z: 12.0, lat: 0.82, a: 0.40, b: 0.78, rot: 0.18, p: 5, seed: 67, mat: 'pd' },
      { z: 7.3, lat: -0.95, a: 0.58, b: 1.22, rot: -0.12, p: 4.5, seed: 71, mat: 'pb' },
      { z: 2.9, lat: 0.86, a: 0.52, b: 0.78, rot: 0.35, p: 3.5, seed: 83, mat: 'pa' },
      { z: -2.6, lat: -0.25, a: 0.40, b: 0.68, rot: 0.2, p: 3.4, seed: 97, mat: 'pc' },
      { z: -8.3, lat: 1.02, a: 0.56, b: 1.02, rot: -0.22, p: 6, seed: 103, mat: 'pd' },
      { z: -15.7, lat: -1.05, a: 0.48, b: 0.92, rot: 0.3, p: 4, seed: 113, mat: 'pa' },
      { z: -23.5, lat: 0.18, a: 0.62, b: 0.90, rot: -0.5, p: 3.6, seed: 127, mat: 'pb' },
      { z: -33.2, lat: -0.72, a: 0.46, b: 1.12, rot: 0.15, p: 5, seed: 131, mat: 'pc' },
      { z: -45.5, lat: 0.88, a: 0.52, b: 0.92, rot: 0.4, p: 4, seed: 149, mat: 'pa' },
      { z: 33.0, lat: 1.05, a: 0.42, b: 0.70, rot: -0.3, p: 4, seed: 157, mat: 'pb' },
      // faded patched edge strips near the gutters
      { z: 13.0, lat: 1.89, a: 0.19, b: 3.50, rot: 0.015, p: 5.5, wob: 0.14, n: 30, seed: 163, mat: 'pe', lift: 0.0030 },
      { z: -1.2, lat: -1.88, a: 0.18, b: 4.20, rot: -0.012, p: 5.5, wob: 0.14, n: 32, seed: 173, mat: 'pe', lift: 0.0030 },
      // utility cut / trench repairs
      { z: 26.2, lat: 1.17, a: 0.88, b: 0.27, rot: 0.025, p: 7, wob: 0.05, n: 20, seed: 181, mat: 'pt', lift: 0.0032 },   // across right lane
      { z: 13.3, lat: -1.42, a: 0.20, b: 2.25, rot: 0.012, p: 6, wob: 0.045, n: 24, seed: 191, mat: 'pt', lift: 0.0032 }, // along left lane
    ];
    const groups = new Map();
    for (const s of patches) {
      if (!groups.has(s.mat)) groups.set(s.mat, []);
      groups.get(s.mat).push(buildPatch({ ...s, level: patchMats[s.mat].level }));
    }
    for (const [key, list] of groups) {
      const def = patchMats[key];
      const m = new THREE.Mesh(mergeParts(list, true), Materials.get(def.id, def.opts));
      m.name = 'road_patch_' + key;
      add(m, false, true);
    }

    // tar crack seals: winding longitudinal cracks, transverse cracks and the trench edge seals
    const cracks = [
      { type: 'z', z0: 40.0, z1: 15.0, lat0: 1.88, lat1: 2.00, amp: 0.055, freq: 0.55, phase: 0.4, w: 0.040 },
      { type: 'z', z0: 33.5, z1: 19.5, lat0: -1.08, lat1: -1.42, amp: 0.10, freq: 0.30, phase: 1.9, w: 0.042 },
      { type: 'z', z0: 32.0, z1: 21.0, lat0: 0.15, lat1: -0.18, amp: 0.085, freq: 0.45, phase: 3.1, w: 0.036 },
      { type: 'z', z0: 12.5, z1: 2.0, lat0: -0.95, lat1: -0.72, amp: 0.12, freq: 0.32, phase: 0.8, w: 0.046 },
      { type: 'z', z0: 6.0, z1: -7.5, lat0: 1.30, lat1: 1.55, amp: 0.09, freq: 0.36, phase: 4.0, w: 0.038 },
      { type: 'z', z0: -12.0, z1: -30.0, lat0: -0.35, lat1: -0.65, amp: 0.13, freq: 0.28, phase: 2.7, w: 0.048 },
      { type: 'z', z0: -22.0, z1: -40.0, lat0: 1.55, lat1: 1.35, amp: 0.08, freq: 0.38, phase: 1.2, w: 0.040 },
      { type: 'z', z0: -36.0, z1: -55.0, lat0: 0.55, lat1: 0.20, amp: 0.11, freq: 0.30, phase: 5.1, w: 0.044 },
      { type: 'z', z0: 42.0, z1: 33.0, lat0: -0.30, lat1: 0.10, amp: 0.08, freq: 0.8, phase: 0.3, w: 0.038 },
      { type: 'lat', lat0: -2.02, lat1: -0.20, z0: 17.0, z1: 17.4, amp: 0.09, freq: 2.0, phase: 1.0, w: 0.038 },
      { type: 'lat', lat0: 0.35, lat1: 2.03, z0: -4.4, z1: -4.8, amp: 0.10, freq: 2.2, phase: 2.4, w: 0.038 },
      { type: 'lat', lat0: -2.0, lat1: -0.40, z0: -27.5, z1: -27.0, amp: 0.08, freq: 2.0, phase: 0.2, w: 0.040 },
      // trench edge seals (transverse trench at z~26.2 and longitudinal trench at lat~-1.42)
      { type: 'z', z0: 15.65, z1: 10.95, lat0: -1.62, lat1: -1.62, amp: 0.012, freq: 1.2, phase: 0.5, w: 0.040 },
      { type: 'z', z0: 15.65, z1: 10.95, lat0: -1.22, lat1: -1.22, amp: 0.012, freq: 1.1, phase: 2.0, w: 0.040 },
      { type: 'lat', lat0: 0.22, lat1: 2.06, z0: 25.86, z1: 25.86, amp: 0.012, freq: 1.3, phase: 0.9, w: 0.040 },
      { type: 'lat', lat0: 0.22, lat1: 2.06, z0: 26.54, z1: 26.54, amp: 0.012, freq: 1.2, phase: 2.6, w: 0.040 },
    ];
    const tarGeoms = cracks.map((c) => buildTarStrip(c));
    const tarMat = new THREE.MeshStandardMaterial({
      color: 0x1d1d1d, roughness: 0.42, metalness: 0.0, envMapIntensity: 0.8,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const tar = new THREE.Mesh(mergeParts(tarGeoms, false), tarMat);
    tar.name = 'road_tar_seals';
    add(tar, false, true);
  }

  // --- concrete gutters on both sides ---------------------------------------------
  {
    const gutterMat = Materials.get('brushed_concrete', {
      tile: 2.5, tint: 0xd6e3f7, env: 0.45, vertexColors: true, side: THREE.DoubleSide, normalScale: 1.0,
    });
    const profR = [
      { lat: ROAD_HALF, y: 0.0 }, { lat: ROAD_HALF + 0.02, y: -0.03 }, { lat: ROAD_HALF + 0.055, y: -0.28 },
      { lat: ROAD_HALF + 0.09, y: -0.36 }, { lat: ROAD_HALF + 0.40, y: -0.38 }, { lat: ROAD_HALF + 0.44, y: -0.14 },
      { lat: ROAD_HALF + 0.49, y: -0.02 }, { lat: ROAD_HALF + 0.54, y: 0.015 }, { lat: ROAD_HALF + GUTTER_W, y: 0.02 },
    ];
    const profL = profR.map((p) => ({ lat: -p.lat, y: p.y })).reverse();
    const gutterColour = (lat, y, z, side) => {
      const dj = Math.abs(z - Math.round(z / 2) * 2);
      const joint = dj < 0.0205 && z < zTop - 0.1;
      const a = Math.abs(lat);
      const deep = smoothstep(-0.035, -0.34, y);           // 0 at road lip, 1 at the gutter bottom (R9: ditch deepened to ~0.38)
      let r = lerp(1.0, 0.72, deep), g = lerp(1.0, 0.745, deep), b = lerp(1.0, 0.68, deep);
      // greenish algae / moss streaks toward the damp bottom of the channel
      const streak = vfbm(a * 3.1 + side * 7.3, z * 0.33, 3, 33);
      const algae = deep * smoothstep(0.42, 0.74, streak);
      r *= 1 - 0.30 * algae; g *= 1 - 0.03 * algae; b *= 1 - 0.36 * algae;
      // dust / dirt mottling
      const dirt = 0.93 + 0.14 * vfbm(z * 0.55 + side * 3.1, a * 2.3 + 5, 2, 71);
      r *= dirt; g *= dirt; b *= dirt;
      if (joint) { r *= 0.68; g *= 0.70; b *= 0.68; }
      // sun-bleached outer ridge
      if (a > 2.60) { r *= 1.08; g *= 1.08; b *= 1.06; }
      return [r, g, b];
    };
    const zs = ribbonZRows(zTop, zBot, 2.0, 2.0, 0.02);
    const halves = [];
    for (const side of [1, -1]) {
      const prof = side > 0 ? profR : profL;
      const g = ribbonGeometry(zs, prof, 1.0);
      const p = g.attributes.position, col = new Float32Array(p.count * 3), cols = prof.length;
      for (let k = 0; k < p.count; k++) {
        const pr = prof[k % cols];
        const c = gutterColour(pr.lat, pr.y, p.getZ(k), side);
        col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      halves.push(g);
    }
    const gutters = new THREE.Mesh(mergeParts(halves, true), gutterMat);
    gutters.name = 'gutters';
    add(gutters, false, true);

    // cast-iron grates set into the gutter every few metres (geometry unchanged, per-bar rust colours)
    const grateMat = new THREE.MeshStandardMaterial({
      color: 0x4e5256, roughness: 0.54, metalness: 0.82, envMapIntensity: 0.8, vertexColors: true,
    });
    const parts = [];
    const grng = new RNG(99);
    const addBar = (x, y, z, sx, sy, sz, col) => {
      const b = new THREE.BoxGeometry(sx, sy, sz); b.translate(x, y, z);
      setConstColor(b, col); parts.push(b);
    };
    const frameCol = [0.78, 0.80, 0.82];
    // R9: grates re-seated on the deepened ditch floor (flat bottom spans ROAD_HALF+0.09..+0.40 at y -0.36..-0.38)
    for (let z = 36; z > zBot + 4; z -= 9.5) {
      for (const s of [-1, 1]) {
        const cx = roadX(z) + s * (ROAD_HALF + 0.245);
        const y = -0.345;
        addBar(cx, y, z - 0.24, 0.34, 0.035, 0.035, frameCol);
        addBar(cx, y, z + 0.24, 0.34, 0.035, 0.035, frameCol);
        addBar(cx - 0.15, y, z, 0.035, 0.035, 0.52, frameCol);
        addBar(cx + 0.15, y, z, 0.035, 0.035, 0.52, frameCol);
        for (let k = -2; k <= 2; k++) {
          const v = grng.range(0.82, 1.02);
          const rust = grng.chance(0.28) ? grng.range(0.45, 0.95) : 0;
          const col = [v * (1.0 + rust * 0.16), v * (1.0 - rust * 0.13), v * (0.98 - rust * 0.24)];
          addBar(cx + k * 0.06, y - 0.005, z, 0.022, 0.045, 0.5, col);
        }
      }
    }
    const grates = new THREE.Mesh(mergeParts(parts, true), grateMat);
    grates.name = 'grates';
    add(grates, true, true);
  }

  // --- irrigation channel between road and main paddy (right side) -------------------
  {
    const concMat = Materials.get('brushed_concrete', {
      tile: 2.5, tint: 0xbccbd6, env: 0.45, vertexColors: true, side: THREE.DoubleSide, normalScale: 1.0,
    });
    const prof = [
      { lat: 3.30, y: 0.0 }, { lat: 3.32, y: -0.44 }, { lat: 3.40, y: -0.50 }, { lat: 4.24, y: -0.50 },
      { lat: 4.32, y: -0.44 }, { lat: 4.34, y: 0.0 },
    ];
    const zc0 = -11.4, zc1 = -73.5;
    const zs = ribbonZRows(zc0, zc1, 2.0, 2.0, 0.02);
    const walls = ribbonGeometry(zs, prof, 1.0);
    {
      const p = walls.attributes.position, col = new Float32Array(p.count * 3), cols = prof.length;
      for (let k = 0; k < p.count; k++) {
        const pr = prof[k % cols], lat = pr.lat, y = pr.y, z = p.getZ(k);
        const dj = Math.abs(z - Math.round(z / 2) * 2);
        const joint = dj < 0.0205 && z < zc0 - 0.1 && z > zc1 + 0.1;
        const deep = smoothstep(-0.05, -0.46, y);
        let r = lerp(1.06, 0.56, deep), g = lerp(1.06, 0.64, deep), b = lerp(1.05, 0.54, deep);
        // algae film around the waterline and on the submerged walls
        const wet = smoothstep(-0.12, -0.44, y);
        const streak = vfbm(lat * 5.1, z * 0.45, 3, 57);
        const algae = wet * smoothstep(0.30, 0.66, streak) * (lat > 3.35 && lat < 4.29 ? 0.85 : 0.55);
        r *= 1 - 0.36 * algae; g *= 1 - 0.06 * algae; b *= 1 - 0.42 * algae;
        const dirt = 0.90 + 0.17 * vfbm(z * 0.5 + 2, y * 3.1 + 4, 2, 73);
        r *= dirt; g *= dirt; b *= dirt;
        if (joint) { r *= 0.68; g *= 0.70; b *= 0.68; }
        if (y > -0.02) { r *= 1.04; g *= 1.04; b *= 1.03; }
        col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = b;
      }
      walls.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    const concParts = [walls];
    // end caps so the open ribbon ends never show the void
    const addCap = (z, facing) => {
      const g = new THREE.BufferGeometry();
      const a = [roadX(z) + 3.30, 0, z], b = [roadX(z) + 4.34, 0, z], c = [roadX(z) + 3.40, -0.50, z], d = [roadX(z) + 4.24, -0.50, z];
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([3.30, -z, 4.34, -z, 3.40, -z + 0.5, 4.24, -z + 0.5], 2));
      g.setIndex(facing > 0 ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3]);
      g.computeVertexNormals();
      setConstColor(g, [0.80, 0.84, 0.82]);
      concParts.push(g);
    };
    addCap(zc0, 1); addCap(zc1, -1);
    // footbridge slabs across the channel
    for (const z of [-30.5, -50.5]) {
      const slab = new THREE.BoxGeometry(1.25, 0.12, 1.3);
      slab.translate(roadX(z) + 3.82, 0.01, z);
      worldUV(slab);
      setConstColor(slab, [1.02, 1.02, 1.0]);
      concParts.push(slab);
    }
    const channel = new THREE.Mesh(mergeParts(concParts, true), concMat);
    channel.name = 'channel';
    add(channel, false, true);

    // flowing channel water: clear-coated, two scrolling ripple layers
    const wmat = makeWaterMaterial({
      color: 0x27352d, roughness: 0.05, opacity: 0.84, env: 1.8, ns: 0.62, nsB: 0.50,
      tileA: 1.4, tileB: 0.95, clearcoat: 0.65, clearcoatRoughness: 0.045,
      vAx: 0.008, vAy: 0.045, vBx: -0.012, vBy: 0.032,
    });
    const wg = ribbonGeometry(ribbonZRows(-11.44, -73.46, 2.0), [{ lat: 3.36, y: -0.30 }, { lat: 4.28, y: -0.30 }], 1.0);
    const wm = new THREE.Mesh(wg, wmat);
    wm.name = 'channel_water';
    add(wm, false, true);
  }

  // --- rice paddies ------------------------------------------------------------------
  const A = LANDMARKS.riceFieldA, B = LANDMARKS.riceFieldB;
  const x0A = roadX((A.zMin + A.zMax) / 2) + A.latMin + 1.6;
  const x0B = roadX((B.zMin + B.zMax) / 2) + B.latMin + 0.3;
  const plots = [
    { x0: x0A, x1: x0A + 46, z0: -26, z1: A.zMax },          // north plot (closest to shop)
    { x0: x0A, x1: x0A + 46, z0: -47, z1: -26.5 },           // middle plot
    { x0: x0A + 2, x1: x0A + 46, z0: A.zMin, z1: -47.5 },    // south plot
    { x0: x0B, x1: x0B + 38, z0: B.zMin, z1: B.zMax - 1 },   // field B near the start
  ];
  {
    const mudMats = [];
    const waterGeoms = [], bundGeoms = [];
    // R9: noro bunds raised 0.14 -> 0.30 m total (crest +0.13 vs apron -0.09, bottom -0.17 sunk to avoid
    // coplanar z-fight with the meadow at -0.09); mud/water quads unchanged
    const bh = 0.30, bw = 0.42, by = -0.02;
    const addBund = (cx, cz, sx, sz) => {
      const b = new THREE.BoxGeometry(sx, bh, sz);
      b.translate(cx, by, cz);
      worldUV(b);
      bundGeoms.push(b);
    };
    for (const pl of plots) {
      const { x0, x1, z0, z1 } = pl;
      mudMats.push(groundQuad(x0, x1, z0, z1, -0.07));
      waterGeoms.push(groundQuad(x0, x1, z0, z1, -0.035));
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      addBund(cx, z0, x1 - x0 + bw, bw); addBund(cx, z1, x1 - x0 + bw, bw);
      addBund(x0, cz, bw, z1 - z0); addBund(x1, cz, bw, z1 - z0);
    }
    const mud = new THREE.Mesh(mergeParts(mudMats, false), Materials.get('farm_soil', { tile: 2.0, tint: 0x6f6552 }));
    mud.name = 'paddy_mud';
    add(mud, false, true);

    const paddyWaterMat = makeWaterMaterial({
      color: 0x2c321e, roughness: 0.05, opacity: 0.78, env: 1.95, ns: 0.56, nsB: 0.46,
      tileA: 1.65, tileB: 1.05, clearcoat: 0.45, clearcoatRoughness: 0.05,
      vAx: 0.012, vAy: 0.008, vBx: -0.009, vBy: 0.013,
    });
    const water = new THREE.Mesh(mergeParts(waterGeoms, false), paddyWaterMat);
    water.name = 'paddy_water';
    add(water, false, true);

    const bund = new THREE.Mesh(mergeParts(bundGeoms, false), Materials.get('grass_ground', { tile: 2.51, tint: 0x9cb886, env: 0.3, normalScale: 1.0 }));
    bund.name = 'paddy_bunds';
    add(bund, true, true);

    // gravel farm track between the channel and field A (follows the road curve)
    {
      // R9: farm track widened 0.58 -> 1.20 m (lat 4.36..5.56); field A bund outer edge stays ~0.8 m clear
      const prof = [
        { lat: 4.36, y: -0.012 }, { lat: 4.46, y: -0.038 }, { lat: 4.75, y: -0.030 }, { lat: 5.20, y: -0.030 }, { lat: 5.56, y: -0.048 },
      ];
      const g = ribbonGeometry(ribbonZRows(-11.55, -73.3, 2.0), prof, 1.0);
      const p = g.attributes.position, col = new Float32Array(p.count * 3);
      for (let k = 0; k < p.count; k++) {
        const pr = prof[k % prof.length], z = p.getZ(k);
        const v = 0.80 + 0.28 * vfbm(pr.lat * 2.2 + 3, z * 0.17, 3, 61) + 0.08 * Math.exp(-Math.pow((pr.lat - 4.96) / 0.18, 2));
        col[k * 3] = v * 1.02; col[k * 3 + 1] = v * 0.99; col[k * 3 + 2] = v * 0.93;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const track = new THREE.Mesh(g, Materials.get('gravel_road', { tile: 1.35, tint: 0xaaa397, env: 0.3, vertexColors: true, normalScale: 0.65 }));
      track.name = 'farm_track';
      add(track, false, true);
    }

    // seamless meadow ground (700 x 700 m) following the road so the corridor and channel cut-outs line
    // up exactly with the gutters / channel: left field, right bank north of the channel, grass verge
    // between gutter and channel, low apron right of the channel, right bank south of the channel.
    {
      const meadowMat = Materials.get('grass_ground', { tile: 2.51, env: 0.24, vertexColors: true, normalScale: 1.0, macro: { scale: 0.085, contrast: 0.28, rough: 0.05, warm: 0.0 } });
      const leftLat = [-350, -250, -160, -95, -55, -32, -20, -13.5, -9.2, -7.4, -5.2, -3.6, -2.9, -2.665];
      const leftY = [-0.09, -0.09, -0.09, -0.09, -0.09, -0.09, -0.09, -0.09, -0.088, -0.078, -0.052, -0.026, -0.012, 0.004];
      const bankLat = [2.665, 2.86, 3.08, 3.30, 3.70, 4.0, 4.335, 5.4, 6.2, 9.5, 14, 22, 40, 80, 150, 250, 350];
      const bankY = [0.004, -0.03, -0.035, -0.045, -0.064, -0.075, -0.08, -0.08, -0.086, -0.088, -0.09, -0.09, -0.09, -0.09, -0.09, -0.09, -0.09];
      const vergeLat = [2.665, 2.86, 3.08, 3.30];
      const vergeY = [0.004, -0.03, -0.035, -0.045];
      const apronLat = [4.335, 5.4, 6.2, 9.5, 14, 22, 40, 80, 150, 250, 350];
      const apronY = [-0.08, -0.08, -0.086, -0.088, -0.09, -0.09, -0.09, -0.09, -0.09, -0.09, -0.09];
      const rowsLeft = zRowList([[290, 52, 14], [49.5, -86, 2.5], [-86, -410, 14]]);
      const rowsN = zRowList([[290, 52, 14], [49.5, -11.4, 2.5]]);
      const rowsM = zRowList([[-11.4, -73.5, 2.5]]);
      const rowsS = zRowList([[-73.5, -86, 2.5], [-86, -410, 14]]);
      const build = (rows, lats, ys) => {
        const g = ribbonGeometry(rows, lats.map((lat, i) => ({ lat, y: ys[i] })), 1.0);
        const p = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(p.count * 3);
        for (let k = 0; k < p.count; k++) {
          const wx = p.getX(k), wz = p.getZ(k);
          meadowColor(wx, wz, col, k * 3);
          uv.setXY(k, wx, -wz); // world-metric UVs keep the grass pattern continuous across seams
          const lat = lats[k % lats.length];
          if (lat <= -3.6 && ys[k % lats.length] <= -0.08) {
            const oy = terrainYardOffset(wx, wz);
            if (oy) p.setY(k, p.getY(k) + oy);
          }
        }
        p.needsUpdate = true;
        uv.needsUpdate = true;
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        g.computeVertexNormals();
        return g;
      };
      const parts = [
        build(rowsLeft, leftLat, leftY),
        build(rowsN, bankLat, bankY),
        build(rowsM, vergeLat, vergeY),
        build(rowsM, apronLat, apronY),
        build(rowsS, bankLat, bankY),
      ];
      const meadow = new THREE.Mesh(mergeParts(parts, true), meadowMat);
      meadow.name = 'terrain_meadow';
      add(meadow, false, true);
    }
  }

  // --- distant mountains + near valley side hills (close the western/eastern horizon behind the village) ---
  group.add(createMountains());
  group.add(createSideHills());

  return {
    group,
    update(t) {
      for (const w of waterAnims) {
        w.texA.offset.x = t * w.vxA;
        w.texA.offset.y = t * w.vyA;
        w.offB.x = w.obx + t * w.vxB;
        w.offB.y = w.oby + t * w.vyB;
      }
    },
  };
}


// Near valley-side forested hills: low rounded ridges behind the west (house/garden) side and beyond the
// eastern paddies so the horizon behind the tree lines is a green slope, not a pale empty plain.
function createSideHills() {
  const g = new THREE.Group(); g.name = 'sideHills';
  const mk = (xFoot, xPeak, xBack, zHi, zLo, H0, H1, seed, side) => {
    const rows = Math.ceil((zHi - zLo) / 1.6) + 1, cols = 38;
    const pos = [], col = [], idx = [];
    for (let i = 0; i < rows; i++) {
      const z = zHi + (zLo - zHi) * (i / (rows - 1));
      const hz = H0 + H1 * vfbm(z * 0.018 + seed * 1.3, side * 5.7, 3, seed) + 3.2 * vfbm(z * 0.055 + 4, side * 2.1, 2, seed + 7) + 2.4 * vfbm(z * 0.13 + seed, side * 4.1, 2, seed + 3);
      for (let j = 0; j < cols; j++) {
        const tt = j / (cols - 1);
        const hf = smoothstep(0, 0.55, tt) * (1 - 0.38 * smoothstep(0.62, 1.0, tt));
        const xBase = tt < 0.55 ? lerp(xFoot, xPeak, tt / 0.55) : lerp(xPeak, xBack, (tt - 0.55) / 0.45);
        const x = xBase + (vfbm(z * 0.035 + 3, tt * 4 + seed, 2, seed + 11) - 0.5) * 7 * side;
        const bump = ((vfbm(x * 0.05 + seed, z * 0.05 + 2, 3, seed + 19) - 0.5) * 0.55 + (vfbm(x * 0.21 + 3, z * 0.21 + seed, 2, seed + 43) - 0.5) * 0.22) * hz * smoothstep(0.05, 0.4, tt);
        const y = -0.25 + hf * hz + bump;
        pos.push(x, Math.max(-0.2, y), z);
        const mot = 0.50 + 0.95 * vfbm(x * 0.11 + seed, z * 0.11 + 4, 3, seed + 29);
        const hi = clamp(hf * (0.7 + 0.3 * vfbm(x * 0.06, z * 0.06, 2, seed + 31)), 0, 1);
        const canopy = vfbm(x * 0.16 + 7, z * 0.16 + seed, 3, seed + 47);
        const crown = vfbm(x * 0.42 + 2, z * 0.42 + seed * 0.7, 3, seed + 59);
        const fine = vfbm(x * 1.05 + 5, z * 1.05 + seed * 1.3, 2, seed + 71);
        // R10: baked forest-canopy palette (linear). Basic material keeps these values independent of the
        // key light, so the ridges read as hazy wooded slopes instead of flat lit green polygons.
        // Multi-scale mottling (stand patches -> individual crowns -> fine foliage grain) sells tree cover.
        const cover = clamp(0.10 + canopy * 0.62 + (crown - 0.5) * 0.80 + (fine - 0.5) * 0.45, 0, 1);
        const sunCrown = smoothstep(0.55, 0.86, crown * 0.62 + fine * 0.38 + (1 - hi) * 0.10);
        const footMist = Math.pow(1 - hi, 2.0) * 0.30;
        let sr = (lerp(0.012, 0.052, cover) + sunCrown * 0.036) * mot;
        let sg = (lerp(0.026, 0.078, cover) + sunCrown * 0.044) * mot;
        let sb = (lerp(0.022, 0.046, cover) + sunCrown * 0.014) * mot;
        sr = lerp(sr, 0.27, footMist); sg = lerp(sg, 0.35, footMist); sb = lerp(sb, 0.41, footMist);
        col.push(sr, sg, sb);
      }
    }
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      if (side < 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true, toneMapped: true });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; g.add(m);
  };
  mk(-34, -68, -112, 85, -140, 13, 15, 11, -1);    // west ridge pushed back so it reads as a wooded valley side, not a wall
  mk(-88, -128, -172, 85, -140, 26, 22, 23, -1);   // west far ridge (layering)
  mk(82, 110, 150, 80, -135, 12, 13, 37, 1);       // east ridge beyond the paddies & right belt
  return g;
}

// ---------------------------------------------------------------------------
// mountain rings (R9: scene fog enabled; vertex colours carry albedo + valley-foot mist only)
// ---------------------------------------------------------------------------
function createMountains() {
  const g = new THREE.Group();
  g.name = 'mountains';
  const layers = [
    // R9: albedos raised from near-black (2-7%) to plausible forested-slope values; baked haze retargeted
    // toward the scene fog colour and reduced — FogExp2 (fog:true below) now provides the distance ramp,
    // the baked term keeps only valley-foot mist so ridges stay darker than hollows (depth cue).
    // R10: MeshBasicMaterial + baked light/haze. Values are linear display-referred albedo, so ridges keep
    // their painterly aerial perspective instead of being blown out by the 8.4-intensity key light.
    { r0: 200, span: 150, base: 13, amp: 30, seed: 11, seg: 340, rows: 13,
      low: [0.018, 0.042, 0.030], high: [0.070, 0.118, 0.060], haze: [0.26, 0.36, 0.42], hazeAmt: 0.10, sun: [0.10, 0.10, 0.045] },
    { r0: 315, span: 195, base: 40, amp: 76, seed: 29, seg: 280, rows: 10,
      low: [0.030, 0.058, 0.062], high: [0.088, 0.132, 0.108], haze: [0.30, 0.41, 0.50], hazeAmt: 0.22, sun: [0.055, 0.065, 0.050] },
    { r0: 470, span: 300, base: 68, amp: 116, seed: 47, seg: 230, rows: 8,
      low: [0.060, 0.095, 0.135], high: [0.130, 0.175, 0.230], haze: [0.34, 0.45, 0.57], hazeAmt: 0.42, sun: [0.030, 0.040, 0.052] },
  ];
  for (const L of layers) {
    const rng = new RNG(L.seed);
    const phase = rng.range(0, 10);
    const pos = [], col = [], idx = [];
    const rows = L.rows, ridge = rows - 3;
    // radial profile: foot -> ridge (row = ridge) -> back slope
    const fr = [], hf = [];
    for (let j = 0; j < rows; j++) {
      if (j <= ridge) {
        const f = j / ridge;
        fr.push(f); hf.push(Math.pow(f, 0.82) * (0.9 + 0.1 * f));
      } else {
        fr.push(1 + (j - ridge) * 0.2);
        hf.push(1 - 0.42 * ((j - ridge) / (rows - 1 - ridge)));
      }
    }
    for (let i = 0; i <= L.seg; i++) {
      const a = (i / L.seg) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ahead = 0.5 + 0.5 * Math.cos(a - Math.PI); // highest ridges straight ahead (-Z)
      const n1 = vfbm(ca * 2.1 + 5 + phase, sa * 2.1 + 3, 4, L.seed);
      const n2 = ridged(ca * 4.3 + 2, sa * 4.3 + 7, 3, L.seed + 5);
      const n3 = ridged(ca * 9.8 + 13, sa * 9.8 + 4, 3, L.seed + 9);
      const n4 = ridged(ca * 25 + 3.1, sa * 25 + 8.4, 2, L.seed + 15);
      const peak = clamp(0.12 + 0.9 * (0.34 * n1 + 0.30 * n2 + 0.22 * n3 + 0.14 * n4), 0, 1.32);
      const H = (L.base + L.amp * peak) * (0.58 + 0.54 * ahead);
      const sunSide = clamp(1 + 0.20 * (0.9 * sa - 0.43 * ca), 0.76, 1.22);
      for (let j = 0; j < rows; j++) {
        const f = fr[j], h = hf[j];
        // spurs & gullies running down the slopes break the circular symmetry
        const spur = (vfbm(ca * 6.5 + 1.7 + phase, sa * 6.5 + 4.1, 3, L.seed + 31) - 0.5) * (0.6 + 0.4 * Math.sin(Math.PI * clamp(f, 0, 1)));
        const wob = 1 + 0.055 * (vfbm(ca * 3.2 + j * 0.17, sa * 3.2 + phase, 2, L.seed + 3) - 0.5) * 2 + spur * 0.34 * f;
        const rr = (L.r0 + L.span * f) * wob;
        const x = sa * rr, z = ca * rr - 40;
        // tree-canopy / rocky bumpiness
        const canopy = vfbm(x * 0.07 + 3, z * 0.07 + 9, 3, L.seed + 21) - 0.5;
        const fine = vfbm(x * 0.21, z * 0.21, 2, L.seed + 55) - 0.5;
        const bump = canopy * H * 0.13 * Math.min(1, h * 2.2) + fine * (0.5 + H * 0.035) * Math.min(1, h * 3);
        pos.push(x, Math.max(0, H * h + bump), z);

        // mottled forest colour: dark cool hollows, sunlit canopy, aerial haze toward the feet
        const foot = 1 - clamp(h, 0, 1);
        const patch = vfbm(x * 0.028 + 11, z * 0.028 + 5, 4, L.seed + 77);
        const clump = vfbm(x * 0.12 + 5, z * 0.12 + 2, 3, L.seed + 91);
        const speck = vfbm(x * 0.42 + 1, z * 0.42 + 7, 2, L.seed + 123);
        const hl = clamp(h * (0.28 + 0.72 * patch) + (clump - 0.5) * 0.45 + (speck - 0.5) * 0.22, 0, 1);
        const shade = sunSide * (0.74 + 0.42 * patch + 0.30 * (clump - 0.5) + 0.22 * (speck - 0.5));
        let r = lerp(L.low[0], L.high[0], hl) * shade;
        let g2 = lerp(L.low[1], L.high[1], hl) * shade;
        let b = lerp(L.low[2], L.high[2], hl) * shade;
        const lit = clamp((clump - 0.46) * 2.2, 0, 1) * clamp(h * 1.6, 0, 1) * clamp(sunSide - 0.82, 0, 1) * 2.6;
        r += L.sun[0] * lit; g2 += L.sun[1] * lit; b += L.sun[2] * lit;
        const hz = clamp(L.hazeAmt * (0.20 + 0.80 * Math.pow(foot, 1.35)) + L.hazeAmt * 0.35 * clamp(0.55 - patch, 0, 0.5), 0, 0.92);
        col.push(lerp(r, L.haze[0], hz), lerp(g2, L.haze[1], hz), lerp(b, L.haze[2], hz));
      }
    }
    for (let i = 0; i < L.seg; i++) {
      for (let j = 0; j < rows - 1; j++) {
        const a = i * rows + j, b = a + 1, c = a + rows, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // R10: painted aerial perspective (fog:false) — the per-layer haze triplets above are calibrated for the
    // new Basic material, giving crisp blue-grey distant ridges and darker forested foothills.
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  return g;
}