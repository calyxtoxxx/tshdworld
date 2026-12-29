# TSHDWORLD Reusable Asset Library — Technical Reference (Revision 2)

_Last synchronised: 2026-12-29 with `public/assets/*/manifest.json`, `src/library/*`, `src/world/*` and the measured reports in `docs/`._

**Scope.** Everything Scene 01 and every later environment inherit: the scanned material library, the optimised model library (LODs, instancing, safe variants, disposal), lighting presets, the production architecture kit, wind and spatial-audio systems, the hero bicycle asset, the asset pipeline and the `library.html` showcase. Scene 01-specific composition lives in `src/world/*`; provenance/licences in `docs/06-asset-sources.md`, `docs/licenses/ATTRIBUTION.md`, `docs/licenses/AUDIO_ATTRIBUTION.md`; QA log in `docs/08-upgrade-report.md`.

## 0. Revision-2 changelog (what changed after commit 6e0cc11)

- **Materials**: manifest-only load with `preload` selection (`'scene01'` default loads 20/25 sets; 5 sets stay lazy), on-demand `loadSet/getAsync`, shared base textures, cached transform variants, `disposeSet/releaseUnused/disposeAll`, extended stats (GPU estimate, CPU texture objects).
- **Models**: `createInstanced()` GPU-instancing helper, `materialVariant()` / safe cloned material variants (cached GLB materials are never mutated), `dispose/clearVariants/disposeAll/preload`, `stats`.
- **Architecture kit**: `buildBlockWall` supports road curves / tangent transforms / gate pillars; new `buildPlasterWall`, `buildGableWall`, `wallCollider`; kit components are now **production-used in Scene 01** (block walls, House C, filler houses) — see §8.
- **Vegetation**: 2 new scanned conifer species (`tree_fir_01`, `tree_pine_sapling`), bamboo grove (`bamboo_clump`), leaf-copy canopy densification on 14 broadleaf trees, 48 scanned trees total; card trees only as distant LOD belts.
- **Bicycle**: rewritten hero mamachari (chain links, cables, brakes, tyres with sidewall lettering, wire basket, saddle, rack, lamp, bell); `detail:'hero'|'standard'` (131 k vs 55.6 k tris); `BIKE` constants & API unchanged.
- **Audio**: recorded Wikimedia Commons layers were already shipped in 6e0cc11; revision 2 re-verified them in a headed browser, captured the live output to `docs/audio/scene01_soundscape.webm` and re-balanced the memory mix (memory RMS −25.1 dBFS vs ambient −19.0 dBFS).
- **Verification tooling**: GPU frame timer (`EXT_disjoint_timer_query_webgl2`), `tools/perf.mjs`, `tools/audio_capture.mjs`, `tools/library_check.mjs`, first-person eye-level close-up set (`fp`), post-off raw captures.

## 1. Directory layout & inventory

```text
public/assets/textures/   25 scanned PBR sets (diff + nor_gl + arm), manifest.json + per-set meta.json   124.2 MB
public/assets/models/     18 optimised GLB slots (LOD0..2) + manifest.json + meta.json               77.2 MB
public/assets/audio/      6 recorded layers × {ogg, mp3} + manifest.json                       2.9 MB
public/libs/draco/        DRACOLoader decoder (three r188)                                              0.7 MB
src/library/materials.js  Material Library (lazy loading, shared textures, disposal)
src/library/models.js     Model Library (LODs, instancing, safe variants, disposal)
src/library/environment.js 6 lighting presets
src/library/architecture.js Japanese rural architecture kit (10 components)
src/library/showcase.js + library.html  live showcase (separate Vite entry, built to dist/library.html)
```

All textures/models/audio are CC0 (Poly Haven, Wikimedia Commons PD) or CC BY 4.0 / CC BY-SA 4.0 / CC BY 2.1 JP with attribution (Asia 3D Assets, audio files) — full records in `docs/06-asset-sources.md` and `docs/licenses/`.

## 2. Material Library — `src/library/materials.js`

### 2.1 API

| Call | Purpose |
|---|---|
| `await Materials.load({ anisotropy = 8, preload = 'scene01' })` | Fetches `textures/manifest.json` only and preloads the chosen sets: `'scene01'` (default, `SCENE01_PRELOAD`), `'all'`, `'none'`, or an id array. No images are fetched for other sets. |
| `Materials.get(id, opts)` | Synchronous cached material. If the set is still lazy it returns the material immediately (untextured) and upgrades it in place when `loadSet(id)` resolves. |
| `await Materials.getAsync(id, opts)` | Awaits the set first, then returns the cached material. |
| `await Materials.loadSet(id)` / `await Materials.ensure(ids)` | Load (once) the base maps of one or more sets. |
| `Materials.clone(id, opts)` | Fresh uncached material for per-object animation. |
| `Materials.tileSize(id, override?)`, `info(id)`, `has(id)`, `isLoaded(id)`, `summary()` | Metadata helpers. |
| `Materials.disposeMaterial(mat)`, `disposeSet(id)`, `releaseUnused(usedIds)`, `disposeAll()` | Free GPU textures, variants and cached materials (e.g. when switching scenes). |
| `Materials.stats` | `{ setsLoaded, setsTotal, textures, baseMaps, variantTextures, variants, bytes, gpuEstimateMB, cpuTextureObjects }`. |

**Options**: `tile` (metres or [x,y]), `tint` (hex), `roughness`, `metalness` (multipliers on the ARM channels), `normalScale`, `aoIntensity`, `env` (envMapIntensity), `vertexColors`, `side`, `transparent`, `opacity`, `alphaTest`, `polygonOffset`, `emissive`, `emissiveIntensity`, `clearcoat`, `clearcoatRoughness`, `repeatX/Y`, `offsetX/Y`, `rotation`, `roughnessClampMin/Max`.
- **`macro` (revision 3)**: `macro: { scale = 0.32, contrast = 0.12, rough = 0.10, moss = 0.0, streak = 0.0, warm = 0.0 }` adds low-frequency fbm brightness drift, rain/weathering streaks, damp moss/algae tint and optional warm sun-bleaching based on world position (no extra textures, no extra draw calls; cached `onBeforeCompile` program). Used on roofs, plaster, block walls, concrete, wood siding, kit block/roof materials and the asphalt road to break visible large-scale tile repetition.

### 2.2 House rules

- **Geometry UVs are in METRES.** The library divides by the scanned physical tile size (`dimensions_mm`): `repeat = 1 / tileMeters`. Pass `tile` to override; pass `tile: 1` if geometry UVs are already in texture-tile units.
- **Colour management**: `diff` is sRGB; `nor_gl` and `arm` (occlusion/roughness/metalness packed) are linear. `map`, `normalMap`, `roughnessMap`, `metalnessMap` (and `aoMap`, which samples the AO channel in r188) are wired automatically.
- **Tint is a linear multiplier** — it can only darken the scan; lighten dark scans with `Materials.clone()` and a linear gain on `mat.color` (as `buildings.js` does for plaster/block).
- **Texture sharing**: base maps are single shared Texture objects. Materials using the default scanned tile reuse them directly (zero clones). Any other transform gets a cached variant keyed `id:map:repeat:offset:rotation` shared by every material with that transform. In three r188 texture clones also share the underlying GPU upload via `Source`, so the GPU cost is one upload per source; `gpuEstimateMB` reports unique-source bytes incl. mip chain.
- **Measured (Scene 01 boot + library check)**: 20/25 sets loaded (60 base maps, 113.7 MB on disk), 141 transform variants, 201 CPU texture objects, `gpuEstimateMB` 847.8 MB (unique sources incl. 4/3 mip factor). 5 lazy sets: `worn_asphalt`, `japanese_zelkova_bark`, `sakura_bark`, `sparse_grass`, `leafy_grass` (verified lazy load + dispose in `docs/library_check.json`).
- Never mutate a cached material in place; use `clone()` (or `get()` with a distinct option set) for per-object changes.

### 2.3 Texture sets (25)

| id | scanned name | tile (physical) | maps shipped | Scene 01 preload | licence / source |
|---|---|---|---|---|---|
| `asphalt_02` | Asphalt 02 | 3.00 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/asphalt_02) |
| `asphalt_06` | Asphalt 06 | 3.00 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/asphalt_06) |
| `worn_asphalt` | Worn Asphalt | 2.00 m | diff, nor_gl, arm | lazy | [CC0-1.0](https://polyhaven.com/a/worn_asphalt) |
| `brushed_concrete` | Brushed Concrete  | 2.50 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/brushed_concrete) |
| `concrete_floor_worn_001` | Concrete Floor Worn 001 | 3.00 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/concrete_floor_worn_001) |
| `concrete_block_wall_03` | Concrete Block Wall 03 | 1.81 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/concrete_block_wall_03) |
| `white_plaster_rough_01` | White Plaster Rough 01 | 1.00 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/white_plaster_rough_01) |
| `worn_plaster_wall` | Worn Plaster Wall | 1.80 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/worn_plaster_wall) |
| `grey_roof_tiles` | Grey Roof Tiles | 3.00 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/grey_roof_tiles) |
| `grey_roof_tiles_02` | Grey Roof Tiles 02 | 1.50 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/grey_roof_tiles_02) |
| `weathered_plank_siding` | Weathered Plank Siding | 1.57 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/weathered_plank_siding) |
| `dark_wooden_planks` | Dark Wooden Planks | 2.00 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/dark_wooden_planks) |
| `japanese_cedar_planks` | Japanese Cedar Planks | 1.13 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/japanese_cedar_planks) |
| `japanese_wooden_wall` | Japanese Wooden Wall | 1.82 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/japanese_wooden_wall) |
| `japanese_zelkova_bark` | Japanese Zelkova Bark | 1.80 m | diff, nor_gl, arm | lazy | [CC0-1.0](https://polyhaven.com/a/japanese_zelkova_bark) |
| `sakura_bark` | Sakura Bark | 1.60 m | diff, nor_gl, arm | lazy | [CC0-1.0](https://polyhaven.com/a/sakura_bark) |
| `farm_soil` | Farm Soil | 2.00 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/farm_soil) |
| `grass_ground` | Grass Ground | 2.51 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/grass_ground) |
| `sparse_grass` | Sparse Grass | 2.00 m | diff, nor_gl, arm | lazy | [CC0-1.0](https://polyhaven.com/a/sparse_grass) |
| `leafy_grass` | Leafy Grass | 2.00 m | diff, nor_gl, arm | lazy | [CC0-1.0](https://polyhaven.com/a/leafy_grass) |
| `gravel_road` | Gravel Road | 2.00 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/gravel_road) |
| `worn_corrugated_iron` | Worn Corrugated Iron | 1.80 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/worn_corrugated_iron) |
| `rusty_painted_metal` | Rusty Painted Metal | 2.20 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/rusty_painted_metal) |
| `painted_metal_shutter` | Painted Metal Shutter | 2.00 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/painted_metal_shutter) |
| `rough_linen` | Rough Linen | 0.27 m | diff, nor_gl, arm | preload | [CC0-1.0](https://polyhaven.com/a/rough_linen) |

## 3. Model Library — `src/library/models.js`

### 3.1 API

| Call | Purpose |
|---|---|
| `await Models.load()` | Reads `models/manifest.json`; creates GLTFLoader + MeshoptDecoder + DRACOLoader (`public/libs/draco/`). |
| `Models.info(slot)`, `Models.lods(slot)`, `Models.has(slot)`, `Models.summary()` | Manifest metadata. |
| `await Models.loadModel(slot, lod = 0)` | Loads & caches the source `THREE.Group` for a slot+LOD. **Do not mutate its materials** (marked `userData.sharedAsset = true`). |
| `await Models.instantiate(slot, { lod, castShadow, receiveShadow, materialVariant, name })` | Cloned instance sharing geometry (and materials unless a variant is given). |
| `Models.materialVariant(slot, lod, key, setupFn)` | Returns `{ materials: Map(orig→clone), list }` of cloned materials cached per key; `setupFn(clone, original, meshName)` runs once per clone. Original cached materials stay untouched; textures stay shared. |
| `Models.safeMaterials(root)` | Clones every material under `root` into a Map without touching the cache. |
| `await Models.createInstanced(slot, { lod, transforms, castShadow, receiveShadow, materialVariant, name })` | Builds one `InstancedMesh` per mesh part (geometry/materials shared). `transforms` = `Matrix4[]` or `{ x, y, z, yaw?, pitch?, roll?, sx?, sy?, sz?, s? }`. Returns `{ group, meshes, count, triangles }`; add `group` to the scene. |
| `Models.dispose(slot, lod?)`, `Models.clearVariants()`, `Models.disposeAll()`, `await Models.preload(list)` | Disposal / preloading. |
| `Models.stats` | `{ loadedModels, cachedTriangles, variants, instances }` (cachedTriangles counts cached geometry once, not per instance). |

### 3.2 Example — instancing + safe variant

```js
import { Models } from './library/models.js';
await Models.load();

// 16 grass clumps with one shared, safely patched material variant (no mutation of the cached GLB material)
const clumps = await Models.createInstanced('grass_clump_set', {
  lod: 2,
  transforms: [{ x: 1, y: 0, z: 5, yaw: 0.4, s: 1.6 }, { x: 1.4, y: 0, z: 6.2, yaw: 2.1, s: 1.3 }],
  castShadow: false,
  materialVariant: {
    key: 'scene-wind',
    setup: (mat, orig, meshName) => { mat.alphaTest = 0.5; mat.side = THREE.DoubleSide; mat.onBeforeCompile = myWindPatch; mat.customProgramCacheKey = () => 'wind-v1'; },
  },
});
scene.add(clumps.group);           // clumps.count, clumps.triangles, clumps.meshes
```

Vegetation uses the same idea in `src/world/vegetation.js` (`extractModelParts()` clones cached GLB materials once per model load into safe variants before patching cutout, wind, backlight, then builds its own `InstancedMesh`es and dequantises `KHR_mesh_quantization` data).
Tested in `docs/library_check.json`: variant does not mutate the cached material; `createInstanced('tree_small_02', lod 2, 3 transforms)` → 3 InstancedMeshes, 42,354 tris; `dispose('tree_small_02', 2)` removes the cached model & variants.

### 3.3 Model slots (18)

| slot | source name | size (W×H×D) | source tris | shipped LODs (triangles / LOD size) | licence | Scene 01 usage |
|---|---|---|---|---|---|---|
| `tree_jacaranda` | Jacaranda Tree | 24.4×19.5×19.2 m | 3,863,832 | L0: 218,829 (7.14 MB); L1: 79,088 (3.39 MB); L2: 37,397 (2.02 MB) | CC0 (Poly Haven) | Scene 01: one mid-distance garden tree (LOD2) with leaf-copy layer |
| `tree_island_01` | Island Tree 01 | 4.8×5.0×4.8 m | 1,599,403 | L0: 215,034 (5.11 MB); L1: 69,381 (2.90 MB); L2: 17,875 (1.54 MB) | CC0 (Poly Haven) | Scene 01: shade heroes + garden/backdrop trees (LOD0/1/2) |
| `tree_island_02` | Island Tree 02 | 4.2×3.4×4.1 m | 1,072,213 | L0: 157,877 (3.87 MB); L1: 48,674 (2.32 MB); L2: 11,760 (1.30 MB) | CC0 (Poly Haven) | Scene 01: shade hero + garden/south-wall trees (LOD0/1/2) |
| `tree_small_02` | Tree Small 02 | 2.9×4.6×4.3 m | 2,062,487 | L0: 179,383 (4.06 MB); L1: 54,740 (2.01 MB); L2: 14,118 (1.26 MB) | CC0 (Poly Haven) | Scene 01: young garden & south-wall trees (LOD1/2) |
| `grass_clump_set` | Grass Medium 02 | 0.4×0.4×0.4 m | 7,842 | L0: 7,842 (0.17 MB); L1: 7,842 (0.17 MB); L2: 2,998 (0.12 MB) | CC0 (Poly Haven) | Scene 01: roadside scanned tussocks (InstancedMesh, LOD0/2) |
| `fern_set` | Fern 02 | 1.0×0.4×0.9 m | 6,232 | L0: 6,232 (0.20 MB) | CC0 (Poly Haven) | Scene 01: leafy bush clusters around walls, gardens, bamboo floor |
| `potted_plant_01` | Potted Plant 01 | 0.6×1.3×0.6 m | 176,226 | L0: 61,008 (1.18 MB); L1: 14,865 (0.70 MB) | CC0 (Poly Haven) | Scene 01: potted plants at House A/B/C & shop forecourt (LOD1) |
| `potted_plant_02` | Potted Plant 02 | 0.7×0.6×0.8 m | 69,806 | L0: 44,683 (0.81 MB); L1: 10,487 (0.51 MB) | CC0 (Poly Haven) | Scene 01: potted plants at House A/B/C & shop forecourt (LOD1) |
| `shrub_03` | Shrub 03 | 0.2×0.4×0.2 m | 8,287 | L0: 8,287 (0.27 MB) | CC0 (Poly Haven) | Scene 01: sprigs inside fern/shrub clusters |
| `shrub_04` | Shrub 04 | 0.6×0.2×0.1 m | 27,327 | L0: 24,999 (0.38 MB) | CC0 (Poly Haven) | Library / showcase only (not placed in Scene 01) |
| `nettle_plant` | Nettle Plant | 0.1×0.2×0.1 m | 31,304 | L0: 19,991 (0.47 MB) | CC0 (Poly Haven) | Scene 01: weeds in garden clusters |
| `grass_bermuda` | Grass Bermuda 01 | 0.1×0.2×0.1 m | 941 | L0: 941 (0.24 MB); L1: 941 (0.24 MB) | CC0 (Poly Haven) | Scene 01: low grass tufts along gutter lips/bunds/cracks |
| `rice_growing` | rice_growing | 1.6×0.8×1.7 m | 127,834 | L0: 127,834 (2.43 MB); L1: 18,635 (0.80 MB); L2: 3,853 (0.41 MB) | CC BY 4.0 (Asia 3D Assets) | Scene 01: near-edge paddy patches (InstancedMesh, LOD1/2, CC BY 4.0) |
| `rice_plants` | rice_plants | 1.6×1.1×1.5 m | 256,752 | L0: 198,836 (4.42 MB); L1: 49,667 (2.18 MB) | CC BY 4.0 (Asia 3D Assets) | Library / showcase only (not placed in Scene 01) |
| `bamboo_clump` | bamboo_clump | 6.7×8.4×6.2 m | 55,664 | L0: 55,664 (1.28 MB); L1: 37,820 (1.12 MB) | CC BY 4.0 (Asia 3D Assets) | Scene 01: bamboo grove behind House B/C (3 clumps, CC BY 4.0) |
| `plastic_stool` | plastic_stool | 0.4×0.5×0.4 m | 18,598 | L0: 18,598 (0.41 MB) | CC BY 4.0 (Asia 3D Assets) | Scene 01: shop forecourt stools (2 instances, CC BY 4.0) |
| `tree_fir_01` | Fir Tree 01 | 6.8×18.9×6.5 m | 6,982,937 | L0: 248,581 (9.09 MB); L1: 83,953 (4.58 MB); L2: 21,962 (2.20 MB) | CC0 (Poly Haven) | Scene 01: conifer sentinels/backdrop (sub-trees fir_a/b/c; LOD1 near, LOD2 far) |
| `tree_pine_sapling` | Pine Sapling Small | 0.8×1.3×0.8 m | 398,144 | L0: 130,114 (3.07 MB); L1: 41,850 (1.71 MB); L2: 10,642 (1.00 MB) | CC0 (Poly Haven) | Scene 01: Japanese red-pine accents in gardens (scaled 3.9–4.2×; LOD1) |

LOD guidance: LOD0 for 2–4 hero assets near the camera, LOD1 for most near/mid trees and props, LOD2 for mid/far and shadowless far foliage. Scene 01 loads 27 slot+LOD combinations (~1.26 M cached geometry triangles; instancing multiplies instances, not memory).

## 4. Environment presets — `src/library/environment.js` + `src/core/sky.js`

`LIGHTING_PRESETS` drives sky shader colours, sun direction/intensity/colour, hemisphere fill, IBL weight, exposure, fog colour/density, cloud amount and post parameters.

| preset | intent | sun direction (x,y,z) | sun / hemi / env intensity | exposure | fog density | post {heat, vignette, grain, bloom, memory} |
|---|---|---|---|---|---|---|
| `present` | Scene 01 midsummer afternoon | −0.62, 0.74, 0.30 | 4.4 / 0.72 / 0.9 | 1.06 | 0.0024 | 1.0, 0.30, 0.022, 0.10, 0 |
| `memory` | Scene 01 late-afternoon memory | −0.82, 0.33, 0.47 | 3.7 / 0.42 / 0.58 | 1.04 | 0.0040 | 0.7, 0.44, 0.022, 0.26, 1.0 |
| `morning` | future scenes | 0.70, 0.42, −0.45 | 3.3 / 0.70 / 0.8 | 1.02 | 0.0032 | 0.3, 0.28, 0.02, 0.10, 0 |
| `overcast` | future scenes | −0.35, 0.86, 0.25 | 1.1 / 1.05 / 1.0 | 1.00 | 0.0045 | 0.0, 0.26, 0.02, 0.08, 0 |
| `dusk` | future scenes | −0.72, 0.06, 0.62 | 1.2 / 0.32 / 0.4 | 1.05 | 0.0050 | 0.0, 0.42, 0.025, 0.22, 0 |
| `night` | future scenes | 0.30, 0.55, −0.55 | 0.35 / 0.16 / 0.25 | 1.15 | 0.0050 | 0.0, 0.45, 0.03, 0.20, 0 |

Sky API: `sky.setPresets(fromName, toName, { blend, snap, target })`, `sky.snapPreset(name)`, Scene 01 helpers `sky.setMemoryTarget(v)` / `sky.snapMemory(v)`, plus `sky.blend`, `sky.sun`, `sky.hemi`, `sky.fog`, `sky.uniforms`, `sky.update(camera, time, dt)`, `sky.refreshEnv()`. The PMREM environment map is re-rendered from the sky shader on preset snaps.

## 5. Wind & vegetation systems — `src/world/vegetation.js`

- Exports `windUniforms { uTime, uWindStrength, uWindDir }` and `async createVegetation(scene) → { group, update(time, dt), stats }`.
- Scanned trees/ground plants: cutout materials (`alphaTest` 0.30–0.52, `DoubleSide`, `depthWrite`), alpha-tested shadows on LOD0/1 trees, wind sway + per-card flutter + subtle backlit rim (`attachScanWind`), world-position phase for instanced plants; ground plants get gentle self-fill emissive so they do not crush to black in gutter shade.
- 48 scanned trees: 2 `tree_island_01` / `tree_island_02` LOD0 shade heroes, `tree_island_01/02` & `tree_small_02` LOD1/2 garden/south-wall/backdrop trees, one `tree_jacaranda` LOD2, 10 `tree_fir_01` conifer placements (LOD1/2), 4 `tree_pine_sapling` pine accents (LOD1), 3 `bamboo_clump` clumps.
- **Leaf-copy densification**: 14 broadleaf trees receive one additional leaf-only `InstancedMesh` layer (rotated/offset/scaled copy of the tree's own scanned leaf geometry, tinted darker inside / lighter outside, no extra shadow pass). Raw vegetation geometry ≈ 2.8 M triangles; far belts/vista (136 trees, 29 k leaf cards) remain card LODs.
- Ground cover: scanned `grass_clump_set`, `grass_bermuda`, `fern_set`, `shrub_03`, `nettle_plant` instanced clusters + 67 `rice_growing` patches (4 LOD1 + LOD2) along near paddy edges over deeper-green card rice bulk.
- Hydrangea spheres are disabled. Scene 01 keeps its card far-belt shadowless layer and LOD scheme to stay at 60 fps.
- **Revision 3 additions**: 5 near/far `tree_fir_01` placements upgraded LOD2→LOD1 for dense conifer silhouettes; 5 young `tree_small_02` saplings; wider scanned background belts south of House A, mid-garden and west/north-west behind House C; leaf-copy layers now carry per-copy non-uniform scale jitter. Valley-side forested ridge meshes (`createSideHills()` in terrain.js) close the western/eastern horizon. Yard ground dressing lives in `src/world/grounds.js` (`createGrounds(scene)` boot stage) — organic scanned-material ground patches, stepping-stone paths, fenced kitchen garden with crops, firewood, fallen leaves/pebbles/twigs and clustered understory groups using the same safe material-variant approach. See `docs/09-visual-refinement.md`.
- **Revision 3 additions**: 5 near/far `tree_fir_01` placements upgraded LOD2→LOD1 for dense conifer silhouettes; 5 young `tree_small_02` saplings; wider scanned background belts south of House A, mid-garden and west/north-west behind House C; leaf-copy layers now carry per-copy non-uniform scale jitter. Valley-side forested ridge meshes (`createSideHills()` in terrain.js) close the western/eastern horizon. Yard ground dressing lives in `src/world/grounds.js` (`createGrounds(scene)` boot stage) — organic scanned-material ground patches, stepping-stone paths, fenced kitchen garden with crops, firewood, fallen leaves/pebbles/twigs and ~55 clustered understory groups using the same safe material-variant approach. See `docs/09-visual-refinement.md`.

## 6. Spatial audio — `src/audio/soundscape.js`

Recorded layers in `public/assets/audio/` (Ogg Vorbis primary, MP3 fallback, decoded via `fetch → decodeAudioData`, graceful synth-only fallback):

| layer | role | duration (s) | licence | author | source |
|---|---|---|---|---|---|
| `cicada_chorus_loop` | cicada_chorus | 44 | CC BY 2.1 JP | ISAKA Yoji (cory), Wikimedia Commons user Cory | [Aburazemi 07z7315.ogg](https://commons.wikimedia.org/wiki/File:Aburazemi_07z7315.ogg) |
| `cicada_minmin_loop` | cicada_minmin | 16 | CC BY-SA 4.0 | Vitalie Ciubotaru | [Singing cicada audio.ogg](https://commons.wikimedia.org/wiki/File:Singing_cicada_audio.ogg) |
| `wind_leaves_loop` | wind_leaves | 36.5 | CC BY-SA 4.0 | Robert EA Harvey | [Bourne woods Birdsong breezy day 2020-06-28 0811 01.mp3](https://commons.wikimedia.org/wiki/File:Bourne_woods_Birdsong_breezy_day_2020-06-28_0811_01.mp3) |
| `breeze_birds_loop` | breeze_birds | 21 | Public domain (PD-author / PDSounds) | ezwa (PDSounds record 129; transferred to Commons by Fa) | [Gentle breeze and birds singing.ogg](https://commons.wikimedia.org/wiki/File:Gentle_breeze_and_birds_singing.ogg) |
| `bird_hototogisu` | bird_hototogisu | 6.27 | CC BY 2.1 JP | ISAKA Yoji (cory), Wikimedia Commons user Cory | [Hototogisu 07b8051.ogg](https://commons.wikimedia.org/wiki/File:Hototogisu_07b8051.ogg) |
| `bird_uguisu` | bird_uguisu | 1.4 | CC BY 2.1 JP | Jnn, Wikimedia Commons user Jnn | [Uguisu5740 cu.ogg](https://commons.wikimedia.org/wiki/File:Uguisu5740_cu.ogg) |

Synthesised layers kept in `soundscape.js`: abura-zemi/minmin/kana textures (reduced when recordings load), breeze + leaf rustle, garden birds, spatial pole hum (100/200 Hz + faint 50 Hz, HRTF panners on nearest two poles), vending-machine compressor hum (panner at vending position), procedural footsteps on asphalt/concrete/metal, and the memory mix (Fmaj7→Cmaj7/E→Am7→G6 pad, freewheel ticks, bell pings).

API: `new Soundscape()`, `await start()` (from a user gesture), `configure({ vending, poles })`, `update(dt, listener)`, `footstep(surface, speed)`, `enterMemory()`, `exitMemory()`, `setMasterVolume(v)`, `setMuted(b)`, `stop()`, `isRunning`, `recordedState`, `getOutputTap()`.

Memory mix calibration (headed Chromium, real audio output, `tools/audio_capture.mjs` → `docs/audio/audio_capture.json`): pad gain 0.098, bell 0.13, tick 0.18; cicadas duck −5.8 dB with low-pass 4200 Hz; measured **ambient RMS -18.97 dBFS / peak -4.59 dBFS**, **memory RMS -25.12 dBFS / peak -10.71 dBFS**; AudioContext running at 48 kHz (baseLatency 0.01s, outputLatency 0.04s); 6/6 recorded layers loaded. Live recording: `docs/audio/scene01_soundscape.webm` (opus stereo, 553 KB, ambient walk + footsteps + full memory entry). Tuning constants: `REC_GAINS`, `REC_SYNTH_MIX`, `REC_MEMORY_MIX`, `REC_BIRD_GAP`, `REC_BIRD_FIRST`, `_buildMemory()`.

## 7. Architecture kit — `src/library/architecture.js`

Exports: `buildBlockWall`, `buildPlasterWall`, `buildGableWall`, `buildKawaraRoof`, `buildSlidingWindow`, `buildSlidingDoor`, `buildEngawa`, `buildRainGutter`, `buildCorrugatedAwning`, `buildEaveRafters`, `wallCollider`, plus `KIT_COMPONENTS`, `KIT_NOTES`, `SCAN_TILE`, `FRAME_STYLES`, `frameMaterial`, `glassMaterial`, `GeoBatch`, `projectBoxUV`.

| Component | What it builds | Scene 01 production usage |
|---|---|---|
| `buildBlockWall` | CMU wall (0.39×0.19 m scanned courses, cool-grey gain, cap stones, pilasters, footing, damp/moss base); straight, `curve: { zMin, zMax, lateral, roadX }`, explicit `transforms[]`, or gate-pillar mode | Left wall z 1.0–34.5 lat −2.95 h 1.35; right wall z 15.2–36.0 lat 3.05 h 0.85; gate return wall z 15.2 lat 3.24–5.24 h 1.1; gate pillar lat 3.05 h 1.26 |
| `buildPlasterWall` | Box/shell wall with scanned plaster, metre UVs, optional vertex colour | House C plinth + plaster shell |
| `buildGableWall` | Triangular gable end with matched plaster/wood material | House C gable ends |
| `buildKawaraRoof` | Gable/shed roof: scanned kawara tiles (0.30×0.25 m), individual eave tile ends, ridge + onigawara caps, verge tiles, rafters, fascia/soffit | House C roof; 3 distant filler-house roofs |
| `buildSlidingWindow` | Aluminium frame + mullions + physical glass + optional pleated curtain + sill | House C (5 windows); filler-house windows |
| `buildSlidingDoor` | Multi-panel sliding door with optional frosted glass | House C front entrance; filler-house doors |
| `buildRainGutter` | Half-round gutter, brackets, optional downpipe with elbow/shoe/straps | House C road-side eave gutter + downpipe |
| `wallCollider` | Collider helper matching wall curves | Left/right/gate wall colliders (Scene 01 total 45 colliders unchanged) |
| `buildEngawa`, `buildCorrugatedAwning`, `buildEaveRafters` | Veranda deck, corrugated/fabric awning, rafter array | Showcase / standalone — Scene 01 keeps its existing House B veranda, shop awning and rafters |

House A, House B and the shop main structures remain on the original Scene 01 construction pipeline (preserved); §8 of `docs/08-upgrade-report.md` records the integration QA. Showcase: `library.html#kit` assembles the kit into a test façade.

## 8. Hero bicycle — `src/world/bicycle.js`

`buildBicycle({ frameColor, basket, fenders, frameStyle, detail: 'standard' | 'hero' }) → { group, wheels: { front, rear }, crank, pedals, handlebar, handlebarSteer, seat, kickstand, materials, setCrankAngle(a), setWheelAngle(a) }`; `createParkedBicycle(opts) → { group, built }` (hero detail, leaning pose at `BIKE_POS`, rotation.z ≈ +0.16, order YXZ). `BIKE` dimension table is unchanged and shared with `riders.js` / `memory.js`.

- **standard** (default; memory riders): 55,576 tris, ~29 ms build. **hero** (parked interactive bicycle): 131,326 tris, ~46–51 ms build.
- Parts: lugged step-through frame with clearcoat paint + SAKURA badge, headset cups, chainguard + sticker; 44T toothed chainring, 16T cog, individual chain links, crank arms, caged pedals with reflectors; 26×1⅜ tyres with tread normal/roughness + sidewall lettering, box rims, 32 spokes/nipples (hero), flanged hubs, valves, reflectors; calipers, pads, ferrules, cable housings, levers, grips, bell; shaped vinyl saddle with piping/tacks/springs, seatpost + clamp; fenders with rolled edges/stays/rivets, rear rack with spring clamp, wire basket with brackets, dynamo lamp + bottle dynamo, kickstand, plate, reflectors, subtle rust specks. Materials: 23 (paint clearcoat, chrome/alloy/steel, rubber tyres, grip, saddle vinyl, cable, reflectors, glass lens, rust, badge/plate/sticker).

## 9. Asset pipeline — `tools/assets/`

1. `node tools/assets/fetch_assets.mjs [textures|models|all]` — downloads curated CC0 Poly Haven sets/models + CC-BY Asia 3D Assets hero GLBs into `%TEMP%/tshd-assets-src` with `meta.json` (source, author, licence, dimensions); skips files already present.
2. `node tools/assets/optimize_models.mjs [slot,...|models|textures]` — publishes textures (drops `disp`) and converts models: read → weld → prune → meshoptimizer simplify to target triangle budgets → prune/dedup → WebP textures (80 quality, resize) → quantize → EXT_meshopt_compression → `public/assets/models/<slot>/<slot>_lodN.glb` + `manifest.json`.
   - Examples: tree_jacaranda 3.86 M → 218,829 / 79,088 / 37,397; tree_island_01 1.60 M → 215,034 / 69,381 / 17,875; tree_small_02 2.06 M → 179,383 / 54,740 / 14,118; tree_fir_01 6.98 M → 248,581 / 83,953 / 21,962; tree_pine_sapling 398 k → 130,114 / 41,850 / 10,642; Asia rice_growing 127,834 → 127,834 / 18,635 / 3,853.

## 10. How a new scene consumes the library

```js
import * as THREE from 'three';
import { Materials } from './library/materials.js';
import { Models } from './library/models.js';
import { LIGHTING_PRESETS } from './library/environment.js';
import { buildBlockWall, buildKawaraRoof, buildSlidingWindow } from './library/architecture.js';

await Materials.load({ anisotropy: renderer.capabilities.getMaxAnisotropy(), preload: ['asphalt_02', 'brushed_concrete', 'white_plaster_rough_01', 'grey_roof_tiles'] });
await Models.load();
sky.setPresets('present', 'morning', { blend: 0, target: 1 });          // or sky.snapPreset('morning')

const wall = buildBlockWall({ curve: { zMin: 0, zMax: 20, lateral: -3, roadX }, height: 1.35 });
const roof = buildKawaraRoof({ width: 9, depth: 7.5, pitchDeg: 25, overhang: 0.62 });
const win  = buildSlidingWindow({ width: 1.6, height: 1.2, curtain: true });
const mat  = Materials.get('asphalt_02', { vertexColors: true });          // UVs in metres
const trees = await Models.createInstanced('tree_small_02', { lod: 2, transforms: [{ x: 4, y: 0, z: -6, yaw: 1.2, s: 1.4 }] });
scene.add(wall, roof, win, trees.group);
// leaving the scene: Materials.releaseUnused(nextSceneTextureIds); Models.disposeAll();
```

## 11. Provenance & licences

- **Poly Haven** — 25 texture sets + 14 models, CC0 1.0 (credited voluntarily; per-asset source in manifests and `docs/06-asset-sources.md`).
- **"Asia 3D Assets" by PandhuWibowo** — https://github.com/PandhuWibowo/asia-3d-assets — CC BY 4.0; models `rice_growing`, `rice_plants`, `bamboo_clump`, `plastic_stool` converted/optimised. Attribution in-app and in `docs/licenses/ATTRIBUTION.md`.
- **Audio** — Wikimedia Commons: CC BY 2.1 JP (abura-zemi, hototogisu, uguisu), CC BY-SA 4.0 (minmin-zemi, wind/leaves loop — derivatives distributed under CC BY-SA 4.0), public domain (garden breeze/birds). Per-file credits/edits in `docs/licenses/AUDIO_ATTRIBUTION.md` and `public/assets/audio/manifest.json`.
- **Code** — three.js MIT, Vite MIT, @gltf-transform MIT, Playwright Apache-2.0; fonts Google Fonts OFL (optional).
- No AI-generated imagery or audio is used.

## 12. Verification snapshot (see `docs/performance.json`, `docs/library_check.json`, `docs/audio/audio_capture.json`)

GPU frame time measured with `EXT_disjoint_timer_query_webgl2` around the full render call (shadows + scene + post), vsync FPS via rAF; RTX 5060 Ti, Chromium 1260 headless D3D11.

| viewport / DPR | vsync FPS (wide) | GPU median wide (post ON) | GPU median wide (post OFF) | GPU median bicycle | GPU median memory | draw calls / triangles (wide) |
|---|---|---|---|---|---|---|
| 1600x900 @1.0 | 60.01 | 6.13 ms (p95 7.3) | 5.34 ms | 6.28 ms | 6.42 ms | 921 / 4.52 M |
| 1920x1080 @1.0 | 60.14 | 6.33 ms (p95 7.38) | 5.27 ms | 6.11 ms | 6.82 ms | 921 / 4.52 M |
| 1600x900 @1.5 (2400x1350) | 60.03 | 6.6 ms (p95 7.97) | 5.35 ms | 6.33 ms | 7.09 ms | 921 / 4.52 M |

- Console errors/warnings: 0 across perf, closeups, shoot, qa, audio capture, showcase views and library check.
- Close-ups: `docs/closeups/` — 49 processed stills (wide, road, walls, houses, shop, vending, bicycle, vegetation, infrastructure, water, 9 first-person eye-level shots, memory + return) and 23 post-off `_raw` comparisons + `42_memory_mid_raw.png`.
- Library check (`docs/library_check.json`): lazy load 20→21→20 sets, dispose set, base texture sharing, variant cache delta 3, releaseUnused, safe variant original untouched, instancing 3 meshes / 42,354 tris, dispose slot/LOD removes cache & variants; issues [].
- Audio capture (`docs/audio/audio_capture.json`): headed Chromium, real output, 6/6 layers, ambient -18.97 dBFS RMS, memory -25.12 dBFS RMS, 0 issues.
- Showcase (`library.html` production build): materials/models/kit/wind views load with 0 console issues.
