// Vegetation module: procedural broadleaf trees, bushes/hedges, hydrangeas, roadside grass, rice paddies, wind.
// Owns only this file. Everything is deterministic (seeded RNG + time-based wind).
import * as THREE from 'three';
import { roadX, LANDMARKS } from '../core/layout.js';
import { T } from '../core/textures.js';
import { RNG, clamp, lerp, smoothstep, vnoise } from '../core/rng.js';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Wind: shared uniforms + vertex-shader injection (world-space displacement).
// ---------------------------------------------------------------------------
export const windUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 1.0 },
  uWindDir: { value: new THREE.Vector2(0.82, -0.57).normalize() },
};

const WIND_VERT_DECL = /* glsl */`
uniform float uTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
float wvHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float wvNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wvHash(i), wvHash(i + vec2(1.0, 0.0)), u.x),
             mix(wvHash(i + vec2(0.0, 1.0)), wvHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

const WIND_PROJECT_HEAD = /* glsl */`
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 wvWorld = modelMatrix * mvPosition;
`;

const WIND_PROJECT_TAIL = /* glsl */`
mvPosition = viewMatrix * wvWorld;
gl_Position = projectionMatrix * mvPosition;
`;

const WIND_BODY = {
  // Crossed grass cards: rooted at y=0, bend by local height, travelling gusts.
  grass: /* glsl */`
#ifdef USE_INSTANCING
  vec2 wvIp = instanceMatrix[3].xz;
#else
  vec2 wvIp = wvWorld.xz;
#endif
float wvRnd = wvHash(floor(wvIp * 7.31) + 0.37);
float wvH = clamp(position.y, 0.0, 1.0);
float wvW = pow(wvH, 1.6);
float wvGust = wvNoise(wvIp * 0.19 - uWindDir * uTime * 0.62 + wvRnd * 1.7) * 0.62
             + wvNoise(wvIp * 0.55 - uWindDir * uTime * 1.35 + 11.3 + wvRnd) * 0.38;
float wvSway = sin(uTime * 1.55 + wvRnd * 6.2831 + wvIp.x * 0.55 + wvIp.y * 0.4) * 0.30
             + (wvGust - 0.42) * 1.5;
float wvFlut = sin(uTime * 6.8 + wvRnd * 31.0 + wvIp.y * 3.3 + wvIp.x * 1.7) * 0.11;
float wvAmp = (0.11 + 0.11 * wvGust) * wvW * uWindStrength;
vec2 wvOff = uWindDir * ((wvSway + wvFlut) * wvAmp);
wvOff += vec2(-uWindDir.y, uWindDir.x) * (sin(uTime * 2.3 + wvRnd * 17.0 + wvH * 2.0) * 0.05 * wvW * uWindStrength);
wvWorld.xz += wvOff;
wvWorld.y -= length(wvOff) * 0.32 * wvW;
`,
  // Rice: slow waves rolling across the field along the wind, phase from world pos.
  rice: /* glsl */`
#ifdef USE_INSTANCING
  vec2 wvIp = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz;
#else
  vec2 wvIp = wvWorld.xz;
#endif
float wvH = clamp(position.y, 0.0, 1.0);
float wvW = pow(wvH, 1.35);
float wvRnd = wvHash(floor(wvIp * 9.7) + 3.1);
float wvAlong = dot(wvIp, uWindDir);
float wvCross = dot(wvIp, vec2(-uWindDir.y, uWindDir.x));
float wvWarp = wvNoise(wvIp * 0.11 + 5.0) * 5.5 + wvNoise(wvIp * 0.33) * 1.2;
float wvWave = sin(wvAlong * 0.78 - uTime * 1.05 + wvWarp);
float wvWave2 = sin(wvAlong * 1.9 - uTime * 1.7 + wvWarp * 1.7 + wvCross * 0.35);
float wvGust = wvNoise(wvIp * 0.16 - uWindDir * uTime * 0.45 + 2.0);
float wvBend = 0.36 + wvWave * 0.42 + wvWave2 * 0.15 + (wvGust - 0.45) * 0.7;
float wvSide = sin(wvAlong * 0.6 - uTime * 0.9 + wvWarp * 1.3 + wvRnd * 0.8) * 0.22
             + sin(uTime * 4.2 + wvRnd * 23.0 + wvIp.x * 2.0) * 0.05;
float wvAmp = wvW * uWindStrength * (0.15 + 0.05 * wvRnd);
vec2 wvOff = uWindDir * (wvBend * wvAmp) + vec2(-uWindDir.y, uWindDir.x) * (wvSide * wvAmp);
wvWorld.xz += wvOff;
wvWorld.y -= length(wvOff) * 0.30;
`,
  // Leaf cards (trees + bushes): slow sway + high-frequency corner flutter, per-card aWind (weight, phase).
  foliage: /* glsl */`
#ifdef USE_INSTANCING
  vec3 wvI = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
#else
  vec3 wvI = wvWorld.xyz;
#endif
float wvH = aWind.x;
float wvPh = aWind.y;
float wvEdge = clamp(length(position.xy) * 1.5, 0.0, 1.0);
float wvGust = wvNoise(wvI.xz * 0.16 - uWindDir * uTime * 0.5 + wvI.y * 0.07);
float wvSlow = 0.38 + sin(uTime * 1.15 + wvPh * 6.2831 + wvI.y * 0.55 + wvI.x * 0.25) * 0.55 + (wvGust - 0.45) * 0.9;
float wvF1 = sin(uTime * 5.9 + wvPh * 37.0 + position.x * 3.1 + wvI.y * 1.3);
float wvF2 = sin(uTime * 8.3 + wvPh * 51.0 + position.y * 2.7 + wvI.x * 0.9);
vec2 wvSide = vec2(-uWindDir.y, uWindDir.x);
vec3 wvOff = vec3(uWindDir.x, 0.0, uWindDir.y) * (wvSlow * 0.085 * wvH)
           + vec3(wvSide.x, 0.0, wvSide.y) * ((wvF1 * 0.028 + wvF2 * 0.018) * wvH * (0.45 + 0.75 * wvEdge))
           + vec3(0.0, 1.0, 0.0) * ((wvF1 * 0.022 + wvSlow * 0.016) * wvH * (0.4 + 0.7 * wvEdge));
wvWorld.xyz += wvOff * uWindStrength;
`,
  // Trunks/limbs (merged mesh, aWind = tree sway weight by height, phase).
  trunk: /* glsl */`
float wvGust = wvNoise(wvWorld.xz * 0.11 - uWindDir * uTime * 0.42);
float wvBend = 0.32 + sin(uTime * 0.85 + aWind.y * 6.2831) * 0.42 + (wvGust - 0.45) * 0.85;
vec2 wvOff = uWindDir * (wvBend * aWind.x * 0.08 * uWindStrength);
wvWorld.xz += wvOff;
wvWorld.y -= length(wvOff) * 0.06;
`,
};

function attachWind(material, kind) {
  const needsAttr = kind === 'foliage' || kind === 'trunk';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.vertexShader = WIND_VERT_DECL + (needsAttr ? 'attribute vec2 aWind;\n' : '') + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      WIND_PROJECT_HEAD + WIND_BODY[kind] + WIND_PROJECT_TAIL
    );
  };
  material.customProgramCacheKey = () => 'wv-wind-' + kind;
  return material;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _d2 = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _m4 = new THREE.Matrix4();
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function randDir(rng, out) {
  const z = rng.range(-1, 1), a = rng.range(0, TAU), r = Math.sqrt(Math.max(0, 1 - z * z));
  return out.set(Math.cos(a) * r, z, Math.sin(a) * r);
}

// Leaf palette multipliers (linear space, multiplied with the leaf-cluster texture).
// Deeper, warmer summer greens (no cyan-green highlights) + occasional olive / yellow-green / dark blue-green cards.
const COL_DEEP = [0.20, 0.31, 0.15];
const COL_MID = [0.38, 0.50, 0.24];
const COL_LIGHT = [0.62, 0.70, 0.36];
const COL_OLIVE = [0.50, 0.54, 0.22];
const COL_YGREEN = [0.60, 0.66, 0.30];
const COL_BLUEGREEN = [0.17, 0.29, 0.21];
function foliageColor(sf, tr, tg, tb, rng) {
  let c = sf < 0.48 ? mix3(COL_DEEP, COL_MID, sf / 0.48) : mix3(COL_MID, COL_LIGHT, (sf - 0.48) / 0.52);
  const r = rng.next();
  if (r < 0.10) c = mix3(c, COL_OLIVE, rng.range(0.45, 0.85));
  else if (r < 0.16) c = mix3(c, COL_YGREEN, rng.range(0.35, 0.70));
  else if (r < 0.225) c = mix3(c, COL_BLUEGREEN, rng.range(0.35, 0.80));
  // Wide per-card value + hue jitter; sunlit cards lean warm, shaded cards lean neutral-cool.
  const v = rng.range(0.80, 1.20);
  const w = sf - 0.5;
  return [
    c[0] * tr * v * rng.range(0.93, 1.09) * (1 + 0.07 * w),
    c[1] * tg * v * rng.range(0.94, 1.05) * (1 - 0.02 * w),
    c[2] * tb * v * rng.range(0.84, 1.06) * (1 - 0.10 * w),
  ];
}

// Grass palette multipliers: darker greens + an olive / dry yellow-green share, lower peak brightness.
const G_DEEP = [0.22, 0.32, 0.18];
const G_LUSH = [0.36, 0.49, 0.25];
const G_OLIVE = [0.44, 0.46, 0.24];
const G_SUN = [0.55, 0.60, 0.31];
const G_DRY = [0.68, 0.60, 0.35];
const G_STRAW = [0.76, 0.67, 0.42];
function grassColor(n) {
  if (n < 0.22) return mix3(G_DEEP, G_OLIVE, clamp(n / 0.22, 0, 1));
  if (n < 0.46) return mix3(G_OLIVE, G_LUSH, (n - 0.22) / 0.24);
  if (n < 0.72) return mix3(G_LUSH, G_SUN, (n - 0.46) / 0.26);
  if (n < 0.9) return mix3(G_SUN, G_DRY, (n - 0.72) / 0.18);
  return mix3(G_DRY, G_STRAW, clamp((n - 0.9) / 0.1, 0, 1));
}

// Rice palette multipliers: calmer, less saturated greens (deep -> sunlit light) + occasional yellow-green.
const R_DEEP = [0.20, 0.36, 0.16];
const R_LIGHT = [0.52, 0.66, 0.30];
const R_YEL = [0.58, 0.62, 0.28];
function riceColor(x, z, rng) {
  const patch = vnoise(x * 0.085, z * 0.085, 73) * 0.7 + vnoise(x * 0.31, z * 0.31, 91) * 0.3;
  const t = clamp(0.16 + patch * 0.80 + rng.range(-0.3, 0.3), 0, 1);
  let c = t < 0.62 ? mix3(R_DEEP, R_LIGHT, t / 0.62) : mix3(R_LIGHT, R_YEL, (t - 0.62) / 0.38);
  if (rng.next() < 0.09) c = mix3(c, R_YEL, rng.range(0.4, 0.85));
  const v = rng.range(0.82, 1.14);
  return [c[0] * v * rng.range(0.92, 1.08), c[1] * v * rng.range(0.93, 1.07), c[2] * v * rng.range(0.84, 1.08)];
}

// ---------------------------------------------------------------------------
// createVegetation
// ---------------------------------------------------------------------------
export function createVegetation(scene) {
  const group = new THREE.Group();
  group.name = 'vegetation';
  scene.add(group);

  const rng = new RNG(20260728);
  const stats = { trees: 0, leafCards: 0, bushes: 0, hydrangeaBlobs: 0, grass: 0, rice: 0 };

  // ---- building envelopes (z, lateral space) -> world AABBs -----------------
  // Footprints from the layout brief; House C estimated (not given).
  const envelope = (z, lat, latHalf, zHalf, pad) => {
    const cx = roadX(z) + lat;
    return { cx, cz: z, latHalf, zHalf, pad };
  };
  const trunkBlocks = [
    envelope(19.5, -10.6, 4.25, 5.25, 1.2),   // House A  (lat -14.85..-6.35, z 14.25..24.75)
    envelope(-10.5, -11.4, 4.25, 6.0, 1.2),   // House B  (lat -15.65..-7.15, z -16.5..-4.5)
    envelope(-2.2, 9.2, 3.25, 3.75, 1.2),     // Shop     (lat 5.95..12.45, z -5.95..1.55)
    envelope(-38.0, -12.5, 4.6, 5.2, 1.2),    // House C  (estimated)
    envelope(-24.5, -17.45, 1.6, 1.3, 0.7),   // field shed near the shrine gap (world x -18.2, z -24.5)
  ];
  // Low filler buildings beyond the paddies (world-space x/z): belt trunks stay outside their footprints.
  const trunkRects = [
    { x0: 51.4, x1: 62.6, z0: -33.4, z1: -24.6 },   // filler house 1 (x 57, z -29)
    { x0: 52.8, x1: 59.6, z0: -39.8, z1: -34.6 },   // storehouse (x 56.2, z -37.2)
    { x0: 58.0, x1: 68.0, z0: -59.1, z1: -50.9 },   // filler house 2 (x 63, z -55)
    { x0: 52.5, x1: 60.5, z0: -69.6, z1: -62.4 },   // filler house 3 (x 56.5, z -66)
  ];
  function trunkClear(x, z) {
    for (const b of trunkBlocks) {
      if (Math.abs(x - b.cx) < b.latHalf + b.pad && Math.abs(z - b.cz) < b.zHalf + b.pad) return false;
    }
    for (const r of trunkRects) {
      if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return false;
    }
    return true;
  }
  // Foliage card keep-out volumes below roof height (cards may still overhang roofs).
  const foliageBlocks = [
    { z: 19.5, lat: -10.6, latHalf: 4.25, zHalf: 5.25, topY: 6.2 },
    { z: -10.5, lat: -11.4, latHalf: 4.25, zHalf: 6.0, topY: 5.3 },
    { z: -2.2, lat: 9.2, latHalf: 3.25, zHalf: 3.75, topY: 3.2 },
    { z: -38.0, lat: -12.5, latHalf: 4.6, zHalf: 5.2, topY: 5.0 },
  ].map((b) => {
    const cx = roadX(b.z) + b.lat, p = 0.28;
    return { minX: cx - b.latHalf - p, maxX: cx + b.latHalf + p, minZ: b.z - b.zHalf - p, maxZ: b.z + b.zHalf + p, topY: b.topY };
  });
  // Low filler buildings beyond the paddies (world-space) keep leaf cards out of walls below roof height.
  foliageBlocks.push(
    { minX: 51.6, maxX: 62.4, minZ: -32.9, maxZ: -25.1, topY: 5.2 },   // filler house 1
    { minX: 52.9, maxX: 59.5, minZ: -39.6, maxZ: -34.8, topY: 3.8 },   // storehouse
    { minX: 58.3, maxX: 67.7, minZ: -58.8, maxZ: -51.2, topY: 7.4 },   // filler house 2
    { minX: 52.9, maxX: 60.1, minZ: -68.9, maxZ: -63.1, topY: 4.6 },   // filler house 3
    { minX: -19.9, maxX: -16.5, minZ: -25.9, maxZ: -23.1, topY: 2.7 },  // field shed near the shrine gap
  );
  function foliageBlocked(x, y, z) {
    for (const b of foliageBlocks) {
      if (y < b.topY && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return true;
    }
    return false;
  }

  // ---- leaf card buckets: near layer casts shadows; far layer (belts > 34 m from the road) is cheap and shadowless.
  const FAR_LAT = 34;
  const layerFor = (lat) => (Math.abs(lat) > FAR_LAT ? 'far' : 'near');
  const leafCards = { near: [[], [], [], []], far: [[], [], [], []] };

  // ---- merged trunk geometry accumulators (one buffer set per layer) --------
  const mkBuf = () => ({ pos: [], nor: [], uv: [], col: [], wind: [], idx: [] });
  const trunks = { near: mkBuf(), far: mkBuf() };

  // Tapered tube along a polyline, appended to the given trunk buffers.
  function addTube(T, pts, radii, radial, tint, opt) {
    const base = T.pos.length / 3;
    const n = pts.length;
    const S = new THREE.Vector3(), U = new THREE.Vector3(), Tv = new THREE.Vector3(), ref = new THREE.Vector3();
    let arc = 0;
    const vOff = opt.vOff || 0;
    for (let i = 0; i < n; i++) {
      if (i === 0) Tv.subVectors(pts[1], pts[0]);
      else if (i === n - 1) Tv.subVectors(pts[n - 1], pts[n - 2]);
      else Tv.subVectors(pts[i + 1], pts[i - 1]);
      Tv.normalize();
      if (Math.abs(Tv.y) > 0.9) ref.set(1, 0, 0); else ref.set(0, 1, 0);
      S.crossVectors(Tv, ref).normalize();
      U.crossVectors(S, Tv).normalize();
      if (i > 0) arc += pts[i].distanceTo(pts[i - 1]);
      const p = pts[i], r = radii[i];
      const uRep = Math.max(1, Math.round((TAU * r) / 0.5));
      const moss = opt.moss * (1 - smoothstep(0.15, 1.3, p.y));
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const nx = ca * S.x + sa * U.x, ny = ca * S.y + sa * U.y, nz = ca * S.z + sa * U.z;
        const vx = p.x + nx * r, vy = p.y + ny * r, vz = p.z + nz * r;
        T.pos.push(vx, vy, vz);
        T.nor.push(nx, ny, nz);
        T.uv.push((j / radial) * uRep, vOff + arc / 0.62);
        const n1 = vnoise(vx * 1.9 + j * 0.7, vy * 1.3 + vz * 1.1, 17);
        let cr = tint[0] * (0.82 + 0.34 * n1), cg = tint[1] * (0.82 + 0.34 * n1), cb = tint[2] * (0.80 + 0.34 * n1);
        cr = lerp(cr, cr * 0.68, moss); cg = lerp(cg, cg * 0.82, moss); cb = lerp(cb, cb * 0.6, moss);
        T.col.push(cr, cg, cb);
        T.wind.push(Math.pow(clamp((vy + 0.1) / opt.height, 0, 1), 2.3), opt.phase);
        if (i < n - 1) {
          const a0 = base + i * radial + j, b0 = base + i * radial + ((j + 1) % radial);
          const c0 = a0 + radial, d0 = b0 + radial;
          T.idx.push(a0, c0, b0, b0, c0, d0);
        }
      }
    }
  }

  function addCardMatrix(px, py, pz, nx, ny, nz, spin, sx, sy) {
    _v.set(nx, ny, nz);
    if (_v.lengthSq() < 1e-6) _v.set(0, 1, 0); else _v.normalize();
    _q.setFromUnitVectors(Z_AXIS, _v);
    _q2.setFromAxisAngle(Z_AXIS, spin);
    _q.multiply(_q2);
    _pos.set(px, py, pz); _scl.set(sx, sy, 1);
    return new THREE.Matrix4().compose(_pos, _q, _scl);
  }

  // ---- broadleaf tree builder ------------------------------------------------
  // cfg.far (default: |lat| > FAR_LAT) -> cheap trunk + shadowless leaf cards; cfg.far=false forces the shadow-casting near layer.
  // Silhouettes: cfg.tall (narrow, top-heavy, irregular tip), cfg.wide (low, spreading skirt), cfg.lean (metres of sideways trunk+crown lean).
  function addTree(cfg) {
    const bx = roadX(cfg.z) + cfg.lat, bz = cfg.z;
    if (!trunkClear(bx, bz)) { console.warn('[vegetation] tree skipped (too close to building)', cfg.z, cfg.lat); return; }
    const far = cfg.far ?? (Math.abs(cfg.lat) > FAR_LAT);
    const layer = far ? 'far' : 'near';
    const T = trunks[layer];
    const h = cfg.h, R = cfg.R, r0 = cfg.tr ?? 0.25;
    const phase = rng.range(0, 10);
    let shiftX = cfg.shift || 0, shiftZ = cfg.shiftZ || 0;
    if (cfg.lean) {
      const la = cfg.leanAng ?? rng.range(0, TAU);
      shiftX += Math.cos(la) * cfg.lean; shiftZ += Math.sin(la) * cfg.lean * 0.6;
    }
    const leanFac = cfg.lean ? 0.92 : 0.55;
    const dark = cfg.dark ?? 1;
    const tint = [rng.range(1.5, 1.9) * dark, rng.range(1.42, 1.7) * dark, rng.range(1.2, 1.46) * dark];
    const tintL = [tint[0] * 1.02, tint[1] * 1.0, tint[2] * 0.96];

    // --- trunk ---
    const baseY = -0.07;
    const topTrunkY = h * rng.range(0.78, 0.86);
    const nP = far ? 6 : 8;
    const pts = [], rad = [];
    const leanX = shiftX * leanFac + rng.range(-0.35, 0.35) + (cfg.leanX || 0);
    const leanZ = shiftZ * leanFac + rng.range(-0.4, 0.4);
    for (let i = 0; i < nP; i++) {
      const u = i / (nP - 1);
      const y = baseY + (topTrunkY - baseY) * Math.pow(u, 0.94);
      const b = Math.pow(u, 1.5);
      const wob = 0.07 * (0.4 + r0 * 2.2);
      const wx = Math.sin(u * 4.6 + phase) * wob, wz = Math.cos(u * 3.9 + phase * 1.6) * wob;
      pts.push(new THREE.Vector3(bx + leanX * b + wx * u, y, bz + leanZ * b + wz * u));
      const flare = 1 + 0.55 * Math.pow(Math.max(0, 1 - (y - baseY) / 0.6), 2);
      rad.push(r0 * (1 - 0.64 * u) * flare);
    }
    const sample = (u) => {
      const f = clamp(u, 0, 1) * (nP - 1), i = Math.min(nP - 2, Math.floor(f)), t = f - i;
      return { x: lerp(pts[i].x, pts[i + 1].x, t), y: lerp(pts[i].y, pts[i + 1].y, t), z: lerp(pts[i].z, pts[i + 1].z, t), r: lerp(rad[i], rad[i + 1], t) };
    };
    addTube(T, pts, rad, far ? 6 : 8, tint, { phase, height: h, moss: 0.85, vOff: rng.range(0, 3) });

    // --- surface roots (near layer only; skipped on the cheap far trunks) ---
    if (!far && r0 >= 0.17) {
      const nRoots = rng.int(3, 4), ra0 = rng.range(0, TAU);
      for (let i = 0; i < nRoots; i++) {
        const a = ra0 + (i / nRoots) * TAU + rng.range(-0.45, 0.45);
        const len = rng.range(0.55, 1.05) * (r0 / 0.25);
        const rp = [], rr = [];
        for (let k = 0; k < 4; k++) {
          const s = k / 3, d0 = r0 * 0.5 + len * s;
          rp.push(new THREE.Vector3(bx + Math.cos(a) * d0, 0.14 - 0.26 * Math.pow(s, 1.25) + 0.035 * Math.sin(s * Math.PI), bz + Math.sin(a) * d0));
          rr.push(r0 * 0.42 * (1 - 0.86 * s) + 0.024);
        }
        addTube(T, rp, rr, 5, [tint[0] * 0.8, tint[1] * 0.8, tint[2] * 0.78], { phase, height: h, moss: 1, vOff: rng.range(0, 3) });
      }
    }

    // --- limbs + twigs ---
    const nL = far ? (h > 8 ? rng.int(4, 5) : rng.int(3, 4)) : (h > 8 ? rng.int(5, 6) : rng.int(4, 5));
    const a0 = rng.range(0, TAU);
    const minX = cfg.minX ?? -1;
    for (let i = 0; i < nL; i++) {
      const ang = a0 + (i / nL) * TAU + rng.range(-0.35, 0.35);
      let dx = Math.cos(ang), dz = Math.sin(ang);
      if (dx < minX) { dx = minX; const sg = dz < 0 ? -1 : 1; dz = sg * Math.sqrt(Math.max(0.06, 1 - dx * dx)); const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
      const len = R * rng.range(0.72, 1.05) * (cfg.tall ? 0.86 : cfg.wide ? 1.04 : 1);
      const forkU = rng.range(0.5, 0.98);
      const sp = sample(forkU);
      const rise = len * rng.range(0.5, 0.86) + (1 - forkU) * h * 0.32 + (cfg.crownLift || 0) + (cfg.tall ? h * 0.06 : 0);
      const curve = rng.range(-0.25, 0.25);
      const lpts = [], lrad = [];
      for (let k = 0; k < 5; k++) {
        const s = k / 4, bend = curve * len * Math.sin(s * Math.PI) * 0.35;
        lpts.push(new THREE.Vector3(sp.x + dx * len * s - dz * bend, sp.y + rise * Math.pow(s, 0.92) + len * 0.05 * Math.sin(s * Math.PI), sp.z + dz * len * s + dx * bend));
        lrad.push(sp.r * 0.62 * (1 - 0.9 * s) + 0.022);
      }
      addTube(T, lpts, lrad, far ? 5 : 6, tintL, { phase, height: h, moss: 0.22, vOff: rng.range(0, 4) });
      for (const ts of (far ? [0.62] : [0.5, 0.76])) {
        const f = ts * 4, ti = Math.min(3, Math.floor(f)), tt = f - ti;
        const tx = lerp(lpts[ti].x, lpts[ti + 1].x, tt), ty = lerp(lpts[ti].y, lpts[ti + 1].y, tt), tz = lerp(lpts[ti].z, lpts[ti + 1].z, tt);
        const ta = Math.atan2(dz, dx) + (rng.chance(0.5) ? 1 : -1) * rng.range(0.5, 1.15);
        const tdx = Math.cos(ta), tdz = Math.sin(ta);
        let tdx2 = tdx;
        if (tdx2 < minX) tdx2 = Math.min(0.2, minX + 0.3);
        const tl = len * rng.range(0.14, 0.23), trise = tl * rng.range(0.42, 0.72);
        const tr0 = lrad[ti] * 0.55 + 0.01;
        const tp = [], trd = [];
        for (let k = 0; k < 4; k++) {
          const s = k / 3;
          tp.push(new THREE.Vector3(tx + tdx2 * tl * s, ty + trise * Math.pow(s, 0.9) + tl * 0.26 * s * (minX > -0.5 ? 0.6 : 0), tz + tdz * tl * s));
          trd.push(tr0 * (1 - 0.85 * s) + 0.012);
        }
        addTube(T, tp, trd, 4, tintL, { phase, height: h, moss: 0.08, vOff: rng.range(0, 4) });
      }
    }

    // --- crown blobs + leaf cards ---
    const ccx = bx + shiftX + rng.range(-0.25, 0.25);
    const ccz = bz + shiftZ + rng.range(-0.3, 0.3);
    const tall = !!cfg.tall, wide = !!cfg.wide;
    const crownBottom = h * (tall ? rng.range(0.5, 0.57) : (cfg.low || wide) ? rng.range(0.3, 0.37) : rng.range(0.43, 0.5));
    const topY = h * (wide ? 0.92 : 1.0) - 0.2 + rng.range(-0.15, 0.25) + (cfg.crownLift || 0);
    const ry = Math.max(0.8, (topY - crownBottom) * 0.5), cy = (topY + crownBottom) * 0.5;
    const rx = R * (tall ? rng.range(0.6, 0.7) : wide ? rng.range(0.94, 1.08) : rng.range(0.76, 0.86));
    const rz = rx * (wide ? rng.range(1.0, 1.16) : rng.range(0.88, 1.04));
    const irr = cfg.irr ?? (tall || wide ? 0.36 : 0);   // silhouette irregularity (0 = classic round crown)
    const blobs = [];
    blobs.push({ x: ccx, y: cy, z: ccz, rx: rx * 0.74, ry: ry * (wide ? 0.66 : 0.76), rz: rz * 0.74, w: 0.7 });
    const nSub = tall ? rng.int(4, 6) : wide ? rng.int(6, 7) : rng.int(5, 7);
    for (let i = 0; i < nSub; i++) {
      randDir(rng, _d);
      if (tall) { _d.y = _d.y * 0.45 + 0.46; _d.x *= 0.76; _d.z *= 0.76; }
      else if (wide) { _d.y = _d.y * 0.3 + 0.06; _d.x *= 1.12; _d.z *= 1.12; }
      else { _d.y = _d.y * 0.62 + 0.24; }
      _d.normalize();
      const off = rng.range(0.36, 0.62) * (1 + irr * rng.range(-0.35, 0.45));
      const br = rng.range(0.44, 0.6) * (1 + irr * rng.range(-0.28, 0.34));
      blobs.push({
        x: ccx + _d.x * rx * off, y: cy + _d.y * ry * off, z: ccz + _d.z * rz * off,
        rx: rx * br * rng.range(0.9, 1.12), ry: ry * br * rng.range(0.9, 1.1) * (tall ? 1.24 : wide ? 0.8 : 1), rz: rz * br * rng.range(0.9, 1.12), w: 0.85,
      });
    }
    if (tall) {
      // off-centre crown tip + a low shoulder clump: breaks the symmetric cone of an emergent tree
      const ta = rng.range(0, TAU);
      blobs.push({ x: ccx + Math.cos(ta) * rx * 0.22, y: cy + ry * rng.range(0.62, 0.84), z: ccz + Math.sin(ta) * rz * 0.22, rx: rx * rng.range(0.3, 0.42), ry: ry * rng.range(0.34, 0.46), rz: rz * rng.range(0.3, 0.42), w: 0.9 });
      blobs.push({ x: ccx + Math.cos(ta + 2.3) * rx * 0.66, y: cy + ry * rng.range(-0.08, 0.18), z: ccz + Math.sin(ta + 2.3) * rz * 0.66, rx: rx * rng.range(0.36, 0.48), ry: ry * rng.range(0.3, 0.4), rz: rz * rng.range(0.36, 0.48), w: 0.8 });
    } else if (wide) {
      // two low spreading skirt clumps on opposite flanks
      const ta = rng.range(0, TAU);
      for (const da of [0, 2.5]) {
        blobs.push({ x: ccx + Math.cos(ta + da) * rx * 0.78, y: cy - ry * rng.range(0.3, 0.52), z: ccz + Math.sin(ta + da) * rz * 0.78, rx: rx * rng.range(0.4, 0.52), ry: ry * rng.range(0.34, 0.46), rz: rz * rng.range(0.4, 0.52), w: 0.85 });
      }
    }
    if (cfg.overhang) {
      blobs.push({ x: ccx + cfg.overhang, y: cy - ry * 0.1 + rng.range(-0.3, 0.3), z: ccz + rng.range(-0.5, 0.5), rx: R * 0.33, ry: ry * 0.46, rz: R * 0.36, w: 1.0 });
    }
    let wSum = 0; for (const b of blobs) { b.cw = wSum += b.w; }
    const density = cfg.density ?? 1;
    const cardSize = cfg.cardSize ?? 1.45;
    const target = cfg.cards ?? clamp(Math.round((far ? 13.4 : 15.5) * Math.pow(rx * ry + ry * rz + rx * rz, 0.82) * density), far ? 36 : 60, 320);
    const dom = rng.int(0, 3);
    const warm = cfg.warm ?? rng.range(-0.6, 0.9);
    const tr = 1 + 0.07 * warm, tg = 1, tb = 1 - 0.09 * warm;
    let added = 0;
    for (let i = 0, tries = 0; i < target && tries < target * 2.2; tries++) {
      // pick blob
      let rr = rng.next() * wSum, bi = 0;
      while (bi < blobs.length - 1 && blobs[bi].cw < rr) bi++;
      const blob = blobs[bi];
      randDir(rng, _d);
      const shell = rng.next() < 0.7;
      const rf = shell ? rng.range(0.8, 1.05) : rng.range(0.12, 0.78);
      const px = blob.x + _d.x * blob.rx * rf, py = blob.y + _d.y * blob.ry * rf, pz = blob.z + _d.z * blob.rz * rf;
      if (py < 1.2) continue;
      if (foliageBlocked(px, py, pz)) continue;
      // orientation: outward from the blob with strong random tilt + a little upward bias
      randDir(rng, _d2);
      _n.set(_d.x * 0.65 + _d2.x * 0.8 + (px - ccx) / (rx * 4), _d.y * 0.55 + _d2.y * 0.7 + 0.16, _d.z * 0.65 + _d2.z * 0.8 + (pz - ccz) / (rz * 4));
      const cs = cardSize * rng.range(0.82, 1.2) * (0.92 + 0.16 * rf) * (cfg.cardMul || 1);
      const m = addCardMatrix(px, py, pz, _n.x, _n.y, _n.z, rng.range(0, TAU), cs * rng.range(0.86, 1.14), cs * rng.range(0.86, 1.14));
      const hf = clamp((py - crownBottom) / (topY - crownBottom), 0, 1);
      const sf = clamp(0.15 + hf * 0.5 + (shell ? 0.16 : -0.14) + rng.range(-0.2, 0.26) + (_d.y > 0.3 ? _d.y * 0.12 : 0), 0, 1);
      const col = foliageColor(sf, tr, tg, tb, rng);
      const si = rng.next() < 0.55 ? dom : rng.int(0, 3);
      leafCards[layer][si].push({ m, r: col[0], g: col[1], b: col[2], w: clamp((0.35 + 0.62 * hf) * (0.72 + 0.36 * rf), 0.25, 1.15), ph: rng.next() });
      added++; i++;
    }
    stats.trees++;
    stats.leafCards += added;
  }

  // ---- bush / hedge builder (small leaf cards in the same 4 buckets) ---------
  function addBush(px, pz, w, h, opt = {}) {
    const baseY = opt.y ?? -0.05;
    const cy = baseY + h * 0.44;
    const rx = w * 0.5, ry = h * 0.52, rz = w * 0.5 * rng.range(0.85, 1.15);
    const n = Math.max(7, Math.round((opt.count ?? 10) + w * h * 6.5));
    const cs = clamp(0.44 + h * 0.19, 0.4, 0.7) * (opt.cardMul ?? 1);
    const dom = rng.int(0, 3);
    const warm = opt.warm ?? rng.range(-0.35, 0.95);
    const tr = 1 + 0.07 * warm, tg = 1 - 0.01 * warm, tb = 1 - 0.09 * warm;
    const layer = opt.far ? 'far' : 'near';
    let added = 0;
    for (let i = 0, tries = 0; i < n && tries < n * 1.8; tries++) {
      randDir(rng, _d);
      const shell = rng.next() < 0.78;
      const rf = shell ? rng.range(0.72, 1.04) : rng.range(0.1, 0.62);
      const x = px + _d.x * rx * rf;
      const y = Math.max(baseY + 0.16, cy + _d.y * ry * rf);
      const z = pz + _d.z * rz * rf;
      if (foliageBlocked(x, y, z)) continue;
      randDir(rng, _d2);
      _n.set(_d.x * 0.7 + _d2.x * 0.75, _d.y * 0.5 + _d2.y * 0.6 + 0.3, _d.z * 0.7 + _d2.z * 0.75);
      const s = cs * rng.range(0.8, 1.25);
      const m = addCardMatrix(x, y, z, _n.x, _n.y, _n.z, rng.range(0, TAU), s * rng.range(0.88, 1.12), s * rng.range(0.88, 1.12));
      const hf = clamp((y - baseY) / h, 0, 1);
      const sf = clamp(0.16 + hf * 0.5 + (shell ? 0.14 : -0.12) + rng.range(-0.19, 0.26), 0, 1);
      const col = foliageColor(sf, tr, tg, tb, rng);
      const si = rng.next() < 0.55 ? dom : rng.int(0, 3);
      leafCards[layer][si].push({ m, r: col[0], g: col[1], b: col[2], w: clamp(0.38 + 0.45 * hf + rng.range(0, 0.18), 0.3, 1.0), ph: rng.next() });
      added++; i++;
    }
    stats.bushes++;
    stats.leafCards += added;
  }

  // ---- hydrangea-like flower blobs --------------------------------------------
  const hydrangea = [];
  function addHydrangeaPatch(z, lat, n, hexCols) {
    const cx = roadX(z) + lat, cz = z;
    // low foliage cushion underneath
    addBush(cx - 0.42, cz + 0.15, 1.05, 0.72, { count: 9 });
    addBush(cx + 0.48, cz - 0.2, 1.1, 0.78, { count: 9 });
    // Each flower head is a small lumpy cluster of 3 muted spheres nestled in the foliage.
    const n0 = Math.ceil(n / 2), n1 = n - n0;
    for (let i = 0; i < n; i++) {
      const sub = i < n0 ? 0 : 1, k = i < n0 ? i : i - n0, cnt = i < n0 ? n0 : n1;
      const a = (k / cnt) * TAU + rng.range(-0.5, 0.5), rad = rng.range(0.05, 0.3);
      const hx = cx + (sub ? 0.48 : -0.42) + Math.cos(a) * rad, hz = cz + (sub ? -0.2 : 0.15) + Math.sin(a) * rad * 1.1;
      const hy = -0.03 + rng.range(0.56, 0.9);
      const hex = rng.pick(hexCols), dark = rng.range(0.8, 1.04);
      for (let p = 0; p < 3; p++) {
        const oa = rng.range(0, TAU), orr = rng.range(0.03, 0.075), s = rng.range(0.055, 0.09);
        hydrangea.push({ x: hx + Math.cos(oa) * orr, y: hy + rng.range(-0.035, 0.045), z: hz + Math.sin(oa) * orr, s, sy: s * rng.range(0.8, 0.95), hex, dark: dark * rng.range(0.92, 1.06) });
        stats.hydrangeaBlobs++;
      }
    }
  }
  function addHydrangeaList(list) { for (const h of list) addHydrangeaPatch(h[0], h[1], h[2], h[3]); }

  // ---- TREES ----------------------------------------------------------------
  // Hero broadleaf trees behind the left block wall (wide crowns overhang wall + road).
  const heroTrees = [
    { z: 6.0,  lat: -6.4,  h: 9.6,  R: 4.2, tr: 0.27, shift: 0.8, overhang: 1.6, warm: 0.3 },
    { z: 11.2, lat: -7.3,  h: 10.6, R: 4.6, tr: 0.31, shift: 0.75, overhang: 1.9, warm: -0.2 },
    { z: 16.6, lat: -4.95, h: 8.8,  R: 3.4, tr: 0.24, shift: 1.05, overhang: 1.5, warm: 0.5, minX: -0.15 },
    { z: 23.0, lat: -4.95, h: 9.2,  R: 3.5, tr: 0.25, shift: 1.1,  overhang: 1.5, warm: 0.0, minX: -0.15 },
    { z: 29.2, lat: -6.2,  h: 10.2, R: 4.5, tr: 0.29, shift: 0.85, overhang: 1.9, warm: 0.65 },
  ];
  // Field B: no trees inside the flooded paddy. Three field-edge trees on the far side of the paddy (lat 47..51).
  const fieldEdgeTrees = [
    { z: 22.0, lat: 48.6, h: 8.6, R: 4.0, tr: 0.26, warm: 0.35, lean: 1.1, leanAng: 0.2 },
    { z: 29.0, lat: 50.2, h: 9.4, R: 4.3, tr: 0.29, warm: -0.2, tall: true },
    { z: 36.0, lat: 47.4, h: 7.8, R: 3.7, tr: 0.23, warm: 0.5,  wide: true },
  ];
  // Garden trees near House B / House C and deeper garden (5-8 m).
  const gardenTrees = [
    { z: -19.5, lat: -6.4,  h: 6.6, R: 2.9, tr: 0.18, shift: 0.4, warm: 0.3 },
    { z: -21.2, lat: -12.6, h: 7.6, R: 3.3, tr: 0.21, warm: -0.3 },
    { z: -24.5, lat: -20.8, h: 7.0, R: 3.0, tr: 0.19 },   // nudged outward: clears the field shed footprint
    { z: -23.8, lat: -8.4,  h: 5.9, R: 2.6, tr: 0.16, shift: 0.25, warm: 0.6 },
    { z: -30.2, lat: -6.2,  h: 6.1, R: 2.7, tr: 0.17, shift: 0.35, warm: 0.1 },
    { z: -46.2, lat: -6.6,  h: 7.1, R: 3.0, tr: 0.19, shift: 0.3, warm: -0.2 },
    { z: -48.2, lat: -13.6, h: 7.8, R: 3.3, tr: 0.21 },
    { z: -50.5, lat: -20.6, h: 7.2, R: 3.1, tr: 0.2 },
    { z: -45.6, lat: -21.6, h: 7.0, R: 3.0, tr: 0.19 },
    { z: -1.4,  lat: -19.6, h: 7.6, R: 3.3, tr: 0.21 },
    { z: -20.0, lat: -24.2, h: 7.2, R: 3.1, tr: 0.2 },
    { z: -36.2, lat: -23.6, h: 8.0, R: 3.5, tr: 0.22 },
  ];
  // Backdrop trees behind the houses / framing the start.
  const backTrees = [
    { z: 16.2, lat: -21.0, h: 9.0, R: 4.0, tr: 0.28 },
    { z: 27.0, lat: -18.6, h: 8.6, R: 3.8, tr: 0.26 },
    { z: 35.6, lat: -10.4, h: 8.6, R: 3.6, tr: 0.25, shift: 0.4 },
    { z: 2.6,  lat: -17.6, h: 8.0, R: 3.4, tr: 0.23 },
    { z: 40.6, lat: -8.0,  h: 8.2, R: 3.5, tr: 0.24, shift: 0.4 },
    { z: 41.2, lat: 8.2,   h: 8.6, R: 3.6, tr: 0.25 },
    { z: 38.3, lat: 4.95,  h: 7.8, R: 3.2, tr: 0.22 },
  ];
  // Tall trees lateral +/-8..20 for z -50..-75 (right side pulled to the strip beside the paddy bund).
  const tallTrees = [
    { z: -47.0, lat: -9.0,  h: 8.5, R: 3.8, tr: 0.24, cardSize: 1.6, density: 0.9 },
    { z: -53.0, lat: -15.5, h: 10.0, R: 4.4, tr: 0.29, cardSize: 1.65, density: 0.9 },
    { z: -49.0, lat: -21.5, h: 9.0, R: 4.0, tr: 0.26, cardSize: 1.6, density: 0.9 },
    { z: -59.0, lat: -8.2,  h: 9.0, R: 3.8, tr: 0.25, cardSize: 1.6, density: 0.9, shift: 0.3 },
    { z: -60.0, lat: -20.0, h: 10.5, R: 4.5, tr: 0.3, cardSize: 1.65, density: 0.9 },
    { z: -56.0, lat: -27.0, h: 9.5, R: 4.2, tr: 0.28, cardSize: 1.6, density: 0.9 },
    { z: -50.0, lat: 7.0,   h: 9.0, R: 4.0, tr: 0.26, cardSize: 1.65, density: 0.9, shift: -0.3 },
    { z: -56.0, lat: 7.9,   h: 9.5, R: 4.1, tr: 0.27, cardSize: 1.65, density: 0.9, shift: -0.3 },
  ];
  // Far end / vista tree line closing the view where the road bends out of sight.
  const vistaTrees = [
    [-64.2, -7.6, 8.6, 3.7], [-69.0, -13.6, 10.0, 4.4], [-67.0, -21.0, 9.4, 4.2], [-74.0, -6.3, 9.0, 3.9],
    [-77.0, -12.2, 10.8, 4.6], [-79.5, -19.5, 10.0, 4.4], [-83.0, -8.6, 10.4, 4.5], [-85.0, -16.0, 11.2, 4.9],
    [-87.5, -5.9, 9.6, 4.0], [-89.5, -23.5, 10.8, 4.8], [-73.0, -27.5, 9.4, 4.2], [-82.0, -30.0, 10.0, 4.4],
    [-63.6, 6.3, 8.6, 3.7], [-68.0, 6.9, 9.4, 3.9], [-72.6, 6.4, 9.8, 4.2], [-76.0, 7.4, 9.5, 4.0],
    [-80.0, 5.7, 9.0, 3.9], [-84.0, 8.6, 10.0, 4.4], [-88.0, 14.0, 11.0, 4.8], [-86.0, 22.0, 10.4, 4.6],
    [-76.5, 16.0, 10.0, 4.2], [-74.8, 11.6, 10.0, 4.2], [-82.0, 27.0, 10.0, 4.4], [-78.5, 24.0, 10.4, 4.5],
    [-69.8, 5.6, 8.8, 3.6], [-80.6, 30.5, 9.8, 4.3],
    // extra back rows so the vista closes solidly
    [-71.6, -10.2, 9.2, 3.9], [-80.6, -24.0, 9.8, 4.3], [-86.6, -11.4, 10.5, 4.5], [-84.0, -28.4, 10.2, 4.5],
    [-75.4, 5.9, 8.8, 3.7], [-81.2, 6.9, 9.6, 4.1], [-86.4, 6.2, 9.8, 4.2], [-83.2, 18.6, 10.2, 4.4],
    [-79.2, 20.6, 9.8, 4.2], [-89.0, 26.5, 10.5, 4.7], [-90.2, 9.6, 10.2, 4.5], [-88.0, -21.0, 10.6, 4.7],
    [-90.5, -15.0, 10.4, 4.7], [-91.0, 16.0, 10.6, 4.6], [-93.0, 22.5, 11.0, 5.0], [-93.5, -8.5, 10.8, 4.8],
    [-92.0, -26.0, 10.8, 5.0], [-92.5, 29.0, 10.8, 5.0],
  ].map(([z, lat, h, R]) => ({ z, lat, h, R, tr: 0.24 + R * 0.012, cardSize: 1.75, density: 0.8, warm: -0.25, dark: 0.93, low: true }));
  // Windbreak along the far edge of paddy Field A (lateral 53..58, z -12..-72; lat > 34 -> shadowless far layer).
  // Four entries were nudged clear of the distant filler house 1 / storehouse / filler house 3 footprints (see trunkRects).
  const windbreak = [
    [-14.5, 54.0, 7.0, 3.4], [-20.5, 56.2, 8.2, 3.9], [-23.4, 55.0, 7.4, 3.5], [-35.0, 65.0, 8.6, 4.0],
    [-40.8, 53.6, 7.2, 3.5], [-44.5, 56.6, 8.4, 3.9], [-50.5, 53.8, 7.8, 3.6], [-56.5, 57.2, 8.8, 4.1],
    [-59.6, 54.0, 7.4, 3.5], [-70.6, 54.6, 8.0, 3.8],
  ].map(([z, lat, h, R]) => ({ z, lat, h, R, tr: 0.2 + R * 0.012, cardSize: 1.78, density: 0.8, warm: -0.1, dark: 0.95 }));

  // Gap between House A and House B (z 2..12, lat -12..-30): medium trees that layer green behind the hero trees.
  const gapTrees = [
    { z: 2.6,  lat: -12.6, h: 8.2,  R: 3.7, tr: 0.25, warm: 0.45, wide: true },
    { z: 3.6,  lat: -21.8, h: 9.4,  R: 4.1, tr: 0.27, warm: -0.2, tall: true },
    { z: 6.8,  lat: -15.2, h: 7.8,  R: 3.4, tr: 0.22, warm: 0.2,  lean: 0.9, leanAng: 0.25 },
    { z: 8.4,  lat: -25.2, h: 10.8, R: 4.5, tr: 0.3,  warm: -0.35, irr: 0.4 },
    { z: 9.6,  lat: -18.4, h: 9.0,  R: 3.8, tr: 0.25, warm: 0.1,  tall: true },
    { z: 11.8, lat: -27.6, h: 11.4, R: 4.6, tr: 0.31, warm: -0.1, tall: true, lean: 0.8, leanAng: 2.6 },
    { z: 5.2,  lat: -29.4, h: 9.6,  R: 4.2, tr: 0.27, warm: 0.15, lean: 1.3, leanAng: 2.6 },
    { z: 11.0, lat: -13.4, h: 7.4,  R: 3.3, tr: 0.21, warm: 0.55, wide: true },
  ];
  // Left background belt behind the houses (lat -19..-48, z -64..+36): layered green instead of bare plain.
  // Front/middle rows (lat > -34) are shadow-casting; the back row (lat < -34) is the cheap, shadowless far layer.
  const leftBelt = [
    // -- front row (lat -21..-29)
    { z: 33.4,  lat: -22.0, h: 8.8,  R: 4.0, warm: 0.3,  wide: true },
    { z: 21.8,  lat: -24.4, h: 9.8,  R: 4.3, warm: -0.2, tall: true },
    { z: -7.6,  lat: -24.6, h: 7.4,  R: 3.4, warm: 0.15, lean: 0.9, leanAng: 0.2 },
    { z: -22.4, lat: -21.6, h: 6.8,  R: 3.2, warm: 0.4,  irr: 0.35 },
    { z: -29.4, lat: -25.8, h: 8.8,  R: 3.9, warm: -0.25, tall: true },
    { z: -39.6, lat: -24.6, h: 9.6,  R: 4.1, warm: 0.1,  wide: true },
    { z: -47.4, lat: -28.6, h: 10.2, R: 4.4, warm: -0.3, lean: 1.2, leanAng: 2.9 },
    { z: -62.6, lat: -26.4, h: 10.4, R: 4.4, warm: -0.1, tall: true },
    // -- middle row (lat -28..-34)
    { z: 35.2,  lat: -29.6, h: 11.2, R: 4.6, warm: 0.05, tall: true, lean: 0.8, leanAng: 0.3 },
    { z: 31.6,  lat: -33.0, h: 7.8,  R: 3.6, warm: -0.2, wide: true },
    { z: 24.4,  lat: -30.8, h: 10.0, R: 4.2, warm: 0.2,  lean: 1.0, leanAng: 0.3 },
    { z: 15.4,  lat: -30.2, h: 10.8, R: 4.4, warm: -0.3, tall: true },
    { z: 7.0,   lat: -32.6, h: 10.2, R: 4.2, warm: 0.1,  irr: 0.4 },
    { z: -1.6,  lat: -27.8, h: 9.2,  R: 4.0, warm: 0.35, wide: true },
    { z: -12.2, lat: -31.0, h: 10.0, R: 4.2, warm: -0.15, lean: 1.2, leanAng: 2.7 },
    { z: -19.8, lat: -31.6, h: 10.6, R: 4.4, warm: 0.05, tall: true },
    { z: -26.8, lat: -30.4, h: 7.6,  R: 3.5, warm: 0.25, wide: true },
    { z: -33.2, lat: -33.6, h: 11.8, R: 4.7, warm: -0.3, tall: true },                 // emergent (~12 m)
    { z: -41.2, lat: -32.4, h: 9.4,  R: 4.0, warm: 0.15, lean: 0.9, leanAng: 2.8 },
    { z: -57.4, lat: -32.8, h: 10.0, R: 4.2, warm: -0.1, wide: true },
    { z: -49.2, lat: -35.4, h: 10.8, R: 4.5, warm: 0.0,  tall: true },                 // far layer (lat < -34)
    { z: -61.8, lat: -38.6, h: 11.4, R: 4.6, warm: -0.25, irr: 0.36 },                 // far layer, emergent
    // -- back row (lat -41..-46, far layer, no shadows)
    { z: 33.6,  lat: -43.0, h: 11.8, R: 4.8, warm: -0.2, tall: true },                 // emergent (~12 m)
    { z: 20.6,  lat: -41.0, h: 10.0, R: 4.3, warm: 0.15, wide: true },
    { z: 9.2,   lat: -44.2, h: 11.0, R: 4.6, warm: -0.1, lean: 1.4, leanAng: 0.2 },
    { z: -3.2,  lat: -41.2, h: 10.4, R: 4.4, warm: 0.1,  tall: true },
    { z: -15.4, lat: -44.8, h: 11.6, R: 4.7, warm: -0.25, wide: true },
    { z: -28.4, lat: -43.4, h: 10.2, R: 4.4, warm: 0.2,  irr: 0.4 },
    { z: -44.6, lat: -44.2, h: 11.2, R: 4.6, warm: -0.1, tall: true },
    { z: -54.2, lat: -42.4, h: 10.4, R: 4.4, warm: 0.05, lean: 1.2, leanAng: 2.8 },
    { z: -63.4, lat: -45.6, h: 11.6, R: 4.8, warm: -0.2, wide: true },
  ].map((t) => ({ tr: 0.23 + t.R * 0.013, cardSize: 1.78, density: 0.8, dark: 0.96, ...t }));
  // Right background belt beyond the paddies (lat 57..74, z -76..+40), far layer, plus trees around the distant filler houses.
  const rightBelt = [
    // -- front row (lat 55..66, behind the windbreak)
    { z: 38.2,  lat: 58.6, h: 8.6,  R: 4.0, warm: 0.3,  wide: true },
    { z: 31.2,  lat: 62.4, h: 9.2,  R: 4.2, warm: -0.15, lean: 1.1, leanAng: -0.4 },
    { z: 19.0,  lat: 62.8, h: 8.8,  R: 4.0, warm: 0.05, tall: true },
    { z: 12.8,  lat: 59.2, h: 8.2,  R: 3.8, warm: 0.25, wide: true },
    { z: 6.4,   lat: 63.6, h: 9.6,  R: 4.3, warm: -0.25, lean: 1.2, leanAng: -0.3 },
    { z: 0.4,   lat: 59.8, h: 8.0,  R: 3.7, warm: 0.35, irr: 0.34 },
    { z: -6.2,  lat: 61.8, h: 9.0,  R: 4.1, warm: -0.1, tall: true },
    { z: -9.4,  lat: 57.4, h: 7.4,  R: 3.5, warm: 0.3,  wide: true },
    { z: -17.6, lat: 60.0, h: 8.6,  R: 4.0, warm: 0.1,  wide: true },
    { z: -23.8, lat: 65.8, h: 9.4,  R: 4.2, warm: -0.2, tall: true },                  // filler house 1, east side
    { z: -41.6, lat: 60.6, h: 8.8,  R: 4.0, warm: 0.15, lean: 0.9, leanAng: -0.25 },  // behind the storehouse
    { z: -47.2, lat: 58.6, h: 8.2,  R: 3.8, warm: 0.3,  wide: true },
    { z: -73.6, lat: 59.6, h: 9.0,  R: 4.0, warm: -0.05, tall: true },                 // south of filler house 3
    // -- back row (lat 63..72)
    { z: 39.6,  lat: 68.2, h: 10.2, R: 4.5, warm: 0.0,  tall: true },
    { z: 27.6,  lat: 66.8, h: 8.8,  R: 4.0, warm: -0.1, lean: 1.1, leanAng: -0.2 },
    { z: 21.2,  lat: 71.8, h: 10.4, R: 4.5, warm: 0.1,  irr: 0.38 },
    { z: 14.6,  lat: 68.4, h: 9.0,  R: 4.1, warm: 0.3,  wide: true },
    { z: 8.0,   lat: 70.8, h: 10.0, R: 4.3, warm: -0.2, tall: true },
    { z: 1.6,   lat: 67.2, h: 9.2,  R: 4.1, warm: 0.15, lean: 1.0, leanAng: -0.35 },
    { z: -11.6, lat: 67.6, h: 9.4,  R: 4.2, warm: 0.2,  wide: true },
    { z: -19.0, lat: 71.2, h: 10.4, R: 4.5, warm: -0.15, irr: 0.36 },
    { z: -30.4, lat: 66.2, h: 9.0,  R: 4.1, warm: -0.2, tall: true },                  // beside filler house 1 (east)
    { z: -40.6, lat: 69.6, h: 10.0, R: 4.4, warm: 0.05, wide: true },
    { z: -47.8, lat: 63.8, h: 9.0,  R: 4.0, warm: 0.25, irr: 0.36 },                  // north of filler house 2
    { z: -54.4, lat: 71.0, h: 10.6, R: 4.5, warm: -0.2, lean: 1.3, leanAng: -0.3 },   // east of filler house 2
    { z: -62.6, lat: 64.6, h: 9.6,  R: 4.2, warm: 0.1,  wide: true },                 // between filler houses 2 and 3
    { z: -71.2, lat: 67.8, h: 10.0, R: 4.3, warm: -0.1, tall: true },                 // east of filler house 3
    // -- north of filler house 2 (the storehouse / filler house 3 corners are covered by windbreak rows below)
    { z: -49.5, lat: 61.2, h: 8.8,  R: 4.0, warm: 0.2,  wide: true },
  ].map((t) => ({ tr: 0.22 + t.R * 0.013, cardSize: 1.84, density: 0.8, dark: 0.95, ...t }));
  // Far south-east corner trees (far layer): bridge the view between the far-end wall and the right belt, south of paddy Field A.
  const farCornerTrees = [
    { z: -79.5, lat: 34.0, h: 8.8,  R: 4.0, warm: 0.2,  wide: true },
    { z: -81.0, lat: 46.5, h: 8.6,  R: 3.9, warm: 0.1,  lean: 1.0, leanAng: 0.3 },
    { z: -77.6, lat: 51.5, h: 8.2,  R: 3.7, warm: 0.3,  irr: 0.34 },
    { z: -85.0, lat: 41.0, h: 9.6,  R: 4.3, warm: -0.15, tall: true },
    { z: -90.0, lat: 36.0, h: 9.2,  R: 4.1, warm: 0.05, wide: true },
    { z: -92.5, lat: 45.0, h: 10.0, R: 4.4, warm: -0.2, tall: true },
  ].map((t) => ({ tr: 0.22 + t.R * 0.013, cardSize: 1.84, density: 0.8, dark: 0.95, ...t }));
  // Far end across the road: a wall of tall trees (z -81.6..-95.6, lat -12.4..+19.6; the right flank reaches past +15 to meet
  // the existing vista trees) closing the corridor. Several trunks stand directly on the asphalt beyond playable range
  // (road surface ends at z ~ -84). Shadow-casting near layer.
  const farEndWall = [
    [-81.6, -12.4, 9.0, 4.4, 'wide', 0.25],
    [-82.0, -0.4, 8.8, 4.6, 'wide', 0.1],       // trunk on the road
    [-82.6, 3.4, 9.2, 4.4, 'tall', 0.2],        // trunk on the road (right lane)
    [-84.4, -3.6, 10.2, 4.8, 'tall', -0.15],    // trunk on the road (left lane)
    [-85.2, 11.8, 9.8, 4.5, 'lean', 0.05],
    [-87.2, 1.2, 10.6, 5.0, 'wide', -0.1],      // trunk on the road
    [-88.4, 19.6, 9.9, 4.5, 'lean', 0.3],
    [-90.4, -1.6, 10.8, 5.1, 'wide', 0.0],      // trunk on the road
    [-91.4, 4.4, 10.4, 4.8, 'tall', 0.15],      // trunk on the road (right lane)
    [-92.6, -4.6, 10.6, 4.9, 'wide', -0.2],     // trunk on the road
    [-94.4, 1.2, 11.0, 5.2, 'tall', 0.1],       // trunk on the road
    [-95.6, 8.4, 10.4, 4.8, 'wide', -0.05],
  ].map(([z, lat, h, R, shape, warm]) => ({
    z, lat, h, R, warm, tr: 0.24 + R * 0.012, cardSize: 1.85, density: 0.85, dark: 0.95, low: true,
    tall: shape === 'tall', wide: shape === 'wide', lean: shape === 'lean' ? 1.2 : 0,
  }));
  // Mid-storey trees at the far end (z -79..-82, over the road) filling the gap between understory shrubs and the tall crowns.
  const farEndMid = [
    { z: -78.8, lat: -4.2, h: 4.8, R: 2.6, warm: 0.25, lean: 0.5, leanAng: 0.4 },
    { z: -79.6, lat: 2.4,  h: 5.4, R: 2.9, warm: 0.1,  wide: true },
    { z: -81.0, lat: -2.4, h: 5.0, R: 2.7, warm: -0.2, lean: 0.6, leanAng: 2.8 },
    { z: -82.2, lat: -5.2, h: 5.2, R: 2.8, warm: 0.15, wide: true },
    { z: -78.8, lat: -0.8, h: 5.0, R: 2.7, warm: 0.3,  irr: 0.35 },
  ].map((t) => ({ tr: 0.14, cardSize: 1.5, density: 0.9, low: true, wide: true, ...t }));

  // Build the trees.
  for (const t of heroTrees) addTree(t);
  for (const t of fieldEdgeTrees) addTree({ cardSize: 1.8, density: 0.95, ...t });
  for (const t of gapTrees) addTree({ cardSize: 1.5, density: 0.95, ...t });
  for (const t of gardenTrees) addTree({ cardSize: 1.32, ...t });
  for (const t of backTrees) addTree({ cardSize: 1.45, ...t });
  for (const t of tallTrees) addTree(t);
  for (const t of leftBelt) addTree(t);
  for (const t of rightBelt) addTree(t);
  for (const t of farCornerTrees) addTree(t);
  for (const t of farEndWall) addTree(t);
  for (const t of farEndMid) addTree(t);
  for (const t of vistaTrees) addTree(t);
  for (const t of windbreak) addTree(t);

  // ---- BUSHES / HEDGES --------------------------------------------------------
  // Foot of the left block wall, garden side (z 2..34, lateral -3.6..-4.6): keeps cards mostly behind wall face (-3.03).
  for (let z = 2.3; z < 34.3; z += rng.range(1.05, 1.5)) {
    const lat = rng.range(-4.5, -4.0);
    addBush(roadX(z) + lat, z, rng.range(1.2, 1.95), rng.range(0.8, 1.28));
  }
  // A few fuller hedge clumps along the same wall.
  for (const [z, lat, w, h] of [[4.4, -4.3, 2.2, 1.32], [9.4, -4.25, 2.1, 1.28], [14.6, -4.3, 2.25, 1.38], [19.6, -4.25, 2.1, 1.25], [25.2, -4.3, 2.3, 1.4], [31.6, -4.25, 2.15, 1.3]]) {
    addBush(roadX(z) + lat, z, w, h);
  }
  // Right side just behind the low right wall (z 16.5..35, lat 3.7..4.7): modest shrubs (0.7..1.2 m) keeping green behind the wall
  // now that Field B has no trees. A sparser second row sits further back.
  for (let z = 16.5; z < 35.0; z += rng.range(0.82, 1.28)) {
    const lat = rng.range(3.72, 4.48);
    addBush(roadX(z) + lat, z, rng.range(0.95, 1.5), rng.range(0.7, 1.16));
    if (rng.chance(0.34)) {
      const z2 = z + rng.range(-0.4, 0.4);
      addBush(roadX(z2) + rng.range(4.3, 4.68), z2, rng.range(0.9, 1.35), rng.range(0.72, 1.1));
    }
  }
  // Explicit clusters: [z, lat, width, height].
  const bushList = [
    // House B surroundings
    [-2.5, -7.6, 1.8, 1.05], [-3.3, -13.6, 2.0, 1.15], [-17.9, -8.1, 1.7, 1.0], [-18.3, -13.8, 2.1, 1.2],
    [-21.4, -6.1, 1.55, 0.95], [-22.6, -10.8, 1.8, 1.05], [-22.0, -17.6, 1.9, 1.1], [-19.6, -19.8, 1.8, 1.05],
    // House C surroundings
    [-31.1, -8.9, 1.7, 1.0], [-31.9, -14.6, 2.0, 1.15], [-44.3, -9.3, 1.8, 1.05], [-44.9, -15.4, 2.0, 1.15],
    [-45.8, -20.3, 1.7, 1.0], [-30.9, -19.6, 1.8, 1.05], [-44.6, -24.4, 1.8, 1.05], [-36.5, -22.6, 1.8, 1.0],
    // gap between wall end and House B
    [-2.6, -4.4, 1.45, 0.92], [-1.0, -5.2, 1.55, 1.0], [0.2, -4.3, 1.35, 0.88],
    // left roadside beyond wall, up to the shrine path gap
    [-19.4, -5.6, 1.45, 0.92], [-21.6, -5.2, 1.55, 0.95], [-23.6, -5.8, 1.4, 0.9], [-30.6, -5.6, 1.45, 0.9],
    // around shop corners and east side
    [2.15, 6.55, 1.2, 0.85], [2.2, 11.85, 1.3, 0.9], [-6.55, 6.75, 1.2, 0.82], [-6.6, 11.6, 1.35, 0.92],
    [-3.3, 12.85, 1.05, 0.8], [0.5, 12.9, 1.0, 0.78], [14.95, 5.5, 1.2, 0.85],
    // base of the vista tree line
    [-65.2, -5.3, 1.8, 1.1], [-66.8, -9.6, 2.1, 1.2], [-70.2, -6.1, 1.9, 1.1], [-72.0, -12.2, 2.2, 1.25],
    [-75.2, -7.0, 1.8, 1.1], [-77.4, -10.6, 2.0, 1.15], [-73.6, 6.1, 1.6, 0.95], [-78.0, 6.5, 1.8, 1.05],
    [-80.4, 9.6, 2.0, 1.15], [-79.2, 14.2, 1.9, 1.1], [-84.2, 7.0, 1.9, 1.1], [-86.0, 18.5, 2.0, 1.2],
    [40.8, -8.4, 1.8, 1.05], [37.6, -5.8, 1.5, 0.95],
  ];
  for (const [z, lat, w, h] of bushList) addBush(roadX(z) + lat, z, w, h);

  // Shrub masses in the gap between House A and House B (z 2.5..11.5, lat -11..-28).
  const gapBushes = [
    [3.0, -11.6, 2.6, 1.5], [4.4, -16.6, 2.8, 1.7], [6.2, -20.6, 3.0, 1.9], [8.0, -13.4, 2.5, 1.4],
    [9.8, -22.4, 3.0, 1.8], [10.6, -16.4, 2.7, 1.6], [11.4, -26.0, 3.1, 2.0], [7.2, -27.6, 2.9, 1.8],
  ];
  for (const [z, lat, w, h] of gapBushes) addBush(roadX(z) + lat, z, w, h, { count: 12 });
  // Left belt understory behind the houses (lat -19..-46); clumps beyond 34 m go to the shadowless far layer.
  const leftBeltBushes = [
    [32.8, -19.6, 2.8, 1.7], [29.6, -24.8, 3.0, 1.9], [25.6, -21.6, 2.6, 1.6], [18.0, -25.6, 2.9, 1.8],
    [13.2, -20.2, 2.5, 1.5], [0.6, -21.8, 2.9, 1.8], [-5.0, -19.6, 2.7, 1.6], [-10.6, -26.4, 3.0, 1.9],
    [-16.4, -20.0, 2.8, 1.7], [-24.6, -27.4, 3.1, 2.0], [-31.4, -22.8, 2.8, 1.7], [-35.6, -29.2, 3.0, 1.9],
    [-43.4, -27.8, 3.0, 1.9], [-50.4, -24.6, 2.8, 1.7], [-55.0, -30.6, 3.1, 2.0], [-60.2, -24.0, 2.9, 1.8],
    [24.0, -37.0, 3.1, 2.0], [-2.8, -36.6, 3.2, 2.1], [-22.6, -38.4, 3.1, 2.0], [-52.6, -37.6, 3.2, 2.1],
  ];
  for (const [z, lat, w, h] of leftBeltBushes) addBush(roadX(z) + lat, z, w, h, { count: 11, far: Math.abs(lat) > FAR_LAT });
  // Right belt understory in front of the belt trees (lat 54..60) + skirt shrubs beside the far filler buildings.
  const rightBeltBushes = [
    [38.6, 56.0, 3.0, 1.9], [33.2, 58.8, 2.8, 1.8], [28.6, 55.6, 3.0, 2.0], [22.8, 58.2, 2.8, 1.8], [15.8, 56.2, 3.1, 2.0],
    [10.2, 58.4, 2.9, 1.9], [4.4, 56.8, 2.8, 1.8], [-1.8, 58.6, 3.0, 1.9], [-8.0, 56.4, 2.7, 1.7], [-13.2, 56.0, 2.8, 1.8],
    [-23.2, 56.2, 2.9, 1.8], [-22.4, 58.0, 2.6, 1.6], [-42.2, 56.2, 2.9, 1.9], [-45.0, 58.8, 2.7, 1.7],
    [-61.2, 60.2, 3.0, 1.9], [-60.6, 55.4, 2.8, 1.8], [-72.6, 58.2, 3.0, 1.9], [-74.2, 54.4, 2.7, 1.7],
    [-35.6, 69.2, 3.0, 1.9], [-61.8, 69.6, 2.9, 1.8],
  ];
  for (const [z, lat, w, h] of rightBeltBushes) addBush(roadX(z) + lat, z, w, h, { count: 11, far: true });
  // Far-end understory row (z -77..-84, lat -10..+12): tall shrubs closing the road corridor below the crown line.
  const farEndBushes = [
    [-77.2, -9.2, 2.8, 1.7], [-77.6, -6.4, 2.6, 1.5], [-77.4, -3.6, 3.0, 1.9], [-78.0, -0.6, 3.2, 2.0],
    [-77.8, 2.6, 2.9, 1.8], [-78.4, 5.6, 3.0, 2.0], [-77.9, 8.8, 2.7, 1.6], [-78.6, 11.6, 2.6, 1.5],
    [-80.2, -8.0, 3.0, 2.1], [-80.4, -2.2, 3.3, 2.3], [-80.8, 3.8, 3.1, 2.0], [-81.2, 9.4, 2.9, 1.9],
    [-82.8, -6.6, 3.2, 2.2], [-83.0, 0.8, 3.4, 2.4], [-83.6, 6.8, 3.0, 2.1], [-84.2, 12.0, 2.8, 1.8],
  ];
  for (const [z, lat, w, h] of farEndBushes) addBush(roadX(z) + lat, z, w, h, { count: 13 });

  // Hydrangea patches: [z, lat, blobCount, palette].
  addHydrangeaList([
    [7.6, -4.15, 10, [0x7783a8, 0x8680ab, 0x6c7aa0, 0x8d89b4]],
    [26.6, -4.2, 10, [0x8a82ad, 0x948ab4, 0x9f8ba6, 0x7d7fa6]],
    [-3.0, -9.3, 11, [0x7382a7, 0x837fab, 0x9495b9, 0x6e7a9f]],
    [-31.4, -10.6, 10, [0x7c86b0, 0x8c84b2, 0x6c7ba2, 0x9a90b8]],
  ]);

  // ---- BUILD: leaf-card InstancedMeshes (4 leaf cluster textures x near/far layers) ----
  // Near layer: shadows on. Far layer: belts beyond 34 m — same wind/material recipe, no shadow pass cost.
  const leafTextures = [T.leafCluster(1), T.leafCluster(2), T.leafCluster(3), T.leafCluster(4)];
  const cardGeo = new THREE.PlaneGeometry(1, 1);
  const leafMats = leafTextures.map((tex) => attachWind(new THREE.MeshStandardMaterial({
    map: tex, side: THREE.DoubleSide, alphaTest: 0.42, transparent: false, depthWrite: true,
    roughness: 0.84, metalness: 0.0, envMapIntensity: 0.22, color: 0xffffff,
    emissive: 0x000000, emissiveIntensity: 0,
  }), 'foliage'));
  const leafMeshes = [];
  for (const layer of ['near', 'far']) {
    for (let s = 0; s < 4; s++) {
      const list = leafCards[layer][s];
      if (!list.length) continue;
      const geo = cardGeo.clone();
      const windArr = new Float32Array(list.length * 2);
      geo.setAttribute('aWind', new THREE.InstancedBufferAttribute(windArr, 2));
      const tex = leafTextures[s];
      const mesh = new THREE.InstancedMesh(geo, leafMats[s], list.length);
      const c = new THREE.Color();
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        mesh.setMatrixAt(i, it.m);
        c.setRGB(it.r, it.g, it.b);
        mesh.setColorAt(i, c);
        windArr[i * 2] = it.w; windArr[i * 2 + 1] = it.ph;
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1000);
      const near = layer === 'near';
      mesh.castShadow = near; mesh.receiveShadow = near; mesh.frustumCulled = false;
      mesh.name = near ? 'foliage_' + (s + 1) : 'foliage_far_' + (s + 1);
      if (near) mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.42 });
      group.add(mesh);
      leafMeshes.push(mesh);
    }
  }

  // ---- BUILD: merged trunk / limb meshes (near + far layers) -------------------
  {
    const bark = T.bark();
    for (const layer of ['near', 'far']) {
      const TB = trunks[layer];
      if (!TB.pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(TB.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(TB.nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(TB.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(TB.col, 3));
      geo.setAttribute('aWind', new THREE.Float32BufferAttribute(TB.wind, 2));
      geo.setIndex(TB.idx);
      geo.computeBoundingSphere();
      const mat = attachWind(new THREE.MeshStandardMaterial({
        map: bark.map, normalMap: bark.normalMap, roughnessMap: bark.roughnessMap,
        roughness: 0.92, metalness: 0.0, vertexColors: true, envMapIntensity: 0.34,
        normalScale: new THREE.Vector2(0.8, 0.8),
      }), 'trunk');
      const mesh = new THREE.Mesh(geo, mat);
      const near = layer === 'near';
      mesh.name = near ? 'trunks' : 'trunks_far';
      mesh.castShadow = near; mesh.receiveShadow = near;
      group.add(mesh);
    }
  }

  // ---- BUILD: hydrangea flower blobs ------------------------------------------
  if (hydrangea.length) {
    const geo = new THREE.SphereGeometry(1, 9, 7);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.0, envMapIntensity: 0.4, color: 0xffffff });
    const mesh = new THREE.InstancedMesh(geo, mat, hydrangea.length);
    const c = new THREE.Color();
    for (let i = 0; i < hydrangea.length; i++) {
      const b = hydrangea[i];
      _pos.set(b.x, b.y, b.z); _q.identity(); _scl.set(b.s, b.sy, b.s);
      _m4.compose(_pos, _q, _scl);
      mesh.setMatrixAt(i, _m4);
      c.setHex(b.hex).multiplyScalar(b.dark);
      mesh.setColorAt(i, c);
    }
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.name = 'hydrangea_blobs';
    group.add(mesh);
  }

  // ---- Generic instanced builder (grass / rice) --------------------------------
  function buildInstanced(geo, mat, list, { cast = false, receive = true } = {}) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const col = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      _q.setFromAxisAngle(up, it.yaw);
      _pos.set(it.x, it.y, it.z); _scl.set(it.sx, it.sy, it.sz);
      _m4.compose(_pos, _q, _scl);
      mesh.setMatrixAt(i, _m4);
      col.setRGB(it.r, it.g, it.b);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  // Crossed card geometry: 2 planes, bottom-anchored (y 0..1), normals tilted upward for soft sky shading.
  function makeCrossCardGeometry() {
    const pos = [], nor = [], uv = [], idx = [];
    for (const rot of [0, Math.PI / 2]) {
      const c = Math.cos(rot), s = Math.sin(rot);
      const base = pos.length / 3;
      const corners = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]];
      for (const [x, y] of corners) pos.push(x * c, y, -x * s);
      const nx = s * 0.32, ny = 0.95, nz = c * 0.32, l = Math.hypot(nx, ny, nz);
      for (let i = 0; i < 4; i++) nor.push(nx / l, ny / l, nz / l);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.1);
    return g;
  }

  // ---- PADDIES (mirrors terrain.js) -------------------------------------------
  const x0A = roadX(-41.75) + 6.6;   // terrain: roadX(-41.75) + latMin(5.0) + 1.6
  const x0B = roadX(28.25) + 5.9;    // terrain: roadX(28.25) + latMin(5.6) + 0.3
  const PADDIES = [
    { x0: x0A, x1: x0A + 46, z0: -26.0, z1: -11.5 },
    { x0: x0A, x1: x0A + 46, z0: -47.0, z1: -26.5 },
    { x0: x0A + 2, x1: x0A + 46, z0: -72.0, z1: -47.5 },
    { x0: x0B, x1: x0B + 38, z0: 16.5, z1: 39.0 },
  ];
  function inPaddyXZ(x, z, margin = 0) {
    for (const p of PADDIES) {
      if (x > p.x0 + margin && x < p.x1 - margin && z > p.z0 + margin && z < p.z1 - margin) return true;
    }
    return false;
  }
  // Tree trunks standing inside a paddy: rice keeps clear of them. (Field B trees moved to the field edge, so this list is normally empty.)
  const paddyTrunks = [];
  for (const t of [...fieldEdgeTrees, ...vistaTrees, ...windbreak, ...tallTrees]) {
    const x = roadX(t.z) + t.lat;
    if (inPaddyXZ(x, t.z, 0.02)) paddyTrunks.push({ x, z: t.z, r: (t.tr ?? 0.25) + 0.34 });
  }

  // ---- ROADSIDE GRASS / WEEDS ---------------------------------------------------
  const POLES = LANDMARKS.polesZ.map((z) => ({ z, x: roadX(z) + LANDMARKS.poleLateral }));
  function nearPole(x, z, r) {
    for (const p of POLES) { const dx = x - p.x, dz = z - p.z; if (dx * dx + dz * dz < r * r) return true; }
    return false;
  }
  // Hard exclusion test for any grass clump root (world space).
  function grassOK(x, z) {
    const lat = x - roadX(z), a = Math.abs(lat);
    if (a < 2.66) return false; // asphalt + gutter interior
    if (lat < 0) {
      if (z > 0.9 && z < 34.6 && lat < -2.84 && lat > -3.12) return false; // block wall body
    } else {
      if (z > 14.9 && z < 36.15 && lat > 2.93 && lat < 3.18) return false; // low right wall body
      if (z > 6.35 && z < 14.45 && lat < 5.05) return false; // vending nook apron
      if (z > -7.25 && z < 4.25 && lat < 6.25) return false; // shop forecourt
      if (z > -73.6 && z < -11.0 && lat > 3.16 && lat < 4.5) return false; // irrigation channel
    }
    if (inPaddyXZ(x, z, 0.02)) return false; // paddy water interior
    return true;
  }

  const grassBuckets = { s1: [], s2: [], t3: [] };
  function addGrass(x, y, z, opt = {}) {
    let sx, sy, bucket;
    // Wider clump-height spread: short dense sods, medium tufts and occasional tall seed stalks.
    if (opt.small) {
      sx = rng.range(0.18, 0.36); sy = rng.range(0.10, 0.24);
      bucket = rng.chance(0.5) ? 's1' : 's2';
    } else if (opt.tall) {
      sx = rng.range(0.42, 0.84); sy = rng.range(0.44, 0.88);
      bucket = 't3';
    } else {
      sx = rng.range(0.32, 0.68); sy = rng.range(0.19, 0.54) * (rng.chance(0.14) ? 1.22 : 1.0);
      bucket = rng.chance(0.5) ? 's1' : 's2';
    }
    const sc = opt.scale ?? 1;
    sx *= sc; sy *= sc;
    let n = clamp(0.34 + (vnoise(x * 0.33, z * 0.33, 41) - 0.5) * 0.7 + rng.range(-0.2, 0.2) + (opt.dry || 0), 0, 1);
    // A share of clumps is pulled toward olive / dry yellow-green, another share toward deeper green.
    const gpick = rng.next();
    if (gpick < 0.22) n = clamp(n + rng.range(0.14, 0.34), 0, 1);
    else if (gpick < 0.42) n = clamp(n - rng.range(0.14, 0.30), 0, 1);
    const col = grassColor(n);
    grassBuckets[bucket].push({ x, y, z, yaw: rng.range(0, TAU), sx, sy, sz: sx * rng.range(0.82, 1.18), r: col[0], g: col[1], b: col[2] });
    stats.grass++;
  }

  // 1) Dense verge tufts along both sides just outside the gutters (z -80.5..40).
  for (let z = -80.5; z <= 40.2; z += 0.34) {
    for (const side of [-1, 1]) {
      const nHere = 2 + (rng.chance(0.35) ? 1 : 0);
      for (let k = 0; k < nHere; k++) {
        if (rng.chance(0.08)) continue;
        const zz = z + rng.range(-0.22, 0.22);
        const lat = side * rng.range(2.69, 3.16);
        const x = roadX(zz) + lat;
        if (!grassOK(x, zz)) continue;
        if (nearPole(x, zz, 0.24)) continue;
        addGrass(x, -0.075 + rng.range(-0.012, 0.012), zz, { tall: rng.chance(0.34), scale: rng.range(0.9, 1.1) });
      }
      // low creeping tufts right against the gutter lip
      if (rng.chance(0.45)) {
        const zz = z + rng.range(-0.2, 0.2), xx = roadX(zz) + side * rng.range(2.69, 3.1);
        if (grassOK(xx, zz) && !nearPole(xx, zz, 0.24)) {
          addGrass(xx, -0.078, zz, { scale: rng.range(0.62, 0.86), dry: -0.05 });
        }
      }
    }
  }
  // 2) Foot of the left block wall, garden side (in front of the bushes).
  for (let z = 1.5; z < 34.4; z += 0.26) {
    if (rng.chance(0.1)) continue;
    const lat = rng.range(-3.66, -3.2);
    addGrass(roadX(z) + lat, -0.075, z + rng.range(-0.14, 0.14), { tall: rng.chance(0.5), scale: rng.range(0.85, 1.15) });
    if (rng.chance(0.35)) {
      addGrass(roadX(z) - 3.24 + rng.range(-0.04, 0.04), -0.075, z + rng.range(-0.1, 0.1), { tall: rng.chance(0.4), scale: rng.range(0.7, 0.95) });
    }
    if (rng.chance(0.3)) {
      addGrass(roadX(z) + rng.range(-3.9, -3.62), -0.075, z + rng.range(-0.12, 0.12), { scale: rng.range(0.7, 0.95), dry: -0.04 });
    }
  }
  // 2b) Tufts around tree bases on free ground (road / paddy / wall exclusions filter automatically).
  for (const t of [...heroTrees, ...gardenTrees, ...backTrees, ...tallTrees]) {
    const tx = roadX(t.z) + t.lat, n = rng.int(5, 8);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU), rr = rng.range((t.tr ?? 0.22) + 0.18, 1.15);
      const x = tx + Math.cos(a) * rr, z = t.z + Math.sin(a) * rr;
      if (!grassOK(x, z)) continue;
      addGrass(x, -0.075, z, { tall: rng.chance(0.3), scale: rng.range(0.75, 1.05), dry: -0.04 });
    }
  }
  // 2c) Verge between the low right wall and the Field B bund (z 16.5..39).
  for (let z = 16.6; z < 39.0; z += 0.55) {
    for (let k = 0; k < 2; k++) {
      if (rng.chance(0.25)) continue;
      const zz = z + rng.range(-0.25, 0.25), lat = rng.range(3.2, 4.0);
      const x = roadX(zz) + lat;
      if (!grassOK(x, zz)) continue;
      addGrass(x, -0.075, zz, { tall: rng.chance(0.4), scale: rng.range(0.8, 1.1) });
    }
  }
  // 3) Utility pole bases (skips points inside exclusions such as forecourt/apron/gutter).
  for (const p of POLES) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rng.range(-0.22, 0.22), rr = rng.range(0.21, 0.47);
      const x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr * 1.15;
      if (nearPole(x, z, 0.2)) continue;
      if (!grassOK(x, z)) continue;
      addGrass(x, -0.073, z, { tall: rng.chance(0.5), scale: rng.range(0.95, 1.15) });
    }
  }
  // 4) Paddy bunds (tufts sitting on top of the earth bunds, y = 0.03).
  function bundGrass(x0, z0, x1, z1, density = 1.0) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const nx = (z1 - z0) / len, nz = -(x1 - x0) / len;
    const step = 0.5 / density;
    for (let d = 0.22; d < len - 0.18; d += step * rng.range(0.72, 1.32)) {
      if (rng.chance(0.2)) continue;
      const t = d / len, ac = rng.range(-0.12, 0.12);
      const x = lerp(x0, x1, t) + nx * ac, z = lerp(z0, z1, t) + nz * ac;
      if (!grassOK(x, z)) continue;
      addGrass(x, 0.03 + rng.range(-0.01, 0.015), z, { tall: rng.chance(0.28), scale: rng.range(0.82, 1.05) });
      if (rng.chance(0.3)) addGrass(x + nx * rng.range(-0.15, 0.15), 0.026, z + nz * rng.range(-0.15, 0.15), { scale: rng.range(0.68, 0.92) });
    }
  }
  bundGrass(x0A, -26.0, x0A, -11.5, 1.0);
  bundGrass(x0A, -11.5, x0A + 46, -11.5, 0.85);
  bundGrass(x0A, -26.0, x0A + 46, -26.0, 0.85);
  bundGrass(x0A, -26.5, x0A, -47.0, 1.0);
  bundGrass(x0A, -26.5, x0A + 46, -26.5, 0.85);
  bundGrass(x0A, -47.0, x0A + 46, -47.0, 0.85);
  bundGrass(x0A + 2, -47.5, x0A + 2, -72.0, 1.0);
  bundGrass(x0A + 2, -47.5, x0A + 46, -47.5, 0.85);
  bundGrass(x0A + 2, -72.0, x0A + 46, -72.0, 0.85);
  bundGrass(x0A + 46, -11.5, x0A + 46, -72.0, 0.6);
  bundGrass(x0B, 16.5, x0B, 39.0, 1.0);
  bundGrass(x0B, 16.5, x0B + 38, 16.5, 0.85);
  bundGrass(x0B, 39.0, x0B + 38, 39.0, 0.85);
  bundGrass(x0B + 38, 16.5, x0B + 38, 39.0, 0.65);

  // 5) Small weeds at road cracks / asphalt edges (|lat| 1.94..2.09), sparse.
  for (let z = -77; z <= 39.5; z += 1.1) {
    if (rng.chance(0.52)) continue;
    const side = rng.sign(), lat = side * rng.range(1.94, 2.09), zz = z + rng.range(-0.38, 0.38);
    const x = roadX(zz) + lat;
    const crown = 0.035 * (1 - (lat / 2.1) * (lat / 2.1));
    addGrass(x, crown - 0.004, zz, { small: true, dry: 0.08 });
    if (rng.chance(0.3)) addGrass(x + side * 0.05, crown - 0.004, zz + rng.range(-0.25, 0.25), { small: true, dry: 0.12 });
  }

  function buildGrass(key, seed, tall) {
    const list = grassBuckets[key];
    if (!list.length) return;
    const tex = T.grassClump(seed, { tall });
    const mat = attachWind(new THREE.MeshStandardMaterial({
      map: tex, side: THREE.DoubleSide, alphaTest: 0.42, transparent: false, depthWrite: true,
      roughness: 0.92, metalness: 0.0, envMapIntensity: 0.24, emissive: 0x000000,
    }), 'grass');
    const mesh = buildInstanced(makeCrossCardGeometry(), mat, list, { cast: false, receive: true });
    mesh.name = 'grass_' + key;
  }
  buildGrass('s1', 1, false);
  buildGrass('s2', 2, false);
  buildGrass('t3', 3, true);

  // ---- RICE PLANTS ---------------------------------------------------------------
  const riceBuckets = [[], []];
  function addRice(x, z, near) {
    for (const t of paddyTrunks) { const dx = x - t.x, dz = z - t.z; if (dx * dx + dz * dz < t.r * t.r) return; }
    if (rng.chance(0.012)) return;
    const sy = rng.range(0.70, 0.82) * (near ? 1.1 : 1.0);   // ~6% shorter overall; near strip stays a touch taller
    const sx = rng.range(0.56, 0.72) * (near ? 1.06 : 1.0);
    const col = riceColor(x, z, rng);
    riceBuckets[rng.chance(0.5) ? 0 : 1].push({
      x, y: -0.06 + rng.range(-0.008, 0.008), z, yaw: rng.range(0, TAU), sx, sy, sz: sx * rng.range(0.9, 1.1), r: col[0], g: col[1], b: col[2],
    });
    stats.rice++;
  }
  for (const p of PADDIES) {
    const sp = 0.5, m = 0.27;
    let row = 0;
    for (let z = p.z0 + m + 0.2; z <= p.z1 - m - 0.12; z += sp, row++) {
      const rowShift = (row % 2) * sp * 0.5;
      for (let x = p.x0 + m + 0.2 + rowShift; x <= p.x1 - m - 0.12; x += sp) {
        const wob = Math.sin(x * 0.24 + row * 1.73) * 0.03;
        const near = x < p.x0 + 19.0;
        addRice(x + rng.range(-0.075, 0.075), z + wob + rng.range(-0.07, 0.07), near);
        // Nearest strip (~first 19 m from the paddy's road-side edge) is denser (+15% plants) and slightly taller.
        if (near && z + sp * 0.5 < p.z1 - m - 0.05 && rng.chance(0.58)) {
          addRice(x + sp * 0.5 + rng.range(-0.075, 0.075), z + wob + sp * 0.5 + rng.range(-0.07, 0.07), true);
        }
      }
    }
  }
  function buildRice(idx) {
    const list = riceBuckets[idx];
    if (!list.length) return;
    const tex = T.ricePlant(idx + 1);
    const mat = attachWind(new THREE.MeshStandardMaterial({
      map: tex, side: THREE.DoubleSide, alphaTest: 0.42, transparent: false, depthWrite: true,
      roughness: 0.88, metalness: 0.0, envMapIntensity: 0.26, emissive: 0x000000,
    }), 'rice');
    const mesh = buildInstanced(makeCrossCardGeometry(), mat, list, { cast: false, receive: true });
    mesh.name = 'rice_' + (idx + 1);
  }
  buildRice(0);
  buildRice(1);

  // ---- update: shared wind uniforms (deterministic, time-based) --------------------
  function update(time, dt) {
    windUniforms.uTime.value = time;
    // Slow gust envelope so the whole scene breathes without syncing individual plants.
    windUniforms.uWindStrength.value = 0.86 + 0.2 * Math.sin(time * 0.19 + 0.7) + 0.11 * Math.sin(time * 0.47 + 2.1) + 0.05 * Math.sin(time * 1.31);
  }

  return { group, update, stats };
}
