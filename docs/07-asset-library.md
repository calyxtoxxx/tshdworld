# 07 — Reusable Asset Library (technical reference)

**Scope.** This document describes the reusable foundation that Scene 01 and every later scene
consume: `src/library/` (materials, models, environment presets, architecture kit), the shared
sky, wind and sound contracts, the asset pipeline, and the `library.html` showcase page. It is a
technical reference, not a milestone log; provenance research and licence texts live in
[`06-asset-sources.md`](06-asset-sources.md) and [`licenses/ATTRIBUTION.md`](licenses/ATTRIBUTION.md).

All numbers were read from the published manifests and from live runs on **2026-12-28**
(`public/assets/textures/manifest.json`, `public/assets/models/manifest.json`).
Shorthand API reference for day-to-day work: [`src/library/README.md`](../src/library/README.md).

| Piece | File(s) | Role |
|---|---|---|
| Material library | `src/library/materials.js` | 25 scanned Poly Haven CC0 PBR sets, metre-UV materials, caching, fallback |
| Model library | `src/library/models.js` | 16 GLB slots, 33 LOD files (Meshopt + WebP + Draco decoder), LOD selection, cloning |
| Environment presets | `src/library/environment.js` | 6 lighting presets (sky, sun, hemi, IBL, exposure, fog, post) |
| Sky / IBL runtime | `src/core/sky.js` | Sky dome shader, sun + shadows, hemisphere, PMREM env, fog, preset switching |
| Architecture kit | `src/library/architecture.js` | 8 Japanese rural building components + `KIT_COMPONENTS` catalogue |
| Wind | `src/world/vegetation.js` | `windUniforms` + procedural wind shaders (scanned GLBs patched the same way) |
| Spatial audio | `src/audio/soundscape.js` | Procedural WebAudio soundscape, spatial sources, memory layer, footsteps |
| Showcase | `library.html`, `src/library/showcase.js` | Live catalogue: swatches, model turntable, kit façade, wind grove |
| Pipeline | `tools/assets/fetch_assets.mjs`, `tools/assets/optimize_models.mjs` | Source download → textures + multi-LOD GLBs + manifests |

---

## 1. Folder layout

```text
public/assets/
  textures/                                 25 sets × {diff,nor_gl,arm}.jpg + meta.json, manifest.json, ATTRIBUTION.md
    manifest.json                           25 entries: id, name, resolution, license, source, authors, dimensions_mm, maps
  models/                                   16 slots × <slot>_lodN.glb + meta.json, manifest.json
    manifest.json                           { generated, models[16] }
  audio/                                    does not exist — audio is 100 % procedural (no files shipped)
public/libs/draco/                         Draco WASM decoder (draco_decoder.wasm, draco_wasm_wrapper.js) used by Models.load()
src/library/
  materials.js  models.js  environment.js  architecture.js  showcase.js  README.md
src/core/sky.js  src/core/rng.js
src/world/vegetation.js                     exports windUniforms (+ procedural foliage)
src/audio/soundscape.js
library.html                                separate Vite HTML entry (showcase page)
tools/assets/fetch_assets.mjs  tools/assets/optimize_models.mjs
```

Published asset payload: **124.1 MB** textures (75 JPG files) + **55.5 MB** models (33 GLBs).

---

## 2. Material library

### 2.1 API

```js
import { Materials } from './library/materials.js';
await Materials.load({ anisotropy: 8 });        // fetch manifest + every map; idempotent
const mat = Materials.get('worn_plaster_wall', { tint: 0xece4d6, env: 0.55 });   // cached material
const fresh = Materials.clone('rough_linen', { side: THREE.DoubleSide });         // uncached variant
Materials.has(id); Materials.info(id); Materials.tileSize(id, override); Materials.summary();
```

`get(id, opts)` builds a `MeshStandardMaterial` (a `MeshPhysicalMaterial` when `clearcoat` is
set) from the set's `diff` (map), `nor_gl` (normalMap) and `arm` (aoMap + roughnessMap +
metalnessMap at 1.0) and caches it under `id + '|' + JSON.stringify(opts)`.

| Option | Default | Meaning |
|---|---|---|
| `tile` | scan size (`tileSize(id)`) | number or `[x, y]` **metres per full texture repeat** → `repeat = 1 / tile` |
| `tint` | `0xffffff` | albedo multiplier (`color`) |
| `roughness` / `metalness` | `1.0` | scalar override/multiplier on the ARM channels |
| `roughnessClampMin` / `roughnessClampMax` | — | canvas clamp of the ARM green channel (copy) |
| `normalScale`, `aoIntensity` | `1.0`, `1.0` | normal strength / AO map intensity |
| `env` | `0.7` | `envMapIntensity` |
| `vertexColors` | `false` | multiply by geometry colour attribute |
| `side` | `FrontSide` | face culling |
| `transparent`, `opacity`, `alphaTest` | — | cut-outs / blending |
| `polygonOffset` | `false` | decal offset (−1, −1) |
| `emissive`, `emissiveIntensity` | — | emissive term |
| `clearcoat`, `clearcoatRoughness` | — | switches to `MeshPhysicalMaterial` |
| `repeatX`, `repeatY`, `offsetX`, `offsetY`, `rotation` | `1, 1, 0, 0, 0` | extra UV transform on top of `repeat = 1/tile` |

### 2.2 UV-in-metres / texel-density standard

Every UV in the project is authored in **metres of surface**. `Materials` maps one UV unit to one
metre by setting `repeat = 1 / tile`; `tile` is the scan's real size from `dimensions_mm`. A
1.81 m `concrete_block_wall_03` set therefore repeats every 1.81 m on a wall, and a 3 m
`grey_roof_tiles` set repeats every 3 m on a roof, with no per-mesh scaling. Texel density is
uniform per scan: 2048 px / 3 m ≈ 683 px/m, 1024 px / 1.13 m ≈ 906 px/m.

Corrections when the scan's native size does not match the building module (`SCAN_TILE` in
`architecture.js`):

| Material | Native tile | Kit tile | Result |
|---|---|---|---|
| `concrete_block_wall_03` | 1.81 × 1.81 m | 1.95 × 1.14 m | 5 blocks × 6 courses per tile → 0.39 × 0.19 m CMU blocks |
| `grey_roof_tiles` | 3.00 × 3.00 m | `[tileColumns × pitchX, 3.00]` m (≈ 4.74–4.8 × 3.0) | 16 columns × 10 courses per tile → ~0.30 m tile pitch and 0.30 m exposure |
| `grey_roof_tiles_02` | 1.50 × 1.50 m | 1.65 × 1.50 m | 10 × 11 tiles → 0.165 m columns, 0.136 m courses |
| `worn_corrugated_iron` | 1.80 × 1.80 m | 1.22 × 1.80 m | 16 ribs per tile → ~76 mm corrugation pitch |

### 2.3 Colour management

* `diff.jpg` → `SRGBColorSpace`; `nor_gl.jpg` (OpenGL, +Y up) and `arm.jpg` (R = AO, G = roughness,
  B = metalness) → `NoColorSpace` (linear).
* `RepeatWrapping` on both axes, anisotropy set at load (default 8, clamped by the caller against
  `renderer.capabilities.getMaxAnisotropy()`).
* Renderer: `ACESFilmicToneMapping`, `outputColorSpace = SRGBColorSpace`, physically based light
  units (three r155+). `createSky` drives `renderer.toneMappingExposure` and
  `scene.environmentIntensity` from the active preset.
* Manifest maps are exactly `diff`, `nor_gl`, `arm` (the pipeline no longer publishes `disp.jpg`).

### 2.4 Published texture sets (25, all CC0 1.0, source `https://polyhaven.com/a/<id>`)

| id | px | scan tile (m) | disk (MB) | GPU est. (MB) | authors | typical use |
|---|---|---|---|---|---|---|
| `asphalt_02` | 2048² | 3.00 × 3.00 | 8.9 | 64 | Rob Tuytel | primary road asphalt |
| `asphalt_06` | 1024² | 3.00 × 3.00 | 2.0 | 16 | Jan Martens | crossroad, driveways, forecourt |
| `worn_asphalt` | 1024² | 2.00 × 2.00 | 3.4 | 16 | Amal Kumar | road edges, patches, decay |
| `brushed_concrete` | 2048² | 2.50 × 2.50 | 10.3 | 64 | Dario Barresi, Dimitrios Savva | gutters, kerbs, slabs, aprons, wall footings/caps |
| `concrete_floor_worn_001` | 1024² | 3.00 × 3.00 | 0.4 | 16 | Dimitrios Savva, Rico Cilliers | worn concrete floors, thresholds |
| `concrete_block_wall_03` | 2048² | 1.81 × 1.81 | 8.0 | 64 | Charlotte Baglioni | CMU block walls (kit tile 1.95 × 1.14) |
| `white_plaster_rough_01` | 2048² | 1.00 × 1.00 | 5.3 | 64 | Rob Tuytel | white plaster walls |
| `worn_plaster_wall` | 2048² | 1.80 × 1.80 | 7.3 | 64 | Dimitrios Savva | weathered plaster, older houses |
| `grey_roof_tiles` | 2048² | 3.00 × 3.00 | 3.9 | 64 | Rob Tuytel | kawara roofs (kit tile ≈ 4.74–4.8 × 3.0) |
| `grey_roof_tiles_02` | 1024² | 1.50 × 1.50 | 1.1 | 16 | Rob Tuytel | small-tile roof variant (kit tile 1.65 × 1.50) |
| `weathered_plank_siding` | 2048² | 1.57 × 1.57 | 6.4 | 64 | Dimitrios Savva | timber siding, sheds, fences |
| `dark_wooden_planks` | 2048² | 2.00 × 2.00 | 8.6 | 64 | Amal Kumar | eaves, fascia, trims, door/frame timber |
| `japanese_cedar_planks` | 1024² | 1.13 × 1.13 | 2.0 | 16 | Charlotte Baglioni, Rico Cilliers | engawa decks, interior floors |
| `japanese_wooden_wall` | 1024² | 1.82 × 1.82 | 1.6 | 16 | Charlotte Baglioni | overlapping-plank exterior walls |
| `japanese_zelkova_bark` | 1024² | 1.80 × 1.80 |2.6 | 16 | Charlotte Baglioni | procedural / backdrop trunks |
| `sakura_bark` | 1024² | 1.60 × 1.60 | 2.9 | 16 | Charlotte Baglioni | second bark variant |
| `farm_soil` | 2048² | 2.00 × 2.00 | 12.0 | 64 | Amal Kumar | paddy soil, field earth |
| `grass_ground` | 2048² | 2.51 × 2.51 | 13.0 | 64 | Charlotte Baglioni | dry-grass ground base |
| `sparse_grass` | 1024² | 2.00 × 2.00 | 3.2 | 16 | Amal Kumar | road verges, bunds, wall bases |
| `leafy_grass` | 1024² | 2.00 × 2.00 | 3.5 | 16 | Charlotte Baglioni | lush verge / wetter ground |
| `gravel_road` | 1024² | 2.00 × 2.00 | 1.9 | 16 | Amal Kumar | shoulders, driveways, tracks |
| `worn_corrugated_iron` | 2048² | 1.80 × 1.80 | 9.9 | 64 | Jenelle van Heerden, Dimitrios Savva | corrugated roofs / awnings (kit tile 1.22 × 1.80) |
| `rusty_painted_metal` | 1024² | 2.20 × 2.20 | 1.3 | 16 | Amal Kumar | guardrail posts, brackets, hardware |
| `painted_metal_shutter` | 1024² | 2.00 × 2.00 | 1.9 | 16 | Dario Barresi, Rico Cilliers, Charlotte Baglioni | roller shutters, metal casings |
| `rough_linen` | 1024×1026 | 0.27 × 0.27 | 2.8 | 16 | colormass, Rico Cilliers | curtains, awnings, cloth |

Total: **124.1 MB on disk**; **11 sets at 2K + 14 sets at 1K**; GPU estimate ≈ **928 MiB** if all
25 sets are drawn at once (64 MiB per 2K set, 16 MiB per 1K set with mip chains).

### 2.5 Adding new materials (pipeline)

1. `tools/assets/fetch_assets.mjs` — add `['<polyhaven_id>', '1k' | '2k']` to `TEXTURES`.
2. `node tools/assets/fetch_assets.mjs` → `%TEMP%/tshd-assets-src/textures/<id>/{diff,nor_gl,arm,disp}.jpg`
   plus the source `manifest.json`.
3. `node tools/assets/optimize_models.mjs textures` (`publishTextures()`) → copies the maps and
   writes `meta.json` into `public/assets/textures/<id>/`, rewrites
   `public/assets/textures/manifest.json` and `ATTRIBUTION.md`.
4. Use `Materials.get('<id>', opts)`. `Materials.tileSize()` picks up the new `dimensions_mm`
   automatically; add a correction entry in `SCAN_TILE` only if the building module needs it.
5. Record the asset in `docs/licenses/ATTRIBUTION.md` (§2.1 textures) and `docs/06-asset-sources.md`.

### 2.6 Fallback behaviour

* `Materials.get(unknownId)` → `console.warn` + `MeshStandardMaterial({ color: 0x888888, roughness: 0.9 })`
  (cached under the same key, so load the library first).
* A map that fails to download → `Promise.allSettled` collects it, one `console.warn` lists the
  failure count; the material is still built from the remaining maps.
* Manifest missing → `load()` rejects; the main app catches it and continues with procedural
  materials.
* Renderer without WebGL2 → the showcase shows the error in the loader and sets
  `window.__SHOWCASE__.error`.

### 2.7 Performance notes (texture memory)

Uploads are lazy (first render of a material). Each rendered material holds **three uncompressed
RGBA8 textures with full mip chains**: 2048² × 4 bytes × 4/3 ≈ **21.3 MiB per map → 64 MiB per 2K
set**; 1024² → **16 MiB per 1K set**. With all 25 sets visible (the showcase Materials view):
11 × 64 + 14 × 16 = **≈ 928 MiB VRAM**. A typical scene uses 8–15 sets. Keep variants (`tint`,
`tile` → cloned texture objects that upload separately) to a minimum and reuse 1K sets for
secondary surfaces. KTX2/Basis compression is the main lever if VRAM becomes tight.

---

## 3. Model library

### 3.1 API

```js
import { Models } from './library/models.js';
await Models.load();                                             // manifest + GLTFLoader + MeshoptDecoder
const lods = Models.lods('tree_island_01');                      // [{ file, triangles, bytes, ratio }]
const src  = await Models.loadModel('tree_island_01', 1);        // cached source scene
const tree = await Models.instantiate('tree_island_01', { lod: 1, castShadow: true, receiveShadow: true });
```

`loadModel` sets `castShadow/receiveShadow` and `material.envMapIntensity = entry.envIntensity`
(0.45) on every mesh. `instantiate` returns `src.clone(true)` — clones share geometry and
materials. The cache key is the LOD file name.

### 3.2 Manifest schema

```json
{
  "generated": "2026-12-28T17:33:11.440Z",
  "models": [{
    "slot": "tree_island_01",
    "name": "Island Tree 01",
    "license": "CC0-1.0",
    "source": "https://polyhaven.com/a/island_tree_01",
    "authors": ["Rob Tuytel", "Rico Cilliers"],
    "attribution": null,
    "source_polycount": 3729692,
    "source_triangles": 1599403,
    "bounds": { "min": [-2.3444, -0.0203, -2.5835], "max": [2.4107, 5.0071, 2.2341] },
    "lods": [
      { "file": "tree_island_01_lod0.glb", "triangles": 215034, "bytes": 5356628, "ratio": 0.1344 },
      { "file": "tree_island_01_lod1.glb", "triangles": 69381,  "bytes": 3045212, "ratio": 0.0434 },
      { "file": "tree_island_01_lod2.glb", "triangles": 17875,  "bytes": 1618680, "ratio": 0.0112 }
    ],
    "envIntensity": 0.45
  }]
}
```

`bounds` = min/max in model metres (X, Y, Z) after optimisation. `source_polycount` is the
upstream polygon count where known; `source_triangles` is measured on our decoded source file.
`ratio` = triangles / `source_triangles`. CC BY entries carry the full `attribution` string.

### 3.3 LOD table — all 16 slots

| Slot | Licence | Source tris | Real bounds X × Y × Z (m) | LODs: triangles / MiB / ratio |
|---|---|---|---|---|
| `tree_jacaranda` | CC0-1.0 | 3,863,832 | 24.42 × 19.47 × 19.15 | LOD0 218,829 / 7.14 / 5.66 % · LOD1 79,088 / 3.39 / 2.05 % · LOD2 37,397 / 2.02 / 0.97 % |
| `tree_island_01` | CC0-1.0 | 1,599,403 | 4.76 × 5.03 × 4.82 | LOD0 215,034 / 5.11 / 13.44 % · LOD1 69,381 / 2.90 / 4.34 % · LOD2 17,875 / 1.54 / 1.12 % |
| `tree_island_02` | CC0-1.0 | 1,072,213 | 4.21 × 3.41 × 4.07 | LOD0 157,877 / 3.87 / 14.72 % · LOD1 48,674 / 2.32 / 4.54 % · LOD2 11,760 / 1.30 / 1.10 % |
| `tree_small_02` | CC0-1.0 | 2,062,487 | 2.92 × 4.56 × 4.29 | LOD0 179,383 / 4.06 / 8.70 % · LOD1 54,740 / 2.01 / 2.65 % · LOD2 14,118 / 1.26 / 0.68 % |
| `grass_clump_set` | CC0-1.0 | 7,842 | 0.36 × 0.41 × 0.43 | LOD0 7,842 / 0.17 / 100 % · LOD1 7,842 / 0.17 / 100 % · LOD2 2,998 / 0.12 / 38.23 % |
| `fern_set` | CC0-1.0 | 6,232 | 0.99 × 0.43 × 0.89 | LOD0 6,232 / 0.20 / 100 % |
| `potted_plant_01` | CC0-1.0 | 176,226 | 0.59 × 1.34 × 0.63 | LOD0 61,008 / 1.18 / 34.62 % · LOD1 14,865 / 0.70 / 8.44 % |
| `potted_plant_02` | CC0-1.0 | 69,806 | 0.73 × 0.63 × 0.76 | LOD0 44,683 / 0.81 / 64.01 % · LOD1 10,487 / 0.51 / 15.02 % |
| `shrub_03` | CC0-1.0 | 8,287 | 0.22 × 0.40 × 0.15 | LOD0 8,287 / 0.27 / 100 % |
| `shrub_04` | CC0-1.0 | 27,327 | 0.58 × 0.22 × 0.15 | LOD0 24,999 / 0.38 / 91.48 % |
| `nettle_plant` | CC0-1.0 | 31,304 | 0.10 × 0.22 × 0.09 | LOD0 19,991 / 0.47 / 63.86 % |
| `grass_bermuda` | CC0-1.0 | 941 | 0.10 × 0.16 × 0.14 | LOD0 941 / 0.24 / 100 % · LOD1 941 / 0.24 / 100 % |
| `rice_growing` | CC-BY-4.0 | 127,834 | 1.57 × 0.84 × 1.65 | LOD0 127,834 / 2.43 / 100 % · LOD1 18,635 / 0.80 / 14.58 % · LOD2 3,853 / 0.41 / 3.01 % |
| `rice_plants` | CC-BY-4.0 | 256,752 | 1.56 × 1.09 × 1.53 | LOD0 198,836 / 4.42 / 77.44 % · LOD1 49,667 / 2.18 / 19.34 % |
| `bamboo_clump` | CC-BY-4.0 | 55,664 | 6.71 × 8.41 × 6.22 | LOD0 55,664 / 1.28 / 100 % · LOD1 37,820 / 1.12 / 67.94 % |
| `plastic_stool` | CC-BY-4.0 | 18,598 | 0.37 × 0.46 × 0.37 | LOD0 18,598 / 0.41 / 100 % |

MiB = `bytes / 1,048,576`. Total **33 GLB files, 55.5 MiB**. Ratios are rounded from the manifest.

### 3.4 Loading details

* `GLTFLoader` + `MeshoptDecoder` (`EXT_meshopt_compression`, `EXT_texture_webp`,
  `KHR_mesh_quantization`).
* **DRACO:** the four CC BY slots — `bamboo_clump` (LOD0, LOD1), `plastic_stool` (LOD0),
  `rice_growing` (LOD0–2), `rice_plants` (LOD0, LOD1) — contain primitives with
  `KHR_draco_mesh_compression`. `Models.load()` registers a `DRACOLoader` with decoder path
  `BASE_URL + 'libs/draco/'` (bundled decoder files in `public/libs/draco/`: `draco_decoder.wasm`,
  `draco_wasm_wrapper.js`, `draco_decoder.js`) and exposes it as `Models.dracoLoader`. Scenes need
  no extra setup.
  *Library nit:* `models.js` calls `draco.setDecoderConfig({ type: 'wasm' })`; three r188 marks
  that method deprecated and prints *“THREE.DRACOLoader: setDecoderConfig to has been deprecated
  and will be removed in r194.”* once per page load. Removing that single line in `models.js`
  silences it (wasm is the default when `WebAssembly` exists). `showcase.js` keeps a defensive
  fallback (decoder probe of `./node_modules/three/examples/jsm/libs/draco/`, then the gstatic CDN)
  that only runs when `Models.dracoLoader` is absent.
* Textures are embedded WebP; foliage materials use `alphaMode` MASK/BLEND and double-sided
  materials from the GLBs.

### 3.5 LOD selection guide

| Use | Trees (`tree_island_01/02`, `tree_small_02`) | `tree_jacaranda` | `bamboo_clump` | `rice_growing` / `rice_plants` | Potted plants | Clumps / ferns / shrubs / bermuda |
|---|---|---|---|---|---|---|
| Hero close-up (< 8 m) | LOD0 | LOD1–2 (backdrop only) | LOD0 | LOD0 (single hero clump / close paddy) | LOD0 | LOD0 |
| Mid (8–25 m) | LOD1 | LOD1–2 | LOD1 | LOD1 for patch edges, LOD2 for masses | LOD1 | LOD1 / LOD2 |
| Far (25 m+, backdrop) | LOD2 | LOD2 | LOD1 or cull | LOD2 or cull beyond the paddy | cull | cull or impostor |

`plastic_stool` (18.6k tris) is a single LOD — use it near the camera only; `grass_bermuda` LOD0
and LOD1 carry the same 941 triangles, use LOD0.

### 3.6 Instancing advice

* `instantiate()` clones are cheap (shared geometry + materials) and are the right tool for up
  to a few dozen placements.
* For dense scatter (grass clumps, ferns, shrubs, rice): load one LOD per batch, collect the
  meshes of that LOD and create one `InstancedMesh` per source mesh/material. Fill instance
  matrices with deterministic `RNG` (position, yaw, scale) and set `instanceMatrix.needsUpdate`.
* Keep a fixed capacity per chunk and change `mesh.count` (or swap LOD batches) with distance so
  scatter thins out without reallocating buffers.
* Materials are shared across clones — apply wind patches (or any shader tweak) once to the
  cached material, never per instance.

---

## 4. Environment presets

`src/library/environment.js` exports `LIGHTING_PRESETS`, `PRESET_NAMES` and `lerpPreset(a, b, t)`.
`src/core/sky.js` `createSky(scene, renderer, { shadows = true })` builds:

* sky dome (sphere shader: zenith/horizon gradient, sun disc + glow, animated procedural cumulus
  with cloud amount, horizon haze band, ground bounce colour);
* `DirectionalLight` sun with a 4096² shadow map, orthographic frustum ±38 m × ±34 m, near 1,
  far 190, positioned `sunTarget + sunDir × 95` where `sunTarget = (roadX(8), 0, 6)` (Scene 01
  framing); cast shadows are enabled when `shadows` is true;
* `HemisphereLight` (sky/ground colours), `FogExp2`, and a PMREM environment rendered from the
  same sky material into `scene.environment`.

| Preset | sunDir (x, y, z) | Sun elevation | Sun colour (RGB 0–1) | sunInt | hemiInt | envInt | Exposure | cloudAmt | fogDensity | hemiSky / hemiGround |
|---|---|---|---|---|---|---|---|---|---|---|
| `present` | −0.62, 0.74, 0.30 | 47.1° | 1.00, 0.94, 0.83 | 4.4 | 0.72 | 0.9 | 1.06 | 0.42 | 0.0024 | `#a6c9f5` / `#8f876a` |
| `memory` | −0.82, 0.33, 0.47 | 19.2° | 1.00, 0.54, 0.25 | 3.7 | 0.42 | 0.58 | 1.04 | 0.60 | 0.0040 | `#f0a56e` / `#5e4834` |
| `morning` | 0.70, 0.42, −0.45 | 26.8° | 1.00, 0.88, 0.74 | 3.3 | 0.70 | 0.8 | 1.02 | 0.50 | 0.0032 | `#a9c8ee` / `#858064` |
| `overcast` | −0.35, 0.86, 0.25 | 63.4° | 0.80, 0.84, 0.90 | 1.1 | 1.05 | 1.0 | 1.00 | 1.00 | 0.0045 | `#c8d0da` / `#777466` |
| `dusk` | −0.72, 0.06, 0.62 | 3.6° | 1.00, 0.42, 0.22 | 1.2 | 0.32 | 0.4 | 1.05 | 0.55 | 0.0050 | `#8b7fa6` / `#3e322c` |
| `night` | 0.30, 0.55, −0.55 | 41.3° | 0.62, 0.72, 0.95 | 0.35 | 0.16 | 0.25 | 1.15 | 0.30 | 0.0050 | `#2a3a60` / `#15140f` |

Post-processing parameters carried by each preset (used by the main app's post pipeline, not by
the raw renderer in `library.html`):

| Preset | heat | vignette | grain | bloom | memory |
|---|---|---|---|---|---|
| `present` | 1.0 | 0.30 | 0.022 | 0.10 | 0.0 |
| `memory` | 0.7 | 0.44 | 0.022 | 0.26 | 1.0 |
| `morning` | 0.3 | 0.28 | 0.020 | 0.10 | 0.0 |
| `overcast` | 0.0 | 0.26 | 0.020 | 0.08 | 0.0 |
| `dusk` | 0.0 | 0.42 | 0.025 | 0.22 | 0.0 |
| `night` | 0.0 | 0.45 | 0.030 | 0.20 | 0.0 |

Each preset also defines `zenith`, `horizon`, `haze`, `ground`, `fog` and `sunColor` vectors (see
`environment.js` for exact values).

### Calling convention

```js
const sky = createSky(scene, renderer, { shadows: true });

// instant preset (re-renders the PMREM environment)
sky.snapPreset('overcast');

// eased blend: start at 'present' with blend 0, target 'dusk' → sky.update() eases toward target
sky.setPresets('present', 'dusk', { blend: 0, target: 1 });

// Scene 01 helpers (present ↔ memory only)
sky.setMemoryTarget(0.75);
sky.snapMemory(1);

// every frame
sky.update(camera, elapsedSeconds, dt);
```

Returned object: `{ mesh, sun, hemi, fog, uniforms, sunDir, blend, setMemoryTarget, snapMemory,
setPresets, snapPreset, currentPresets, update, refreshEnv }`. `setPresets(from, to, { blend = 0,
snap = false, target = null })` sets `presetA = from`, `presetB = to`, applies `blend` immediately
and eases toward `target ?? 0`; use `blend: 1, target: 0` to play a transition from `to` back to
`from`. `snapPreset(name)` pins both presets to `name`. The `snap` flag is accepted for forward
compatibility and currently ignored.

Renderer requirements: `renderer.shadowMap.enabled = true`; use `THREE.PCFShadowMap` (r188 removed
`PCFSoftShadowMap`, which logs a deprecation warning and silently falls back).

---

## 5. Wind system

`src/world/vegetation.js` exports:

```js
export const windUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 1.0 },
  uWindDir: { value: new THREE.Vector2(0.82, -0.57).normalize() },
};
```

* `uTime` — seconds; advance once per frame (`windUniforms.uTime.value += dt`).
* `uWindStrength` — dimensionless multiplier (1.0 default; showcase slider 0–2.2).
* `uWindDir` — XZ unit vector; the procedural wind shaders use it for gust travel
  (`wvIp * 0.19 - uWindDir * uTime * 0.62` for grass, rolling waves along the wind for rice).

Inside `vegetation.js`, `attachWind(material, kind)` patches procedural materials for `grass`,
`rice`, `foliage` and `trunk` (the last two read a custom `attribute vec2 aWind` = weight, phase).
The patch replaces `#include <project_vertex>` with a block that recomputes the world position,
adds the displacement, and reprojects.

### Patching a scanned GLB or kit material

Scanned GLB leaves have no `aWind` attribute, so the wind weight comes from world height above the
object's base (per-instance base for `InstancedMesh`). `showcase.js` implements a self-contained
copy (`patchWindMaterial`, `WIND_BODY`) that follows the same pattern:

1. Classify the material by name: `*_leaves`, `leaf_*`, `*_blade`, `rice_grain`, `fern`, `grass`,
   `shrub`, `nettle` → `foliage`; `*_branches`, `*_trunk`, `bamboo_green`, `rice_stem` → `stem`;
   `*_pot`, `plastic_stool`, `bamboo_husk` → untouched.
2. `material.onBeforeCompile = (shader) => { … }`:
   * bind the three shared uniform objects,
   * prepend uniform + hash/noise GLSL to `shader.vertexShader`,
   * replace `#include <project_vertex>` with: declaration of `vec4 mvPosition` (exactly as in the
     stock chunk), `twvWorld = modelMatrix * mvPosition` (instance-aware), displacement of
     `twvWorld.xz` / `twvWorld.y`, then `mvPosition = viewMatrix * twvWorld; gl_Position =
     projectionMatrix * mvPosition;`.
3. `material.customProgramCacheKey = () => 'tshd-showcase-wind-' + kind` and
   `material.needsUpdate = true`.

Foliage displacement in the showcase (metres): `wvH = clamp((worldY − baseY) / 3.2, 0, 1)`,
`wvW = wvH^1.35`, slow sway `0.42·sin(1.05t + phase + 0.16y) + 1.05·(gust − 0.78)` with gust noise
in [0, 1.55], amplitude **0.15 m** along `uWindDir`; flutter
`0.55·sin(4.7t + 2.1x + 1.7z + 1.9y) + 0.35·sin(7.3t − 1.4x + 2.6z + 3.1y)` at 0.042 m along the
perpendicular, vertical bob 0.012 m. Stems use amplitude 0.045 m and `wvH^1.6`. The phase comes
from the object base position, so neighbouring trees and rice clumps share one travelling gust
field.

The showcase keeps its own `windUniforms` copy so `library.html` stays self-contained; scenes
should import `windUniforms` from `vegetation.js` so procedural foliage and patched GLB foliage
move together.

---

## 6. Spatial audio (`src/audio/soundscape.js`)

Class `Soundscape` — fully procedural WebAudio, no files, no network. Graph:
`layers → [ambienceBus | memoryBus | sfxBus] → master Gain → DynamicsCompressor → destination`.

| Layer | Design | Notes |
|---|---|---|
| Abura-zemi cicadas | 3 looping-noise layers → 2 bandpasses each, 55–75 Hz AM LFO, 9 kHz LP, slow swell envelopes (3 detuned sines 0.23–0.61 Hz), panned L/C/R before `cicadaDuck → cicadaLP → ambienceBus` | ~75 persistent nodes in total |
| Minmin-zemi / kana-kana / birds | 3 panned tonal sources with 9–22 s gaps, occasional kana-kana chirps (17–40 s), sparse bird phrases (6–16 s, slower in memory) | scheduled one-shots |
| Breeze + leaf rustle | brown-noise breeze through a 350–800 Hz LP with LFO; 2 gusty rustle beds with squared envelopes | breathing, not droning |
| Spatial sources | nearest 2 utility poles (HRTF `PannerNode`, inverse roll-off, 100/200/50 Hz hum) + vending-machine hum/buzz (120/240 Hz + noise, equal-power pan) | rebuilt by `configure()`, poles re-picked every 0.4 s |
| Memory | `enterMemory()`: `cicadaDuck` −7.2 dB, `cicadaLP` 3 kHz, birds ×0.3, `memSend` → 3 kHz LP → warm detuned pads (Fmaj7, Cmaj7/E, Am7, G6 — 3.3 s each), freewheel ticks (15 → 7 Hz over ~11 s), two “chin-chin” bell phrases | `exitMemory()` fades out over ~1.8 s |
| SFX | `footstep(surface, speed)`: white-noise scuff → HP → BP (asphalt 1400 Hz / concrete 2200 Hz / metal 1900 Hz + 3.2 kHz Q 9 ring) + sine thump 105–128 → 48–58 Hz; alternating ±0.2 pan | one-shots disconnect on `ended` |

### API and configuration

```js
const audio = new Soundscape();                 // defaults read from src/core/layout.js LANDMARKS
audio.configure({
  vending: { x: 3.6, y: 1.15, z: 10.4 },
  poles: [{ x: 2.9, y: 3.0, z: 8.0 }, { x: 2.9, y: 3.0, z: -14.0 }],
});
await audio.start();                            // call from a click / keydown handler
audio.setMasterVolume(0.8);
audio.setMuted(false);

// per frame
audio.update(dt, { position: camera.position, forward: camera.getWorldDirection(v) });
// events
audio.footstep('asphalt', 1.0);                 // 'asphalt' | 'concrete' | 'metal', speed 0.35–1.8
audio.enterMemory();  /* … */  audio.exitMemory();
audio.stop();
```

* `configure({ vending, poles })` validates finite x/z (y optional, defaults 1.15 m for the vending
  machine and 3.0 m for poles), replaces the lists, and rebuilds the spatial panners if the context
  is running. Pole panners are smoothly moved to the nearest two poles.
* `update(dt, listener)` clamps `dt` to 0.1 s, drives swell/rustle targets, schedules phrases,
  advances memory chords (skipping ahead if the tab was hidden), and updates the WebAudio listener
  (`positionX/Y/Z`, `forwardX/Y/Z`, up = +Y; legacy `setPosition` fallback).
* `footstep()`, `enterMemory()`, `exitMemory()`, `setMasterVolume()`, `setMuted()`, `update()`,
  `configure()` all no-op safely before `start()` and after `stop()`.
* `stop()` fades master out, closes the context after 160 ms and resets state; `start()` is
  idempotent and resumes a suspended context (also re-enters memory if `memory` was set).
* Read-only state: `isRunning`, `memory`, `masterVolume`, `muted`.
* Default positions (Scene 01): vending `roadPos(LANDMARKS.vending.z, LANDMARKS.vending.lateral, 1.15)`;
  poles `LANDMARKS.polesZ.map(z => roadPos(z, LANDMARKS.poleLateral, 3.0))`.

---

## 7. Architecture kit (`src/library/architecture.js`)

Pure functions returning `THREE.Group`; static geometry is merged per material by an internal
`GeoBatch` (one mesh per material, non-indexed fallback when mixing `ExtrudeGeometry`).
All UVs are in metres; craft materials (aluminium, glass, frosted glass, steel, moss) are cached
plain PBR; scanned surfaces come from `Materials.get()`. `castShadow` / `receiveShadow` are true
for structure; glass, curtain and frosted panes skip shadow casting and use `renderOrder` 2–4.

### 7.1 Components (`KIT_COMPONENTS`)

| Function | Key parameters (defaults) | Origin / facing / `userData` | Meshes / triangles | Materials | Intended use |
|---|---|---|---|---|---|
| `buildBlockWall` | `length 8`, `height 1.35`, `thickness 0.15`, `pilasterEvery 3.2` (0 = none), `pilasterSize 0.21`, `cap true` (0.06), `footing true` (0.30), `tint`, `moss true`, `seed 1`, `materialId 'concrete_block_wall_03'` | bottom-centre on ground, runs X, front +Z; `height` = top of cap; userData `{ length, height, topY, thickness, blockBottom, blockTop, pilasterXs, cap, footing }` | 4 / 2,728 (1,368 with `moss:false`) | `concrete_block_wall_03` tile 1.95 × 1.14, vertex colours, default tint `0xd6dce6`; `brushed_concrete` caps + footing; moss cushions | road & garden boundaries, compound walls, shop forecourt |
| `buildKawaraRoof` | `width 8`, `depth 5`, `pitchDeg 25.5`, `overhang 0.65`, `ridge true`, `eaveTiles true`, `materialId 'grey_roof_tiles'`, `type 'gable'` or `'shed'`, `thickness 0.09`, `rafters true`, `rafterSpacing 0.45`, `verge true`, `fascia true`, `soffit true`, `tint` | plan centre x = 0; z = 0 ridge (gable) or high edge (shed); y = 0 eave top surface; gable slopes ±Z, eaves at z = ±(depth/2 + overhang); shed falls toward +Z; userData `{ eaveY, ridgeY, ridgeTopY, pitch, run, rise, slopeLength, thickness, width, depth, tileColumns, tilePitch, type, overhang, rafterUnderAtWallY }` | 7 / 9,248 (shed 5 / 2,724; `grey_roof_tiles_02` 14,960) | tile deck + ridge/eave/verge trim (tile 0.9 × 0.9, tint `0xcfcfcd`), `dark_wooden_planks` (tint `0xb9a48c`) | house / storehouse / shed roofs |
| `buildSlidingWindow` | `width 1.6`, `height 1.2`, `panes 2`, `frame 'aluBronze'`, `curtain true`, `curtainColor 0xe6d6b8`, `curtainWidth 0.82`, `frosted false`, `sill true` | bottom-centre, faces +Z; outer size = width × height; userData `{ width, height, panes, kind, frosted, curtain, sill, frame, glassMaterial, curtainMaterial }` | 4 / 384 (160 without curtain) | FRAME_STYLES metal (or `'wood'` → `dark_wooden_planks`), clear/frosted `MeshPhysicalMaterial`, `rough_linen` curtain (vertex-coloured folds), `brushed_concrete` sill | house windows, shop fronts, school |
| `buildSlidingDoor` | `width 1.7`, `height 2.0`, `panels 2`, `frosted true`, `frame 'aluBronze'`, `kickPanel true`, `curtain false`, `curtainColor 0xe6d6b8`, `threshold true` | bottom-centre, faces +Z | 3 / 184 | frame finish, frosted glass | engawa doors, shop entrances |
| `buildEngawa` | `length 4.0`, `depth 1.0`, `height 0.42`, `materialId 'japanese_cedar_planks'`, `posts 3`, `boardWidth 0.195`, `joists true`, `tint 0xc6b399`, `seed 1` | ground, plan centre; deck top y = height; back edge z = −depth/2 against the wall; userData `{ topY, length, depth, posts, boards }` | 3 / 276 | cedar boards (vertex colours, per-board UV offsets), `dark_wooden_planks` beams/joists/posts, `brushed_concrete` footing stones | verandas, shop decks |
| `buildRainGutter` | `length 6`, `color 0x4a3f36`, `downpipe false`, `downpipeHeight 3.0`, `radius 0.055`, `bracketEvery 0.9`, `downpipeX` (default length/2 − 0.35), `downpipeRun 0.12`, `downpipeRadius 0.038`, `metalness 0.55`, `roughness 0.45` | gutter rim centre at y = 0 (trough bottom y = −radius), runs X; downpipe returns toward −Z by 0.17 + `downpipeRun` and drops to y = −`downpipeHeight`; userData `{ length, radius, topY, bottomY, downpipeBottomY, downpipeZ }` | 1 / 672 (1,260 with downpipe) | plain painted-metal PBR (cached) | eaves on houses / sheds / canopies |
| `buildCorrugatedAwning` | `width 5`, `depth 1.5`, `drop 0.35` (null → `depth·tan(pitchDeg)`), `pitchDeg 12`, `posts true`, `postHeight 2.4`, `postEvery 2.6`, `fabric false`, `fabricColor 0x3f6b57`, `valance 0.2`, `materialId 'worn_corrugated_iron'`, `tint`, `arms true`, `armEvery 2.2`, `purlins true`, `footing true`, `postSize 0.06` | wall attach line top-centre (y = 0, z = 0 on the wall), projects +Z and drops; posts reach y = −drop − postHeight; userData `{ width, depth, drop, pitchDeg, slopeLength, outerY, postBaseY, fabric, postXs }` | 3 / 336 (fabric 1,108; no posts 192) | `worn_corrugated_iron` tile 1.22 × 1.8 or `rough_linen` (vertex-coloured drape + scalloped valance), steel `0x4b4d4a`, `brushed_concrete` pads | shop fronts, lean-tos, bicycle shelters |
| `buildEaveRafters` | `length 6`, `spacing 0.45`, `projection 0.65`, `rise 0`, `sectionWidth 0.045`, `sectionHeight 0.06`, `materialId 'dark_wooden_planks'`, `tint 0xb9a48c` | wall line at y = 0, rafters reach +Z and drop by `rise`; userData `{ count, projection, rise, length, xs }` | 1 / 168 | `dark_wooden_planks` | porches, lean-tos, exposed eave detail |

Additional exports: `SCAN_TILE`, `FRAME_STYLES` (`aluBronze 0x3a2f27`, `aluChampagne 0x8f8069`,
`aluSilver 0xb4b8ba`, `aluWhite 0xdedad1`, `aluBlack 0x1b1c1e`), `frameMaterial(style | Material)`,
`glassMaterial(frosted)`, `GeoBatch`, `projectBoxUV`, `KIT_COMPONENTS`, `KIT_NOTES`, default export.
`buildUtilityPole` is intentionally **not** here — utility poles and wires belong to
`src/world/props.js` (see `KIT_NOTES`).

### 7.2 Geometry notes

* **Block wall** — block panels are boxes subdivided (one segment per ~0.39 m, 8 vertical) so the
  vertex-colour field (damp rising from the footing, streaking under the cap, patchy green moss)
  interpolates smoothly; each bay gets its own U shift in multiples of 0.39 m so the running bond
  stays in phase and texture repeats hide behind pilasters. Pilasters are 0.21 m square, 3.5 cm
  proud of both faces. Cap stones are individual 0.06 m precast blocks with 8 mm joints. Moss
  cushions (`IcosahedronGeometry`, flattened) sit on the footing ledge on both faces.
* **Kawara roof** — one slope group is generated for +Z (tile deck box with top-face UV
  `U = x + W/2`, `V = zLocal + L/2` so V = 0 at the eave, columns aligned with eave tiles; soffit
  board; rafter tails; fascia; round eave tile ends = barrel + mouth disc + boss per column; round
  verge roll + corner end tile per side) and cloned rotated 180° for the back slope. Ridge: two
  stacked flat courses, round crown cylinder, joint collars every ~0.62 m, gable end caps (diamond
  plate + disc + boss). Shed roofs get a timber upstand + ceramic capping strip instead.
  `tileColumns = round(width / 0.30)`, `tilePitch = width / tileColumns`, material tile U =
  `tilePitch × 16`, so scanned columns line up exactly with the geometric eave tiles. Stacking:
  place the group at `y = wallTopY − userData.rafterUnderAtWallY`.
* **Sliding openings** — outer frame (head, bottom track, jambs; face 0.048 m, depth 0.064 m),
  overlapping sashes (even outer at z = +0.015, odd inner at z = −0.015, 0.032 m overlap), stiles
  0.032 m, top rail 0.034 m, bottom rail 0.034 m (doors: 0.32 m or 28 % of the opening height as an
  opaque kick panel), extra mid rail on doors and tall windows, physical glass panes
  (clear: opacity 0.24, roughness 0.045, clearcoat 1.0; frosted: opacity 0.74, roughness 0.34,
  clearcoat 0.5), concrete sill (windows) / aluminium threshold (doors), pleated curtain:
  `PlaneGeometry` with `sin` folds (λ = 0.078 m, amplitude 0.017 m), vertex colours for fold
  shading, `rough_linen` tinted `curtainColor`, drawn from the left over `curtainWidth` of the glass
  and hanging behind the inner sash at z = −0.05.
* **Engawa** — boards are separate boxes (0.032 m thick, 7 mm gaps, `grain: 'x'` UV projection so
  cedar grain runs along X), per-board UV jitter and tone, darker toward the wall; dark timber
  front edge beam, back ledger and joists (every ~0.45 m); posts 0.10 m square on 0.24 × 0.085 m
  concrete stones.
* **Rain gutter** — `pipeShellGeometry(length, r, 0.0055, 10)` builds outer skin, inner skin, both
  rim lips and end caps with creased normals. Hanger straps are slightly larger half-pipe bands.
  Downpipe: outlet stub → two `TorusGeometry` elbows (bend radius 0.085 m, basis swap so the arc
  turns from −Y to −Z) → horizontal run → vertical pipe → two clips with wall arms.
* **Awning** — metal: 0.014 m corrugated box (UV U across width with 16 ribs per 1.22 m, V
  up-slope), 3 purlins, bracket arms + wall plates + diagonal struts + anchor plates at
  `armEvery`, posts with cap plates, knee braces, concrete pads. Fabric: 24+ column draped
  `PlaneGeometry` with rib sag (0.034 m between ribs every 0.72 m) + vertical scalloped valance
  (0.16 m scallop period), merged, double-sided, vertex-colour fold shading.
* **Eave rafters** — boxes rotated by `atan2(rise, projection)`, grain along the rafter.

### 7.3 Code example

```js
import {
  buildBlockWall, buildKawaraRoof, buildSlidingWindow, buildSlidingDoor,
  buildEngawa, buildRainGutter, buildCorrugatedAwning,
} from './library/architecture.js';

await Materials.load();

const WALL_TOP = 2.72, DEPTH = 4.6;
const roof = buildKawaraRoof({ width: 7.3, depth: DEPTH, pitchDeg: 25.5, overhang: 0.65 });
const roofY = WALL_TOP - roof.userData.rafterUnderAtWallY;      // 2.72 − 0.153 = 2.567
roof.position.set(0, roofY, -DEPTH / 2);                         // eave lands at z = +0.65
scene.add(roof);

const gutter = buildRainGutter({
  length: 7.34, downpipe: true, downpipeX: -3.22, downpipeRun: 0.40,
  downpipeHeight: roofY - 0.185 - 0.07,                          // pipe ends 7 cm above ground
});
gutter.position.set(0, roofY - 0.185, 0.65 + 0.075);             // rim tucked under the fascia
scene.add(gutter);

const win = buildSlidingWindow({ width: 1.6, height: 1.2, curtainColor: 0xdcc59c });
win.position.set(-1.9, 1.02, 0.03);
scene.add(win);

const door = buildSlidingDoor({ width: 1.7, height: 2.0, frosted: true });
door.position.set(0.5, 0.42, 0.03);                             // bottom on the engawa
scene.add(door);

const engawa = buildEngawa({ length: 4.4, depth: 1.05, height: 0.42, posts: 3, seed: 5 });
engawa.position.set(-0.75, 0, 0.02 + 1.05 / 2);
scene.add(engawa);

const awning = buildCorrugatedAwning({
  width: 2.15, depth: 1.08, drop: 0.25, postHeight: 2.14, postEvery: 3, armEvery: 3,
});
awning.position.set(2.62, 2.42, 0.03);                          // posts land at y ≈ 0.03
scene.add(awning);

const wall = buildBlockWall({ length: 6.6, height: 1.32, pilasterEvery: 2.2, moss: true, seed: 3 });
wall.position.set(-7.0, 0, 2.55); wall.rotation.y = 0.05;
scene.add(wall);
```

(These are the exact placements used by the showcase's test façade.)

---

## 8. Asset optimisation pipeline

```bash
node tools/assets/fetch_assets.mjs                          # 1. download sources → %TEMP%/tshd-assets-src/
node tools/assets/optimize_models.mjs                       # 2. publish textures + all 16 model slots
node tools/assets/optimize_models.mjs textures              #    textures only
node tools/assets/optimize_models.mjs tree_island_01,rice_growing   #    selected slots only (manifest merged)
node tools/assets/optimize_models.mjs models                #    all model slots, skip textures
```

**`fetch_assets.mjs`** — exports `TEXTURES` (24 Poly Haven texture id/resolution pairs, 1k/2k),
`MODELS` (12 Poly Haven slots at 1k glTF) and `ASIA_MODELS` (4 Asia 3D Assets `hero_web.glb`
files). Downloads with a `tshdworld-asset-pipeline/1.0` user agent into
`%TEMP%/tshd-assets-src/{textures,models_src}`, fetching `diff`, `nor_gl`, `arm`, `disp` JPGs per
Poly Haven texture and glTF packages (with their external `.bin`/textures) per model, writing
`meta.json` (name, licence, source, authors, attribution, source polycount/dimensions) alongside.

**`optimize_models.mjs`** —

1. Textures (`publishTextures`): copies each set's JPGs + `meta.json` to
   `public/assets/textures/<id>/`, writes `textures/manifest.json` (published fields: `id, name,
   resolution, license, source, authors, dimensions_mm, maps{diff,nor_gl,arm}` — displacement is
   dropped from the published manifest) and `ATTRIBUTION.md`. Logs set count, file count and MB.
2. Models (`optimizeModel(cfg)`): source from `CONFIG` → for each LOD: `weld(), prune()` →
   `simplify({ simplifier: MeshoptSimplifier, ratio: min(1, t / cur), error: e })` unless ratio ≥
   0.995 or `t = 0` → `prune(), dedup()` → `textureCompress({ encoder: sharp, targetFormat: 'webp',
   quality: 80, resize: [tex, tex] })` when `cfg.tex` is set → `quantize()`,
   `meshopt({ encoder: MeshoptEncoder, level: 'medium' })` → `<slot>_lodN.glb`.
3. Writes `<slot>/meta.json`, merges `public/assets/models/manifest.json` (keeps entries of slots
   that were not rebuilt), logs `srcTris -> lod tris/MB`.

### LOD ratios in `CONFIG` (target triangles `t` / relative error `e` / texture size)

| Slot | LOD0 | LOD1 | LOD2 | tex |
|---|---|---|---|---|
| `tree_island_01` | 220k / 0.003 | 70k / 0.008 | 18k / 0.025 | 1024 |
| `tree_island_02` | 160k / 0.003 | 50k / 0.008 | 12k / 0.025 | 1024 |
| `tree_jacaranda` | 220k / 0.003 | 70k / 0.008 | 18k / 0.025 | 2048 |
| `tree_small_02` | 180k / 0.003 | 55k / 0.008 | 14k / 0.025 | 1024 |
| `grass_clump_set` | 40k / 0.003 | 12k / 0.008 | 3k / 0.025 | 1024 |
| `fern_set` | full (t 0) | — | — | 1024 |
| `potted_plant_01` | 40k / 0.002 | 10k / 0.008 | — | 1024 |
| `potted_plant_02` | 30k / 0.002 | 8k / 0.008 | — | 1024 |
| `shrub_03` | 12k / 0.002 | — | — | 1024 |
| `shrub_04` | 25k / 0.002 | — | — | 1024 |
| `nettle_plant` | 20k / 0.002 | — | — | 1024 |
| `grass_bermuda` | 25k / 0.003 | 6k / 0.01 | — | 1024 |
| `rice_growing` | full (t 0) | 14k / 0.004 | 4k / 0.02 | — |
| `rice_plants` | 200k / 0.004 | 50k / 0.012 | — | — |
| `bamboo_clump` | 150k / 0.004 | 40k / 0.012 | — | — |
| `plastic_stool` | full, passthrough | — | — | — |

### Source vs optimised triangles

| Slot | Source triangles | LOD0 | LOD1 | LOD2 | LOD0 kept |
|---|---|---|---|---|---|
| `tree_jacaranda` | 3,863,832 | 218,829 | 79,088 | 37,397 | 5.66 % |
| `tree_island_01` | 1,599,403 | 215,034 | 69,381 | 17,875 | 13.44 % |
| `tree_island_02` | 1,072,213 | 157,877 | 48,674 | 11,760 | 14.72 % |
| `tree_small_02` | 2,062,487 | 179,383 | 54,740 | 14,118 | 8.70 % |
| `grass_clump_set` | 7,842 | 7,842 | 7,842 | 2,998 | 100 % |
| `fern_set` | 6,232 | 6,232 | — | — | 100 % |
| `potted_plant_01` | 176,226 | 61,008 | 14,865 | — | 34.62 % |
| `potted_plant_02` | 69,806 | 44,683 | 10,487 | — | 64.01 % |
| `shrub_03` | 8,287 | 8,287 | — | — | 100 % |
| `shrub_04` | 27,327 | 24,999 | — | — | 91.48 % |
| `nettle_plant` | 31,304 | 19,991 | — | — | 63.86 % |
| `grass_bermuda` | 941 | 941 | 941 | — | 100 % |
| `rice_growing` | 127,834 | 127,834 | 18,635 | 3,853 | 100 % |
| `rice_plants` | 256,752 | 198,836 | 49,667 | — | 77.44 % |
| `bamboo_clump` | 55,664 | 55,664 | 37,820 | — | 100 % |
| `plastic_stool` | 18,598 | 18,598 | — | — | 100 % |

**Totals:** 33 GLB files (16 LOD0 + 12 LOD1 + 5 LOD2), 55.5 MiB (LOD0 only 32.5 MiB); textures 25 sets, 75 JPGs, 124.1 MB.
Source packages: 426 MB Poly Haven glTF + 3.38 MB Asia hero GLBs + ~141 MB source textures.
Meshopt + WebP compression is applied to every model (quantised attributes +
EXT_meshopt_compression, embedded WebP textures). The four Asia slots still carry
Draco-compressed primitives from their source files; `Models.load()` decodes them with the
bundled `public/libs/draco/` decoder (see §3.4).

---

## 9. How a new scene consumes the library

```js
import * as THREE from 'three';
import { Materials } from './library/materials.js';
import { Models } from './library/models.js';
import { createSky } from './core/sky.js';
import { buildBlockWall, buildKawaraRoof, buildEngawa } from './library/architecture.js';
import { windUniforms } from './world/vegetation.js';
import { Soundscape } from './audio/soundscape.js';

// 1 — renderer + scene
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.05, 700);

// 2 — libraries (materials first: kit components call Materials.get())
await Materials.load({ anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
await Models.load();   // also registers the DRACOLoader (public/libs/draco/) used by the CC BY GLBs

// 3 — sky + preset (sky dome, sun + shadows, hemi, fog, IBL)
const sky = createSky(scene, renderer, { shadows: true });
sky.snapPreset('morning');

// 4 — architecture (metre UVs, real sizes; roof uses userData for stacking)
const WALL_TOP = 2.72, DEPTH = 4.6;
const roof = buildKawaraRoof({ width: 7.3, depth: DEPTH, pitchDeg: 25.5, overhang: 0.65 });
roof.position.set(0, WALL_TOP - roof.userData.rafterUnderAtWallY, -DEPTH / 2);
scene.add(roof);
scene.add(buildBlockWall({ length: 6.6, height: 1.32, pilasterEvery: 2.2 }));
const engawa = buildEngawa({ length: 4.4, height: 0.42 });
engawa.position.set(-0.75, 0, 0.545);
scene.add(engawa);

// 5 — models (clones share geometry + materials; pick LOD by distance)
const tree = await Models.instantiate('tree_island_02', { lod: 1 });
tree.position.set(-7.5, 0, -0.5); scene.add(tree);
const stool = await Models.instantiate('plastic_stool', { lod: 0 });
stool.position.set(-3.4, 0, 1.4); scene.add(stool);

// 6 — audio (procedural; start from a user gesture)
const audio = new Soundscape();
audio.configure({ vending: { x: 3.6, y: 1.15, z: 10.4 }, poles: [{ x: 2.9, y: 3.0, z: 8.0 }] });
button.addEventListener('click', async () => { await audio.start(); });

// 7 — frame loop
const fwd = new THREE.Vector3();
let t = 0, last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
  windUniforms.uTime.value = t;
  sky.update(camera, t, dt);
  audio.update(dt, { position: camera.position, forward: camera.getWorldDirection(fwd) });
  renderer.render(scene, camera);
});
```

Steps 2 (models), 4, 5 and 6 can be dropped for a scene that only needs materials and sky. Scenes
with procedural foliage already sample `windUniforms`; patch scanned foliage with the same
uniforms (§5).

---

## 10. Provenance and licences

| Source | Assets | Licence | Obligations | Records |
|---|---|---|---|---|
| [Poly Haven](https://polyhaven.com) | 25 texture sets; 12 models (`tree_island_01/02`, `tree_jacaranda`, `tree_small_02`, `grass_clump_set`, `fern_set`, `potted_plant_01/02`, `shrub_03/04`, `nettle_plant`, `grass_bermuda`) | **CC0 1.0** | none (credited voluntarily with authors + source links) | `textures/manifest.json`, `models/manifest.json`, `docs/licenses/ATTRIBUTION.md` §2, `docs/licenses/CC0-1.0.txt` |
| Asia 3D Assets (PandhuWibowo) | `rice_growing`, `rice_plants`, `bamboo_clump`, `plastic_stool` (from `hero_web.glb`) | **CC BY 4.0** | attribution line + indication of changes | `docs/licenses/ATTRIBUTION.md` §1, `docs/licenses/CC-BY-4.0.txt`, `attribution` field per GLB |
| three.js 0.188, Vite, Playwright, glTF-Transform | runtime / tooling | MIT / Apache-2.0 / MIT | licence notices in tooling | `docs/licenses/ATTRIBUTION.md` §4 |
| Research | Blueprint Bin guides (techniques only, no code copied) | reference only | — | `docs/06-asset-sources.md` §6 |
| Fonts | Cormorant Garamond, Inter (main app only; `library.html` uses system fonts) | SIL OFL 1.1 | — | `docs/licenses/ATTRIBUTION.md` §3 |

Required CC BY 4.0 block (short form, shown in the showcase footer):

> “Asia 3D Assets” by PandhuWibowo, https://github.com/PandhuWibowo/asia-3d-assets, licensed under
> CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); converted to optimized GLB (no visual
> changes).

Full attribution text: `docs/licenses/ATTRIBUTION.md`. No AI-generated or AI-upscaled imagery is
used.

---

## 11. Showcase page (`library.html`)

* Entry: `library.html` → `<script type="module" src="/src/library/showcase.js">`. Separate Vite
  HTML entry: the main app (`src/main.js`) never imports `showcase.js`, so none of its code or
  demo scenes enter the main bundle.
* Run: `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5186 --strictPort` →
  `http://127.0.0.1:5186/library.html` (deep links `#materials`, `#models`, `#kit`, `#wind`).
* UI: dark glass side panel (the 3D stage keeps the free area to the right of the panel via a
  camera-shift offset), tab bar, six lighting preset buttons, HUD with auto-rotate, Wind slider
  (0–2.2) and FPS / draw calls / triangles, credits footer.
* Views:
  1. **Materials** — 25 spheres on a showroom floor (`Materials.get(id, { tile: 1.15 })`), HTML
     labels projected from 3D positions (id · tile size · licence), full set list with scan tile
     → kit tile notes, maps, source links.
  2. **Models** — focus turntable (default `tree_island_01`) with LOD chips, triangle bars, source
     reduction, GLB size, real bounds, attribution and a Wind badge when the model's materials are
     patched; **Arrange all 16 slots** in two real-scale rows (tall slots at LOD 1; ground cover,
     pots, rice and the stool at LOD 0).
  3. **Architecture Kit** — the test façade assembled with `buildBlockWall`, `buildKawaraRoof`,
     `buildSlidingWindow` (×2), `buildSlidingDoor`, `buildEngawa`, `buildRainGutter` (with
     downpipe), `buildCorrugatedAwning`, plus plaster / timber / gable walls, foundation, apron,
     step stone, a warm interior `PointLight` (0 at present/morning, 4 overcast, 7 memory, 16 dusk,
     34 night — candela) and GLB props (`potted_plant_01`, `potted_plant_02`, `plastic_stool`,
     `tree_island_02` LOD1). Camera chips: façade, roof, window, door, engawa, block wall, gutter,
     awning. Uses `createSky` with live preset switching (starts on `present`).
  4. **Wind & Grove** — 4 scanned trees / bamboo (LOD0) + 12 `rice_growing` LOD2 clumps, all
     wind-patched through the local GLB wind patch; lists patched materials and their kind.
* Verification hook: `window.__SHOWCASE__` — `ready, error, setView(name), setPreset(name),
  focusModel(slot, lod), showAll(), setKitCam(name), setAuto(bool), setWind(k), getState()`.

---

## 12. Known limits and next steps

| Area | Limit / issue | Suggested next step |
|---|---|---|
| Models / DRACO | Handled: `models.js` registers a DRACOLoader backed by `public/libs/draco/`. Leftover: `draco.setDecoderConfig({ type: 'wasm' })` in `models.js` logs one three r188 deprecation warning per load | Remove the `setDecoderConfig` call in `models.js` (wasm is the default); optionally re-export the four CC BY slots without Draco to drop the decoder entirely |
| Build | `library.html` is not in `vite.config.js` `build.rollupOptions.input` (the Draco decoder is already under `public/libs/draco/`, so nothing else is missing) | Add `library: 'library.html'` as a build input |
| Texture memory | 25 sets ≈ 928 MiB VRAM if drawn together; every material variant clones its textures; no KTX2 | KTX2/Basis or WebP-compressed textures; reuse 1K sets; dispose hooks in `Materials` |
| Materials | No unload/dispose API; `load()` is all-or-nothing (all 25 sets); no displacement maps published | Lazy per-id loading, `dispose()`, optional ambientCG fallback |
| Models | No instancing helper in `Models`; clones share materials (per-instance material changes leak); `grass_bermuda` LOD0 = LOD1; several slots have a single LOD | `createInstances(slot, lod, transforms)` helper; impostor atlases for far trees (`06-asset-sources.md` §6–7) |
| Wind | Showcase classification is name-based and local; `attachWind` in `vegetation.js` is private; wind does not move props or roofs | Export a shared GLB wind patcher from the library; unify uniforms across scenes |
| Architecture kit | Static merged meshes (no animated sliding doors, no per-component LODs); roof overhang math tuned for 20–40° pitches; shed assumes the high edge at the back; long-wall vertex mottling is low-frequency; roof tiles are a scanned sheet with geometric trims, not individual pan tiles | Optional footprint/collision metadata, LOD variants, individual pan tiles for hero houses |
| Audio | Procedural only (no recorded ambience); needs a user gesture to start | Optional CC0 field-recording layer with the same `configure()` contract |
| Showcase | Loads all 25 texture sets and several large GLBs in one page (GPU memory, first-load decode time); `Arrange all 16 slots` draws ~1.29 M triangles | Lazy per-slot loading; downscaled swatch textures if needed |
| Env presets | Sun shadow frustum is fixed around Scene 01 (`roadX(8), 0, 6`, ±38 m); other scenes must move the sun target | Parameterise shadow target/frustum in `createSky` |

---

## Appendix — verification log (2026-12-28)

Environment: Windows, three 0.188.0, Vite 7 dev server `127.0.0.1:5186`, headless Chromium 1260
(`--use-angle=d3d11`), viewport 1600 × 900, Playwright script driving `window.__SHOWCASE__`.

| Check | Result |
|---|---|
| `library.html` boot (Materials + Models manifests) | ready in ~2 s; 25 materials, 16 model slots, 25 projected labels |
| Console output across all views / presets | **0 errors**; **0 warnings from showcase/kit code** (after switching to `PCFShadowMap`). One warning originates in `src/library/models.js`: *“THREE.DRACOLoader: setDecoderConfig to has been deprecated…”* (from `draco.setDecoderConfig({ type: 'wasm' })`; see §3.4 / §12) |
| Library DRACO | `models.js` registers `DRACOLoader` (`public/libs/draco/`); all 4 CC BY slots load (`failCount 0`), 16/16 in the all-slots arrangement |
| Materials view | 25 spheres rendered (`tile 1.15`), 77 draw calls, 154 k triangles, 60 fps |
| Kit façade — present | 91 draw calls, ~410 k triangles, 60 fps; all 8 kit components + 4 GLB props load (`failCount 0`) |
| Kit cameras (roof, window, door, engawa, wall, gutter, awning) | all render; eave tile ends, downpipe elbows, curtain pleats, engawa boards, awning brackets verified visually |
| Presets (present, memory, morning, overcast, dusk, night) | `sky.snapPreset()` switches sky, sun, IBL, exposure, fog; interior light visible at dusk / night |
| Models - turntable (`tree_island_01` LOD0/LOD2, `potted_plant_01`, `bamboo_clump`, `rice_growing`, `plastic_stool`) | all load via the library's DRACOLoader; triangle counts match the manifest; CC BY attribution displayed |
| Models — Arrange all 16 | 16 / 16 instantiate, 149 draw calls, ~1.29 M triangles, 60 fps |
| Wind grove | 16 grove objects + 4 kit props; 23 GLB materials patched (wind badge on trees, bamboo, rice, potted plants); 60 fps |
| Screenshots | 22 captures reviewed (materials, kit façade, 7 extra kit cameras, 5 extra presets, 6 model focuses, all-slots arrangement, wind grove); stored in the session temp folder `libshots/` |