// Vegetation module: scanned Poly Haven hero trees & ground cover, procedural leaf-card far belts,
// hydrangeas, roadside grass, rice paddies (card bulk + scanned near-edge patches), wind.
// Owns only this file. Everything is deterministic (seeded RNG + time-based wind).
import * as THREE from 'three';
import { Models } from '../library/models.js';
import { roadX, LANDMARKS } from '../core/layout.js';
import { T } from '../core/textures.js';
import { RNG, clamp, lerp, smoothstep, vnoise } from '../core/rng.js';
import { surfaceY as assetGroundY } from './surface.js';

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
// Scanned-model wind + subtle leaf translucency (patched once per GLB material).
// World-height weighted bend so trunk bases stay planted; per-instance phase from
// the instance translation (or model origin); gentle high-frequency leaf flutter.
// ---------------------------------------------------------------------------
const SCAN_WIND_DECL = /* glsl */`
uniform float uTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform float uWindH;
uniform float uWindSway;
uniform float uWindFlutter;
uniform float uWindWave;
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

const SCAN_WIND_BODY = /* glsl */`
#ifdef USE_INSTANCING
  vec3 wvBase = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
#else
  vec3 wvBase = vec3(modelMatrix[3].xyz);
#endif
float wvHn = clamp((wvWorld.y - wvBase.y) / max(uWindH, 0.01), 0.0, 1.0);
float wvW = wvHn * wvHn * (3.0 - 2.0 * wvHn);
vec2 wvP = wvBase.xz;
float wvGust = wvNoise(wvP * 0.075 - uWindDir * uTime * 0.44);
float wvSlow = 0.36 + 0.50 * sin(uTime * 1.02 + wvP.x * 0.37 + wvP.y * 0.29) + (wvGust - 0.45) * 0.95;
vec2 wvBend = uWindDir * (wvSlow * wvW);
float wvWave = sin(dot(wvP, uWindDir) * 0.85 - uTime * 1.15 + wvNoise(wvP * 0.12 + 4.0) * 4.5);
wvBend += uWindDir * (wvWave * 0.55 * wvHn * uWindWave);
float wvCross = sin(uTime * 1.63 + wvP.x * 0.52 - wvP.y * 0.44 + 1.7);
wvBend += vec2(-uWindDir.y, uWindDir.x) * (wvCross * 0.22 * wvW);
float wvPh = wvP.x * 0.9 + wvP.y * 1.3;
float wvF1 = sin(uTime * 5.7 + position.x * 2.7 + position.y * 2.1 + position.z * 2.3 + wvPh);
float wvF2 = sin(uTime * 8.3 + position.x * 1.9 - position.z * 3.2 - wvPh * 0.7 + 2.1);
vec2 wvSide = vec2(-uWindDir.y, uWindDir.x);
vec3 wvOff = vec3(wvBend.x, 0.0, wvBend.y) * uWindSway;
wvOff.y -= 0.22 * uWindSway * wvW * (abs(wvSlow) + abs(wvCross) * 0.3);
wvOff += vec3(wvSide.x, 0.42, wvSide.y) * ((wvF1 * 0.62 + wvF2 * 0.38) * uWindFlutter * (0.35 + 0.65 * wvHn));
wvWorld.xyz += wvOff * uWindStrength;
`;

const SCAN_FRAG_BACKLIGHT = /* glsl */`
#include <emissivemap_fragment>
{
  float wvRim = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.82, 1.0, 0.52) * (0.05 + 0.22 * wvRim * wvRim) * uBacklight;
}
`;

function attachScanWind(material, { height, sway, flutter, wave = 0, backlight = 0 }) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.uniforms.uWindH = { value: height };
    shader.uniforms.uWindSway = { value: sway };
    shader.uniforms.uWindFlutter = { value: flutter };
    shader.uniforms.uWindWave = { value: wave };
    shader.uniforms.uBacklight = { value: backlight };
    shader.vertexShader = SCAN_WIND_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      WIND_PROJECT_HEAD + SCAN_WIND_BODY + WIND_PROJECT_TAIL
    );
    shader.fragmentShader = 'uniform float uBacklight;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      SCAN_FRAG_BACKLIGHT
    );
  };
  material.customProgramCacheKey = () => 'wv-scan-v1';
  material.needsUpdate = true;
  return material;
}

// ---------------------------------------------------------------------------
// Scanned model slots: role map + wind/translucency recipe.
// ---------------------------------------------------------------------------
const TREE_SLOTS = {
  tree_jacaranda: {
    height: 19.45, sway: 0.085, flutter: 0.052, backlight: 0.45,
    roles: { jacaranda_tree_leaves: 'leaf', jacaranda_tree_branches: 'branch', jacaranda_tree_trunk: 'trunk' },
  },
  tree_island_01: {
    height: 5.03, sway: 0.07, flutter: 0.05, backlight: 0.42,
    roles: { island_tree_01_leaves: 'leaf', island_tree_01_branches: 'branch', island_tree_01: 'trunk' },
  },
  tree_island_02: {
    height: 3.41, sway: 0.06, flutter: 0.046, backlight: 0.42,
    roles: { island_tree_02_leaves: 'leaf', island_tree_02_branches: 'branch', island_tree_02: 'trunk' },
  },
  tree_small_02: {
    height: 4.55, sway: 0.065, flutter: 0.05, backlight: 0.42,
    roles: { tree_small_02_leaves: 'leaf', tree_small_02_branches: 'branch', tree_small_02_trunk: 'trunk' },
  },
  // --- Japanese cedar / sugi (tree_fir_01 split into its three bundled trees; twig = needle-covered branch geometry) ---
  fir_a: {
    height: 18.8, sway: 0.060, flutter: 0.030, wave: 0.28, backlight: 0.16, leafTint: [0.58, 0.74, 0.52],
    roles: { fir_tree_01_twig: 'leaf', fir_tree_01_dead_branches: 'branch', fir_tree_01_bark: 'trunk', fir_tree_01_trunk_a: 'trunk' },
  },
  fir_b: {
    height: 14.0, sway: 0.060, flutter: 0.030, wave: 0.28, backlight: 0.16, leafTint: [0.58, 0.74, 0.52],
    roles: { fir_tree_01_twig: 'leaf', fir_tree_01_dead_branches: 'branch', fir_tree_01_bark: 'trunk', fir_tree_01_trunk_b: 'trunk' },
  },
  fir_c: {
    height: 14.5, sway: 0.060, flutter: 0.030, wave: 0.28, backlight: 0.16, leafTint: [0.58, 0.74, 0.52],
    roles: { fir_tree_01_twig: 'leaf', fir_tree_01_dead_branches: 'branch', fir_tree_01_bark: 'trunk', fir_tree_01_trunk_c: 'trunk' },
  },
  // --- Japanese red pine accents (tree_pine_sapling split into its three saplings, scaled up in placement) ---
  pine_a: {
    height: 1.30, sway: 0.065, flutter: 0.055, backlight: 0.42, leafTint: [0.84, 0.95, 0.70],
    roles: { pine_sapling_small_twig: 'leaf', pine_sapling_small_bark: 'trunk' },
  },
  pine_b: {
    height: 1.07, sway: 0.065, flutter: 0.055, backlight: 0.42, leafTint: [0.84, 0.95, 0.70],
    roles: { pine_sapling_small_twig: 'leaf', pine_sapling_small_bark: 'trunk' },
  },
  pine_c: {
    height: 0.98, sway: 0.065, flutter: 0.055, backlight: 0.42, leafTint: [0.84, 0.95, 0.70],
    roles: { pine_sapling_small_twig: 'leaf', pine_sapling_small_bark: 'trunk' },
  },
  // --- R4 Blender-built native Japanese trees (real 3D leaf / needle geometry, no alpha cards) ---
  tree_keyaki: {
    barkTint: [0.82, 0.82, 0.78], height: 8.03, sway: 0.082, flutter: 0.050, backlight: 0.28, leafTint: [0.78, 0.88, 0.66],
    roles: { keyaki_leaf: 'leaf', keyaki_bark: 'trunk' },
  },
  tree_sakura: {
    barkTint: [0.86, 0.83, 0.80], height: 4.47, sway: 0.075, flutter: 0.056, backlight: 0.22, leafTint: [0.62, 0.74, 0.48],
    roles: { sakura_leaf: 'leaf', sakura_bark: 'trunk' },
  },
  tree_sugi: {
    barkTint: [0.88, 0.84, 0.80], height: 16.77, sway: 0.052, flutter: 0.030, wave: 0.26, backlight: 0.15, leafTint: [0.74, 0.86, 0.80],
    roles: { sugi_leaf: 'leaf', sugi_bark: 'trunk' },
  },
  tree_akamatsu: {
    barkTint: [0.92, 0.88, 0.84], height: 6.65, sway: 0.060, flutter: 0.040, backlight: 0.20, leafTint: [0.76, 0.86, 0.72],
    roles: { akamatsu_leaf: 'leaf', akamatsu_bark: 'trunk' },
  },
  // --- bamboo grove (Asia 3D Assets, CC BY 4.0): culms bend with the leaf canopy, leaves flutter ---
  bamboo_clump: {
    height: 8.41, sway: 0.085, flutter: 0.065, wave: 0.55, backlight: 0.24, leafTint: [0.68, 0.84, 0.52], cut: 0.36,
    roles: { leaf_bamboo: 'leaf', bamboo_green: 'trunk', bamboo_husk: 'trunk' },
  },
  // ===== R9 asset experiment: open3dmodel.org CC BY 4.0 scans (flat baseColor materials, real leaf geometry) =====
  // height = above-ground model height (m); instance s scales. The leaf patch overwrites mat.color with
  // leafTint*(0.80,0.88,0.78); tints tuned to the scene foliage range (raw source factors rendered too dark).
  tree_eoak: {
    height: 28.3, sway: 0.070, flutter: 0.050, backlight: 0.26, leafTint: [0.30, 0.46, 0.20],
    roles: { leaf: 'leaf', dark: 'branch', rachis: 'branch', vein: 'branch', minorVeins: 'branch', stem: 'branch', tip: 'branch', pollen: 'branch' },
  },
  tree_spine: {
    height: 15.0, sway: 0.045, flutter: 0.022, wave: 0.12, backlight: 0.06, leafTint: [0.16, 0.28, 0.22],
    roles: { blueWax: 'leaf', vein: 'branch', tip: 'branch', pollen: 'branch' },
  },
};

// Ground-cover slots: representative world height (m) for the bend weight + wind amplitudes.
const PLANT_SLOTS = {
  grass_clump_set: { height: 0.5, sway: 0.07, flutter: 0.05, backlight: 0.36, cut: 0.52 },
  grass_bermuda: { height: 0.26, sway: 0.045, flutter: 0.03, backlight: 0.32, cut: 0.44 },
  fern_set: { height: 0.72, sway: 0.05, flutter: 0.032, backlight: 0.32, cut: 0.42 },
  shrub_03: { height: 1.1, sway: 0.06, flutter: 0.038, backlight: 0.32, cut: 0.42 },
  nettle_plant: { height: 0.68, sway: 0.055, flutter: 0.04, backlight: 0.32, cut: 0.42 },
  rice_growing: { height: 0.78, sway: 0.085, flutter: 0.022, wave: 1.0, backlight: 0.38, cut: 0.42 },
};

// Plain Float32 copy of a geometry: KHR_mesh_quantization / meshopt interleaved normalized attributes must be
// dequantized before any matrix can be baked into them (writing transformed coordinates into Int16 collapses them).
function toFloatGeometry(src) {
  const geo = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) {
    const a = src.attributes[name];
    if (a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array)) {
      const n = a.itemSize, count = a.count, out = new Float32Array(count * n);
      for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) out[i * n + k] = a.getComponent(i, k);
      geo.setAttribute(name, new THREE.BufferAttribute(out, n));
    } else {
      geo.setAttribute(name, a.clone());
    }
  }
  if (src.index) geo.setIndex(src.index.clone());
  return geo;
}

// Clone each mesh geometry with its matrix baked relative to the model root (one entry per mesh/primitive).
function extractModelParts(src) {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const rel = new THREE.Matrix4();
  const out = [];
  // Safe material variants: clone the cached GLB materials once per model load so wind/alpha patching
  // never mutates the shared Model Library materials (textures stay shared).
  const clones = new Map();
  const variantOf = (m) => {
    if (!m) return m;
    if (!clones.has(m)) { const c = m.clone(); c.userData = { ...(m.userData || {}), sharedAsset: false, vegetationVariant: true }; clones.set(m, c); }
    return clones.get(m);
  };
  src.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    rel.multiplyMatrices(inv, o.matrixWorld);
    const geo = toFloatGeometry(o.geometry);
    geo.applyMatrix4(rel);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    out.push({ geo, mat: variantOf(o.material), name: o.name || '', matName: (o.material && o.material.name) || '', node: (o.parent && o.parent.name) || '' });
  });
  return out;
}

// Set GLBs bundle several trees in one file (tree_fir_01 = 3 cedars in a row, tree_pine_sapling = 3 saplings).
// Split such a bundle into individually placeable trees: recentre each on its trunk base and give it its own
// material clones so every sub-tree can carry its own height-dependent wind recipe.
function extractSubTree(parts, nodeRe, baseMatRe) {
  const sel = parts.filter((p) => nodeRe.test(p.node || ''));
  if (!sel.length) return null;
  const bp = sel.find((p) => baseMatRe.test(p.matName || '')) || sel[0];
  const bb = bp.geo.boundingBox || (bp.geo.computeBoundingBox(), bp.geo.boundingBox);
  const cx = (bb.min.x + bb.max.x) * 0.5, cz = (bb.min.z + bb.max.z) * 0.5, by = bb.min.y;
  const mats = new Map();
  return sel.map((p) => {
    const geo = p.geo.clone();
    geo.translate(-cx, -by - 0.02, -cz);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    let mat = mats.get(p.mat);
    if (!mat) {
      mat = p.mat.clone();
      mat.userData = { ...(p.mat.userData || {}), sharedAsset: false, vegetationVariant: true };
      mats.set(p.mat, mat);
    }
    return { geo, mat, name: p.name, matName: p.matName, node: p.node };
  });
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
const _e = new THREE.Euler();
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function randDir(rng, out) {
  const z = rng.range(-1, 1), a = rng.range(0, TAU), r = Math.sqrt(Math.max(0, 1 - z * z));
  return out.set(Math.cos(a) * r, z, Math.sin(a) * r);
}

// Leaf palette multipliers (linear space, multiplied with the leaf-cluster texture).
// Deeper, warmer summer greens (no cyan-green highlights) + occasional olive / yellow-green / dark blue-green cards.
const COL_DEEP = [0.13, 0.21, 0.10];
const COL_MID = [0.24, 0.34, 0.16];
const COL_LIGHT = [0.40, 0.50, 0.24];
const COL_OLIVE = [0.33, 0.37, 0.15];
const COL_YGREEN = [0.40, 0.46, 0.20];
const COL_BLUEGREEN = [0.11, 0.20, 0.14];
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
const G_DEEP = [0.17, 0.26, 0.14];
const G_LUSH = [0.29, 0.41, 0.20];
const G_OLIVE = [0.36, 0.38, 0.19];
const G_SUN = [0.45, 0.50, 0.25];
const G_DRY = [0.56, 0.50, 0.28];
const G_STRAW = [0.64, 0.56, 0.34];
function grassColor(n) {
  if (n < 0.22) return mix3(G_DEEP, G_OLIVE, clamp(n / 0.22, 0, 1));
  if (n < 0.46) return mix3(G_OLIVE, G_LUSH, (n - 0.22) / 0.24);
  if (n < 0.72) return mix3(G_LUSH, G_SUN, (n - 0.46) / 0.26);
  if (n < 0.9) return mix3(G_SUN, G_DRY, (n - 0.72) / 0.18);
  return mix3(G_DRY, G_STRAW, clamp((n - 0.9) / 0.1, 0, 1));
}

// Rice palette multipliers: calmer, less saturated greens (deep -> sunlit light) + occasional yellow-green.
const R_DEEP = [0.115, 0.22, 0.095];
const R_LIGHT = [0.29, 0.41, 0.175];
const R_YEL = [0.35, 0.39, 0.17];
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
export async function createVegetation(scene, opts = {}) {
  const MOBILE_LOD = !!opts.mobile; // phones drop LOD0 hero trees (471k tris -> 120k) while keeping the same silhouettes
  const group = new THREE.Group();
  group.name = 'vegetation';
  scene.add(group);

  const rng = new RNG(20260728);
  const stats = {
    trees: 0, leafCards: 0, bushes: 0, hydrangeaBlobs: 0, grass: 0, rice: 0,
    models: { scannedTrees: 0, cardTrees: 0, cardBushes: 0, grassClumps: 0, bermuda: 0, ferns: 0, shrubs: 0, nettles: 0, ricePatches: 0, triangles: {} },
  };
  const addTri = (k, n) => { stats.models.triangles[k] = (stats.models.triangles[k] || 0) + n; };

  // ---- scanned model preload (runs while the procedural card system is generated) ----
  const MODEL_LOADS = [
    ['tree_jacaranda', 0], ['tree_jacaranda', 1], ['tree_jacaranda', 2],
    ['tree_island_01', 0], ['tree_island_01', 1], ['tree_island_01', 2], ['tree_island_02', 0], ['tree_island_02', 1], ['tree_island_02', 2], ['tree_small_02', 1], ['tree_small_02', 2],
    ['tree_fir_01', 1], ['tree_fir_01', 2], ['tree_pine_sapling', 1], ['bamboo_clump', 0], ['bamboo_clump', 1],
    // R4 Blender-built Japanese trees (multi-LOD)
    ['tree_keyaki', 0], ['tree_keyaki', 1], ['tree_keyaki', 2],
    ['tree_sakura', 1], ['tree_sakura', 2], ['tree_sugi', 2], ['tree_akamatsu', 1], ['tree_akamatsu', 2],
    ['grass_clump_set', 0], ['grass_clump_set', 2], ['grass_bermuda', 0], ['fern_set', 0], ['shrub_03', 0], ['nettle_plant', 0],
    ['rice_growing', 1], ['rice_growing', 2],
    // R9 asset experiment: open3dmodel.org CC BY 4.0 mature-scale scans (flat baseColor materials, real leaf geometry)
    ['tree_eoak', 0], ['tree_eoak', 1], ['tree_eoak', 2],
    ['tree_spine', 0], ['tree_spine', 1], ['tree_spine', 2],
  ];
  // Bundled set GLBs -> individually placeable sub-trees (fir_a/b/c, pine_a/b/c) in the same cache.
  const SET_SPLITS = [
    ['tree_fir_01', [1, 2], { fir_a: /_a_LOD/, fir_b: /_b_LOD/, fir_c: /_c_LOD/ }, /trunk_[abc]$/],
    ['tree_pine_sapling', [1], { pine_a: /_a$/, pine_b: /_b$/, pine_c: /_c$/ }, /bark$/],
  ];
  const modelCache = new Map();
  const preload = Promise.allSettled(MODEL_LOADS.map(async ([slot, lod]) => {
    try {
      modelCache.set(slot + ':' + lod, extractModelParts(await Models.loadModel(slot, lod)));
    } catch (e) {
      console.warn('[vegetation] scanned model unavailable:', slot, 'lod', lod, e && e.message ? e.message : e);
    }
  })).then(() => {
    for (const [slot, lods, groups, baseMat] of SET_SPLITS) {
      for (const lod of lods) {
        const parts = modelCache.get(slot + ':' + lod);
        if (!parts || !parts.length) continue;
        for (const name of Object.keys(groups)) {
          const sub = extractSubTree(parts, groups[name], baseMat);
          if (sub) modelCache.set(name + ':' + lod, sub);
        }
      }
    }
  });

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

  // ---- broadleaf tree builder (card trees: distant belts / vista backdrop LODs) ---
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
    // R11: root card-LOD trunks at the sampled terrain surface (was a flat -0.07 -> 2-9 cm float).
    const baseY = assetGroundY(bx, bz) - 0.012;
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

    // --- limbs + twigs ---
    const nL = h > 8 ? rng.int(4, 5) : rng.int(3, 4);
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
    const irr = cfg.irr ?? (tall || wide ? 0.36 : 0);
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
      const ta = rng.range(0, TAU);
      blobs.push({ x: ccx + Math.cos(ta) * rx * 0.22, y: cy + ry * rng.range(0.62, 0.84), z: ccz + Math.sin(ta) * rz * 0.22, rx: rx * rng.range(0.3, 0.42), ry: ry * rng.range(0.34, 0.46), rz: rz * rng.range(0.3, 0.42), w: 0.9 });
      blobs.push({ x: ccx + Math.cos(ta + 2.3) * rx * 0.66, y: cy + ry * rng.range(-0.08, 0.18), z: ccz + Math.sin(ta + 2.3) * rz * 0.66, rx: rx * rng.range(0.36, 0.48), ry: ry * rng.range(0.3, 0.4), rz: rz * rng.range(0.36, 0.48), w: 0.8 });
    } else if (wide) {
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
      let rr = rng.next() * wSum, bi = 0;
      while (bi < blobs.length - 1 && blobs[bi].cw < rr) bi++;
      const blob = blobs[bi];
      randDir(rng, _d);
      const shell = rng.next() < 0.7;
      const rf = shell ? rng.range(0.8, 1.05) : rng.range(0.12, 0.78);
      const px = blob.x + _d.x * blob.rx * rf, py = blob.y + _d.y * blob.ry * rf, pz = blob.z + _d.z * blob.rz * rf;
      if (py < 1.2) continue;
      if (foliageBlocked(px, py, pz)) continue;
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
    stats.models.cardTrees++;
    stats.leafCards += added;
  }

  // ---- bush / hedge builder (small leaf cards in the same 4 buckets; far belts / understory only) ----
  function addBush(px, pz, w, h, opt = {}) {
    // R11: card bushes seat on the sampled terrain instead of a flat -0.05.
    const baseY = opt.y ?? (assetGroundY(px, pz) - 0.01);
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
    stats.models.cardBushes++;
    stats.leafCards += added;
  }

  // ---- hydrangea-like flower blobs --------------------------------------------
  const hydrangea = [];
  function addHydrangeaPatch(z, lat, n, hexCols, y0 = 0.62, y1 = 0.98) {
    const cx = roadX(z) + lat, cz = z;
    // flower heads only; the leafy cushion underneath is built from scanned fern/shrub clusters.
    const n0 = Math.ceil(n / 2), n1 = n - n0;
    for (let i = 0; i < n; i++) {
      const sub = i < n0 ? 0 : 1, k = i < n0 ? i : i - n0, cnt = i < n0 ? n0 : n1;
      const a = (k / cnt) * TAU + rng.range(-0.5, 0.5), rad = rng.range(0.05, 0.3);
      const hx = cx + (sub ? 0.48 : -0.42) + Math.cos(a) * rad, hz = cz + (sub ? -0.2 : 0.15) + Math.sin(a) * rad * 1.1;
      const hy = -0.03 + rng.range(y0, y1);
      const hex = rng.pick(hexCols), dark = rng.range(0.8, 1.04);
      for (let p = 0; p < 3; p++) {
        const oa = rng.range(0, TAU), orr = rng.range(0.03, 0.085), s = rng.range(0.05, 0.084);
        hydrangea.push({ x: hx + Math.cos(oa) * orr, y: hy + rng.range(-0.035, 0.045), z: hz + Math.sin(oa) * orr, s, sy: s * rng.range(0.8, 0.95), hex, dark: dark * rng.range(0.92, 1.06) });
        stats.hydrangeaBlobs++;
      }
    }
  }

  // ---- FAR CARD TREES (legitimate distant LODs: belts > ~22-34 m, windbreak, vista, far corner, far end) ----
  // Field B far-edge trees (lat 47..51, beyond the paddy).
  const fieldEdgeTrees = [
    { z: 22.0, lat: 48.6, h: 8.6, R: 4.0, tr: 0.26, warm: 0.35, lean: 1.1, leanAng: 0.2 },
    { z: 29.0, lat: 50.2, h: 9.4, R: 4.3, tr: 0.29, warm: -0.2, tall: true },
    { z: 36.0, lat: 47.4, h: 7.8, R: 3.7, tr: 0.23, warm: 0.5,  wide: true },
  ];
  // Tall trees lateral +/-8..20 for z -50..-75 (kept for paddy-trunk lookup; scanned versions placed separately).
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
  // Windbreak along the far edge of paddy Field A (lateral 53..58, z -14..-72; lat > 34 -> shadowless far layer).
  const windbreak = [
    [-14.5, 54.0, 7.0, 3.4], [-20.5, 56.2, 8.2, 3.9], [-23.4, 55.0, 7.4, 3.5], [-35.0, 65.0, 8.6, 4.0],
    [-40.8, 53.6, 7.2, 3.5], [-44.5, 56.6, 8.4, 3.9], [-50.5, 53.8, 7.8, 3.6], [-56.5, 57.2, 8.8, 4.1],
    [-59.6, 54.0, 7.4, 3.5], [-70.6, 54.6, 8.0, 3.8],
  ].map(([z, lat, h, R]) => ({ z, lat, h, R, tr: 0.2 + R * 0.012, cardSize: 1.78, density: 0.78, warm: -0.1, dark: 0.95 }));

  // Left background belt behind the houses (lat -19..-48, z -64..+36): layered green instead of bare plain.
  // Card LODs used beyond the scanned garden trees (front row ~22-29 m from the road, middle/back rows further).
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
    // (R5) three mid-row card trees in the House C vista cone (z -57.4/-49.2/-61.8) replaced by 3D scanned LODs;
    // see "House C vista backdrop" in scannedTrees.
    // -- back row (lat -41..-46, far layer, no shadows)
    { z: 33.6,  lat: -43.0, h: 11.8, R: 4.8, warm: -0.2, tall: true },                 // emergent (~12 m)
    { z: 20.6,  lat: -41.0, h: 10.0, R: 4.3, warm: 0.15, wide: true },
    { z: 9.2,   lat: -44.2, h: 11.0, R: 4.6, warm: -0.1, lean: 1.4, leanAng: 0.2 },
    { z: -3.2,  lat: -41.2, h: 10.4, R: 4.4, warm: 0.1,  tall: true },
    { z: -15.4, lat: -44.8, h: 11.6, R: 4.7, warm: -0.25, wide: true },
    // (R5) four back-row card trees in the House C vista cone (z -28.4/-44.6/-54.2/-63.4) replaced by 3D scanned LODs.
  ].map((t) => ({ tr: 0.23 + t.R * 0.013, cardSize: 1.78, density: 0.8, dark: 0.96, ...t }));
  // Right background belt beyond the paddies (lat 57..74, z -76..+40), far layer, plus trees around the distant filler houses.
  const rightBelt = [
    { z: 38.2,  lat: 58.6, h: 8.6,  R: 4.0, warm: 0.3,  wide: true },
    { z: 31.2,  lat: 62.4, h: 9.2,  R: 4.2, warm: -0.15, lean: 1.1, leanAng: -0.4 },
    { z: 19.0,  lat: 62.8, h: 8.8,  R: 4.0, warm: 0.05, tall: true },
    { z: 12.8,  lat: 59.2, h: 8.2,  R: 3.8, warm: 0.25, wide: true },
    { z: 6.4,   lat: 63.6, h: 9.6,  R: 4.3, warm: -0.25, lean: 1.2, leanAng: -0.3 },
    { z: 0.4,   lat: 59.8, h: 8.0,  R: 3.7, warm: 0.35, irr: 0.34 },
    { z: -6.2,  lat: 61.8, h: 9.0,  R: 4.1, warm: -0.1, tall: true },
    { z: -9.4,  lat: 57.4, h: 7.4,  R: 3.5, warm: 0.3,  wide: true },
    { z: -17.6, lat: 60.0, h: 8.6,  R: 4.0, warm: 0.1,  wide: true },
    { z: -23.8, lat: 65.8, h: 9.4,  R: 4.2, warm: -0.2, tall: true },
    { z: -41.6, lat: 60.6, h: 8.8,  R: 4.0, warm: 0.15, lean: 0.9, leanAng: -0.25 },
    { z: -47.2, lat: 58.6, h: 8.2,  R: 3.8, warm: 0.3,  wide: true },
    { z: -73.6, lat: 59.6, h: 9.0,  R: 4.0, warm: -0.05, tall: true },
    { z: 39.6,  lat: 68.2, h: 10.2, R: 4.5, warm: 0.0,  tall: true },
    { z: 27.6,  lat: 66.8, h: 8.8,  R: 4.0, warm: -0.1, lean: 1.1, leanAng: -0.2 },
    { z: 21.2,  lat: 71.8, h: 10.4, R: 4.5, warm: 0.1,  irr: 0.38 },
    { z: 14.6,  lat: 68.4, h: 9.0,  R: 4.1, warm: 0.3,  wide: true },
    { z: 8.0,   lat: 70.8, h: 10.0, R: 4.3, warm: -0.2, tall: true },
    { z: 1.6,   lat: 67.2, h: 9.2,  R: 4.1, warm: 0.15, lean: 1.0, leanAng: -0.35 },
    { z: -11.6, lat: 67.6, h: 9.4,  R: 4.2, warm: 0.2,  wide: true },
    { z: -19.0, lat: 71.2, h: 10.4, R: 4.5, warm: -0.15, irr: 0.36 },
    { z: -30.4, lat: 66.2, h: 9.0,  R: 4.1, warm: -0.2, tall: true },
    { z: -40.6, lat: 69.6, h: 10.0, R: 4.4, warm: 0.05, wide: true },
    { z: -47.8, lat: 63.8, h: 9.0,  R: 4.0, warm: 0.25, irr: 0.36 },
    { z: -54.4, lat: 71.0, h: 10.6, R: 4.5, warm: -0.2, lean: 1.3, leanAng: -0.3 },
    { z: -62.6, lat: 64.6, h: 9.6,  R: 4.2, warm: 0.1,  wide: true },
    { z: -71.2, lat: 67.8, h: 10.0, R: 4.3, warm: -0.1, tall: true },
    { z: -49.5, lat: 61.2, h: 8.8,  R: 4.0, warm: 0.2,  wide: true },
  ].map((t) => ({ tr: 0.22 + t.R * 0.013, cardSize: 1.84, density: 0.8, dark: 0.95, ...t }));
  // Far south-east corner trees (far layer).
  const farCornerTrees = [
    { z: -79.5, lat: 34.0, h: 8.8,  R: 4.0, warm: 0.2,  wide: true },
    { z: -81.0, lat: 46.5, h: 8.6,  R: 3.9, warm: 0.1,  lean: 1.0, leanAng: 0.3 },
    { z: -77.6, lat: 51.5, h: 8.2,  R: 3.7, warm: 0.3,  irr: 0.34 },
    { z: -85.0, lat: 41.0, h: 9.6,  R: 4.3, warm: -0.15, tall: true },
    { z: -90.0, lat: 36.0, h: 9.2,  R: 4.1, warm: 0.05, wide: true },
    { z: -92.5, lat: 45.0, h: 10.0, R: 4.4, warm: -0.2, tall: true },
  ].map((t) => ({ tr: 0.22 + t.R * 0.013, cardSize: 1.84, density: 0.8, dark: 0.95, ...t }));
  // Far end across the road: a wall of tall trees (z -81.6..-95.6) closing the corridor.
  const farEndWall = [
    [-81.6, -12.4, 9.0, 4.4, 'wide', 0.25],
    [-82.0, -0.4, 8.8, 4.6, 'wide', 0.1],
    [-82.6, 3.4, 9.2, 4.4, 'tall', 0.2],
    [-84.4, -3.6, 10.2, 4.8, 'tall', -0.15],
    [-85.2, 11.8, 9.8, 4.5, 'lean', 0.05],
    [-87.2, 1.2, 10.6, 5.0, 'wide', -0.1],
    [-88.4, 19.6, 9.9, 4.5, 'lean', 0.3],
    [-90.4, -1.6, 10.8, 5.1, 'wide', 0.0],
    [-91.4, 4.4, 10.4, 4.8, 'tall', 0.15],
    [-92.6, -4.6, 10.6, 4.9, 'wide', -0.2],
    [-94.4, 1.2, 11.0, 5.2, 'tall', 0.1],
    [-95.6, 8.4, 10.4, 4.8, 'wide', -0.05],
  ].map(([z, lat, h, R, shape, warm]) => ({
    z, lat, h, R, warm, tr: 0.24 + R * 0.012, cardSize: 1.85, density: 0.85, dark: 0.95, low: true,
    tall: shape === 'tall', wide: shape === 'wide', lean: shape === 'lean' ? 1.2 : 0,
  }));
  // Mid-storey trees at the far end (z -79..-82, over the road).
  const farEndMid = [
    { z: -78.8, lat: -4.2, h: 4.8, R: 2.6, warm: 0.25, lean: 0.5, leanAng: 0.4 },
    { z: -79.6, lat: 2.4,  h: 5.4, R: 2.9, warm: 0.1,  wide: true },
    { z: -81.0, lat: -2.4, h: 5.0, R: 2.7, warm: -0.2, lean: 0.6, leanAng: 2.8 },
    { z: -82.2, lat: -5.2, h: 5.2, R: 2.8, warm: 0.15, wide: true },
    { z: -78.8, lat: -0.8, h: 5.0, R: 2.7, warm: 0.3,  irr: 0.35 },
  ].map((t) => ({ tr: 0.14, cardSize: 1.5, density: 0.9, low: true, wide: true, ...t }));

  // Build the card trees (far belts / vista backdrop only).
  for (const t of leftBelt) addTree(t);
  for (const t of rightBelt) addTree(t);
  for (const t of farCornerTrees) addTree(t);
  for (const t of farEndWall) addTree(t);
  for (const t of farEndMid) addTree(t);
  for (const t of vistaTrees) addTree(t);
  for (const t of windbreak) addTree(t);

  // ---- SCANNED TREES (hero / near / mid zone) ---------------------------------
  // Trunks behind the left block wall (lat <= -4.2) for the big jacarandas; yaw ~PI puts the low limbs into the
  // garden and the dense crown over the road. LOD0 only for the two wall heroes; LOD1 for close companions; LOD2 elsewhere.
  const scannedTrees = [
    // --- hero shade trees: Japanese zelkova (keyaki), Blender-built with real 3D leaf geometry (LOD0) ---
    { slot: 'tree_keyaki', lod: 0, z: 8.6,   lat: -5.5,  s: 1.28, yaw: 1.1,  y: -0.04 },
    { slot: 'tree_keyaki', lod: 0, z: 30.25, lat: -5.65, s: 1.38, yaw: 3.5,  y: -0.04 },
    // --- Field B far edge (lat 47..51, beyond the paddy) ---
    { slot: 'tree_keyaki',  lod: 2, z: 29.2,  lat: 49.8,  s: 1.35, yaw: 0.40, y: -0.04 },
    { slot: 'tree_sakura',  lod: 2, z: 21.6,  lat: 48.2,  s: 1.50, yaw: 5.6,  y: -0.04 },
    { slot: 'tree_keyaki',  lod: 2, z: 36.2,  lat: 47.6,  s: 1.45, yaw: 2.4,  y: -0.04 },
    // --- behind House A (backdrop in the garden, keeps the facade / eave close-ups unobstructed) ---
    { slot: 'tree_sakura',  lod: 1, z: 20.6,  lat: -19.0, s: 1.25, yaw: 2.5,  y: -0.04 },
    { slot: 'tree_keyaki',  lod: 2, z: 14.8,  lat: -20.5, s: 1.35, yaw: 4.4,  y: -0.04 },
    // --- gap between House A and B (z 2..13, lat -10..-30) ---
    { slot: 'tree_keyaki',   lod: 1, z: 9.6,   lat: -10.8, s: 1.25, yaw: 1.2,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: 3.0,   lat: -13.8, s: 1.35, yaw: 0.6,  y: -0.04 },
    { slot: 'tree_akamatsu', lod: 2, z: 6.6,   lat: -15.6, s: 1.20, yaw: 4.1,  y: -0.04 },
    // --- garden around House B / House C ---
    { slot: 'tree_keyaki',   lod: 1, z: -21.2, lat: -12.8, s: 1.15, yaw: 2.1,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 1, z: -18.9, lat: -5.95, s: 1.35, yaw: 0.8,  y: -0.04 },
    { slot: 'tree_akamatsu', lod: 1, z: -24.0, lat: -8.0,  s: 1.00, yaw: 5.0,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 1, z: -30.4, lat: -14.6, s: 1.12, yaw: 3.0,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: -47.6, lat: -13.4, s: 1.55, yaw: 1.3,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: -53.6, lat: -15.8, s: 1.60, yaw: 3.6,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: -59.2, lat: -8.8,  s: 1.65, yaw: 1.9,  y: -0.04 },
    // --- right strip behind the low wall (lat 3.8..5.6, clear of paddy) ---
    { slot: 'tree_sakura',   lod: 2, z: 19.6,  lat: 4.72,  s: 0.85, yaw: 0.5,  y: -0.04 },
    { slot: 'tree_akamatsu', lod: 2, z: 24.6,  lat: 5.20,  s: 0.82, yaw: 3.8,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: 28.9,  lat: 4.76,  s: 0.90, yaw: 5.1,  y: -0.04 },
    // --- right beyond the low wall / along Field A (lat 5.2..6.0) ---
    { slot: 'tree_keyaki',   lod: 2, z: 41.2,  lat: 6.50,  s: 1.35, yaw: 2.9,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: -49.8, lat: 5.45,  s: 1.35, yaw: 0.9,  y: -0.04 },
    // --- south approach wall behind the viewer start (z 39..47; closes the corridor when looking back) ---
    { slot: 'tree_keyaki',   lod: 1, z: 41.6, lat: -3.05, s: 1.20, yaw: 1.9,  y: -0.04 }, // R9: was -2.3 (inside the gutter ditch)
    { slot: 'tree_sakura',   lod: 1, z: 44.4, lat: 3.0,   s: 1.50, yaw: 4.2,  y: -0.04 }, // R9: was 2.7 (trunk overhung the ditch)
    { slot: 'tree_akamatsu', lod: 2, z: 39.4, lat: -6.0,  s: 0.85, yaw: 0.5,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: 42.6, lat: 7.6,   s: 1.35, yaw: 3.0,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: 46.4, lat: -7.6,  s: 1.50, yaw: 2.2,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: 38.9, lat: 3.05,  s: 1.00, yaw: 4.0,  y: -0.04 }, // R9: was 2.2 (inside the gutter ditch)
    { slot: 'tree_keyaki',   lod: 2, z: 47.2, lat: 3.6,   s: 1.40, yaw: 2.7,  y: -0.04 },
    // --- garden backdrop behind House A (fills the lawn / horizon seen over the wall) ---
    { slot: 'tree_keyaki',   lod: 2, z: 27.5, lat: -25.5, s: 1.55, yaw: 0.7,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: 20.0, lat: -27.0, s: 1.70, yaw: 2.9,  y: -0.04 },
    // ===== NATIVE JAPANESE SPECIES =============================================
    // --- Japanese cedar / sugi sentinels (Poly Haven fir kept for the tall background spires) ---
    { slot: 'fir_a', lod: 1, z: 24.6,  lat: -22.4, s: 1.05, yaw: 0.6,  y: 0 },
    { slot: 'fir_b', lod: 1, z: -35.6, lat: -20.8, s: 1.15, yaw: 2.2,  y: 0 },
    { slot: 'fir_a', lod: 1, z: -40.2, lat: -23.6, s: 1.10, yaw: 4.0,  y: 0 },
    { slot: 'fir_c', lod: 1, z: -46.6, lat: -20.4, s: 1.10, yaw: 1.1,  y: 0 },
    { slot: 'fir_a', lod: 1, z: -26.2, lat: -26.4, s: 1.15, yaw: 5.0,  y: 0 },
    { slot: 'fir_a', lod: 1, z: -62.6, lat: -7.8,  s: 1.20, yaw: 0.3,  y: 0 },
    { slot: 'fir_b', lod: 1, z: -66.2, lat: 5.4,   s: 1.20, yaw: 1.8,  y: 0 },
    { slot: 'fir_c', lod: 1, z: -70.4, lat: -5.4,  s: 1.20, yaw: 4.5,  y: 0 },
    { slot: 'fir_a', lod: 2, z: 30.6,  lat: 49.4,  s: 1.25, yaw: 1.2,  y: 0 },
    { slot: 'fir_b', lod: 2, z: -19.8, lat: 53.0,  s: 1.25, yaw: 3.9,  y: 0 },
    // --- Japanese red pine accents: R4 Blender-built akamatsu (layered needle pads) ---
    { slot: 'tree_akamatsu', lod: 1, z: 4.4,   lat: -12.3, s: 0.95, yaw: 1.2,  y: -0.04 },
    { slot: 'tree_akamatsu', lod: 1, z: 5.7,   lat: -13.9, s: 0.88, yaw: 4.0,  y: -0.04 },
    { slot: 'tree_akamatsu', lod: 1, z: 26.4,  lat: 5.35,  s: 0.82, yaw: 2.6,  y: -0.04 },
    { slot: 'tree_akamatsu', lod: 1, z: -26.5, lat: -11.5, s: 0.92, yaw: 0.5,  y: -0.04 }, // R12: was z -31.2 lat -10.8 — needle pads phased through the House C roof; moved 7 m clear of the eave
    // --- bamboo grove (left garden behind House B / toward the shrine gap) ---
    { slot: 'bamboo_clump', lod: 1, z: -19.9, lat: -14.6, s: 0.96, yaw: 0.4, y: 0 },
    { slot: 'bamboo_clump', lod: 0, z: -20.4, lat: -19.3, s: 1.02, yaw: 2.3, y: 0 },
    { slot: 'bamboo_clump', lod: 1, z: -29.0, lat: -12.8, s: 0.86, yaw: 5.4, y: 0 },
    // ===== R4 background belt in front of the card tree line (replaces the R3 island/jacaranda fillers) =====
    { slot: 'tree_keyaki',   lod: 2, z: -50.5, lat: -24.5, s: 1.55, yaw: 0.9,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: -40.0, lat: -28.5, s: 1.50, yaw: 2.4,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: -33.5, lat: -30.5, s: 1.70, yaw: 4.1,  y: -0.04 },
    { slot: 'tree_akamatsu', lod: 2, z: -24.0, lat: -31.0, s: 0.95, yaw: 1.3,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: -12.0, lat: -26.5, s: 1.55, yaw: 5.0,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: -3.0,  lat: -28.0, s: 1.60, yaw: 3.3,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: 16.0,  lat: -26.0, s: 1.50, yaw: 1.7,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: 29.0,  lat: -30.0, s: 1.65, yaw: 0.4,  y: -0.04 },
    { slot: 'tree_sugi',     lod: 2, z: -62.0, lat: -22.0, s: 0.80, yaw: 4.6,  y: 0 },
    // young saplings for age structure in the yards
    { slot: 'tree_sakura',   lod: 2, z: -43.5, lat: -19.5, s: 0.65, yaw: 1.0,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: -35.0, lat: -20.0, s: 0.72, yaw: 3.4,  y: -0.04 },
    { slot: 'tree_akamatsu', lod: 2, z: -8.5,  lat: -20.5, s: 0.55, yaw: 5.0,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: 23.0,  lat: -17.2, s: 0.70, yaw: 2.2,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: 7.5,   lat: -18.5, s: 0.75, yaw: 0.7,  y: -0.04 },
    // --- (R5) House C vista backdrop: 7 LOD2 3D trees at the exact lat/z of the removed leftBelt card row entries
    // visible from yardC_wide / yardC_from_wall. Mixed species/scale, 7.2-17 m apart, clear of existing scanned trunks
    // (nearest existing scanned ≥5.8 m, House C/path/paddy footprints ≥9 m away, all on the west grass belt).
    { slot: 'tree_keyaki',   lod: 2, z: -57.4, lat: -32.8, s: 1.55, yaw: 0.7,  y: -0.04 },   // was card z -57.4 lat -32.8 (mid row)
    { slot: 'tree_sakura',   lod: 2, z: -49.2, lat: -35.4, s: 1.60, yaw: 2.8,  y: -0.04 },   // was card z -49.2 lat -35.4 (mid row)
    { slot: 'fir_c',         lod: 2, z: -61.8, lat: -38.6, s: 0.95, yaw: 4.1,  y: 0 },       // was card z -61.8 lat -38.6 (mid row)
    { slot: 'tree_akamatsu', lod: 2, z: -28.4, lat: -43.4, s: 1.05, yaw: 5.3,  y: -0.04 },   // was card z -28.4 lat -43.4 (back row)
    { slot: 'tree_keyaki',   lod: 2, z: -44.6, lat: -44.2, s: 1.65, yaw: 1.9,  y: -0.04 },   // was card z -44.6 lat -44.2 (back row)
    { slot: 'tree_sugi',     lod: 2, z: -54.2, lat: -42.4, s: 0.72, yaw: 3.6,  y: 0 },       // was card z -54.2 lat -42.4 (back row)
    { slot: 'tree_sakura',   lod: 2, z: -63.4, lat: -45.6, s: 1.70, yaw: 0.4,  y: -0.04 },   // was card z -63.4 lat -45.6 (back row)
    // west / north-west backdrop behind House C garden (closes the pale horizon seen over the garden)
    { slot: 'tree_keyaki',   lod: 2, z: -44.5, lat: -22.5, s: 1.60, yaw: 1.6,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: -49.5, lat: -19.0, s: 1.50, yaw: 3.9,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: -40.5, lat: -26.5, s: 1.70, yaw: 0.3,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: -35.0, lat: -25.0, s: 1.50, yaw: 5.1,  y: -0.04 },
    { slot: 'tree_sugi',     lod: 2, z: -51.5, lat: -25.5, s: 0.82, yaw: 2.2,  y: 0 },
    // wider left backdrop belts (south of House A, mid garden, north-west behind House C)
    { slot: 'tree_keyaki',   lod: 2, z: 27.8,  lat: -23.5, s: 1.60, yaw: 1.9,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: 33.0,  lat: -21.0, s: 1.45, yaw: 4.3,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: 36.5,  lat: -26.5, s: 1.65, yaw: 2.8,  y: -0.04 },
    { slot: 'tree_sugi',     lod: 2, z: 30.5,  lat: -31.0, s: 0.85, yaw: 0.9,  y: 0 },
    { slot: 'tree_sakura',   lod: 2, z: 11.5,  lat: -22.5, s: 1.50, yaw: 3.1,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: 15.0,  lat: -27.5, s: 1.65, yaw: 1.2,  y: -0.04 },
    { slot: 'tree_akamatsu', lod: 2, z: 6.5,   lat: -26.5, s: 0.95, yaw: 5.3,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: -47.5, lat: -27.0, s: 1.55, yaw: 2.6,  y: -0.04 },
    { slot: 'tree_keyaki',   lod: 2, z: -54.0, lat: -21.0, s: 1.60, yaw: 4.9,  y: -0.04 },
    { slot: 'tree_sakura',   lod: 2, z: -58.5, lat: -25.0, s: 1.50, yaw: 0.5,  y: -0.04 },
    { slot: 'fir_b', lod: 1, z: -52.5, lat: -29.5, s: 0.92, yaw: 1.4, y: 0 },
    { slot: 'fir_a', lod: 1, z: 31.5,  lat: -28.5, s: 0.86, yaw: 3.3, y: 0 },
    // ===== R9 asset experiment: open3dmodel.org CC BY 4.0 scans at mature scale (s scales the source model) =====
    // Oak: grove-fringe specimen SE of the House C grove; behind the house from the hero camera so crown/shadow
    // stay out of the 01_houseC_wide frame, reads as a mid-ground crown on the 07_treeline camera.
    { slot: 'tree_eoak',  lod: 0, z: -46.0, lat: -19.5, s: 0.32, yaw: 1.7, y: -0.04 },
    // Pine: lone sentinel on the left verge down the 08_vista corridor, past House C before the road bends out
    // of sight (vistaZ -58); at lat -5.5 the sight line clears House C's east edge, so the crown reads unoccluded.
    { slot: 'tree_spine', lod: 1, z: -52.0, lat: -5.5, s: 0.60, yaw: 4.2, y: -0.04 },
  ];
  // Trunk clearance check for scanned trees (skips anything that would root inside a building or on asphalt).
  for (let i = scannedTrees.length - 1; i >= 0; i--) {
    const t = scannedTrees[i];
    const x = roadX(t.z) + t.lat;
    const latAbs = Math.abs(t.lat);
    const blocked = !trunkClear(x, t.z) || (latAbs < 3.2 && t.z < 38.6) || (t.lat > 0 && inPaddyApprox(x, t.z));
    if (blocked) { console.warn('[vegetation] scanned tree rejected (clearance):', t.slot, t.z, t.lat); scannedTrees.splice(i, 1); }
  }
  function inPaddyApprox(x, z) {
    // Field A / B footprints (same numbers as PADDIES below; kept local because this runs before PADDIES is declared).
    const ax0 = roadX(-41.75) + 6.6, bx0 = roadX(28.25) + 5.9;
    return (x > ax0 - 0.1 && x < ax0 + 46 && z > -72 && z < -11.5) || (x > bx0 - 0.1 && x < bx0 + 38 && z > 16.5 && z < 39.0);
  }


  // ---- FAR CARD BUSHES (understory of the distant belts / vista backdrop only) ---------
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
  // Deep gap understory between House A and B (lat < -18 only; near masses are scanned clusters).
  const gapBushes = [
    [6.2, -20.6, 3.0, 1.9], [9.8, -22.4, 3.0, 1.8], [11.4, -26.0, 3.1, 2.0], [7.2, -27.6, 2.9, 1.8],
  ];
  for (const [z, lat, w, h] of gapBushes) addBush(roadX(z) + lat, z, w, h, { count: 12 });

  // Hydrangea patches: [z, lat, blobCount, palette]. Flower heads only; leafy cushions come from scanned clusters.
  // Review pass: the procedural hydrangea spheres read as floating balloons next to the scanned foliage,
  // so they are disabled; leafy fern/shrub clusters now carry the garden shrubs on their own.
  const hydrangeaPatches = [];
  for (const h of hydrangeaPatches) addHydrangeaPatch(h[0], h[1], h[2], h[3], h[4], h[5]);

  // ---- BUILD: leaf-card InstancedMeshes (4 leaf cluster textures x near/far layers) ----
  // Near layer: shadows on. Far layer: belts beyond 34 m — same wind/material recipe, no shadow pass cost.
  const leafTextures = [T.leafCluster(1), T.leafCluster(2), T.leafCluster(3), T.leafCluster(4)];
  const cardGeo = new THREE.PlaneGeometry(1, 1);
  const leafMats = leafTextures.map((tex) => attachWind(new THREE.MeshStandardMaterial({
    map: tex, side: THREE.DoubleSide, alphaTest: 0.42, transparent: false, depthWrite: true,
    roughness: 0.84, metalness: 0.0, envMapIntensity: 0.22, color: 0xe2e5d8,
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
      addTri('card_leaf', list.length * 2);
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
      addTri('card_trunks', TB.idx.length / 3);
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

  // ---- Generic instanced builder (card grass / rice) ---------------------------
  function buildInstanced(geo, mat, list, { cast = false, receive = true } = {}) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const col = new THREE.Color();
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      _q.setFromAxisAngle(UP, it.yaw);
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
  // Tree trunks standing inside a paddy: rice keeps clear of them. (Field B trees sit on the field edge, so this list is normally empty.)
  const paddyTrunks = [];
  for (const t of [...fieldEdgeTrees, ...vistaTrees, ...windbreak, ...tallTrees]) {
    const x = roadX(t.z) + t.lat;
    if (inPaddyXZ(x, t.z, 0.02)) paddyTrunks.push({ x, z: t.z, r: (t.tr ?? 0.25) + 0.34 });
  }

  // R9: height of the visible ground mesh at (wx, wz). Mirrors the meadow / bank / gutter profiles in
  // terrain.js (leftLat/leftY, bankLat/bankY, profR) plus the yard-noise rule (the mesh adds
  // terrainYardOffset only for lat <= -9.2), so trees and grass seat on what is actually rendered
  // instead of the abstract -0.09 flat. The right bank is used for all z; the 3.30..4.335 band is the
  // irrigation channel in rowsM but no vegetation is placed there (grassOK excludes it).
  // R11: one shared surface sampler (road / deep gutter / banks / yard overlay / paved nooks) so
  // trunks, tufts and ground cover sit on the exact surface the player and props sample.
  function meshGroundY(wx, wz) {
    return assetGroundY(wx, wz);
  }

  // ---- ROADSIDE GRASS / WEEDS (card filler: far verges, paddy bunds, road cracks) ----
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
      if (z > 0.9 && z < 34.6 && lat < -3.26 && lat > -3.44) return false; // block wall body (R9: moved to lat -3.35)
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
    const gpick = rng.next();
    if (gpick < 0.22) n = clamp(n + rng.range(0.14, 0.34), 0, 1);
    else if (gpick < 0.42) n = clamp(n - rng.range(0.14, 0.30), 0, 1);
    const col = grassColor(n);
    grassBuckets[bucket].push({ x, y, z, yaw: rng.range(0, TAU), sx, sy, sz: sx * rng.range(0.82, 1.18), r: col[0], g: col[1], b: col[2] });
    stats.grass++;
  }

  // 1) Card verge tufts kept only outside the scanned near zone (far approach z > 36.2 and far vista z < -56.5).
  for (let z = -80.5; z <= 40.2; z += 0.34) {
    if (z > -56.5 && z < 36.2) continue;
    for (const side of [-1, 1]) {
      const nHere = rng.chance(0.45) ? 2 : 1;
      for (let k = 0; k < nHere; k++) {
        if (rng.chance(0.08)) continue;
        const zz = z + rng.range(-0.22, 0.22);
        const lat = side * rng.range(2.69, 3.16);
        const x = roadX(zz) + lat;
        if (!grassOK(x, zz)) continue;
        if (nearPole(x, zz, 0.24)) continue;
        addGrass(x, meshGroundY(x, zz) - 0.015 + rng.range(-0.012, 0.012), zz, { tall: rng.chance(0.34), scale: rng.range(0.9, 1.1) }); // R9: seat on the verge bank, not the buried -0.075 flat
      }
    }
  }
  // 2) Paddy bunds (tufts on top of the earth bunds; R9 crest +0.13 -> roots y = 0.13/0.126).
  function bundGrass(x0, z0, x1, z1, density = 1.0) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const nx = (z1 - z0) / len, nz = -(x1 - x0) / len;
    const step = 0.5 / density;
    for (let d = 0.22; d < len - 0.18; d += step * rng.range(0.72, 1.32)) {
      if (rng.chance(0.2)) continue;
      const t = d / len, ac = rng.range(-0.12, 0.12);
      const x = lerp(x0, x1, t) + nx * ac, z = lerp(z0, z1, t) + nz * ac;
      if (!grassOK(x, z)) continue;
      addGrass(x, 0.13 + rng.range(-0.01, 0.015), z, { tall: rng.chance(0.28), scale: rng.range(0.82, 1.05) }); // R9: bund crest now +0.13
      if (rng.chance(0.3)) addGrass(x + nx * rng.range(-0.15, 0.15), 0.126, z + nz * rng.range(-0.15, 0.15), { scale: rng.range(0.68, 0.92) });
    }
  }
  bundGrass(x0A, -26.0, x0A, -11.5, 0.9);
  bundGrass(x0A, -11.5, x0A + 46, -11.5, 0.75);
  bundGrass(x0A, -26.0, x0A + 46, -26.0, 0.75);
  bundGrass(x0A, -26.5, x0A, -47.0, 0.9);
  bundGrass(x0A, -26.5, x0A + 46, -26.5, 0.75);
  bundGrass(x0A, -47.0, x0A + 46, -47.0, 0.75);
  bundGrass(x0A + 2, -47.5, x0A + 2, -72.0, 0.9);
  bundGrass(x0A + 2, -47.5, x0A + 46, -47.5, 0.75);
  bundGrass(x0A + 2, -72.0, x0A + 46, -72.0, 0.75);
  bundGrass(x0A + 46, -11.5, x0A + 46, -72.0, 0.55);
  bundGrass(x0B, 16.5, x0B, 39.0, 0.9);
  bundGrass(x0B, 16.5, x0B + 38, 16.5, 0.75);
  bundGrass(x0B, 39.0, x0B + 38, 39.0, 0.75);
  bundGrass(x0B + 38, 16.5, x0B + 38, 39.0, 0.55);

  // 3) Small card weeds at road cracks / asphalt edges (|lat| 1.94..2.09), sparse.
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
    addTri('card_grass', list.length * 4);
  }
  buildGrass('s1', 1, false);
  buildGrass('s2', 2, false);
  buildGrass('t3', 3, true);


  // ---- RICE MODEL PATCHES (Asia 3D Assets rice_growing, CC BY 4.0) ------------------
  // Real-geometry rice patches along the road-facing edges of Field A and the wall-side edge of Field B.
  // Card rice stays for the paddy bulk; card plants inside each model footprint are cleared so there is no double layer.
  const lod1Windows = [
    { x0: x0B - 0.3, x1: x0B + 3.7, z0: 17.2, z1: 31.0, left: 2 },        // Field B, behind the low wall
    { x0: x0A - 0.3, x1: x0A + 1.4, z0: -25.5, z1: -13.5, left: 2 },      // Field A north plot, first row
    { x0: x0A - 0.3, x1: x0A + 1.4, z0: -46.2, z1: -28.2, left: 1 },      // Field A mid plot, first row
  ];
  const RICE_ROWS = [{ off: 0.92, p: 1.0 }, { off: 2.12, p: 0.30 }];
  const RICE_STEP = 1.56;
  const ricePatches = [];
  for (let pi = 0; pi < PADDIES.length; pi++) {
    const p = PADDIES[pi];
    const zLo = p.z0 + 0.95, zHi = Math.min(p.z1 - 0.95, pi === 3 ? 37.2 : p.z1 - 0.95);
    for (let ri = 0; ri < RICE_ROWS.length; ri++) {
      const row = RICE_ROWS[ri];
      const x = p.x0 + row.off;
      for (let z = zLo + (ri % 2) * RICE_STEP * 0.5; z <= zHi; z += RICE_STEP) {
        if (rng.next() > row.p) continue;
        const zz = clamp(z + rng.range(-0.18, 0.18), zLo, zHi);
        const s = rng.range(0.94, 1.1);
        let lod = 2;
        if (ri === 0) {
          for (const w of lod1Windows) {
            if (w.left > 0 && x >= w.x0 && x <= w.x1 && zz >= w.z0 && zz <= w.z1) { lod = 1; w.left--; break; }
          }
        }
        ricePatches.push({ x: x + rng.range(-0.12, 0.12), z: zz, s, yaw: rng.range(0, TAU), lod, hx: 0.76 * s, hz: 0.78 * s });
      }
    }
  }
  const riceClear = (x, z) => {
    for (let i = 0; i < ricePatches.length; i++) {
      const q = ricePatches[i];
      if (Math.abs(x - q.x) < q.hx && Math.abs(z - q.z) < q.hz) return true;
    }
    return false;
  };

  // ---- RICE PLANTS (card bulk) ------------------------------------------------------
  const riceBuckets = [[], []];
  function addRice(x, z, near) {
    for (const t of paddyTrunks) { const dx = x - t.x, dz = z - t.z; if (dx * dx + dz * dz < t.r * t.r) return; }
    if (rng.chance(0.012)) return;
    if (riceClear(x, z)) return;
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
      roughness: 0.88, metalness: 0.0, envMapIntensity: 0.26, color: 0xc2c7b4, emissive: 0x000000,
    }), 'rice');
    const mesh = buildInstanced(makeCrossCardGeometry(), mat, list, { cast: false, receive: true });
    mesh.name = 'rice_' + (idx + 1);
    addTri('card_rice', list.length * 4);
  }
  buildRice(0);
  buildRice(1);

  // ---- SCANNED GROUND COVER -----------------------------------------------------------
  // Variant counts: grass_clump_set 5 (a..e), grass_bermuda 21, fern_set 4, shrub_03 4, nettle_plant 6, rice_growing 1 (stem + blade).
  const ground = new Map();
  function gBucket(slot, lod, nVar) {
    const key = slot + ':' + lod;
    if (!ground.has(key)) ground.set(key, { key, slot, lod, lists: Array.from({ length: nVar }, () => []) });
    return ground.get(key);
  }
  const bClump2 = gBucket('grass_clump_set', 2, 5);
  const bClump0 = gBucket('grass_clump_set', 0, 5);
  const bBerm = gBucket('grass_bermuda', 0, 21);
  const bFern = gBucket('fern_set', 0, 4);
  const bShrub = gBucket('shrub_03', 0, 4);
  const bNettle = gBucket('nettle_plant', 0, 6);
  const bRice1 = gBucket('rice_growing', 1, 1);
  const bRice2 = gBucket('rice_growing', 2, 1);
  function addPlant(bucket, vi, x, y, z, yaw, sx, sy, r, g, b) {
    bucket.lists[vi].push({ x, y, z, yaw, sx, sy, sz: sx, r, g, b });
  }
  // Subtle per-instance multiplier: warm/yellow (dry) ↔ cool/deep greens so the scanned sets blend with the seeded palette.
  function plantTint(kind) {
    let t = rng.range(0.92, 1.14), w = rng.range(-0.35, 0.22);
    if (kind === 'dry') { t = rng.range(0.96, 1.12); w = rng.range(0.32, 0.68); }
    else if (kind === 'lush') { w = rng.range(-0.55, 0.05); t = rng.range(0.98, 1.18); }
    else if (kind === 'warm') { w = rng.range(0.10, 0.45); t = rng.range(0.96, 1.12); }
    else if (kind === 'rice') { t = rng.range(0.84, 1.0); w = rng.range(-0.2, 0.25); return [0.25 * t * (1 + 0.07 * w), 0.42 * t, 0.19 * t * (1 - 0.11 * w)]; }
    return [t * (1 + 0.09 * w), t, t * (1 - 0.17 * w)];
  }

  // Scanned grass clumps (grass_clump_set lod2 = 3k tris for the whole 5-variant set; lod0 only for a few foreground tufts).
  const CLUMP_W = [0.34, 0.34, 0.28, 0.02, 0.02];
  function addClump(bucket, x, y, z, scale, dry) {
    // R11: base-meadow callers pass the old flat -0.07x; re-seat those on the real surface. Bund
    // callers pass the crest height explicitly and keep it.
    if (y > -0.09 && y < -0.06) y = assetGroundY(x, z) - 0.006;
    const r = rng.next(); let vi = 0;
    for (let i = 0; i < CLUMP_W.length; i++) { vi = i; if (r < CLUMP_W[i]) break; }
    const c = plantTint(dry ? 'dry' : (rng.chance(0.16) ? 'dry' : 'grass'));
    addPlant(bucket, vi, x, y, z, rng.range(0, TAU), scale * rng.range(0.9, 1.14), scale * rng.range(0.86, 1.18), c[0], c[1], c[2]);
    stats.grass++;
  }
  let clump0Count = 0;
  // 1) Both verges outside the gutters (z 39.8..-56): the near roadside cover the audience walks past.
  for (let z = 39.8; z >= -56.0; z -= 1.68) {
    for (const side of [-1, 1]) {
      if (!rng.chance(0.14)) {
        const zz = z + rng.range(-0.4, 0.4);
        const onWall = side < 0 && zz > 0.9 && zz < 34.6;
        const lat = onWall ? -rng.range(2.69, 2.85) : side * rng.range(2.69, 3.16);
        const x = roadX(zz) + lat;
        if (grassOK(x, zz) && !nearPole(x, zz, 0.27)) {
          const hero = clump0Count < 14 && Math.abs(zz - 10.5) < 6.5;
          if (hero) clump0Count++;
          addClump(hero ? bClump0 : bClump2, x, -0.072 + rng.range(-0.012, 0.012), zz, rng.range(1.32, 2.05) * (rng.chance(0.14) ? 1.18 : 1));
        }
      }
      if (rng.chance(0.22)) {
        const zz = z + rng.range(-0.42, 0.42), lat = side * rng.range(2.70, 2.96);
        const x = roadX(zz) + lat;
        if (grassOK(x, zz) && !nearPole(x, zz, 0.25)) addClump(bClump2, x, -0.076, zz, rng.range(0.95, 1.45), rng.chance(0.1));
      }
    }
  }
  // 2) Verge between the low right wall and the Field B bund (z 16.8..38.6).
  for (let z = 16.8; z < 38.6; z += 2.05) {
    if (rng.chance(0.24)) continue;
    const zz = z + rng.range(-0.4, 0.4), lat = rng.range(3.24, 3.86);
    const x = roadX(zz) + lat;
    if (grassOK(x, zz)) addClump(bClump2, x, -0.072, zz, rng.range(1.3, 2.0));
  }
  // 3) Road-facing bunds of Field A and Field B (tufts on the earth bunds, y ~ 0.035).
  for (let z = -70.8; z <= -12.4; z += 2.05) {
    const zz = z + rng.range(-0.5, 0.5);
    const p = zz < -47.5 ? PADDIES[2] : zz < -26.5 ? PADDIES[1] : PADDIES[0];
    if (rng.chance(0.22)) continue;
    addClump(bClump2, p.x0 + rng.range(-0.13, 0.13), 0.128, zz, rng.range(1.05, 1.7)); // R11: on the 0.13 bund crest, was buried at 0.036
  }
  for (let z = 17.4; z <= 38.4; z += 1.95) {
    if (rng.chance(0.25)) continue;
    addClump(bClump2, x0B + rng.range(-0.13, 0.13) - 0.25, 0.128, z + rng.range(-0.35, 0.35), rng.range(1.05, 1.65)); // R11: bund crest
  }
  // 4) Utility-pole bases.
  for (const p of POLES) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + rng.range(-0.35, 0.35), rr = rng.range(0.22, 0.46);
      const x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr * 1.15;
      if (nearPole(x, z, 0.2) || !grassOK(x, z)) continue;
      addClump(bClump2, x, -0.07, z, rng.range(1.4, 2.05), false);
    }
  }
  // 5) Scanned tree bases + garden edges (free ground only; road / paddy / forecourt filters apply).
  for (const t of scannedTrees) {
    if (Math.abs(t.lat) > 18 || t.lod === 2) continue;
    const tx = roadX(t.z) + t.lat, n = 2;
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU), rr = rng.range(0.55, 1.1) * Math.min(1.5, Math.max(0.7, t.s * 1.6));
      const x = tx + Math.cos(a) * rr, z = t.z + Math.sin(a) * rr;
      if (!grassOK(x, z)) continue;
      addClump(bClump2, x, -0.072, z, rng.range(1.15, 1.75), rng.chance(0.2));
    }
  }
  for (let z = -31; z <= -18.2; z += 1.75) {
    const zz = z + rng.range(-0.4, 0.4), x = roadX(zz) + rng.range(-6.4, -4.7);
    if (grassOK(x, zz)) addClump(bClump2, x, -0.072, zz, rng.range(1.3, 1.95));
  }
  for (let z = 1.2; z <= 13.2; z += 2.05) {
    const zz = z + rng.range(-0.4, 0.4), x = roadX(zz) + rng.range(-9.2, -4.4);
    if (grassOK(x, zz)) addClump(bClump2, x, -0.072, zz, rng.range(1.3, 1.9));
  }

  // grass_bermuda: tiny lawn / crack tufts as a low green mat along lips, wall feet and bunds.
  const BERM_VAR = [3, 5, 7, 8, 9, 11, 12, 15, 17, 18, 19, 20];
  function addBerm(x, y, z, scale) {
    if (y > -0.09 && y < -0.06) y = assetGroundY(x, z) - 0.006; // R11: re-seat base-meadow bermuda on the real surface
    const vi = rng.pick(BERM_VAR);
    const c = plantTint(rng.chance(0.2) ? 'dry' : 'grass');
    addPlant(bBerm, vi, x, y, z, rng.range(0, TAU), scale * rng.range(0.85, 1.2), scale * rng.range(0.8, 1.15), c[0], c[1], c[2]);
  }
  for (let z = 39.6; z >= -55.0; z -= 0.5) {
    for (const side of [-1, 1]) {
      if (rng.chance(0.6)) continue;
      const zz = z + rng.range(-0.25, 0.25), lat = side * rng.range(2.67, 2.84);
      const x = roadX(zz) + lat;
      if (grassOK(x, zz) && !nearPole(x, zz, 0.23)) addBerm(x, -0.074, zz, rng.range(2.0, 3.2));
    }
  }
  for (let z = -70.6; z <= -12.2; z += 0.95) {
    const p = z < -47.5 ? PADDIES[2] : z < -26.5 ? PADDIES[1] : PADDIES[0];
    if (rng.chance(0.5)) continue;
    addBerm(p.x0 + rng.range(-0.19, 0.19), 0.128, z + rng.range(-0.3, 0.3), rng.range(1.8, 2.9)); // R11: bund crest
  }
  for (let z = 16.8; z <= 38.6; z += 0.8) {
    if (rng.chance(0.2)) continue;
    const zz = z + rng.range(-0.3, 0.3);
    addBerm(x0B + rng.range(-0.19, 0.19), 0.128, zz, rng.range(2.2, 3.5)); // R11: bund crest
    if (rng.chance(0.6)) addBerm(x0B + rng.range(4.2, 9.0), 0.04, zz, rng.range(2.2, 3.4));
  }

  // Scanned shrub clusters: fern_set (arching fronds) + shrub_03 (upright leafy stems) + a few nettle_plant accents.
  function addFern(x, y, z, scale) {
    const r = rng.next(); const vi = r < 0.1 ? 0 : r < 0.2 ? 1 : r < 0.6 ? 2 : 3;
    const c = plantTint(rng.chance(0.3) ? 'grass' : 'lush');
    addPlant(bFern, vi, x, y, z, rng.range(0, TAU), scale * rng.range(0.9, 1.15), scale * rng.range(0.85, 1.12), c[0], c[1], c[2]);
  }
  function addShrub(x, y, z, scale) {
    const vi = rng.int(0, 3);
    const c = plantTint(rng.chance(0.45) ? 'grass' : 'lush');
    addPlant(bShrub, vi, x, y, z, rng.range(0, TAU), scale * rng.range(0.9, 1.12), scale * rng.range(0.88, 1.16), c[0], c[1], c[2]);
  }
  function addNettle(x, y, z, scale) {
    const vi = rng.pick([0, 1, 4, 5]);
    const c = plantTint(rng.chance(0.4) ? 'grass' : 'lush');
    addPlant(bNettle, vi, x, y, z, rng.range(0, TAU), scale * rng.range(0.9, 1.1), scale * rng.range(0.9, 1.15), c[0], c[1], c[2]);
  }
  // Scanned bush cluster: ferns give the leafy mass; shrub_03 / nettle stay near natural size as weeds between the fronds.
  function addScannedBush(z, lat, size, nF, nS, nN) {
    const cx = roadX(z) + lat, cz = z, y = -0.055;
    for (let i = 0; i < nF; i++) {
      const a = rng.range(0, TAU), r = rng.range(0.04, 0.36) * size;
      addFern(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r * 0.9, rng.range(1.12, 1.62) * size);
    }
    for (let i = 0; i < nS; i++) {
      const a = rng.range(0, TAU), r = rng.range(0.22, 0.5) * size;
      addShrub(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r * 0.9, rng.range(1.35, 1.95) * Math.min(1.15, size));
    }
    for (let i = 0; i < nN; i++) {
      const a = rng.range(0, TAU), r = rng.range(0.3, 0.56) * size;
      addNettle(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r * 0.9, rng.range(1.3, 1.8) * Math.min(1.15, size));
    }
    stats.bushes++;
  }

  // Right low wall strip (z 16.8..35.8, lat 4.55..4.85, between low wall and bund): scanned fern cushions kept far enough
  // from the 0.91 m wall that no frond crosses the masonry; hydrangea heads peek over the wall cap.
  for (let z = 16.9; z <= 35.8; z += 2.05) {
    addScannedBush(z + rng.range(-0.3, 0.3), 4.55 + rng.range(0, 0.3), rng.range(1.02, 1.16), 2, 1, rng.chance(0.22) ? 1 : 0);
  }
  // Flower cushions under the hydrangea heads (right wall accents + House B / C garden spots).
  for (const h of hydrangeaPatches) {
    addScannedBush(h[0] - 0.06, h[1] + 0.27, 1.16, 2, 1, 0);
    addScannedBush(h[0] + 0.06, h[1] + 0.5, 1.04, 1, 1, 0);
  }
  // Scanned clusters: [z, lat, size, ferns, shrubs, nettles].
  const shrubClusters = [
    // gap between block-wall end and House B
    [-4.3, -4.35, 1.05, 2, 1, 1], [-3.0, -4.95, 1.1, 2, 1, 0], [-1.6, -5.5, 1.05, 1, 1, 0], [0.6, -4.3, 1.0, 2, 1, 0],
    // House B surroundings
    [-17.7, -8.0, 1.0, 2, 1, 0], [-22.6, -10.6, 1.05, 1, 1, 1], [-18.4, -13.6, 1.05, 1, 1, 0],
    // House C surroundings
    [-31.0, -8.8, 1.0, 2, 1, 0], [-44.0, -9.2, 1.0, 2, 1, 0], [-44.7, -15.2, 1.05, 1, 1, 0], [-31.8, -14.6, 1.05, 1, 1, 1],
    // left roadside beyond the wall (shrine path gap at z -27 stays open)
    [-19.6, -5.7, 1.05, 2, 1, 0], [-21.9, -5.5, 1.0, 1, 1, 0], [-24.1, -5.8, 1.0, 2, 1, 0], [-30.4, -5.6, 1.0, 2, 1, 0],
    // gap between House A and B: near masses scanned (deep understory stays cards)
    [3.2, -11.6, 1.42, 2, 1, 0], [4.6, -16.4, 1.5, 3, 1, 0], [8.0, -13.4, 1.38, 2, 1, 0], [10.6, -16.2, 1.44, 3, 1, 0],
    // shop corners
    [2.72, 7.0, 0.94, 2, 1, 0], [2.64, 11.3, 0.96, 1, 0, 1], [-6.95, 6.95, 0.94, 2, 1, 0], [-6.95, 11.35, 0.96, 2, 1, 0],
    // right strip beyond the wall / along Field A
    [36.7, 4.42, 1.0, 2, 1, 0], [39.8, 5.2, 1.0, 2, 1, 0], [-48.4, 5.5, 1.0, 2, 1, 0], [-55.4, 5.7, 1.0, 2, 1, 0],
    // native-species understory: bamboo grove floor, red-pine feet, cedar beds in the left garden
    [-20.8, -17.2, 1.3, 2, 0, 0], [-28.6, -16.4, 1.32, 2, 0, 1], [-29.4, -20.4, 1.2, 1, 1, 0],
    [-23.8, -15.2, 1.22, 2, 1, 0], [5.1, -13.2, 1.1, 2, 1, 0], [25.9, 5.05, 1.0, 2, 0, 0],
    [-29.2, -18.8, 1.18, 2, 0, 0], [-46.6, -12.2, 1.2, 2, 0, 0],
    [25.0, -21.2, 1.25, 2, 0, 0], [-45.2, -19.4, 1.28, 1, 1, 0],
  ];
  for (const c of shrubClusters) addScannedBush(c[0], c[1], c[2], c[3], c[4], c[5]);

  // Scanned crack weeds on the asphalt edge (tiny grass_bermuda singles, root follows the road crown).
  for (let z = -46; z <= 39; z += 2.35) {
    if (rng.chance(0.35)) continue;
    const side = rng.sign(), lat = side * rng.range(1.95, 2.08), zz = z + rng.range(-0.8, 0.8);
    const crown = 0.035 * (1 - (lat / 2.1) * (lat / 2.1));
    const c = plantTint('dry');
    addPlant(bBerm, rng.chance(0.6) ? 13 : 14, roadX(zz) + lat, crown - 0.008, zz, rng.range(0, TAU), rng.range(2.0, 2.9), rng.range(1.8, 2.6), c[0], c[1], c[2]);
  }

  // Rice_growing patches (instanced; stem + blade primitives share the same matrices).
  for (const q of ricePatches) {
    const c = plantTint(rng.chance(0.14) ? 'dry' : 'rice');
    addPlant(q.lod === 1 ? bRice1 : bRice2, 0, q.x, -0.045 + rng.range(-0.008, 0.008), q.z, q.yaw, q.s * rng.range(0.94, 1.06), q.s * rng.range(0.92, 1.06), c[0], c[1], c[2]);
    stats.rice++;
  }

  // ======================= BUILD: SCANNED TREES (instanced LODs) =======================
  await preload;

  const patchedMats = new WeakSet();
  // Explicit role map per slot first (cedar needles ship as a 'twig' material), name heuristic as fallback.
  function treeMatRole(mat, cfg) {
    const name = (mat && mat.name) || '';
    const n = name.toLowerCase();
    return (cfg.roles && cfg.roles[name])
      || ((n.includes('leaves') || n.includes('leaf') || n.includes('twig') || n.includes('needle')) ? 'leaf' : n.includes('branch') ? 'branch' : 'trunk');
  }
  function patchTreeMaterial(mat, cfg, avgScale) {
    if (!mat || patchedMats.has(mat)) return;
    patchedMats.add(mat);
    const role = treeMatRole(mat, cfg);
    const H = cfg.height * avgScale;
    mat.metalness = 0.0;
    if (mat.map) { mat.map.colorSpace = THREE.SRGBColorSpace; mat.map.anisotropy = 8; mat.map.needsUpdate = true; }
    if (role === 'leaf') {
      // Poly Haven leaves ship as alphaMode BLEND + depthWrite off: convert to alpha-tested cutout foliage.
      // (Cedar twig and bamboo cutout ship as opaque / MASK textures and pass the same test unchanged.)
      mat.transparent = false;
      mat.depthWrite = true;
      mat.alphaTest = Math.max(mat.alphaTest || 0, cfg.cut ?? 0.30);
      mat.side = THREE.DoubleSide;
      mat.roughness = 0.92;
      mat.envMapIntensity = 0.32;
      // R7: pull summer foliage out of the luminous yellow-green range; tested on the House C wide/facade cameras.
      const lt = cfg.leafTint || [0.88, 1.0, 0.64];
      mat.color.setRGB(lt[0] * 0.80, lt[1] * 0.88, lt[2] * 0.78);
      mat.shadowSide = THREE.DoubleSide;
      attachScanWind(mat, { height: H, sway: cfg.sway, flutter: cfg.flutter, wave: cfg.wave || 0, backlight: cfg.backlight });
    } else {
      mat.side = THREE.DoubleSide;
      mat.roughness = 0.94;
      mat.envMapIntensity = 0.32;
      if (cfg.barkTint) mat.color.setRGB(cfg.barkTint[0], cfg.barkTint[1], cfg.barkTint[2]);
      attachScanWind(mat, { height: H, sway: cfg.sway, flutter: cfg.flutter * (role === 'branch' ? 0.2 : 0.06), wave: cfg.wave || 0, backlight: 0 });
    }
    mat.needsUpdate = true;
  }

  {
    // Per-tree silhouette variation: subtle height squash + warm/cool leaf tint (instanceColor).
    for (const t of scannedTrees) {
      const w = rng.range(-0.55, 0.55), v = rng.range(0.9, 1.05);
      t.tint = [v * (1 + 0.055 * w), v, v * (0.95 - 0.06 * w)];
      t.sy = t.sy ?? rng.range(0.95, 1.06);
      t.tiltX = t.tiltX ?? rng.range(-0.025, 0.025);
      t.tiltZ = t.tiltZ ?? rng.range(-0.025, 0.025);
    }
    const groups = new Map();
    for (const t of scannedTrees) {
      // R13 mobile: skip the deep backdrop belt (|lat| > 34 m from the road) — small on a phone screen
      // and fog-hazed, but ~250k triangles; mid-ground garden trees and the vista cone stay.
      if (MOBILE_LOD && Math.abs(t.lat) > 34) continue;
      let m = null;
      const startLod = MOBILE_LOD ? Math.min(2, t.lod + 1) : t.lod;
      for (let lod = startLod; lod <= 2 && !m; lod++) { const parts = modelCache.get(t.slot + ':' + lod); if (parts && parts.length) m = { parts, lod }; }
      // R13: fall back from startLod-1 (not t.lod-1) — on mobile this keeps e.g. bamboo at lod1 instead of dropping to lod0.
      for (let lod = startLod - 1; lod >= 0 && !m; lod--) { const parts = modelCache.get(t.slot + ':' + lod); if (parts && parts.length) m = { parts, lod }; }
      if (!m) continue;
      const key = t.slot + ':' + m.lod;
      if (!groups.has(key)) groups.set(key, { slot: t.slot, lod: m.lod, parts: m.parts, items: [] });
      groups.get(key).items.push(t);
    }
    const col = new THREE.Color();
    for (const g of groups.values()) {
      const cfg = TREE_SLOTS[g.slot];
      const avgS = g.items.reduce((a, t) => a + t.s * (t.sy || 1), 0) / g.items.length;
      stats.models.scannedTrees += g.items.length;
      // Leaf-only densification layers: trees flagged with copies>0 get extra instances of the SAME leaf geometry +
      // material (no trunk/branch cost), each rotated 40-160 deg, offset 0.3-1.2 m, shrunk to 0.78-0.98 and lifted so
      // the extra crown layers wrap the core: inner layers slightly darker, outer layers catch more light.
      const dens = g.items.map((t) => {
        const n = t.copies | 0;
        const arr = [];
        if (!n) return arr;
        const H = cfg.height * t.s * t.sy;
        for (let k = 0; k < n; k++) {
          const sRel = lerp(0.98, 0.78, clamp((k + rng.range(0.15, 0.85)) / n, 0, 1));
          const ang = rng.range(0, TAU);
          const off = rng.range(0.3, 1.2);
          const dx = Math.cos(ang) * off, dz = Math.sin(ang) * off;
          const dyaw = (rng.chance(0.5) ? 1 : -1) * rng.range(0.70, 2.79); // +/- 40..160 deg
          const lift = H * (1 - sRel) * rng.range(0.62, 0.90) + rng.range(-0.12, 0.12);
          const lean = rng.range(0.015, 0.06);
          const inner = clamp(off / 1.2, 0, 1);
          const f = lerp(0.85, 1.04, clamp(inner * 0.7 + ((1 - sRel) / 0.22) * 0.3, 0, 1)) * rng.range(0.95, 1.04);
          const w = rng.range(-0.6, 0.6);
          arr.push({
            x: dx, y: lift, z: dz, dyaw, sRel,
            tiltX: (dz / off) * lean + rng.range(-0.018, 0.018),
            tiltZ: -(dx / off) * lean + rng.range(-0.018, 0.018),
            tint: [t.tint[0] * f * (1 + 0.05 * w), t.tint[1] * f, t.tint[2] * f * (0.95 - 0.055 * w)],
            jx: rng.range(0.93, 1.07), jy: rng.range(0.95, 1.10), jz: rng.range(0.93, 1.07),
          });
        }
        return arr;
      });
      const copyTotal = dens.reduce((a, d) => a + d.length, 0);
      g.parts.forEach((part, pi) => {
        patchTreeMaterial(part.mat, cfg, avgS);
        const isLeaf = treeMatRole(part.mat, cfg) === 'leaf';
        const count = g.items.length;
        const mesh = new THREE.InstancedMesh(part.geo, part.mat, count);
        for (let i = 0; i < count; i++) {
          const t = g.items[i];
          _e.set(t.tiltX, t.yaw, t.tiltZ, 'YXZ');
          _q.setFromEuler(_e);
          _pos.set(roadX(t.z) + t.lat, meshGroundY(roadX(t.z) + t.lat, t.z), t.z); // R9: seat trunks on the visible mesh, not a flat y
          _scl.set(t.s * (t.sx || 1), t.s * t.sy, t.s * (t.sz || 1));
          _m4.compose(_pos, _q, _scl);
          mesh.setMatrixAt(i, _m4);
          col.setRGB(t.tint[0], t.tint[1], t.tint[2]);
          mesh.setColorAt(i, col);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.castShadow = g.lod <= 1;
        mesh.receiveShadow = true;
        mesh.name = 'scan_' + g.slot + '_lod' + g.lod + '_' + (pi + 1);
        group.add(mesh);
        const tris = Math.round((part.geo.index ? part.geo.index.count : part.geo.attributes.position.count) / 3);
        addTri('tree_' + g.slot + '_l' + g.lod, tris * count);
        // Extra leaf-only InstancedMesh sharing the same leaf geometry + material. These densification layers do not
        // cast shadows of their own (the base canopy already shades the ground), keeping the shadow pass cost flat.
        if (isLeaf && copyTotal > 0) {
          const cm = new THREE.InstancedMesh(part.geo, part.mat, copyTotal);
          let idx = 0;
          for (let i = 0; i < g.items.length; i++) {
            const t = g.items[i];
            for (const d of dens[i]) {
              _e.set(t.tiltX + d.tiltX, t.yaw + d.dyaw, t.tiltZ + d.tiltZ, 'YXZ');
              _q.setFromEuler(_e);
              _pos.set(roadX(t.z) + t.lat + d.x, meshGroundY(roadX(t.z) + t.lat, t.z) + d.y, t.z + d.z);
              _scl.set(t.s * (t.sx || 1) * d.sRel * d.jx, t.s * t.sy * d.sRel * d.jy, t.s * (t.sz || 1) * d.sRel * d.jz);
              _m4.compose(_pos, _q, _scl);
              cm.setMatrixAt(idx, _m4);
              col.setRGB(d.tint[0], d.tint[1], d.tint[2]);
              cm.setColorAt(idx, col);
              idx++;
            }
          }
          cm.instanceMatrix.needsUpdate = true;
          if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
          cm.computeBoundingSphere();
          cm.castShadow = false;
          cm.receiveShadow = true;
          cm.name = 'scan_' + g.slot + '_lod' + g.lod + '_leafcopy_' + (pi + 1);
          group.add(cm);
          addTri('tree_' + g.slot + '_l' + g.lod, tris * copyTotal);
        }
      });
    }
  }

  // ======================= BUILD: SCANNED GROUND SETS ==================================
  function patchPlantMaterial(mat, slot, cfg) {
    if (!mat || patchedMats.has(mat)) return;
    patchedMats.add(mat);
    mat.transparent = false;
    mat.depthWrite = true;
    mat.alphaTest = Math.max(mat.alphaTest || 0, cfg.cut);
    mat.side = THREE.DoubleSide;
    mat.metalness = 0.0;
    mat.roughness = 0.86;
    mat.envMapIntensity = 0.55;
    // R7: keep ground cover from glowing in sun/shade; same restrained foliage correction as the tree leaves.
    mat.color.setRGB(mat.color.r * 0.80, mat.color.g * 0.88, mat.color.b * 0.78);
    // gentle self-fill so scanned blades do not crush to black in gutter shade
    if (mat.emissive) { mat.emissive.setHex(0x16200f); mat.emissiveIntensity = 0.23; }
    if (mat.map) { mat.map.colorSpace = THREE.SRGBColorSpace; mat.map.anisotropy = 8; mat.map.needsUpdate = true; }
    attachScanWind(mat, { height: cfg.height, sway: cfg.sway, flutter: cfg.flutter, wave: cfg.wave || 0, backlight: cfg.backlight });
    mat.needsUpdate = true;
  }
  function recenterGeometry(geo) {
    geo.computeBoundingBox();
    const b = geo.boundingBox;
    geo.translate(-(b.min.x + b.max.x) * 0.5, -b.min.y, -(b.min.z + b.max.z) * 0.5);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }
  // rice_growing packs stem + blade primitives into one plant node; *_set slots have one plant per node.
  const PLANT_RICE = new Set(['rice_growing']);
  const PLANT_CAST = { fern_set: false, shrub_03: false, nettle_plant: false, grass_clump_set: false, grass_bermuda: false, rice_growing: false };
  const PLANT_STAT = { grass_clump_set: 'grassClumps', grass_bermuda: 'bermuda', fern_set: 'ferns', shrub_03: 'shrubs', nettle_plant: 'nettles', rice_growing: 'ricePatches' };
  for (const b of ground.values()) {
    const parts = modelCache.get(b.key);
    if (!parts || !parts.length) continue;
    const cfg = PLANT_SLOTS[b.slot];
    const variants = PLANT_RICE.has(b.slot) ? [parts] : parts.map((p) => [p]);
    const active = [];
    for (let vi = 0; vi < variants.length; vi++) {
      const list = b.lists[vi];
      if (list && list.length) active.push({ vi, list });
    }
    if (!active.length) continue;
    patchPlantMaterial(parts[0].mat, b.slot, cfg);
    const col = new THREE.Color();
    for (const a of active) {
      stats.models[PLANT_STAT[b.slot]] += a.list.length;
      let trisPerPlant = 0;
      for (const part of variants[a.vi]) trisPerPlant += Math.round((part.geo.index ? part.geo.index.count : part.geo.attributes.position.count) / 3);
      for (const part of variants[a.vi]) {
        const geo = part.geo.clone();
        recenterGeometry(geo);
        const mesh = new THREE.InstancedMesh(geo, part.mat, a.list.length);
        for (let i = 0; i < a.list.length; i++) {
          const it = a.list[i];
          _q.setFromAxisAngle(UP, it.yaw);
          _pos.set(it.x, it.y, it.z);
          _scl.set(it.sx, it.sy, it.sz);
          _m4.compose(_pos, _q, _scl);
          mesh.setMatrixAt(i, _m4);
          col.setRGB(it.r, it.g, it.b);
          mesh.setColorAt(i, col);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.castShadow = !!PLANT_CAST[b.slot];
        mesh.receiveShadow = true;
        mesh.name = 'scan_' + b.slot + '_lod' + b.lod + '_v' + a.vi + '_' + (part.matName || 'm');
        group.add(mesh);
      }
      addTri('plant_' + b.slot + '_l' + b.lod, trisPerPlant * a.list.length);
    }
  }

  // ---- update: shared wind uniforms (deterministic, time-based) --------------------
  function update(time, dt) {
    windUniforms.uTime.value = time;
    // Slow gust envelope so the whole scene breathes without syncing individual plants.
    windUniforms.uWindStrength.value = 0.86 + 0.2 * Math.sin(time * 0.19 + 0.7) + 0.11 * Math.sin(time * 0.47 + 2.1) + 0.05 * Math.sin(time * 1.31);
  }

  // R9: trunk colliders for the few trees whose trunks reach the walkable corridor (player clamp |lat| <= 2.72).
  // R11: collide every scanned trunk near the playable corridor and right-side nooks (was |lat| < 3.3 only).
  const colliders = scannedTrees.filter((t) => Math.abs(t.lat) < 6.4 && t.z > -74 && t.z < 44).map((t) => {
    const r = 0.22 * t.s + 0.10, x = roadX(t.z) + t.lat;
    return { minX: x - r, maxX: x + r, minZ: t.z - r, maxZ: t.z + r, label: 'tree trunk' };
  });

  return { group, update, stats, colliders };
}
