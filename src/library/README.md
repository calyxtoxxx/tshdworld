# TSHDWORLD Library — developer reference

Reusable foundation shared by every scene of *The Summer We Left Behind*: scanned CC0 PBR
materials, optimised GLB models, lighting presets, the wind + sound contracts, and the Japanese
rural architecture kit. Scene 01 consumes it today; later scenes (house interior, school,
riverside, forest) are meant to be assembled from the same pieces.

Live catalogue: **`library.html`** (dev server: `/library.html`, see §10). Full asset tables and
provenance live in [`docs/07-asset-library.md`](../../docs/07-asset-library.md).

---

## 1. Folder layout

```text
public/assets/
  textures/                    25 scanned Poly Haven sets (CC0), 3 JPG maps each
    manifest.json              [{ id, name, resolution, license, source, authors, dimensions_mm, maps:{diff,nor_gl,arm:{file,bytes}} }]
    <id>/diff.jpg              albedo (sRGB)
    <id>/nor_gl.jpg            OpenGL normal map (linear)
    <id>/arm.jpg               packed AO (R) / roughness (G) / metalness (B) (linear)
    <id>/meta.json             per-set copy of the manifest entry
    ATTRIBUTION.md             Poly Haven credits
  models/                      16 slots, optimised multi-LOD GLBs (Meshopt + WebP)
    manifest.json              { generated, models:[ ... ] } (schema in §4)
    <slot>/<slot>_lodN.glb     LOD files (some slots ship 1–3 LODs)
    <slot>/meta.json           per-slot provenance (source, licence, attribution)
  audio/                       (not shipped) — the soundscape is 100 % procedural WebAudio

src/library/
  materials.js                 Materials singleton: load / get / clone / info / tileSize / summary
  models.js                    Models singleton: load / loadModel / instantiate / info / lods / summary
  environment.js               LIGHTING_PRESETS, PRESET_NAMES, lerpPreset()
  architecture.js              Japanese rural architecture kit (this kit) + KIT_COMPONENTS
  showcase.js                  entry for library.html (not imported by the main app)
  README.md                    this file

src/core/sky.js                createSky(scene, renderer) → sky dome + sun + hemi + IBL + fog (+ setPresets/snapPreset)
src/core/rng.js                deterministic RNG + tileable noise
src/world/vegetation.js        procedural vegetation + exported windUniforms + attachWind()
src/audio/soundscape.js        Soundscape class (procedural cicadas, breeze, memory pad, footsteps, spatial hums)
library.html                   showcase page (separate Vite HTML entry; dark UI, 4 views)
tools/assets/fetch_assets.mjs  downloads sources into <temp>/tshd-assets-src
tools/assets/optimize_models.mjs  publishes textures + multi-LOD GLBs + manifests
```

---

## 2. Quick start

```js
import * as THREE from 'three';
import { Materials } from './library/materials.js';
import { Models } from './library/models.js';
import { createSky } from './core/sky.js';
import { buildBlockWall, buildKawaraRoof, buildSlidingWindow } from './library/architecture.js';
import { windUniforms } from './world/vegetation.js';
import { Soundscape } from './audio/soundscape.js';

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap was removed in three r188

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 600);

await Materials.load({ anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
await Models.load();

const sky = createSky(scene, renderer, { shadows: true }); // sky dome, sun, hemi, fog, IBL
sky.snapPreset('present');                                 // present | memory | morning | overcast | dusk | night
// Models.load() also registers a DRACOLoader (public/libs/draco/), so the four Draco-compressed
// CC BY GLBs (bamboo_clump, plastic_stool, rice_growing, rice_plants) load without extra setup.

const roof = buildKawaraRoof({ width: 7.3, depth: 4.6, pitchDeg: 25.5, overhang: 0.65 });
roof.position.set(0, 2.72 - roof.userData.rafterUnderAtWallY, -2.3); // flush with the wall plate
scene.add(roof);
scene.add(buildBlockWall({ length: 6.6, height: 1.32, pilasterEvery: 2.2 }));

const tree = await Models.instantiate('tree_island_01', { lod: 0 }); // clone; shares geometry + materials
tree.position.set(-6, 0, 2);
scene.add(tree);

const audio = new Soundscape();                        // configure before start()
audio.configure({ vending: { x: 3.6, y: 1.15, z: 10.4 }, poles: [{ x: 2.9, y: 3.0, z: 8 }, { x: 3.1, y: 3.0, z: -14 }] });
// call audio.start() from a click/keydown handler (browser autoplay policy)

const fwd = new THREE.Vector3();
let t = 0, last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = (now - last) / 1000; last = now; t += dt;
  windUniforms.uTime.value = t;
  sky.update(camera, t, dt);
  audio.update(dt, { position: camera.position, forward: camera.getWorldDirection(fwd) });
  renderer.render(scene, camera);
});
```

> **Load order matters.** `Materials.get()` warns and returns a flat grey fallback for ids it does
> not know yet and caches that fallback under the same key. Always `await Materials.load()` before
> building kit components or calling `Materials.get()`.

---

## 3. Material library (`src/library/materials.js`)

| Call | Returns | Notes |
|---|---|---|
| `await Materials.load({ anisotropy = 8 })` | `Materials` | Fetches `assets/textures/manifest.json` + every map. Idempotent. Partial failures are `console.warn`ed and skipped. |
| `Materials.get(id, opts)` | cached `MeshStandardMaterial` (or `MeshPhysicalMaterial` with `clearcoat`) | Cache key = `id + '|' + JSON.stringify(opts)`. Unknown id → grey fallback + warning. |
| `Materials.clone(id, opts)` | fresh uncached material | For per-object animated uniforms. |
| `Materials.has(id)` / `info(id)` | boolean / manifest entry | Entry includes `textures` after load. |
| `Materials.tileSize(id, override?)` | `[tileX, tileY]` in metres | From `dimensions_mm` (scan's real size), fallback `[2, 2]`. |
| `Materials.summary()` | array of `{ id, name, tileM, maps, license, source }` | Used by the showcase. |
| `Materials.stats` | `{ textures, bytes }` | Bytes of manifest maps. |

**`opts`** (all optional): `tile` (number or `[x, y]`, metres per texture repeat), `tint` (hex
multiplier on albedo), `roughness` / `metalness` (number = override multiplier on the ARM channels),
`roughnessClampMin` / `roughnessClampMax` (canvas clamp of the roughness channel), `normalScale`
(number), `aoIntensity`, `env` (`envMapIntensity`, default 0.7), `vertexColors` (bool),
`side`, `transparent` + `opacity`, `alphaTest`, `polygonOffset`, `emissive` + `emissiveIntensity`,
`clearcoat` + `clearcoatRoughness`, `repeatX` / `repeatY` / `offsetX` / `offsetY` / `rotation`.

### UV standard — metres, never 0..1

Author every UV in **metres of surface**. `Materials.get()` clones each map and sets
`repeat = 1 / tileSize` (so one UV unit = one metre and one texture tile spans its real-world
size). This is why kit boxes never stretch and why the same material works on a 2 m plank and an
8 m roof.

If a scan's native size does not match the building module, pass a corrected `tile` (the
architecture kit's `SCAN_TILE` does this):

| Material | Scan tile | Correction used by the kit | Why |
|---|---|---|---|
| `concrete_block_wall_03` | 1.81 × 1.81 m | `[1.95, 1.14]` m | scan shows 5 blocks × 6 courses → 0.39 × 0.19 m CMU module |
| `grey_roof_tiles` | 3.00 × 3.00 m | `[pitch × 16, 3.0]` m (≈ 4.8 × 3.0) | 16 columns × 10 courses → 0.30 m tile pitch and 0.30 m exposure |
| `grey_roof_tiles_02` | 1.50 × 1.50 m | `[1.65, 1.50]` m | 10 × 11 small tiles → 0.165 m columns |
| `worn_corrugated_iron` | 1.80 × 1.80 m | `[1.22, 1.80]` m | 16 ribs → ~76 mm corrugation pitch |

### Colour management

* `diff` → `THREE.SRGBColorSpace`; `nor_gl` and `arm` → `THREE.NoColorSpace` (linear).
* `arm` is wired to `aoMap`, `roughnessMap` and `metalnessMap` (three reads R/G/B respectively).
  `roughness`/`metalness` stay at 1.0 unless overridden.
* Anisotropy from `load({ anisotropy })`; `RepeatWrapping` on all axes.
* Renderer: ACES Filmic tone mapping, sRGB output, physical light units (r155+); `createSky` sets
  `renderer.toneMappingExposure` and `scene.environmentIntensity` per preset.
* The manifest currently ships **three maps per set** (`diff.jpg`, `nor_gl.jpg`, `arm.jpg`).
  Displacement maps are not published (the pipeline no longer copies `disp.jpg`).

### Adding a material

1. Add the Poly Haven id + resolution to `TEXTURES` in `tools/assets/fetch_assets.mjs`.
2. `node tools/assets/fetch_assets.mjs` → downloads into `%TEMP%/tshd-assets-src/textures`.
3. `node tools/assets/optimize_models.mjs textures` → copies the sets into
   `public/assets/textures/<id>/` with `meta.json` and rewrites `manifest.json`.
4. Use `Materials.get('<id>', opts)` — no code change needed.

Fallback behaviour: unknown id → warn + grey `MeshStandardMaterial({ color: 0x888888, roughness: 0.9 })`;
failed map download → warn + material still built with whatever maps loaded; missing manifest →
`load()` rejects (main app catches it and continues procedural).

### Performance notes (texture memory)

* On disk: **124.1 MB** for 25 sets × 3 JPG maps (11 sets at 2048², 14 sets at 1024²; only
  `rough_linen` is 1024×1026).
* GPU: each rendered material uploads 3 uncompressed RGBA8 textures + mip chains:
  **~64 MB per 2K set**, **~16 MB per 1K set** → **≈ 928 MB** if all 25 sets are on screen at once
  (the Materials view of `library.html` does exactly that). Textures upload lazily on first use, so
  a scene only pays for what it draws — keep an eye on how many sets a scene renders at the same
  time, and prefer reusing 1K sets for distant props. KTX2/Basis compression is the obvious next
  step if the budget gets tight.

---

## 4. Model library (`src/library/models.js`)

| Call | Returns | Notes |
|---|---|---|
| `await Models.load()` | `Models` | Reads `assets/models/manifest.json`, creates `GLTFLoader` + `MeshoptDecoder` + `DRACOLoader` (decoder in `public/libs/draco/`, exposed as `Models.dracoLoader`). |
| `Models.lods(slot)` | `[{ file, triangles, bytes, ratio }]` | Index 0 = highest detail. |
| `await Models.loadModel(slot, lod = 0)` | cached `THREE.Group` | Source scene; sets `castShadow/receiveShadow` and `envMapIntensity` (`entry.envIntensity`, 0.45) on every mesh. |
| `await Models.instantiate(slot, { lod = 0, castShadow = true, receiveShadow = true })` | clone | Shares geometry + materials with the cached source → cheap; **do not mutate materials per instance** (see wind §6). |
| `Models.has/info/summary` | manifest access | `summary()` lists tris + KB per LOD. |

### Manifest schema

```json
{
  "generated": "2026-12-28T17:33:11.440Z",
  "models": [{
    "slot": "tree_island_01", "name": "Island Tree 01",
    "license": "CC0-1.0", "source": "https://polyhaven.com/a/island_tree_01",
    "authors": ["Rob Tuytel", "Rico Cilliers"], "attribution": null,
    "source_polycount": 3729692, "source_triangles": 1599403,
    "bounds": { "min": [-2.34, -0.02, -2.58], "max": [2.41, 5.01, 2.23] },
    "lods": [{ "file": "tree_island_01_lod0.glb", "triangles": 215034, "bytes": 5356628, "ratio": 0.1344 }],
    "envIntensity": 0.45
  }]
}
```

`bounds` is in metres, model space (X × Y × Z), measured after optimisation. Four CC BY slots
carry the full attribution string in `attribution`.

### LOD table (from `public/assets/models/manifest.json`, 16 slots, 33 GLB files, 55.5 MB total)

| Slot | Licence | Source tris | Bounds X × Y × Z (m) | LODs: triangles / MB / % of source |
|---|---|---|---|---|
| `tree_jacaranda` | CC0 | 3,863,832 | 24.42 × 19.47 × 19.15 | LOD0 218,829 / 7.14 / 5.7% · LOD1 79,088 / 3.39 / 2.1% · LOD2 37,397 / 2.02 / 1.0% |
| `tree_island_01` | CC0 | 1,599,403 | 4.76 × 5.03 × 4.82 | LOD0 215,034 / 5.11 / 13.4% · LOD1 69,381 / 2.90 / 4.3% · LOD2 17,875 / 1.54 / 1.1% |
| `tree_island_02` | CC0 | 1,072,213 | 4.21 × 3.41 × 4.07 | LOD0 157,877 / 3.87 / 14.7% · LOD1 48,674 / 2.32 / 4.5% · LOD2 11,760 / 1.30 / 1.1% |
| `tree_small_02` | CC0 | 2,062,487 | 2.92 × 4.56 × 4.29 | LOD0 179,383 / 4.06 / 8.7% · LOD1 54,740 / 2.01 / 2.6% · LOD2 14,118 / 1.26 / 0.7% |
| `grass_clump_set` | CC0 | 7,842 | 0.36 × 0.41 × 0.43 | LOD0 7,842 / 0.17 / 100% · LOD1 7,842 / 0.17 / 100% · LOD2 2,998 / 0.12 / 38.2% |
| `fern_set` | CC0 | 6,232 | 0.99 × 0.43 × 0.89 | LOD0 6,232 / 0.20 / 100% |
| `potted_plant_01` | CC0 | 176,226 | 0.59 × 1.34 × 0.63 | LOD0 61,008 / 1.18 / 34.6% · LOD1 14,865 / 0.70 / 8.4% |
| `potted_plant_02` | CC0 | 69,806 | 0.73 × 0.63 × 0.76 | LOD0 44,683 / 0.81 / 64.0% · LOD1 10,487 / 0.51 / 15.0% |
| `shrub_03` | CC0 | 8,287 | 0.22 × 0.40 × 0.15 | LOD0 8,287 / 0.27 / 100% |
| `shrub_04` | CC0 | 27,327 | 0.58 × 0.22 × 0.15 | LOD0 24,999 / 0.38 / 91.5% |
| `nettle_plant` | CC0 | 31,304 | 0.10 × 0.22 × 0.09 | LOD0 19,991 / 0.47 / 63.9% |
| `grass_bermuda` | CC0 | 941 | 0.10 × 0.16 × 0.14 | LOD0 941 / 0.24 / 100% · LOD1 941 / 0.24 / 100% |
| `rice_growing` | CC BY 4.0 | 127,834 | 1.57 × 0.84 × 1.65 | LOD0 127,834 / 2.43 / 100% · LOD1 18,635 / 0.80 / 14.6% · LOD2 3,853 / 0.41 / 3.0% |
| `rice_plants` | CC BY 4.0 | 256,752 | 1.56 × 1.09 × 1.53 | LOD0 198,836 / 4.42 / 77.4% · LOD1 49,667 / 2.18 / 19.3% |
| `bamboo_clump` | CC BY 4.0 | 55,664 | 6.71 × 8.41 × 6.22 | LOD0 55,664 / 1.28 / 100% · LOD1 37,820 / 1.12 / 67.9% |
| `plastic_stool` | CC BY 4.0 | 18,598 | 0.37 × 0.46 × 0.37 | LOD0 18,598 / 0.41 / 100% |

(MB = decimal MB shown by the showcase; divide `bytes` by 1,048,576 for MiB.)

### Loading pipeline notes

* GLB files use `EXT_meshopt_compression` + `EXT_texture_webp` (and `KHR_mesh_quantization`);
  `Models.load()` wires `MeshoptDecoder`, so those decode out of the box.
* **DRACO:** all four CC BY slots (`bamboo_clump`, `plastic_stool`, `rice_growing`, `rice_plants`,
  every LOD) store their primitives with `KHR_draco_mesh_compression`. `Models.load()` registers a
  `DRACOLoader` (decoder files in `public/libs/draco/`, path = `BASE_URL + 'libs/draco/'`) and
  exposes it as `Models.dracoLoader`; nothing else is needed to load them.
  Known nit (library side, 2026-12-28): `models.js` calls `draco.setDecoderConfig({ type: 'wasm' })`,
  which three r188 marks deprecated and answers with one console warning
  (*“THREE.DRACOLoader: setDecoderConfig to has been deprecated…”*). Deleting that one line in
  `models.js` silences it — wasm is already the default. `showcase.js` keeps a defensive fallback
  that only runs when `Models.dracoLoader` is missing (older library builds).
* WebP textures are embedded; everything is loaded from `BASE_URL + 'assets/models/...'`.

### LOD selection guide

| Distance (approx.) | Trees & bamboo | Potted plants / shrubs | Ground cover |
|---|---|---|---|
| 0–10 m | LOD0 | LOD0 | LOD0 |
| 10–25 m | LOD1 | LOD1 | LOD1/LOD2 for clumps |
| 25 m+ | LOD2 (or impostor later) | LOD1 / cull | sprite/impostor or cull |
| `rice_growing` | LOD0 hero close-up, LOD1 mid patch, LOD2 scattered masses | | |

Instancing advice: `instantiate()` clones share geometry + materials, so each clone is one cheap
`Object3D` tree; for hundreds of clumps/rice tufts build `THREE.InstancedMesh` from the meshes of a
single loaded LOD (one `InstancedMesh` per mesh/material) to collapse draw calls. Keep a single
LOD per instanced batch and swap batches when crossing distance thresholds. Avoid per-instance
material clones (they break batching and the shared wind patch).

---

## 5. Environment presets (`src/library/environment.js` + `src/core/sky.js`)

`createSky(scene, renderer, { shadows = true })` adds the sky dome (shader: gradient, sun disc,
procedural cumulus, haze), a shadow-casting `DirectionalLight` sun (4096² map, ±38/±34 m frustum
around `roadX(8), 0, 6`), a `HemisphereLight`, `FogExp2` and a PMREM environment rendered from
the same sky shader.

| Preset | Sun dir (x, y, z) | Elevation | sunInt | hemiInt | envInt | Exposure | Cloud | Fog density | Post: heat / vignette / grain / bloom / memory |
|---|---|---|---|---|---|---|---|---|---|
| `present` | −0.62, 0.74, 0.30 | 47.1° | 4.4 | 0.72 | 0.9 | 1.06 | 0.42 | 0.0024 | 1.0 / 0.30 / 0.022 / 0.10 / 0.0 |
| `memory` | −0.82, 0.33, 0.47 | 19.2° | 3.7 | 0.42 | 0.58 | 1.04 | 0.60 | 0.0040 | 0.7 / 0.44 / 0.022 / 0.26 / 1.0 |
| `morning` | 0.70, 0.42, −0.45 | 26.8° | 3.3 | 0.70 | 0.8 | 1.02 | 0.50 | 0.0032 | 0.3 / 0.28 / 0.020 / 0.10 / 0.0 |
| `overcast` | −0.35, 0.86, 0.25 | 63.4° | 1.1 | 1.05 | 1.0 | 1.00 | 1.00 | 0.0045 | 0.0 / 0.26 / 0.020 / 0.08 / 0.0 |
| `dusk` | −0.72, 0.06, 0.62 | 3.6° | 1.2 | 0.32 | 0.4 | 1.05 | 0.55 | 0.0050 | 0.0 / 0.42 / 0.025 / 0.22 / 0.0 |
| `night` | 0.30, 0.55, −0.55 | 41.3° (moon) | 0.35 | 0.16 | 0.25 | 1.15 | 0.30 | 0.0050 | 0.0 / 0.45 / 0.030 / 0.20 / 0.0 |

`post` values are consumed by the main app's post pipeline (not by the raw WebGLRenderer in
`library.html`). `sunColor`, `zenith`, `horizon`, `haze`, `ground`, `fog`, `hemiSky`, `hemiGround`
live alongside in `LIGHTING_PRESETS`; `PRESET_NAMES` lists all six; `lerpPreset(a, b, t)` blends
numbers/vectors (not used by `sky.js`, available for custom transitions).

### Calling the sky

```js
const sky = createSky(scene, renderer, { shadows: true });
sky.snapPreset('dusk');                                  // instant switch, re-renders PMREM env
sky.setPresets('present', 'memory', { blend: 0, target: 1 }); // start at 'present', ease toward 'memory'
sky.setMemoryTarget(0.6);                                // Scene 01 helper: blend between present↔memory only
sky.snapMemory(1);                                       // Scene 01 helper: instant present↔memory snap
sky.update(camera, time, dt);                            // every frame: keeps dome on camera, eases blend, cloud time
```

`setPresets(from, to, { blend, snap, target })` sets `presetA = from`, `presetB = to`, applies
`blend` immediately and eases toward `target` (or `0`). `snapPreset(name)` sets both presets to
`name`. Returned handles: `mesh, sun, hemi, fog, uniforms, sunDir, blend, currentPresets,
refreshEnv(), update()`.

---

## 6. Wind system

`src/world/vegetation.js` exports the shared uniforms every foliage material samples:

```js
export const windUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 1.0 },
  uWindDir: { value: new THREE.Vector2(0.82, -0.57).normalize() },
};
```

Drive `windUniforms.uTime.value += dt` once per frame (the procedural grass/rice/leaf shaders in
`vegetation.js` read the same objects).

### Patching a material (scanned GLBs, kit fabric, anything)

The pattern used by `library.html` for scanned GLB leaves (works for `MeshStandardMaterial` and
`MeshPhysicalMaterial`, instanced or not):

```js
function patchWind(material, kind /* 'foliage' | 'stem' */) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.vertexShader = /* GLSL: uniform + noise declarations */ + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      /* declare vec4 mvPosition like the stock chunk, build twvWorld = modelMatrix * mvPosition
         (with instanceMatrix when USE_INSTANCING), displace twvWorld.xz, then
         mvPosition = viewMatrix * twvWorld; gl_Position = projectionMatrix * mvPosition; */
    );
  };
  material.customProgramCacheKey = () => 'my-wind-' + kind;
  material.needsUpdate = true;
}
```

Two rules that cost debugging time: (1) the replacement for `#include <project_vertex>` **must
still declare `vec4 mvPosition`** — later chunks (`worldpos_vertex`, fog, shadows) reference it;
(2) patch each material once (the cached GLB materials are shared by all clones) and give patched
materials a distinct `customProgramCacheKey`. The showcase classifies GLB material names:
`*_leaves, leaf_*, *_blade, rice_grain, fern, grass, shrub, nettle` → foliage (canopy sway +
travelling gusts + flutter); `*_branches, *_trunk, bamboo_green, rice_stem` → stem (small lean);
pots and the plastic stool are left alone. `showcase.js` keeps a **local copy** of the uniforms
with the same names/semantics so the page is self-contained; in the app import
`windUniforms` from `vegetation.js` so all foliage shares one gust field.

---

## 7. Spatial audio (`src/audio/soundscape.js`)

100 % procedural WebAudio (no audio files). `new Soundscape()` builds nothing until `start()`.

| Layer | Content | Spatialisation |
|---|---|---|
| Ambience | 3 abura-zemi buzz layers (looping noise → 2 bandpasses, 55–75 Hz AM, 9 kHz LP, slow swells, L/C/R panned through a duck + LP), minmin-zemi tonal phrases (9–22 s gaps, 3 panned sources), occasional kana-kana chirps, brown-noise breeze, leaf-rustle gusts, sparse birds | Stereo panning; listener position used for pole selection |
| Spatial | 2 nearest utility poles (100/200/50 Hz hum, HRTF, inverse roll-off) + vending-machine hum/buzz (120/240 Hz + noise, equal-power) | `PannerNode` with HRTF, positions from `configure()` |
| Memory | `enterMemory()`: ducks cicadas ≈ −7 dB + LP ≈ 3 kHz, fades in a warm detuned pad (Fmaj7 – Cmaj7/E – Am7 – G6, 3.3 s per chord), freewheel ticks, two “chin-chin” bells | `memoryBus`; `exitMemory()` fades out over ~1.8 s |
| SFX | `footstep(surface, speed)`: filtered-noise scuff + sine thump; surfaces `asphalt` (bp 1400 Hz), `concrete` (bp 2200 Hz), `metal` (bp 1900 Hz + 3.2 kHz ring) | Alternating stereo pan |

**API**

| Call | Purpose |
|---|---|
| `await audio.start()` | Create AudioContext + graph (call from a user gesture; safe to call twice). |
| `audio.stop()` | Fades master out, closes the context, resets state. |
| `audio.update(dt, listener)` | Per frame; `listener = { position:{x,y,z}, forward:{x,y,z} }` drives the WebAudio listener and the nearest-pole check. |
| `audio.configure({ vending, poles })` | Reposition sound sources. `vending: { x, y?, z }` (y default 1.15); `poles: [{ x, y?, z }]` (y default 3.0). Rebuilds panners live if running. |
| `audio.enterMemory()` / `audio.exitMemory()` | Crossfade the memory layer + duck cicadas. |
| `audio.footstep(surface = 'asphalt', speed = 1)` | One-shot footstep (`'concrete'`, `'metal'` supported). |
| `audio.setMasterVolume(v)` / `audio.setMuted(b)` | 0..1 volume (compressed via `v^1.3`), mute toggle. |
| `audio.isRunning`, `audio.memory`, `audio.masterVolume`, `audio.muted` | Read-only state. |

Default positions come from `src/core/layout.js`: vending machine at `roadPos(LANDMARKS.vending.z, LANDMARKS.vending.lateral, 1.15)`
and poles at `LANDMARKS.polesZ` × `LANDMARKS.poleLateral`, height 3.0 m. A new scene calls
`configure()` with its own landmarks before (or after) `start()`. All calls no-op safely when
audio is not running.

---

## 8. Architecture kit (`src/library/architecture.js`)

Pure builder functions on top of `Materials`; each returns a `THREE.Group` with merged meshes
(one mesh per material), metre UVs, real-world dimensions, `castShadow/receiveShadow` set, and a
`userData` block with stacking helpers. Import named functions or the default export;
`KIT_COMPONENTS` is the machine-readable catalogue (`{ name, title, description, dimensions,
materials, license }`, also rendered by `library.html`).

| Function | Defaults | Origin / facing | Meshes / tris (defaults) | Materials | Intended use |
|---|---|---|---|---|---|
| `buildBlockWall({ length=8, height=1.35, thickness=0.15, pilasterEvery=3.2, cap=true, footing=true, moss=true, tint, seed=1, ... })` | bay 3.2 m, pilaster 0.21 m, cap 0.06 m, footing 0.30 m | bottom-centre on ground, runs along X, front +Z; height = top of cap | 4 / 2,728 (1,368 without moss) | `concrete_block_wall_03` (tile 1.95×1.14, vertex colours, tint 0xd6dce6), `brushed_concrete` cap + footing, moss tufts | road/garden boundaries, compound walls, shop forecourt |
| `buildKawaraRoof({ width=8, depth=5, pitchDeg=25.5, overhang=0.65, ridge=true, eaveTiles=true, materialId='grey_roof_tiles', type='gable'\|'shed', thickness=0.09, rafters=true, rafterSpacing=0.45, verge=true, fascia=true, soffit=true, tint })` | rake 0.30 m; gable slopes ±Z; shed falls toward +Z | plan centre x=0; z=0 ridge (gable) or high edge (shed); y=0 = eave top surface | 7 / 9,248 (gable; shed 5 / 2,724; `grey_roof_tiles_02` 14,960) | `grey_roof_tiles` / `_02` deck + ridge/eave/verge trim, `dark_wooden_planks` fascia/soffit/rafters | house, storehouse, shed roofs; stacked on walls via `userData.rafterUnderAtWallY` |
| `buildSlidingWindow({ width=1.6, height=1.2, panes=2, frame='aluBronze', curtain=true, curtainColor=0xe6d6b8, curtainWidth=0.82, frosted=false, sill=true })` | face 0.048 m, depth 0.064 m | bottom-centre, faces +Z | 4 / 384 (160 without curtain) | `FRAME_STYLES` aluminium (or `'wood'`), physical glass, `rough_linen` curtain with baked fold shading, `brushed_concrete` sill | house windows, shop front, school |
| `buildSlidingDoor({ width=1.7, height=2.0, panels=2, frosted=true, frame='aluBronze', kickPanel=true, curtain=false, threshold=true })` | shares sash builder | bottom-centre, faces +Z | 3 / 184 | frame finish, frosted physical glass | engawa doors, shop entrances |
| `buildEngawa({ length=4.0, depth=1.0, height=0.42, materialId='japanese_cedar_planks', posts=3, boardWidth=0.195, joists=true, tint=0xc6b399, seed=1 })` | boards 0.195 m, posts 0.10 m | ground, plan centre; deck top at y=height; back edge z=-depth/2 against the wall | 3 / 276 | `japanese_cedar_planks` (vertex-coloured boards), `dark_wooden_planks`, `brushed_concrete` stones | verandas, shop decks, porch seating |
| `buildRainGutter({ length=6, color=0x4a3f36, downpipe=false, downpipeHeight=3.0, radius=0.055, bracketEvery=0.9, downpipeX, downpipeRun=0.12, ... })` | r 0.055 m, pipe r 0.038 m, elbow r 0.085 m | gutter rim centre (top y=0), runs along X; trough bottom y=-radius; downpipe returns toward -Z | 1 / 672 (1,260 with downpipe) | plain painted-metal PBR | eaves on houses/sheds, shop canopy |
| `buildCorrugatedAwning({ width=5, depth=1.5, drop=0.35, pitchDeg=12, posts=true, postHeight=2.4, postEvery=2.6, fabric=false, fabricColor=0x3f6b57, materialId='worn_corrugated_iron', tint, arms=true, armEvery=2.2, purlins=true, footing=true, valance=0.2 })` | effective drop = `drop` (or `depth·tan(pitchDeg)` when `drop:null`); posts end at y = -drop - postHeight | wall attach line top-centre (y=0, z=0 on wall); projects +Z | 3 / 336 (fabric 1,108; no posts 192) | `worn_corrugated_iron` (tile 1.22×1.8) or `rough_linen`, steel, concrete pads | shop fronts, lean-to roofs, bicycle shelter |
| `buildEaveRafters({ length=6, spacing=0.45, projection=0.65, rise=0, sectionWidth=0.045, sectionHeight=0.06, materialId='dark_wooden_planks', tint=0xb9a48c })` | — | wall line, rafters reach +Z and drop by `rise` | 1 / 168 | `dark_wooden_planks` | porches, lean-tos, exposed eave detail |

Also exported: `SCAN_TILE` (corrections above), `FRAME_STYLES` (`aluBronze`, `aluChampagne`,
`aluSilver`, `aluWhite`, `aluBlack`), `frameMaterial(style)`, `glassMaterial(frosted)`,
`GeoBatch` + `projectBoxUV` (the batching / metre-UV helpers used by the showcase facade), and
`KIT_NOTES`. **Utility poles are not in this kit** — they are owned by `src/world/props.js`.

### Usage example

```js
const roof = buildKawaraRoof({ width: 7.3, depth: 4.6, pitchDeg: 25.5, overhang: 0.65 });
roof.position.set(0, 2.72 - roof.userData.rafterUnderAtWallY, -2.3); // wall top 2.72 m, building centre z = -2.3
scene.add(roof);
// roof.userData → { eaveY: 0, ridgeY: 1.407, ridgeTopY: 1.643, pitch: 25.5, run: 2.95, rise: 1.407,
//                   slopeLength: 3.268, thickness: 0.09, width: 7.3, depth: 4.6, tileColumns: 24,
//                   tilePitch: 0.304, type: 'gable', overhang: 0.65, rafterUnderAtWallY: 0.153, ... }
// (the 8 x 5 m default gives ridgeY 1.502, ridgeTopY 1.738, slopeLength 3.490, 27 columns x 0.296 m)

const win = buildSlidingWindow({ width: 1.6, height: 1.2, curtain: true, curtainColor: 0xdcc59c });
win.position.set(-1.9, 1.02, 0.03); // bottom-centre of the opening, 3 cm proud of the wall
scene.add(win);

const gutter = buildRainGutter({ length: 7.34, downpipe: true, downpipeHeight: 2.2, downpipeX: -3.22, downpipeRun: 0.40 });
gutter.position.set(0, roofY - 0.185, 0.725); // rim tucked under the fascia; downpipe lands ~13 cm off the wall
scene.add(gutter);

const wall = buildBlockWall({ length: 6.6, height: 1.32, pilasterEvery: 2.2, moss: true, seed: 3 });
wall.position.set(-7.0, 0, 2.55);
scene.add(wall);
```

Roof stacking rule: with `gable`, the roof's `depth` is the building depth, `width` is the total
roof width including verges, the eave edge sits at `z = ±(depth/2 + overhang)` in roof space and
`rafterUnderAtWallY` is the roof-local height of the rafter underside at the wall line
(`overhang·tan(pitch) − (thickness + 0.084)·cos(pitch)`). For `shed`, the high edge is at
`z = -depth/2` and the eave at `z = depth/2 + overhang`.

Kit caveats: glass, curtains and frosted panes skip shadow casting (`castShadow = false`,
`renderOrder` 2–4) so they stay see-through; the component constructors create their geometries
eagerly (build once, place many); `GeoBatch` converts a bucket to non-indexed when custom
non-indexed geometry (e.g. `ExtrudeGeometry` gable walls) joins indexed boxes.

---

## 9. Asset optimisation pipeline

```bash
# 1. Download sources (Poly Haven 1k/2k textures + glTF, Asia 3D Assets hero_web GLBs)
node tools/assets/fetch_assets.mjs                 # → %TEMP%/tshd-assets-src/ (textures/, models_src/)

# 2. Optimise + publish (both steps run when no argument is given)
node tools/assets/optimize_models.mjs              # textures + all 16 model slots + manifests
node tools/assets/optimize_models.mjs textures     # only re-publish texture sets + texture manifest
node tools/assets/optimize_models.mjs tree_island_01,bamboo_clump   # only these slots (manifest merged)
node tools/assets/optimize_models.mjs models       # all model slots, skip textures
```

What `optimize_models.mjs` does per slot (config table `CONFIG` at the top of the file):

1. Read the source glTF/GLB with `@gltf-transform/core` (+ `ALL_EXTENSIONS`; the IO is also
   registered with `draco3dgltf` + `MeshoptEncoder` dependencies).
2. `doc.transform(weld(), prune())`, then for each entry in `lods: [{ t, e }]`:
   `simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, t / currentTris), error: e })`
   when the ratio is below 0.995 → target triangle count `t` with meshoptimizer relative error
   `e` (trees ≈ 220k/70k/18k at e = 0.003/0.008/0.025; grass clumps 40k/12k/3k; rice_growing
   keeps LOD0, then 14k, 4k; a `t: 0` entry keeps full geometry).
3. `prune(), dedup()`; when `cfg.tex` is set, `textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 80, resize: [tex, tex] })`
   (Poly Haven slots 1024 px, `tree_jacaranda` 2048 px; Asia slots use `tex: null` and keep their
   original maps; `plastic_stool` is a `passthrough: true` copy of the author's GLB).
4. `quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' })` → `<slot>_lodN.glb`, then
   writes `<slot>/meta.json` and merges `public/assets/models/manifest.json` (existing entries for
   other slots are kept).
5. Textures (unless only model slots were named): copies each set + `meta.json`, writes
   `textures/manifest.json` and `ATTRIBUTION.md`.

**Source → shipped totals:** source tree packages were 44–205 MB each (426 MB of Poly Haven 1k
glTFs + 3.38 MB of Asia `hero_web` GLBs); the shipped library is **55.5 MB** of GLBs (33 LOD files)
and **124.1 MB** of textures. Example reductions: `tree_island_01` 1,599,403 → 215,034 triangles
(−86.6 % at LOD0, −98.9 % at LOD2); `tree_small_02` 2,062,487 → 179,383; `rice_plants` 256,752 →
198,836 (LOD0) / 49,667 (LOD1); `plastic_stool` unchanged (passthrough). Full per-LOD figures are
in §4 and `docs/07-asset-library.md`.

> Pipeline gotcha to keep in mind: the four Asia slots still contain Draco-compressed primitives
> after this pipeline, which is why `Models.load()` registers a DRACOLoader for them (§4).

---

## 10. Showcase page (`library.html` + `src/library/showcase.js`)

```bash
npm run dev                                   # or: node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5186
# open http://127.0.0.1:5186/library.html    (deep links: #materials #models #kit #wind)
```

`library.html` is its own HTML entry loading only `/src/library/showcase.js`; the main app never
imports it, so showcase code and its demo data cost nothing in the main bundle. (It is not yet in
`vite.config.js` `build.rollupOptions.input`; add `library: 'library.html'` there to emit it in
production builds. The Draco decoder it needs is already bundled at `public/libs/draco/`.)

| View | What it renders | Controls |
|---|---|---|
| **01 Materials** | 25 spheres (`Materials.get(id, { tile: 1.15 })`) on a dark showroom floor with projected 3D labels (id · tile · licence) and a full list of sets with tile corrections, maps and source links | gentle camera sway, drag / wheel, wind-independent |
| **02 Models** | Turntable for any of the 16 slots at real scale, LOD 0/1/2 chips with live triangle counts, file sizes, source reduction, real bounds and CC BY attribution; **Arrange all 16 slots** shows every model at once (trees & rice at reduced LODs) | click cards, LOD chips, pause turntable, orbit / zoom |
| **03 Architecture Kit** | The test façade: block wall, kawara roof, sliding window, sliding door, engawa, gutter + downpipe, corrugated awning, plus GLB props (potted plants, stool, garden tree) under `createSky` with live preset switching. A warm interior PointLight rises at dusk/night | camera chips / component cards (façade, roof, window, door, engawa, wall, gutter, awning), orbit / zoom |
| **04 Wind & Grove** | 4 scanned trees/bamboo + 12 LOD-2 rice clumps with the local vertex-shader wind patch applied to GLB materials; lists every patched material and its kind (foliage / stem) | Wind slider 0–2.2 (shared uniform), orbit / zoom |

Global UI: lighting preset switcher (`present, memory, morning, overcast, dusk, night` →
`sky.snapPreset(name)`), auto-rotate toggle (double-click the canvas), wind slider, FPS / draw-call /
triangle readout, credits footer (Poly Haven CC0; Asia 3D Assets by PandhuWibowo CC BY 4.0,
optimised; three.js MIT).

Debug / QA hook:

```js
window.__SHOWCASE__.setView('kit' | 'models' | 'wind' | 'materials');
window.__SHOWCASE__.setPreset('night');
window.__SHOWCASE__.focusModel('bamboo_clump', 1);  window.__SHOWCASE__.showAll();
window.__SHOWCASE__.setKitCam('awning');             window.__SHOWCASE__.setWind(1.4);
window.__SHOWCASE__.getState();                      // view, preset, loaded flags, counts, render stats, errors
```

---

## 11. Provenance & licences

* **Poly Haven** — 25 texture sets + 12 plant models, **CC0 1.0** (public domain; credited
  voluntarily, authors listed in `public/assets/textures/manifest.json` and
  `docs/licenses/ATTRIBUTION.md`).
* **Asia 3D Assets by PandhuWibowo** — `rice_growing`, `rice_plants`, `bamboo_clump`,
  `plastic_stool`, **CC BY 4.0**. Required line: *“Asia 3D Assets” by PandhuWibowo,
  https://github.com/PandhuWibowo/asia-3d-assets, licensed under CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/); converted to optimized GLB (no visual changes).*
  Each GLB's `meta.json` and the model manifest carry this string.
* **three.js 0.188** MIT; Vite, Playwright, glTF-Transform tooling licences are listed in
  `docs/licenses/ATTRIBUTION.md`.
* Background research, source audit and licence texts: `docs/06-asset-sources.md`,
  `docs/licenses/ATTRIBUTION.md`, `docs/licenses/CC0-1.0.txt`, `docs/licenses/CC-BY-4.0.txt`.
* No AI-generated imagery is used; all geometry is scanned or procedural project code.

---

## 12. Known limits & next steps

* **DRACO** — handled: `models.js` registers a DRACOLoader backed by `public/libs/draco/`. One
  leftover r188 deprecation warning comes from `draco.setDecoderConfig({ type: 'wasm' })` inside
  `models.js` (harmless; remove that line to silence it). Re-exporting the four slots without
  Draco would drop the decoder dependency altogether.
* **Showcase not in the production build yet** — needs `library.html` in
  `vite.config.js` rollup inputs (the DRACO decoder is already under `public/libs/draco/`).
* **Texture memory** — the swatch view loads all 25 sets (~928 MB VRAM uncompressed); no KTX2
  compression yet. `Materials` clones textures per material variant (different `tile`/`tint`),
  so many variants of the same scan multiply GPU memory.
* **Materials API** — `Materials.load()` has no unload/dispose; `_build()` duplicates
  roughness-clamp logic; `disp.jpg` maps are not published.
* **Wind** — the showcase's wind classification is name-based and tuned for the current GLB
  materials; procedural wind in `vegetation.js` needs vertex attribute `aWind` and is separate
  from the GLB wind patch. Strong wind only moves foliage — props/roofs do not react.
* **Architecture kit** — components are static merged meshes (no doors that slide, no LODs);
  overhang geometry is tuned for 20–40° pitches; `type='shed'` expects the high edge at the back;
  block wall vertex mottling is low-frequency on long walls; roof tiles are a scanned flat sheet
  with geometric eave/ridge/verge trims rather than individually modelled pan tiles.
  Utility poles, wires and terrain remain in `props.js` / `terrain.js`.
* **Audio** — no recorded ambience yet (procedural only); `start()` must follow a user gesture.
* **Models** — `tree_jacaranda` is 24 m wide (backdrop only); `grass_bermuda` LOD0/LOD1 files are
  identical; `fern_set`, `shrub_03/04`, `nettle_plant`, `plastic_stool` ship a single LOD.
  Next: meshopt/gpu instancing helper in `Models`, impostor LODs for far trees (see
  `docs/06-asset-sources.md` §6–7), optional ambientCG fallback materials.
