# Milestone 1 · Technology & Asset Audit

**Project:** THE SUMMER WE LEFT BEHIND
**Scope:** what we build with, what we deliberately do not build with yet, what every environment will need, and the performance envelope we hold ourselves to.
**Audit date:** 2026-12-28. **Audit basis:** `package.json`, `package-lock.json` (installed versions), the files under `node_modules/three` (three **0.188.0**), and the repository files `src/core/layout.js`, `src/core/sky.js`, `src/core/textures.js`, `src/core/rng.js`, `src/world/terrain.js`. At audit time `src/main.js`, `vegetation.js`, `buildings.js`, `props.js`, `bicycle.js`, `memory.js` and `soundscape.js` were being authored in parallel for the vertical slice; items depending on them are marked **[slice]** and must be re-verified against those files before release.

```
STATUS LEGEND
  [built]   verified in repo / installed three package at audit time
  [slice]   vertical slice of this milestone; module in progress in parallel — verify on integration
  [planned] designed, not built
  Deferred  consciously postponed; trigger condition stated
```

---

## 1. Chosen stack at a glance

| Layer | Choice | Verification | Notes |
|-------|--------|--------------|-------|
| Language / runtime | ES modules (browser), `"type": "module"` | `package.json` [built] | No TypeScript, no framework |
| Bundler / dev server | **Vite 7** (installed **7.3.8**, declared `^7.2.0`), scripts `dev` (127.0.0.1:5173), `build`, `preview` (4173) | `package.json`, `node_modules/vite/package.json` [built] | Playwright-core 1.57.0 is a devDependency for verification captures |
| 3D engine | **three 0.188.0** (`^0.188.0`) | `package.json`, `node_modules/three/package.json` [built] | Addons imported from `three/addons/…` (`examples/jsm`) |
| Renderer | **`THREE.WebGLRenderer`** on WebGL 2, **ACES filmic tone mapping** (`ACESFilmicToneMapping`), exposure driven by `sky.js` (1.0 present / 1.0 memory) | `WebGLRenderer`, `ACESFilmicToneMapping` exports present in `three.module.js` [built]; renderer creation in `main.js` [slice]; `renderer.toneMappingExposure` set in `sky.js` [built] | WebGPU deliberately off for now (§2) |
| Shadows | **PCFSoft**, one directional light, **4096 × 4096** map; ortho frustum left/right ±38 m, top/bottom +34/−34 m, near 1, far 190; `bias −0.00035`, `normalBias 0.035` | Frustum, map size, biases set in `sky.js` [built]; `PCFSoftShadowMap` export present [built]; `renderer.shadowMap.enabled` + type [slice] | Sun placed at `target + sunDir × 95`, target `(roadX(8), 0, 6)` |
| Sky & IBL | Custom GLSL sky dome (`SphereGeometry(1, 48, 24)`, `BackSide`, `depthWrite:false`, `frustumCulled:false`, `renderOrder:-100`, `gl_Position = p.xyww`), **PMREM** environment rendered from the same material (`fromScene(envScene, 0.02, 0.1, 50)`) | `sky.js` [built]; `PMREMGenerator` export present [built] | Environment refreshed on `snapMemory`; old render target disposed |
| Atmosphere | `FogExp2` (present 0.0036 / memory 0.0056), horizon haze band in the sky shader, three vertex-coloured mountain rings with distance-blueing | `sky.js`, `terrain.js` [built] | Analytic haze only — no volumetric fog |
| Post-processing | `EffectComposer` → `RenderPass` → `UnrealBloomPass` (subtle) → **`GradePass`** (project `ShaderPass`: heat shimmer, vignette, film grain) → `OutputPass` | `EffectComposer.js`, `RenderPass.js`, `UnrealBloomPass.js`, `ShaderPass.js`, `OutputPass.js`, `Pass.js` all present in `examples/jsm/postprocessing/` [built]; chain itself [slice] | `OutputPass` owns ACES + sRGB conversion when the composer is used |
| Audio | Web Audio API, spatial panners, synthesised/recorded beds | `soundscape.js` [slice] | No external audio assets shipped in the slice |
| Input / camera | Custom first-person camera, pointer lock, walk 1.5–1.8 m/s, eye 1.62 m, smooth accel, subtle bob; memory camera is authored/cinematic | [slice] | No orbit/pointer-lock addon dependency |

**Post chain intent**

```text
 scene (linear HDR) ──► RenderPass ──► UnrealBloomPass ──► GradePass ──► OutputPass ──► canvas (sRGB)
                                       subtle, high          heat shimmer   ACES tone map
                                       threshold only        (horizon only) + colour-space
                                                             vignette, grain
```

- **Bloom is a scalpel, not a look:** threshold high enough that only the sun disc / sky HDR values and the vending-machine tube glow contribute; strength and radius kept low (start strength ≈ 0.12–0.2, radius ≈ 0.4, threshold ≈ 0.9 — tune in Grade/QA). `UnrealBloomPass(resolution, strength = 1, radius, threshold)` signature verified in the installed file.
- **GradePass** is project code. It must fade its grain/shimmer to zero inside the letterbox bars and never displace HUD/canvas-2D overlays. During memory it should reduce heat shimmer (calmer late afternoon) and leave grain roughly unchanged.
- **Tone mapping ownership:** because a composer is in use, tone mapping must be applied by `OutputPass`, not by `renderer.toneMapping` on intermediate targets (three.js manual: post-processing). `sky.js` already writes `renderer.toneMappingExposure`, which `OutputPass` reads via the renderer — keep it that way.
- **Anti-aliasing with a composer:** composer render targets are not automatically multisampled. Pick one and verify in `main.js` [slice]: (a) a multisampled `WebGLRenderTarget` (`samples: 4`, WebGL 2), or (b) `SMAAPass` / `FXAAPass` (both files present in `examples/jsm/postprocessing/`). Thin wires and kawara ridges will alias badly without one of these.

**Verified files and exports (audit evidence)**

| Check | Result |
|-------|--------|
| three version | 0.188.0 |
| Vite installed version | 7.3.8 |
| Build files in `node_modules/three/build` | `three.module.js`, `three.core.js`, `three.cjs`, **`three.webgpu.js`**, **`three.tsl.js`**, `three.nodes.js` |
| `package.json` exports | `"./webgpu": "./build/three.webgpu.js"`, `"./tsl": "./build/three.tsl.js"` |
| Post-processing files present | `EffectComposer`, `RenderPass`, `UnrealBloomPass`, `ShaderPass`, `OutputPass`, `SMAAPass`, `FXAAPass`, `Pass`, `MaskPass`, `BloomPass`, `FilmPass`, `BokehPass`, … |
| SSAO / GTAO | **No** WebGL `SSAOPass`/`GTAOPass` in `examples/jsm/postprocessing`; present only as TSL display nodes: `examples/jsm/tsl/display/SSAONode.js`, `examples/jsm/tsl/display/GTAONode.js` |
| Other verified addons | `objects/Reflector.js`, `objects/Water.js`, `objects/Sky.js`, `objects/BatchedMesh.js`, `objects/InstancedMesh.js`, `extras/PMREMGenerator.js`, `utils/BufferGeometryUtils.js`, `math/ImprovedNoise.js`, `math/SimplexNoise.js` |
| Loaders present | `GLTFLoader`, `DRACOLoader`, `KTX2Loader`, `RGBELoader`, `EXRLoader`, `HDRLoader`, `PLYLoader`, `SPZLoader`, `GaussianSplatPLYLoader`, `GLTFGaussianSplatLoaderExtension`, `libs/meshopt_decoder.module.js` |
| WebGPU build exports check | `WebGPURenderer`, `MeshStandardNodeMaterial`, `RenderPipeline`, `PostProcessing` strings present in `three.webgpu.js` |
| TSL build exports check | `Fn`, `uniform`, `texture`, `uv`, `time`, `positionLocal`, `mix`, `smoothstep` present in `three.tsl.js` |
| Core exports check | `PCFSoftShadowMap`, `ACESFilmicToneMapping`, `WebGLRenderer`, `PMREMGenerator`, `FogExp2`, `InstancedMesh`, `BatchedMesh`, `ShaderMaterial`, `CanvasTexture`, `SRGBColorSpace`, `NoColorSpace`, `RepeatWrapping` present in `three.module.js` |

---

## 2. WebGPU path (planned progressive enhancement)

**What exists in 0.188.** `three/webgpu` ships `WebGPURenderer`, which targets WebGPU and automatically falls back to a WebGL 2 backend. With it, custom shading is written in **TSL** (Three.js Shading Language) as node graphs, and post-processing uses the node-based `PostProcessing` / `RenderPipeline` stack rather than `EffectComposer`. Both build files (`three.webgpu.js`, `three.tsl.js`) are present in the installed package and their key exports were verified (§1).

**Why the current build uses `WebGLRenderer`.**

1. **Compatibility is verified:** WebGL 2 is available on every browser we care about, including machines without WebGPU enabled or on older drivers; WebGPU availability and driver behaviour still vary across Windows/Linux/macOS setups.
2. **The slice's custom shaders are GLSL:** the sky dome, wind, wire sway and heat shimmer are `ShaderMaterial` / `ShaderPass` GLSL. `WebGPURenderer` does not consume raw GLSL materials — every one would need a TSL port.
3. **The post chain is built and verified around `EffectComposer`** (`RenderPass`, `UnrealBloomPass`, `OutputPass` exist and are stable); the equivalent node post stack is a different API with different tuning.
4. **Delivery risk:** the vertical slice's job is to prove the look and the memory loop, not the renderer backend.

**Planned enhancement route (post-slice).**

| Step | Work | Exit criterion |
|------|------|----------------|
| W1 | Add a renderer factory: `?renderer=webgpu` flag + `navigator.gpu` detection; keep WebGL as default fallback | Toggle loads the same scene without console errors on a WebGPU-capable browser |
| W2 | Port materials in dependency order: sky dome (TSL `Fn`), vegetation wind, wires, water, then GradePass as a TSL node | Visual parity stills at matched camera poses (difference within agreed tolerance) |
| W3 | Replace `EffectComposer` chain with node `PostProcessing` (`pass`/`bloom`/custom grade) | Frame-time parity or better on the 5060 Ti target |
| W4 | Evaluate TSL `GTAONode` and `SSAONode` for ambient occlusion on the WebGPU path | AO adds contact grounding without halos on foliage cards |
| W5 | Flip default to WebGPU where available, WebGL fallback retained | Full regression pass on both backends |

**Rule:** no feature may ship WebGPU-only. Every visual improvement must have a WebGL 2 equivalent or a graceful absence.

---

## 3. Content pipeline principles

### 3.1 No AI-generated imagery

- **Zero** AI-generated or AI-upscaled images, textures, sky panoramas, reference plates or audio in the repository or in the build.
- Every surface colour/normal/roughness map in the slice is produced at runtime on a 2D canvas from tileable noise and cached (`src/core/textures.js`: `buildPBR` + generators + `T.*` cache + `tiled()` clones that share the image source).
- Leaf, grass, rice and soft-dot alpha cards are likewise drawn procedurally (`genLeafCluster`, `genGrassClump`, `genRicePlant`, `genSoftDot`).
- Photographs that appear in Scene 07 must be **captured in-engine** from the actual world (Playwright/headless screenshots or player-taken captures saved as static assets) — they depict our own village, so they cannot be synthetic stock.

### 3.2 Procedural geometry now

- Road, gutters, grates, channel, paddies, bunds, mountain rings: procedural `BufferGeometry` (`terrain.js`).
- Slice dressing (vegetation, houses, poles/wires, vending machine, shop, bicycle) is expected to be procedural mesh construction from primitives + generated geometry [slice].
- All mesh builders take seeds from `rng.js` so scenes rebuild identically.

### 3.3 Blender / glTF pipeline — reserved for later high-detail assets

**When:** Milestone 3+ (interiors, hero props, memory figures) and only where procedural primitives cannot reach the bar (ergonomic furniture, camera prop with buttons/lens, school desks, bicycle silhouette close-up, hands/figures in memory).
**How:** author in Blender → export **glTF 2.0 (.glb)** with baked PBR maps → load with `GLTFLoader` (+ `DRACOLoader` / `KTX2Loader` / meshopt, all present in the installed three package). Geometry is merged by material at export; triangle and draw-call budgets are checked against §8 before merge. Textures remain hand-made or procedural-baked (never generated).
**Conventions:** metres, +Y up, front facing +Z or −Z documented per asset, origin at ground contact, scale 1.0; naming `env_prop_variant`.

### 3.4 Gaussian splatting — evaluated, not used in the vertical slice

| Aspect | Finding |
|--------|---------|
| Tooling available | 0.188 ships `SPZLoader`, `PLYLoader`, `GaussianSplatPLYLoader` and `GLTFGaussianSplatLoaderExtension` — so the format is no longer exotic |
| Where it could help | Distant mountain/forest backdrop captures, a photoreal forest wall for Scene 06, or a riverbank panorama for Scene 05 — *background* only |
| Caveats | **File size:** a single good-looking exterior splat is typically tens to hundreds of MB, against a < 25 MB asset budget for this project. **Sort cost:** per-frame depth sorting and overdraw scale badly with splat count, especially on integrated GPUs (Tier C). **Lighting is baked:** a splat captured in one light cannot be relit by our sun, cannot follow the present ↔ memory palette blend, and would look pasted-on when the sky changes. **Interaction limits:** splats do not cast/receive our shadow maps, do not collide, and break immersion if the player can walk into them. **Licensing/provenance:** captures must be of our own reference trips or properly licensed. |
| **Decision** | **Not used in Milestone 1 / vertical slice.** Re-evaluate only for Scene 06's forest backdrop or Scene 05's far bank after the WebGPU path lands, with a hard cap (≤ 40 MB compressed SPZ, ≤ 1.5 M splats, backdrop-only collider, captured in neutral light). |

---

## 4. Capability matrix — investigated vs. used vs. deferred

| Capability | Status | Implementation / API | Notes & decision |
|------------|--------|----------------------|------------------|
| WebGL 2 renderer | **On** | `THREE.WebGLRenderer` + `ACESFilmicToneMapping` | Verified exports; creation in `main.js` [slice]; exposure driven by `sky.js` |
| WebGPU renderer | **Off (deferred)** | `three/webgpu` `WebGPURenderer` | Available and verified in 0.188; planned progressive enhancement (§2) |
| TSL (Three Shading Language) | **Deferred** | `three/tsl` (`Fn`, `uniform`, `uv`, `time`, `positionLocal`, `mix`, `smoothstep` verified) | Only with the WebGPU port; not used by GLSL modules |
| Custom GLSL shaders | **On** | Sky dome fragment/vertex shader (`sky.js`); wind for foliage cards, wire sag/sway, GradePass heat shimmer [slice] | Sky shader includes sun disc + glow (HDR), 5-octave cloud fbm with self-shadow approximation, horizon haze band, ground bounce |
| PBR materials | **On** | `MeshStandardMaterial` + procedural `map` / `normalMap` / `roughnessMap` from `buildPBR` | sRGB for albedo, linear for normal/roughness; anisotropy from renderer; roughness folded into material `roughness` |
| HDR environment lighting | **On** | `PMREMGenerator.fromScene` on the live sky material; `scene.environmentIntensity` 0.72 (present) / 0.52 (memory) | `refreshEnv()` swaps the PMREM texture on memory snap and disposes the old target |
| Shadow systems | **On** | One `DirectionalLight` shadow, 4096² map, PCFSoft, 76 × 68 m ortho frustum, bias −0.00035, normalBias 0.035 | Single cascade; frozen target for the slice. For the full village, move the frustum in discrete steps with the player zone (CSM addon exists but is not adopted) |
| Baked lighting / light probes | **Deferred** | None | No lightmaps, no `LightProbe`; baked vertex colours only (mountain sun-side tint, road wheel tracks). Revisit if interiors (02, 07, 03) need bounce light |
| Reflections | **Partial** | Environment map on water (`envMapIntensity` 1.6–1.9), paint and glass; sky mirrored analytically in paddy colour | Planar `Reflector` deferred for the river (05/08); `objects/Reflector.js` present when needed |
| Ambient occlusion | **Deferred** | None in WebGL path | SSAO/GTAO exist only as TSL nodes in 0.188 (no `EffectComposer` passes). Rely on shadow maps, darker contact bands in textures and vertex colour. Evaluate `GTAONode` on the WebGPU path |
| Volumetric / atmosphere | **Partial (analytic)** | Sky gradient + 75 % horizon haze band + `FogExp2`; distant mountains tinted toward blue | No volumetric fog, no god rays in present. Memory light shafts, if any, are cheap card/uniform tricks, not volumetrics |
| Procedural geometry | **On** | `ribbonGeometry` (road/gutters/channel), boxes/planes, merged grates, mountain rings | `mergeGeoms` helper currently lives in `terrain.js`; promote to shared util when a second module needs it |
| Instancing | **On (API) / [slice] (use)** | `InstancedMesh` (and `BatchedMesh`) present in core | Foliage, grass, rice clumps, repeated posts/rails use `InstancedMesh` per species/card; poles/wires merged static geometry |
| Texture blending / variation | **On** | Per-element variation inside generators (block IDs, board IDs, tile IDs, stains, algae); plaster variants (cream/white/sand/ochre); vertex colours | No world-space splat blending; `tiled()` clones share GPU upload |
| Water shaders | **On** | Paddy + channel water: `MeshStandardMaterial` with generated ripple normal map, scrolling offsets in `terrain.update` | River (05/08) to add flow-direction normals + foam line at piers [planned] |
| Vegetation shaders | **[slice]** | Alpha cards + wind vertex sway on foliage/grass/rice | No subsurface scattering; translucency faked by leaf card colour (lit outer leaves) |
| Spatial audio | **[slice]** | Web Audio API: panners for cicada beds, gutter trickle, river, vending hum; non-spatial bed for score/pad | No third-party audio library; all cues synthesised or recorded in-house for the slice |
| First-person camera | **[slice]** | Custom controller with pointer lock; eye 1.62 m; walk 1.5–1.8 m/s; smooth acceleration; subtle bob; corridor clamp | `PointerLockControls` exists in addons but is not used (custom easing/bob/collision needed) |
| Post-processing composer | **[slice]** | `EffectComposer` → `RenderPass` → `UnrealBloomPass` → `GradePass` → `OutputPass` | Needs multisampling or SMAA/FXAA decision (§1); bloom half-res is internal to `UnrealBloomPass` |
| Memory presentation | **[slice]** | `sky.setMemoryTarget` blend (dt × 1.6), PMREM swap, letterbox, subtitles, audio crossfade, return to exact pose | `snapMemory` available for deterministic debug captures |
| glTF / DRACO / KTX2 / meshopt loading | **Deferred** | Loaders verified present | Reserved for Blender-later assets (§3.3) |
| Gaussian splatting | **Not used (evaluated)** | `SPZLoader`, `GaussianSplatPLYLoader` present | Decision and caps in §3.4 |
| Physics engine | **Not used** | Custom corridor clamp + trigger radii + AABB colliders | No Rapier/Cannon dependency; not needed for a walking sim |
| Anti-aliasing | **[slice] — must verify** | Multisampled composer target (`samples: 4`) or `SMAAPass`/`FXAAPass` | Composer default targets are not MSAA; check wires/kawara ridges at 1080p |

---

## 5. Asset audit — what the full project needs

**Status values:** `procedural-now` (already generated in code / `textures.js`), `slice-now` (built for the vertical slice), `Blender-later` (authored in Blender → glb), `licensed-scan-candidate` (buy/find only if licence is recorded), `planned-procedural` (should be built procedurally first).

### 5.1 Environment & architecture assets

| Asset group | Scenes | Status | Notes / licence |
|-------------|--------|--------|-----------------|
| Road, gutters, grates, channel, slabs, paddies, bunds, mountains | 01 (all) | `procedural-now` [built] | `terrain.js`; no external assets |
| Sky dome, clouds, sun, PMREM environment | all | `procedural-now` [built] | GLSL shader, no HDRIs |
| Ground / massing of Scene 01 dressing (grass, weeds, tree lines, poles, wires, vending, shop shell, houses A/B/C, bicycle) | 01 | `slice-now` [slice] | Procedural modules authored this milestone |
| Hero bicycle (close-up interaction model) | 01 | `slice-now` → `Blender-later` refinement | Procedural proxy in slice; upgrade to glb (frame tubes, basket, fenders, chain guard, dynamo lamp, kickstand) |
| House A interior: dining room + engawa + tatami room | 02, 07 | `planned-procedural` shell + `Blender-later` furniture | Tatami, plaster, timber, sliding doors procedural; low table, tansu, fan may be Blender |
| House B / House C exteriors | 01 (backdrop) | `slice-now` | Closed, no interiors ever required |
| Shop: shell, awning, shutter, signboard, shelf backdrop | 04 | shell `slice-now`; interior `planned-procedural` | Sign must be fictional, no real brand marks |
| School building + corridor + classroom kit (desk-chairs ×30–35, blackboard, podium, lockers, curtains, clock) | 03 | `Blender-later` (desk-chair, podium) + `planned-procedural` (room shell, blackboard) | School building exterior procedural first; verify Showa reference (01-research G1–G8) |
| River spline terrain, water, banks, pedestrian bridge | 05, 08 | `planned-procedural` | New module; `Reflector`/flow shader optional |
| Forest trail terrain, shrine steps, small shrine hut, old tree | 06 | `planned-procedural` | Hero old tree could be `Blender-later`; splat rejected for now (§3.4) |
| Photograph frames / prints | 07 | `planned-procedural` + in-engine captures | Prints are our own screenshots; no stock or AI photos |
| **Characters in memory:** Jay & Sunghoon riders + bicycles, seated figures, hands/arm with camera | 01–06, 08 | `Blender-later` (stylised-realistic, backlit/silhouette-first) | **No photogrammetry or likeness scans of real people without written consent**; keep figures partially backlit/occluded — cheaper and more tasteful |

### 5.2 Props & hero interactables

| Asset | Scene | Status | Licence / pipeline note |
|-------|-------|--------|-------------------------|
| Bicycle (present-day parked) | 01 | `slice-now` | Procedural; refine in Blender if close-up needs it |
| Old compact digital camera | 02 (and carried in 05) | `Blender-later` | Generic 2000s compact camera, no readable brand; procedural proxy acceptable first |
| Handwritten notebook / photograph under desk | 03 | `planned-procedural` (paper, cover) + canvas texture for handwriting | Handwriting drawn by hand/canvas — not generated |
| Old drink bottle / receipt | 04 | `planned-procedural` | Fictional label artwork (canvas), no real trademarks |
| Bag, camera, bottle cluster | 05 | `planned-procedural` + Blender camera | Reuse camera from 02 |
| Belonging (hair tie / button / charm) | 06 | `planned-procedural` | Tiny, recognisable by colour, not by text |
| Final photograph / note / belonging | 08 | `planned-procedural` | In-engine capture print + canvas handwriting |
| Outdoor bench, stools, crates, vending products | 04 | `planned-procedural` | Product cans/bottles: generic colours, no brand labels |
| Poles, crossarms, transformer, insulators, wires, meter boxes, security light | 01+ | `slice-now` | Procedural; keep one "type pole" with 2–3 variants |
| Roadside extras: guardrail-less delineator posts, kei-truck (optional, parked), bus stop (optional) | 01, 04 | `licensed-scan-candidate` or `Blender-later` (optional) | Not required for slice; any scan needs recorded CC0/CC-BY licence |
| Interior dressing: tea set, zabuton, tray, tissue box, calendar, wall clock, chalk, eraser | 02, 03, 07 | `planned-procedural` (cups, tray) / `Blender-later` (clock, fan) | Keep text on calendars/clocks generic |

### 5.3 Vegetation, terrain & effects assets

| Asset | Scenes | Status | Notes |
|-------|--------|--------|-------|
| Leaf cluster cards ×3–4 variants, grass clumps ×3, rice plant cards ×3, soft dot | all | `procedural-now` [built generators] | Generated in `textures.js`; placement/instancing [slice] |
| Tree trunks/branches (procedural cylinders + bark texture), canopy cards | 01, 03, 05, 06, 08 | `slice-now` (edge trees) / `planned-procedural` (forest) | `genBark` exists [built] |
| Shrubs, ferns, understory, reeds, moss patches, bamboo edge | 02, 05, 06, 08 | `planned-procedural` | Reeds = tall grass card variant (`genGrassClump` supports `tall` and hue options) |
| Leaf litter / disturbed patch / footprint decals | 06 | `planned-procedural` | Decals appear only during memory |
| Dust motes / light shaft cards | memories only | `planned-procedural` | Uses `genSoftDot` [built] |
| Water ripple normal map | 01 | `procedural-now` [built] | Also flows to river [planned] |

### 5.4 Audio assets

| Asset | Scenes | Status | Licence note |
|-------|--------|--------|--------------|
| Cicada beds (midday: minminzemi/aburazemi; late: tsukutsukuboshi/higurashi), 2–3 spatial emitters + canopy layer | all | `slice-now` (in-house synthesis/recording) | Commons recordings listed in `01-research.md` H5–H7 are **reference only** until licence/attribution is recorded |
| Wind in grass/rice/canopy, gutter trickle, river flow | 01, 05, 06, 08 | `slice-now` (gutter/wind) / `planned` (river) | Synthesised noise beds + filters |
| Bicycle: freewheel ticking, bell, tyre on asphalt, frame creak | 01, 05, 08 | `slice-now` (01) | Record in-house or CC0 |
| Vending hum, can drop, coin, cap click, shop door chime | 01, 04 | `slice-now` (hum) / `planned` | Synthesised |
| Memory pad / music box-free restrained underscore | memories | `slice-now` (01 pad) / `planned` | Composed in-house; no licensed music |
| Voices / laughter (Jay & Sunghoon), footsteps, shutter click, fan hum, corridor footsteps | 01–08 | `slice-now` (01 laughter/voices) / `planned` | In-house recording; keep dialogue minimal and subtitle it |
| UI ticks, prompt tone, memory enter/exit riser | all | `slice-now` / `planned` | Very quiet; no collectible chimes |

---

## 6. Licensing guidance

1. **Reference ≠ ingest.** The photos and pages in `01-research.md` are for eye calibration and dimension facts. Pixels, meshes or audio only enter the build after a licence line is written in `CREDITS.md` (title, author, URL, licence, date accessed, what it was used for).
2. **Wikimedia Commons:** every file page carries its own licence. Check each one. Prefer **CC0 / public domain**; **CC BY** is fine with attribution; **CC BY-SA** is acceptable for unmodified reference use but problematic for baked derivative textures (share-alike would propagate) — avoid as texture sources.
3. **PAKUTASO / Pexels / Unsplash:** free stock licences (commercial use allowed, attribution usually not required) but each has restrictions: no reselling unaltered copies, no implying endorsement by people/brands shown, care with identifiable people/property, and none may be used as input to generative models. Use them as visual reference unless a specific photo is explicitly cleared and logged.
4. **3D scans / models (if ever):** only CC0 or CC BY with a recorded source; never ripped game assets or unlicensed Sketchfab models.
5. **Audio:** CC0 or in-house only for the slice; any CC BY-SA audio stays out of mixed beds unless share-alike is acceptable.
6. **Fonts (for the UI title/prompt):** choose a serif with **SIL OFL** and log it in `CREDITS.md` when the UI is added.
7. **Likeness & voice:** Jay and Sunghoon are fictionalised figures inside memories. No real-person photogrammetry, no cloned voices of real people, no real brand logos.
8. **Repo hygiene:** binary assets live only under `assets/` (or `public/`) with a matching entry in `CREDITS.md`. No AI-generated files of any kind.

---

## 7. Anti-AI-slop rules & enforcement

| # | Rule | How it is enforced |
|---|------|--------------------|
| S1 | **No generated images or synthetic textures.** | `textures.js` is the only source of surface maps; new surfaces add a generator there. Binary image files are limited to (a) in-engine captures for Scene 07/08 and (b) logged, licensed assets |
| S2 | **Every non-procedural asset has provenance.** | Additions to `assets/` require a `CREDITS.md` line (author, URL, licence, date) in the same change; missing line = reject |
| S3 | **Materials must be physically coherent.** | Check roughness/metalness sanity, consistent normal-map direction, texel density, no "everything is glossy", no uniform grunge overlay |
| S4 | **No cloned patterns in the eye-line.** | 512 px tiles may repeat no more than ~4–5 times in the foreground view; break with vertex colours, trim, or a second variant |
| S5 | **Typography is real text.** | Signage, labels, calendar, notebook: drawn with hand-authored canvas text or chosen fonts, never scribble-noise pretending to be writing |
| S6 | **Geometry must pass a close-up.** | No melted silhouettes, no floating feet/wheels, no z-fighting at 1 m; bicycle, vending, bench and camera checked from 0.5–2 m |
| S7 | **Lighting obeys the sky.** | One shadow-casting sun; shadows fall away from `sunDir`; no baked-in light direction in textures; colour of light matches the palette in `04-visual-direction.md` |
| S8 | **People are restrained.** | Figures in memory are partially occluded/backlit, with consistent proportions; no uncanny full-frontal faces |
| S9 | **Renders are reviewed against the checklist.** | Every milestone closes with stills at fixed poses (start, bicycle, shop, memory peak, return) compared side-by-side with the anti-slop checklist in `04-visual-direction.md` §8 |
| S10 | **Automated guard (planned).** | A small script in the repo checks: no unexpected binaries under `src/`; every file in `assets/` has a CREDITS entry; no `data:image` blobs with photographic entropy; build size budget |

---

## 8. Performance budget & fallback tiers

### 8.1 Target machine and tiers

**Primary target:** desktop with **RTX 5060 Ti 16 GB**, 1440p-class display, Chromium-based browser, 60 fps locked (16.6 ms frame), with headroom for the memory cinematic and future zones.

| Budget item | Tier A — High (5060 Ti / 16 GB, default) | Tier B — Mid (laptop dGPU / 6–8 GB) | Tier C — Fallback (integrated GPU, 4 GB) |
|-------------|------------------------------------------|--------------------------------------|------------------------------------------|
| Internal resolution | 2560 × 1440 (or 1080p × DPR ≤ 2.0) | 1920 × 1080 (DPR cap 1.5) | 1280 × 720 – 1600 × 900 (DPR 1.0, dynamic 0.7–1.0) |
| Frame target | 60 fps (GPU ≤ 11 ms, CPU ≤ 6 ms) | 60 fps (GPU ≤ 13 ms) | 30–60 fps (GPU ≤ 22 ms @30, dynamic scale) |
| Draw calls — main pass | ≤ **350** | ≤ 250 | ≤ 150 |
| Draw calls — shadow pass | ≤ 120 | ≤ 80 | ≤ 50 |
| Visible triangles | ≤ **2.5 M** (target 1.2–1.8 M in Scene 01) | ≤ 1.2 M | ≤ 500 k |
| Shadow map | **4096²** PCFSoft | 2048² PCFSoft | 1024–2048² PCF (or PCFSoft 1024²) |
| Shadow casting objects | houses, poles, wires, walls, bicycle, vending, shop, tree trunks, large foliage cards | same | no rice/grass, canopy cards only, no small props |
| Post chain | full: Bloom (subtle) + Grade + Output | full, bloom optional | Render + Grade (no bloom) + Output, or FXAA only |
| MSAA / AA | 4× MSAA target or SMAA | 4× MSAA or SMAA | FXAA or none (dynamic scale) |
| Pixel ratio | cap **2.0** | cap **1.5** | cap **1.0** |
| Texture memory (GPU) | ≤ **1.2 GB** | ≤ 700 MB | ≤ 400 MB |
| Render targets (composer, HDR) | ≤ 220 MB | ≤ 140 MB | ≤ 80 MB |
| Procedural texture generation at load | ≤ **2.5 s** to interactive (target ≤ 1.5 s) | ≤ 3.5 s | ≤ 5 s |
| Instances — rice clumps (visible) | 18 k–28 k | 10 k–16 k | 4 k–8 k |
| Instances — grass clumps (visible) | 3 k–6 k | 2 k–3.5 k | 0.8 k–1.5 k |
| Instances — foliage cards (visible cluster cards) | 1.5 k–4 k | 1 k–2.5 k | 0.5 k–1 k |
| Alpha-test overdraw | Sort front-to-back; cards ≥ 0.35 m at eye line | same | wider fade, fewer layers |
| Audio voices | ≤ 24 active (WebAudio) | ≤ 24 | ≤ 16 |

**Tier selection:** default auto-detect via renderer string / `MAX_TEXTURE_SIZE` / a quick 60-frame timing probe, then persist the choice; expose an override (`?quality=high|mid|low`) for QA. All tiers must be able to complete the Scene 01 walk and memory 01 at stable frame pacing.

### 8.2 Where the memory goes (estimate for the Scene 01 slice)

| Consumer | Estimate | Note |
|-----------|----------|------|
| Procedural texture sets (≈ 14 PBR sets, 512² × 3 maps, mipmapped) | ≈ 55–65 MB | 512² RGBA8 mipmapped ≈ 1.33 MiB per map; 256² sets ≈ 0.33 MiB per map |
| Alpha cards (leaf ×4, grass ×3, rice ×3, soft dot) | ≈ 12–15 MB | 512² RGBA, mipmapped |
| Shadow map 4096² (depth) | ≈ 32–64 MB | Single directional light |
| Composer targets at 1440p RGBA16F (scene + bloom mips + ping-pong) | ≈ 120–180 MB | Half-res bloom mips are cheap; the full-res ping-pong pair dominates |
| Geometry (terrain + slice dressing) | ≈ 60–120 MB | Instance buffers for vegetation dominate |
| **Total slice (Tier A)** | **≈ 300–450 MB GPU** | Comfortably inside the 16 GB card; leaves room for Blender-kit interiors later |

### 8.3 LOD, fade & culling plan

| Asset class | Near | Mid | Far | Fade rule |
|-------------|------|-----|-----|-----------|
| Rice plants | 0–14 m: full clump cards, 2 crossed quads, density 100 % | 14–32 m: single crossed quad, 60 % density, taller card | > 32 m: merged row strips / canopy colour over water plane | Fade individual clumps over 1.5 m at band edge (alpha or scale) to prevent pop |
| Grass clumps | 0–12 m: 2–3 cards | 12–26 m: 1 card | > 26 m: ground tint only | Scale-fade, no alpha writes |
| Tree canopy cards | 0–25 m: full clusters (3–4 layers) | 25–50 m: 1–2 large cards | > 50 m: billboard/impostor mass, merged | Alpha-fade at 45–55 m; shadow casting stops at LOD1 |
| Houses / shop / school | LOD0 full detail | LOD1 simplified trim/no interior | LOD2 silhouette box | Zone modules swapped by distance, not per-frame LOD if modular build is cheap |
| Poles & wires | Full (merged static) | Same (low poly already) | Same — wires are key silhouette | Never fade poles before 80 m; fade wires after 90 m |
| Small props (bottle, camera, belonging) | Always full inside 8 m | Hidden beyond 20 m (or merged into cluster) | — | Only interactables matter; they sit in interaction range by definition |
| Gutter grates | 0–25 m: merged bar geometry | > 25 m: darkened gutter band only | — | Merged at build time into one mesh for the whole corridor |

**Culling:** frustum culling on all zone groups; instanced vegetation uses chunked `InstancedMesh` per 16 × 16 m cell with per-chunk bounding spheres so off-screen paddy chunks are skipped. Shadow pass renders a reduced layer (no grass, no rice cards beyond 18 m from the shadow target).

### 8.4 Asset streaming plan

The full village is only about **130 m × 120 m**, so "streaming" is **zone-based lazy build + visibility gating**, not open-world paging.

| Phase | Scope | Behaviour |
|-------|-------|-----------|
| **P0 (slice)** | Scene 01 corridor + backdrop | Build all slice modules at load behind a warm-up curtain; cache all `T.*` textures globally |
| **P1 (Milestones 2–3)** | Zones 02–08 | Each zone module has a centre, radius and build cost estimate. Build when the player is within **70 m**; dispose (or hide if cheap) beyond **110 m** (hysteresis). Because everything is inside ~110 m of everything else, expect most zones resident on Tier A and only far zones (03, 05, 06, 08) gated on Tier C |
| **P2 (pre-build during occlusion)** | Neighbouring zone on approach | When the player is 45–70 m from an unbuilt zone, build it **during a memory fade or letterbox** (screen covered), capped at 4–8 ms per frame, so no geometry hitch is ever visible |
| **Never streamed** | `textures.js` cache, sky/IBL, mountain rings, road ribbon | Always resident; generation is one-time and shared |
| **Eviction** | Zone-owned geometries/materials | `dispose()` releases only zone-owned GPU resources; shared `T.*` textures and cloned-tiled textures are reference-counted or kept |

**Load order in the slice:** sky + textures (procedural, cheap) → terrain → buildings/walls → props/vending → vegetation (instanced, heaviest) → bicycle + memory hooks → UI, all before the first frame is shown, with a plain serif title card as the only loading UI.

### 8.5 Measurement & guardrails

- **In-engine overlay (dev only):** frame time (ms), `renderer.info.render.calls`, `.triangles`, `.geometries`, `.textures`, `renderer.info.memory`. Log to console every 5 s behind `?stats=1`.
- **Fixed benchmark poses:** START (z 31), bicycle (z 15 facing the wall), vending/shop view (z 10 facing north-east), vista (z −58 facing north), each with and without memory active. Compare across tiers.
- **Build-size budget:** JS bundle (three + app) gzip ≤ 800 KB for the procedural slice; total deployed assets ≤ 25 MB until Blender kits arrive (each kit must justify its MB against §8.1 draw-call and memory budgets).
- **Regression triggers:** any PR that adds > 20 draw calls per zone or raises texture memory > 150 MB must include benchmark numbers.

---

## 9. Risks, assumptions & deferred decisions

| # | Item | Status / decision needed |
|---|------|--------------------------|
| 1 | `main.js` renderer/composer/AA configuration not present at audit time | Re-verify on integration: PCFSoftShadowMap, ACES in OutputPass, MSAA 4× or SMAA, pixel ratio cap, shadowMap enabled |
| 2 | Procedural texture generation runs on the main thread at startup (canvas 2D + per-pixel JS loops; 512² `buildPBR` does a Sobel pass over 262k pixels per set) | Measure first-frame time on Tier C; if > 5 s, move generation to OffscreenCanvas in a Worker or drop Tier C sets to 256² |
| 3 | `terrain.js` helper `mergeGeoms` and `ribbonGeometry` are local | Promote to `src/core/geo.js` when a second world module needs them; avoid copy-paste |
| 4 | Slice poles are spaced ~19 m vs. real 30–50 m | Accepted (§`02-world-layout.md` §8); new poles north of z = −60 follow real spacing |
| 5 | SSAO/GTAO unavailable on WebGL path in 0.188 | Accepted; rely on shadows + textures; re-evaluate with `GTAONode` after WebGPU port |
| 6 | Planar river reflection not implemented | Deferred until Scene 05; env-map water is the fallback if `Reflector` cost exceeds budget |
| 7 | Gaussian splats | Rejected for Milestone 1; re-open only under §3.4 caps |
| 8 | Blender pipeline not yet exercised | First glTF asset (camera prop) is the pilot; check DRACO/KTX2 path and draw-call count against §8.1 |
| 9 | Audio synthesis vs. recorded beds | Slice uses in-house/synth; if recorded Commons clips are adopted, update `CREDITS.md` and re-check mix loudness per memory |
| 10 | No automated anti-slop / asset guard script yet | Add with Milestone 2 (`scripts/check-assets.mjs`, planned) |

---

*End of `03-tech-audit.md`. Stack facts checked against `node_modules/three` 0.188.0 and `package.json`; budgets are engineering targets and are marked estimated where they look beyond the verified slice.*
