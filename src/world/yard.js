// R4 Yard ground reconstruction: a high-resolution, displaced ground mesh over the house-side yards with a
// multi-layer PBR splat material (scanned grass / bare earth / gravel / leaf litter / dry grass), driven by
// a precomputed world splat map (tools/r4/build_yard_splat.mjs -> public/assets/yard_ground_splat.png).
// Replaces the R3 flat alpha-masked decal blobs: transitions happen inside one continuous material with
// per-layer albedo, normal, roughness and AO, plus real micro-relief in the geometry.
import * as THREE from 'three';
import { Materials } from '../library/materials.js';
import { roadX } from '../core/layout.js';
import { terrainYardOffset } from './terrain.js';
import { vfbm, smoothstep, clamp } from '../core/rng.js';

const BASE = () => (import.meta.env && import.meta.env.BASE_URL) || './';

// Must match tools/r4/build_yard_splat.mjs
const LAT_MIN = -28, LAT_MAX = -3.0, Z_MIN = -58, Z_MAX = 42;

// Meadow base height profile (same knots as terrain.js left side ribbon) so the overlay meets the base
// meadow with no step and no gap.
const PROFILE = [[-13.5, -0.09], [-9.2, -0.088], [-7.4, -0.078], [-5.2, -0.052], [-3.6, -0.026], [-2.9, -0.012], [-2.665, 0.004]];
function meadowBaseY(lat) {
  if (lat <= PROFILE[0][0]) return PROFILE[0][1];
  for (let i = 0; i < PROFILE.length - 1; i++) {
    const a = PROFILE[i], b = PROFILE[i + 1];
    if (lat >= a[0] && lat <= b[0]) { const t = (lat - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; }
  }
  return PROFILE[PROFILE.length - 1][1];
}

const FRAG_DECL = /* glsl */`
uniform sampler2D uSplat;
uniform sampler2D uMapGrass, uMapSoil, uMapGravel, uMapLitter, uMapDry;
uniform sampler2D uNorGrass, uNorGravel, uNorLitter;
uniform sampler2D uArmGrass, uArmSoil, uArmGravel, uArmLitter;
uniform float uTileGrass, uTileSoil, uTileGravel, uTileLitter, uTileDry;
uniform vec4 uGain;
uniform float uNormalStrength;
varying vec3 vYardWPos;
float yardHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float yardNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(yardHash(i), yardHash(i + vec2(1.0, 0.0)), u.x), mix(yardHash(i + vec2(0.0, 1.0)), yardHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float yardFbm(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) { s += a * yardNoise(p); p = rot * p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
float yardRoadX(float z) { return 1.4 * sin((z + 6.0) * 0.022) + 0.4 * sin(z * 0.05 + 0.7); }
`;

const FRAG_BLEND = /* glsl */`
  vec2 ywp = vYardWPos.xz;
  float yz = ywp.y;
  float ylat = ywp.x - yardRoadX(yz);
  vec2 ysuv = vec2((ylat - (${LAT_MIN.toFixed(1)})) / ${(LAT_MAX - LAT_MIN).toFixed(1)}, (yz - (${Z_MIN.toFixed(1)})) / ${(Z_MAX - Z_MIN).toFixed(1)});
  // organic warp of the splat lookup so mask edges are never straight or elliptical
  float ywarpA = yardFbm(ywp * 0.33 + 3.0);
  float ywarpB = yardFbm(ywp * 0.29 + 7.1);
  ysuv += vec2(ywarpA - 0.5, ywarpB - 0.5) * vec2(0.028, 0.0065);
  vec4 ym = texture2D(uSplat, clamp(ysuv, 0.002, 0.998));
  float yn1 = yardFbm(ywp * 0.55 + 1.3);
  float yn2 = yardFbm(ywp * 2.4 + 7.7);
  float yn3 = yardFbm(ywp * 6.8 + 2.1);
  float ySoil = smoothstep(0.22, 0.78, ym.r + (yn1 - 0.5) * 0.34 + (yn2 - 0.5) * 0.16);
  float yGravel = smoothstep(0.25, 0.75, ym.g + (yn1 - 0.5) * 0.38 + (yn2 - 0.5) * 0.18);
  float yLitter = smoothstep(0.22, 0.78, ym.b + (yn1 - 0.5) * 0.40 + (yn2 - 0.5) * 0.20);
  float yDry = smoothstep(0.34, 0.86, ym.a + (yn1 - 0.5) * 0.35) * 0.72;
  // blend precedence: grass base -> dry -> soil -> litter -> gravel on top
  float yWGravel = yGravel;
  float yWLitter = yLitter * (1.0 - yWGravel * 0.80);
  float yWSoil = ySoil * (1.0 - clamp(yWGravel, 0.0, 1.0)) * (1.0 - yWLitter * 0.72);
  float yWDry = yDry * (1.0 - clamp(yWGravel + yWLitter + yWSoil, 0.0, 0.90));
  float yWGrass = max(0.0, 1.0 - yWGravel - yWLitter - yWSoil - yWDry);
  float yWSum = max(0.0001, yWGrass + yWSoil + yWGravel + yWLitter + yWDry);
  yWGrass /= yWSum; yWSoil /= yWSum; yWGravel /= yWSum; yWLitter /= yWSum; yWDry /= yWSum;

  vec3 ycGrass = texture2D(uMapGrass, ywp / uTileGrass).rgb * uGain.x;
  vec3 ycSoil = texture2D(uMapSoil, ywp / uTileSoil).rgb * uGain.y * vec3(0.78, 0.72, 0.62);
  vec3 ycGravel = texture2D(uMapGravel, ywp / uTileGravel).rgb * uGain.z * vec3(0.92, 0.90, 0.86);
  vec3 ycLitter = texture2D(uMapLitter, ywp / uTileLitter).rgb * uGain.w * vec3(0.90, 0.84, 0.76);
  vec3 ycDry = texture2D(uMapDry, ywp / uTileDry).rgb * uGain.w * vec3(0.94, 0.92, 0.80);

  // large-scale tonal drift and fine mottling per layer so scanned tiles never read as repeating
  float yMacro = 0.86 + 0.28 * yardFbm(ywp * 0.085 + 3.0);
  float yMacro2 = 0.90 + 0.20 * yardFbm(ywp * 0.21 + 9.0);
  float yMottle = 0.90 + 0.20 * yn3;
  ycGrass *= vec3(0.88, 1.0, 0.84) * yMacro * yMottle;
  ycSoil *= vec3(0.97, 0.94, 0.88) * yMacro2 * (0.92 + 0.16 * yn2);
  ycGravel *= vec3(0.97, 0.96, 0.93) * yMacro2 * (0.92 + 0.16 * yn3);
  ycLitter *= vec3(0.98, 0.93, 0.84) * yMacro2 * (0.90 + 0.22 * yardFbm(ywp * 3.7));
  ycDry *= vec3(0.98, 0.97, 0.86) * yMacro * (0.90 + 0.18 * yn2);

  vec3 yAlbedo = ycGrass * yWGrass + ycSoil * yWSoil + ycGravel * yWGravel + ycLitter * yWLitter + ycDry * yWDry;

  vec3 yArmG = texture2D(uArmGrass, ywp / uTileGrass).rgb;
  vec3 yArmS = texture2D(uArmSoil, ywp / uTileSoil).rgb;
  vec3 yArmV = texture2D(uArmGravel, ywp / uTileGravel).rgb;
  vec3 yArmL = texture2D(uArmLitter, ywp / uTileLitter).rgb;
  vec3 yArm = yArmG * (yWGrass + yWDry) + yArmS * yWSoil + yArmV * yWGravel + yArmL * yWLitter;
  float yRough = clamp(yArm.g, 0.55, 1.0);
  vec3 yNG = texture2D(uNorGrass, ywp / uTileGrass).xyz * 2.0 - 1.0;
  vec3 yNV = texture2D(uNorGravel, ywp / uTileGravel).xyz * 2.0 - 1.0;
  vec3 yNL = texture2D(uNorLitter, ywp / uTileLitter).xyz * 2.0 - 1.0;
  vec3 yNrm = yNG * (yWGrass + yWDry * 0.7) + yNG * yWSoil * 0.35 + yNV * (yWGravel + yWSoil * 0.45) + yNL * yWLitter;

  diffuseColor.rgb *= yAlbedo * mix(0.78, 1.0, yArm.r);
`;

// R11: world bounds and edge fade of the displaced splat overlay. Shared with the asset-physics
// surface sampler so props/plants/player see the same height the mesh renders, including its soft
// boundary fade back into the base meadow.
export const YARD_BOUNDS = { latMin: -27.5, latMax: -3.25, zMin: -57.5, zMax: 41.5 };
export function yardOverlayFade(x, z) {
  const lat = x - roadX(z);
  return smoothstep(YARD_BOUNDS.latMin, YARD_BOUNDS.latMin + 2.6, lat) * (1 - smoothstep(-4.35, -3.25, lat))
    * smoothstep(YARD_BOUNDS.zMin, YARD_BOUNDS.zMin + 3.0, z) * (1 - smoothstep(YARD_BOUNDS.zMax - 3.0, YARD_BOUNDS.zMax, z));
}
// Ground surface height of the splat overlay (matches the mesh outside its micro-relief), used by props/plants.
export function yardGroundHeight(x, z) {
  const lat = x - roadX(z);
  return meadowBaseY(lat) + terrainYardOffset(x, z) + yardOverlayFade(x, z) * 0.026;
}

export async function createYardGround(parent) {
  const NEED = ['brown_mud_leaves_01', 'gravel_ground_01', 'forest_leaves_04', 'grass_path_3', 'grass_ground', 'sparse_grass'];
  await Materials.ensure(NEED);
  const tex = (id, map) => {
    const s = Materials.sets.get(id);
    return s && s.textures && s.textures[map] ? s.textures[map] : null;
  };
  const tileOf = (id) => { const t = Materials.tileSize(id); return Array.isArray(t) ? t[0] : t; };

  const splat = await new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(BASE() + 'assets/yard_ground_splat.png', (t) => {
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = 8;
      t.generateMipmaps = true;
      t.needsUpdate = true;
      resolve(t);
    }, undefined, reject);
  });

  const uniforms = {
    uSplat: { value: splat },
    uMapGrass: { value: tex('grass_ground', 'diff') }, uMapSoil: { value: tex('brown_mud_leaves_01', 'diff') },
    uMapGravel: { value: tex('gravel_ground_01', 'diff') }, uMapLitter: { value: tex('forest_leaves_04', 'diff') },
    uMapDry: { value: tex('sparse_grass', 'diff') },
    uNorGrass: { value: tex('grass_ground', 'nor_gl') },
    uNorGravel: { value: tex('gravel_ground_01', 'nor_gl') }, uNorLitter: { value: tex('forest_leaves_04', 'nor_gl') },
    uArmGrass: { value: tex('grass_ground', 'arm') }, uArmSoil: { value: tex('brown_mud_leaves_01', 'arm') },
    uArmGravel: { value: tex('gravel_ground_01', 'arm') }, uArmLitter: { value: tex('forest_leaves_04', 'arm') },
    uTileGrass: { value: tileOf('grass_ground') }, uTileSoil: { value: tileOf('brown_mud_leaves_01') },
    uTileGravel: { value: 1.75 }, uTileLitter: { value: tileOf('forest_leaves_04') },
    uTileDry: { value: tileOf('sparse_grass') },
    uGain: { value: new THREE.Vector4(0.92, 0.98, 0.90, 0.92) },
    uNormalStrength: { value: 1.05 },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.26 });
  mat.name = 'yard_ground_splat';
  mat.userData.yardUniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vYardWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvYardWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_DECL)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_BLEND)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = clamp(yRough, 0.55, 1.0);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n\t{\n\t\tvec3 tX = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);\n\t\tvec3 tZ = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);\n\t\tnormal = normalize(normal + tX * yNrm.x * uNormalStrength + tZ * yNrm.y * uNormalStrength);\n\t}');
  };
  mat.customProgramCacheKey = () => 'tshd-yard-splat-v1';

  // ---- build the displaced grid (world-space geometry) ----
  const latMax = YARD_BOUNDS.latMax, latMin = YARD_BOUNDS.latMin, zTop = YARD_BOUNDS.zMax, zBot = YARD_BOUNDS.zMin;
  const nz = 182, nlat = 46;
  const pos = new Float32Array((nz + 1) * (nlat + 1) * 3), idx = [];
  let p = 0;
  for (let iz = 0; iz <= nz; iz++) {
    const z = zTop + (zBot - zTop) * (iz / nz);
    for (let il = 0; il <= nlat; il++) {
      const lat = latMin + (latMax - latMin) * (il / nlat);
      const x = roadX(z) + lat;
      const fade = yardOverlayFade(x, z);
      // micro-relief: gentle 2-3 cm hummocks + finer 5-8 mm clumps; flattened to zero at the boundary
      const relief = (vfbm(x * 1.55 + 3.0, z * 1.55 + 7.0, 3, 801) - 0.5) * 0.060
        + (vfbm(x * 4.8 + 1.0, z * 4.8 + 2.0, 2, 811) - 0.5) * 0.020
        + (vfbm(x * 11.0, z * 11.0, 2, 821) - 0.5) * 0.006;
      // R10: keep the overlay strictly above the base meadow (the old 0.005 offset let negative relief dip
      // below it, so the darker base poked through as polygon patches once macro contrast was raised).
      const y = meadowBaseY(lat) + terrainYardOffset(x, z) + fade * (0.024 + relief * 0.5);
      pos[p++] = x; pos[p++] = y; pos[p++] = z;
    }
  }
  for (let iz = 0; iz < nz; iz++) for (let il = 0; il < nlat; il++) {
    const a = iz * (nlat + 1) + il, b = a + 1, c = a + (nlat + 1), d = c + 1;
    // lat increases with il (+x), z decreases with iz (-z): upward-facing winding (+Y)
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'yard_ground_splat';
  mesh.receiveShadow = true; mesh.castShadow = false;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return { mesh, material: mat, uniforms };
}
