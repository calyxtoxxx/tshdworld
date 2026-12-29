# src/library — TSHDWORLD reusable asset foundation (Revision 2)

Developer quick reference for the scanned-material library, model library (LODs / instancing / safe variants / disposal), lighting presets, production architecture kit, wind and spatial audio. Full tables, provenance and verification: `docs/07-asset-library.md`, `docs/08-upgrade-report.md`.

## Golden rules

1. **UVs in metres** for every mesh that uses `Materials`. The library converts to `repeat = 1 / scannedTileMeters`.
2. **Never mutate cached materials**: `Materials.get()` results, `Models.loadModel()` materials. Use `Materials.clone()` or `Models.materialVariant(slot, lod, key, setup)`.
3. **Preload only what a scene uses**: `Materials.load({ preload: 'scene01' | ['id', …] | 'all' })`. Other sets load lazily via `get()` / `getAsync()` / `loadSet()`.
4. **LOD first**: LOD0 only for 2–4 hero objects, LOD1 near/mid, LOD2 far. Use `Models.createInstanced()` for repeated props/plants.
5. **Free when leaving a scene**: `Materials.releaseUnused(ids)` / `disposeSet(id)` / `disposeAll()`, `Models.dispose(slot, lod?)` / `clearVariants()`.

## Materials — `materials.js`

```js
import { Materials } from './library/materials.js';
await Materials.load({ anisotropy: renderer.capabilities.getMaxAnisotropy(), preload: 'scene01' }); // manifest + 20/25 sets
const asphalt = Materials.get('asphalt_02', { vertexColors: true, env: 0.5, normalScale: 0.82 }); // cached, base textures shared
const roof = Materials.clone('grey_roof_tiles', { tile: [3.0, 2.5], roughnessClampMin: 0.72 });   // fresh, per-object tweak
const prop = await Materials.getAsync('worn_asphalt', { tile: 2.0 });                             // lazy set, awaited
Materials.disposeSet('worn_asphalt');               // free textures + variants + cached materials of a set
Materials.releaseUnused(['asphalt_02', 'grey_roof_tiles']); // after changing scene
```

- Options: `tile, tint, roughness, metalness, normalScale, aoIntensity, env, vertexColors, side, transparent, opacity, alphaTest, polygonOffset, emissive, emissiveIntensity, clearcoat, clearcoatRoughness, repeatX/Y, offsetX/Y, rotation, roughnessClampMin/Max, macro`.
- `macro: { scale, contrast, rough, moss, streak, warm }` (revision 3) injects world-space fbm brightness drift, weathering streaks and moss/weather tint into the shader to break tile repetition on roofs, walls, concrete, wood and asphalt (no extra textures/draw calls).
- `tint` multiplies linearly (darken only); for dark scans lift `mat.color` with a gain on a clone.
- Texture sets (25), scanned tile metres, licence and preload flags are listed in `docs/07-asset-library.md` §2.3 and `public/assets/textures/manifest.json`.
- Measured at Scene 01 boot: 20/25 sets, 60 base maps, 141 transform variants, 201 CPU texture objects, unique-source GPU estimate 847.8 MB.

## Models — `models.js`

```js
import { Models } from './library/models.js';
await Models.load();                                        // manifest only
const tree = await Models.instantiate('potted_plant_01', { lod: 1 });        // cloned Group, shared geometry/materials
const clumps = await Models.createInstanced('grass_clump_set', {           // one InstancedMesh per mesh part
  lod: 2, transforms: [{ x: 1, y: 0, z: 5, yaw: 0.4, s: 1.6 }, { x: 2, y: 0, z: 6, s: 1.3 }],
  castShadow: false, materialVariant: { key: 'wind', setup: (m) => { m.alphaTest = 0.5; /* patch once */ } },
});
scene.add(clumps.group);                                    // { group, meshes, count, triangles }
Models.dispose('tree_small_02', 2);                         // free one slot+LOD (geometry, textures, variants)
Models.disposeAll();
```

- Slots (18): 6 trees (`tree_jacaranda`, `tree_island_01/02`, `tree_small_02`, `tree_fir_01`, `tree_pine_sapling`), ground cover (`grass_clump_set`, `grass_bermuda`, `fern_set`, `shrub_03/04`, `nettle_plant`), crops (`rice_growing`, `rice_plants`), `bamboo_clump`, `potted_plant_01/02`, `plastic_stool`. Full LOD table in `docs/07-asset-library.md` §3.3.
- Loader: GLTFLoader + MeshoptDecoder + DRACOLoader (`public/libs/draco/`), textures WebP, quantised attributes dequantised by consumers where needed.
- `Models.materialVariant(slot, lod, key, setupFn)` caches cloned materials per key; `Models.safeMaterials(root)` clones all materials under any Group.

## Lighting presets — `environment.js` + `core/sky.js`

```js
import { createSky } from '../core/sky.js';
const sky = createSky(scene, renderer);                     // defaults to present afternoon
sky.setPresets('present', 'morning', { blend: 0, target: 1 }); // animate toward the second preset
sky.snapPreset('memory');                                   // instant switch + new PMREM environment map
```

Presets: `present`, `memory` (Scene 01), `morning`, `overcast`, `dusk`, `night` — fields: sunDir, sunColor, zenith, horizon, haze, ground, sunInt, hemiInt, envInt, exposure, cloudAmt, fog, fogDensity, hemiSky, hemiGround, post { heat, vignette, grain, bloom, memory }.

## Architecture kit — `architecture.js` (production-tested in Scene 01)

```js
import { buildBlockWall, buildKawaraRoof, buildSlidingWindow, buildSlidingDoor, buildPlasterWall, buildGableWall, buildRainGutter, wallCollider } from './library/architecture.js';

const wall = buildBlockWall({ curve: { zMin: 1, zMax: 34.5, lateral: -2.95, roadX }, height: 1.35, thickness: 0.15, pilasterEvery: 3.2 });
const roof = buildKawaraRoof({ width: 9, depth: 7.5, pitchDeg: 25, overhang: 0.62 });          // gabled by default; type: 'shed'
const win = buildSlidingWindow({ width: 1.6, height: 1.2, panes: 2, curtain: true });            // origin bottom-centre, faces +Z
const door = buildSlidingDoor({ width: 1.7, height: 2.0, panels: 2, frosted: true });
const gutter = buildRainGutter({ length: 8, downpipe: true, downpipeHeight: 3.0 });
const col = wallCollider({ zMin: 1, zMax: 34.5, lateral: -2.95, height: 1.35 });                 // AABB chunk helper
```

- Components: `buildBlockWall`, `buildPlasterWall`, `buildGableWall`, `buildKawaraRoof`, `buildSlidingWindow`, `buildSlidingDoor`, `buildRainGutter`, `buildEngawa`, `buildCorrugatedAwning`, `buildEaveRafters`. Metadata: `KIT_COMPONENTS`, `KIT_NOTES`, `SCAN_TILE`, `FRAME_STYLES`.
- Scene 01 production usage: block walls/return wall/gate pillar (`buildBlockWall`), House C (`buildPlasterWall`, `buildGableWall`, `buildKawaraRoof`, 5× `buildSlidingWindow`, `buildSlidingDoor`, `buildRainGutter`), three distant filler houses (`buildKawaraRoof`, `buildSlidingWindow`, `buildSlidingDoor`), `wallCollider`.
- `buildEngawa`, `buildCorrugatedAwning`, `buildEaveRafters` remain showcase/standalone.
- Showcase: run `npm run dev` (or preview) and open `/library.html` (`#materials`, `#models`, `#kit`, `#wind`). `library.html` is a Vite entry in `vite.config.js` and is emitted to `dist/library.html`.

## Ground dressing & valley terrain — `src/world/grounds.js`, `src/world/terrain.js`

```js
import { createGrounds } from './world/grounds.js';
import { terrainGroundY, terrainYardOffset } from './world/terrain.js';
const grounds = await createGrounds(scene);   // { group, stats, update() }: organic scanned-material ground patches,
// stepping-stone paths, fenced kitchen garden + crops, firewood, leaves/pebbles/twigs, clustered understory instancing.
```

- `terrainGroundY(wx, wz)` gives the meadow height including the subtle left-side yard undulation; place ground props/plants with it.
- `createSideHills()` (terrain.js) adds the west/east forested valley slopes behind the tree belts; the directional shadow frustum in `sky.js` covers the full playable corridor (z −78…+42).

## Wind & vegetation — `src/world/vegetation.js`

```js
import { createVegetation, windUniforms } from './world/vegetation.js';
const veg = await createVegetation(scene);    // { group, update(time, dt), stats }
// per frame: veg.update(time, dt) updates windUniforms.uTime / uWindStrength
```

Wind/backlight patch recipe for scanned GLB materials: clone the material once (never mutate cached), set cutout (`alphaTest 0.30–0.52`, `DoubleSide`, `depthWrite`), inject wind displacement + translucent rim via `onBeforeCompile` using shared `windUniforms` and `customProgramCacheKey`.

## Spatial audio — `src/audio/soundscape.js`

```js
import { Soundscape } from './audio/soundscape.js';
const audio = new Soundscape();
// inside a user click handler:
await audio.start();                                  // synth graph + async decode of 6 recorded layers
audio.configure({ vending: vendingPos, poles: polePositions });
// every frame:
audio.update(dt, { position: camera.position, forward: cameraForward });
audio.footstep('asphalt', 1.0);                       // 'asphalt' | 'concrete' | 'metal'
audio.enterMemory(); /* … */ audio.exitMemory();
```

- Recorded Wikimedia Commons layers: `cicada_chorus_loop`, `cicada_minmin_loop`, `wind_leaves_loop`, `breeze_birds_loop`, `bird_hototogisu`, `bird_uguisu` (ogg + mp3, manifest in `public/assets/audio/manifest.json`). Synth fallback layers run if decoding fails.
- Diagnostics: `audio.recordedState` → `{ state, loaded, failed, layers }`; `audio.getOutputTap()` → MediaStream of the post-compressor output (used by `tools/audio_capture.mjs`).
- Measured in headed Chromium: ambient RMS -18.97 dBFS, memory RMS -25.12 dBFS, 48 kHz, 6/6 layers.

## Tools

| Tool | Purpose |
|---|---|
| `node tools/assets/fetch_assets.mjs [textures|models|all]` | Download curated CC0 / CC-BY sources into `%TEMP%/tshd-assets-src`. |
| `node tools/assets/optimize_models.mjs [slots|models|textures]` | Publish textures; LOD simplification + WebP + Meshopt GLBs + manifests. |
| `node tools/closeups.mjs [all|wide|road|wall|houses|shop|vending|bike|veg|infra|water|fp|memory] [--raw-also]` | Close-up QA stills → `docs/closeups/`. |
| `node tools/perf.mjs` | vsync FPS + GPU frame time (EXT_disjoint_timer_query_webgl2) → `docs/performance.json`. |
| `node tools/audio_capture.mjs` | Headed-browser audio verification + RMS measurement + WebM capture → `docs/audio/`. |
| `node tools/library_check.mjs` | Lazy load / texture sharing / safe variants / instancing / disposal checks → `docs/library_check.json`. |
| `node tools/shoot.mjs [all|quick|click|memory]` | Gameplay screenshots, prompt→memory→return flow, FPS + console capture. |
| `node tools/qa.mjs` | Audio context, pointer lock, movement, interaction skip checks. |
| `node tools/walkthrough.mjs` | Records `docs/walkthrough.webm`. |
