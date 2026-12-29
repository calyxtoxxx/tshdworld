# Scene 01 Upgrade Report — Close-Up QA, Asset Library & Walkthrough

_Phase: "Extreme Photorealism / Master Environment Production" — 2026-12-28. Repository: https://github.com/calyxtoxxx/tshdworld_

This report covers the second production pass on Scene 01 (The Village Entrance): replacing procedural substitutes with scanned assets, upgrading close-range architecture and road detail, introducing a reusable asset library, recorded spatial audio, and the close-up QA that drove the final fixes. Scope stayed on Scene 01 only.

## 1. What the client asked to see

| Requirement | Where to look |
|---|---|
| **1. Close-up quality review** (road, leaves, concrete, roofs, shop, bicycle at close distances) | `docs/closeups/` — 45 stills (wide, asphalt macro, gutter grate/concrete, road patch, block wall, House A/B/C windows/eaves/balcony/veranda, shop sign/glass/bench/stools, vending front/display/nook, bicycle prompt/side/drivetrain/basket, canopy/trunk/grass/rice, pole base/insulators/sign/mirror/guardrail, paddy/channel water, memory + return) plus 13 `_raw` stills captured with post-processing disabled. Re-capture: `node tools/closeups.mjs all`. |
| **2. Reusable asset library** (models, materials, textures, documented systems) | `public/assets/` (25 scanned PBR texture sets, 16 optimised GLB model slots with LODs, 6 recorded audio layers), `src/library/` (`materials.js`, `models.js`, `environment.js`, `architecture.js`, `showcase.js`), live showcase `library.html`, docs `docs/06-asset-sources.md`, `docs/07-asset-library.md`, `src/library/README.md`, `docs/licenses/`. |
| **3. Continuous browser walkthrough** (walk the upgraded environment, trigger the existing memory) | `docs/walkthrough.webm` — one uninterrupted 1:09 take at 1280×720: title → click → walk down the upgraded road → glance at vending machine & shop → approach bicycle (prompt appears) → **E** → full memory "Riding Home" → return to the same spot → continue walking. Also `docs/screenshots/` (18 stills) and `tools/qa.mjs` numeric checks. |

## 2. Client links — investigation outcome (details in `docs/06-asset-sources.md`)

- `https://t.co/XBuBfT30HA` → **github.com/PandhuWibowo/asia-3d-assets** — CC BY 4.0 GLB asset pack (213 everyday-Indonesian models, low-poly base + "hero" releases with up to 8K textures). Mostly Indonesian-specific (becak, angkot, warung) and rejected for a Japanese village. Selected 4 hero "web" GLBs that genuinely improve the paddies and shop: `rice_growing`, `rice_plants`, `bamboo_clump`, `plastic_stool` (optimised and embedded; attribution line included in-app and in `docs/licenses/ATTRIBUTION.md`).
- `https://t.co/nbFILmyw0Z` → **blueprintbin.com/browse** — not an asset library: an engineering-guide catalogue (264 techniques / 22 packs / 21 goals, implementations linked to open-source code). Used as method reference only (grass thinning, tree impostors, scatter LOD, wind fields, AO/shadow practice, water surface effects, atmospheric fog). No code copied.
- Other sources evaluated: **Poly Haven** (CC0 — selected: 25 textures and 12 models), **ambientCG** (CC0 fallback, not needed), **Fab/Quixel Megascans** (account-bound Fab Standard licence, no standalone redistribution — rejected despite being free), **Sketchfab** (account-gated), xeno-canto/Freesound (NC or login — not used). **Recorded audio** comes from Wikimedia Commons files with verified CC BY / CC BY-SA / public-domain licences (see `docs/licenses/AUDIO_ATTRIBUTION.md`). No AI-generated imagery is used anywhere.

## 3. Asset pipeline & optimisation

Scripts (reproducible): `tools/assets/fetch_assets.mjs` downloads the curated sources into a temp archive with per-asset metadata; `tools/assets/optimize_models.mjs` publishes texture sets and converts models to optimised multi-LOD GLBs (weld → prune → meshoptimizer simplify → WebP textures → quantize → EXT_meshopt_compression); `public/assets/models/manifest.json` + `textures/manifest.json` are generated.

| Model slot | Source | Licence | Source tris | Shipped LOD triangles | LOD0 size |
|---|---|---|---:|---|---:|
| tree_jacaranda | jacaranda_tree | CC0 | 3,863,832 | 218,829 / 79,088 / 37,397 | 7.1 MB |
| tree_island_01 | island_tree_01 | CC0 | 1,599,403 | 215,034 / 69,381 / 17,875 | 5.1 MB |
| tree_island_02 | island_tree_02 | CC0 | 1,072,213 | 157,877 / 48,674 / 11,760 | 3.9 MB |
| tree_small_02 | tree_small_02 | CC0 | 2,062,487 | 179,383 / 54,740 / 14,118 | 4.1 MB |
| grass_clump_set | grass_medium_02 | CC0 | 7,842 | 7,842 / 7,842 / 2,998 | 0.2 MB |
| fern_set | fern_02 | CC0 | 6,232 | 6,232 | 0.2 MB |
| potted_plant_01 / 02 | Poly Haven | CC0 | 176,226 / 69,806 | 61,008/14,865 · 44,683/10,487 | 1.2 / 0.8 MB |
| shrub_03, shrub_04, nettle_plant, grass_bermuda | Poly Haven | CC0 | 8k–31k | 0.2–1.4k each | <0.5 MB |
| rice_growing | Asia 3D Assets hero web | CC BY 4.0 | 127,834 | 127,834 / 18,635 / 3,853 | 2.4 MB |
| rice_plants | Asia 3D Assets hero web | CC BY 4.0 | 256,752 | 198,836 / 49,667 | 4.4 MB |
| bamboo_clump | Asia 3D Assets hero web | CC BY 4.0 | 55,664 | 55,664 / 37,820 | 1.3 MB |
| plastic_stool | Asia 3D Assets hero web | CC BY 4.0 | 18,598 | 18,598 | 0.4 MB |

- **Textures:** 25 Poly Haven sets, 1K/2K JPG, each `diff` (sRGB) + `nor_gl` + `arm` (AO/Roughness/Metalness packed); displacement maps stay in the source archive only. Runtime library: 75 maps, 124.1 MB on disk. Each set carries its scanned physical size (`dimensions_mm`), driving world-scale UVs.
- **Decoder:** GLTFLoader + MeshoptDecoder + DRACOLoader (`public/libs/draco/`), textures inside GLBs are WebP.
- **Total `public/assets`:** ≈ 178 MB (textures 124 MB, models 51 MB, audio 3 MB) + `public/libs/draco` 0.76 MB.

## 4. Reusable production foundation (what later scenes inherit)

- **`src/library/materials.js` — Master Material Library.** `Materials.get(id, opts)` returns cached scanned PBR materials with UVs in metres (`tile` override, `tint`, `roughness`, `normalScale`, `env`, `vertexColors`, `roughnessClampMin/Max`, `clearcoat`, `polygonOffset`…), `Materials.clone()` for animated materials, graceful fallback. All 25 materials are visible on spheres in `library.html`.
- **`src/library/models.js` — Model Library.** Manifest-driven, LOD selection (`Models.loadModel(slot, lod)`, `Models.instantiate(slot, {lod})`), shared geometry/materials.
- **`src/library/environment.js` — Lighting Preset Library.** `present`, `memory`, `morning`, `overcast`, `dusk`, `night` (sun vector, colours, intensities, exposure, fog, cloud amount, post parameters). `sky.js` now consumes this table and exposes a generic `setPresets(from, to)` / `snapPreset(name)` API; Scene 01 still blends `present ↔ memory`.
- **`src/library/architecture.js` — Japanese Rural Architecture Kit.** `buildBlockWall`, `buildKawaraRoof` (tile UVs, ridge tiles, individual eave tile ends, verge, rafters), `buildSlidingWindow` (frame, glass, pleated curtain), `buildSlidingDoor`, `buildEngawa`, `buildRainGutter` (brackets, downpipe elbow/shoe), `buildCorrugatedAwning`, `buildEaveRafters`, plus `KIT_COMPONENTS` metadata. Demonstrated assembled into a test façade in `library.html`.
- **`library.html` + `src/library/showcase.js` — Asset Library Showcase** (separate Vite entry, built to `dist/library.html`): material swatches with sources, model gallery + turntable + LOD chips, kit façade with camera presets, wind grove, lighting preset switcher, credits. Verified with 0 console errors, 60 fps.
- **Systems documented for reuse:** wind (`windUniforms`, scanned-model wind/backlight patch), spatial audio (`Soundscape` layers, configure(vending, poles), memory mix), post chain, first-person controller, QA/debug API (`window.__TSHD__`), asset fetch/optimise pipeline, texel-density standard, licence register. Full reference: `docs/07-asset-library.md` and `src/library/README.md`.

## 5. Scene 01 upgrade summary

| Area | Replaced / improved | Evidence |
|---|---|---|
| **Asphalt road** | Scanned `asphalt_02` with metre UVs, 15 irregular repair patches (6 variants incl. `asphalt_06`), 2 trench repairs, 16 tar crack seals, wheel-track/crown/edge vertex tuning; normal contrast and tar darkness toned after review. | `05`–`09` closeups & `_raw` |
| **Gutters, grates, concrete** | Scanned `brushed_concrete` (gutters, channel walls, footbridges), `concrete_floor_worn_001` (aprons/forecourt), vertex-colour algae/dirt, restrained metal grates, meadow ground with cut-outs instead of a flat plane poking through gutters. | `07`, `08`, `34` |
| **Water** | `MeshPhysicalMaterial` for irrigation channel + paddies with two scrolling ripple normal layers (second injected via `onBeforeCompile`), clearcoat, env reflections; mud `farm_soil`; fixed inverted paddy normals. | `39`, `40`, `33` |
| **Block walls** | Scanned `concrete_block_wall_03` re-tiled to real CMU 0.39×0.19 m courses, cool-grey graded to match Japanese concrete block, real caps/pilasters/footings; floating rectangular mortar-patch decals removed after review. | `10`, `11`, `01` |
| **Houses A/B/C** | Scanned plaster (gain-neutralised), wood siding, dark timber, cedar, roof tiles (`grey_roof_tiles` tuned to 0.30×0.25 m), corrugated iron, concrete, painted metal, rusty metal, linen; physical glass; pleated curtain geometry with linen weave + backlight; new kawara eave tile ends, upgraded ridge/onigawara, verge tiles, rafters, gutter brackets, downpipes with hopper/elbow/shoe, foundation vents, hose reel. | `12`–`18` |
| **Shop** | Sagging striped linen awning mesh + valance, scanned wood/metal/concrete, real `plastic_stool` models, 8 scanned potted plants replacing procedural pots, glass storefront, bespoke sign/posters/goods kept. | `19`–`22` |
| **Vending machine & poles** | Vending body/red panels on scanned painted/rusty metal, apron concrete scan, weathered plank fence, concrete pole shafts, ceramic insulators, metal arms, mirror polished. Display readable (emissive tuned to 0.40, light 0.95). | `23`–`25`, `34`, `35`, `37`, `38` |
| **Vegetation** | 28 scanned trees (instanced per mesh/LOD), gnarled trunks + individual leaf geometry for all near/hero trees; card trees restricted to distant belts/vista/south backdrop as LOD; scanned grass clumps, ferns, shrubs, nettles; 105 Asia `rice_growing` patches along near paddy edges + deeper-green card rice bulk; cutout leaf materials with alpha-tested shadows, wind sway + subtle backlight translucency. Review fixes: procedural hydrangea spheres removed, spindly foreground trees moved, hero trees switched to dense island trees, south approach corridor closed with a tree wall, garden backdrop behind House A added, scanned plant tints/emissive lifted. | `01`, `04`, `30`–`33` |
| **Bicycle** | Retained from phase 1 (recognisable mamachari, prompt at 15.35/−0.55). **Not geometry-upgraded in this pass** — see limits. | `26`–`29` |
| **Road furniture** | White pipe guardrail with rusted joints/bolts, curve mirror, 30 km/h + school-route signs (crisp canvas + weathered), traffic cones, concrete vending fence. | `34`–`38` |
| **Lighting / post** | Brighter afternoon fill (sun 4.4, hemi 0.72, env 0.9, exposure 1.06) calibrated for scanned albedos; bloom reduced (0.10, threshold 1.05), heat shimmer/vignette/grain restrained. Raw (`setPost(false)`) captures confirm the scene reads without post-processing (`*_raw.png`). | `01`, `_raw` set |
| **Audio** | Existing WebAudio synthesis retained as fallback/spatial hums/footsteps/memory pad; added 6 recorded layers from Wikimedia Commons (abura-zemi chorus, minmin-zemi, wind+leaves, garden birds, hototogisu, uguise) in Ogg + MP3 with seamless loops, measured RMS/peak calibration, memory ducking/lowpass; 3.0 MB. | `docs/licenses/AUDIO_ATTRIBUTION.md` |
| **Memory** | Unchanged flow; re-verified in the upgraded scene (prompt → E → 6 subtitle beats → return with exact saved pose, bicycle visible, palette restored). | `41`–`44`, `walkthrough.webm` |

## 6. Close-up QA log — defects found & resolved

| Finding (first review) | Action |
|---|---|
| Purple procedural hydrangea spheres read as floating balloons beside scanned foliage | Disabled hydrangea blob generation; fern/shrub clusters carry shrubs |
| Arching jacaranda hero trees looked sparse/straggly across the opening frame | Replaced with dense `island_tree_01` / `island_tree_02` LOD0 heroes behind the left wall |
| Three small trees stood directly in front of House A facade, hiding windows/eaves | Removed; relocated to backdrop behind House A |
| Looking back south showed an empty horizon / white road end | Added 10 scanned south-wall trees + garden backdrop trees; corridor now closes |
| Block wall scanned brown/tan, unlike grey Japanese CMU | Re-graded gains/tints to cool grey |
| Rectangular mortar-patch decals on the block wall looked like floating stickers | Disabled wall patch decals |
| Light road patches / tar crack seals too stark at close range | Patch brightness levels reduced; road normal contrast 1.0→0.82; tar lightened/roughened |
| Scanned ground plants crushed to near-black in gutter shade, black blade fragments | Higher alpha cut-off, brighter instance tints, subtle self-fill emissive; fewer tiny single-blade bermuda tufts on lips/bunds |
| Curve mirror read as an orange disk | Material changed to white, roughness 0.025, env 2.4 |
| House A plaster slightly olive | Tint/gain moved toward neutral cream |

## 7. Verification (production build, headless Chromium 1260 / ANGLE D3D11 on NVIDIA RTX 5060 Ti)

**Close-up capture:** `node tools/closeups.mjs all` → 45 images, `ISSUES 0` (no console errors or warnings). Raw comparison: `wide|road|vending --raw-also` → 13 `_raw` images.

**Performance (vsync-capped at 60):**

| Resolution / pixel ratio | Wide view (start/freeCam) | During memory |
|---|---|---|
| 1600×900, DPR 1 | 60.0 fps — 822 calls, 3,575,849 tris | 60.0 fps — 1,055 calls, 3,366,564 tris |
| 1920×1080, DPR 1 | 60.1 fps | 60.0 fps |
| 1600×900, DPR 1.5 (2400×1350 render) | 60.1 fps | 60.0 fps |
| Renderer memory | 269 textures, 506 geometries, 59 programs | 287 textures, 834 geometries, 63 programs |

- Full-frame triangle counts include the shadow pass and renderer info counts all passes; vegetation raw instance triangles ≈ 2.15 M (trees ≈ 1.06 M, ground/rice ≈ 0.9 M, cards ≈ 0.19 M).
- Desktop setting: DPR capped at min(devicePixelRatio, 1.5); 4× MSAA HDR target; 4096 shadow map. Compromises: LOD1 for most near trees, LOD2 for mid/far scanned trees, shadowless far foliage layer and ground plants, shadowless far card belts.
- GPU time per frame was not measured (no GPU timer query exposed); 60 fps is vsync-limited, so uncapped headroom is unknown.

**Functional regression checks:** `node tools/qa.mjs` → start click → playing in 1.21 s, pointer lock true, AudioContext running @48 kHz (recorded layers loaded), W walk 2.63 m/1.6 s, A strafe 1.11 m/0.7 s, mouse look Δyaw −1.52 rad, bicycle prompt visible, E → memory, Space skip → `pausedReturn` in 2.16 s with pose preserved and bicycle visible, `issues: []`. `node tools/shoot.mjs all` & `click` → 0 console issues. `node tools/walkthrough.mjs` → `docs/walkthrough.webm` (1:09.04, 1280×720 VP9 25 fps, 23.5 MB, prompt true, final state playing; no audio track).

**Library showcase:** `library.html#kit` and all views verified via Playwright: 0 console errors, 60 fps; 22 review screenshots inspected during build.

## 8. Honest limits / follow-ups

- **Bicycle** geometry/materials are unchanged from phase 1 (the props agent ran out of account credit mid-task after completing `props.js`). It remains a recognisable, correctly proportioned mamachari with spokes, basket, rack, fenders and clearcoat frame; a planned bike-only polish pass (chain links, cables, tire/saddle normal detail) was not applied.
- **Riders** in the memory remain the procedural IK characters from phase 1; they read well from behind at cinematic distance under the warm grade, but they are not scanned/AAA human assets.
- **Scanned trees** are airy, feathery-canopy species (Poly Haven "island/jacaranda" scans) rather than dense Japanese zelkova/camphor crowns; far belts remain stylised card trees (allowed as distant LODs) and look more uniform than the hero trees.
- **Memory audio** is about 10 dB quieter than gameplay by the original authored balance (recorded cicadas are additionally low-passed in memory); tune `_memPad`/`cicadaLP` if a louder memory is wanted. Audio levels were calibrated by RMS/peak measurement, not by human listening.
- **Hydrangeas** are currently absent (removed as balloons); if wanted, replace with a proper flower model later.
- **Texture repetition**: the 3 m roof-tile scan repeats on the 11.6 m roofs from high angles; tar/seal cracks and road patches repeat subtly along the 120 m road.
- **Raw colour**: post-off captures are more saturated and slightly harsher than the graded view; the grade remains intentionally light.
- **WebGPU/TSL** still not enabled (WebGL2 baseline verified); KTX2 compression not adopted (WebP + Meshopt used); GPU timer profiling not available.
- **Scenes 02–08** remain unbuilt (layout only), as required for this phase.
---

# Revision 2 — Second production pass (2026-12-29): Priorities 1–6

_Pushed after the first upgrade report above. Where this section contradicts earlier numbers (triangle counts, model slots, audio calibration, bicycle status), the revision-2 values supersede them. Updated technical reference: `docs/07-asset-library.md` and `src/library/README.md` (both rewritten); provenance addendum in `docs/06-asset-sources.md`._

## R2.1 Native-looking Japanese vegetation (Priority 1)

**Investigation of additional scanned vegetation.** Poly Haven was re-queried (522 models): two additional conifer species were selected, downloaded and optimised with the existing pipeline — `tree_fir_01` (Poly Haven `fir_tree_01`, 6.98 M source tris → LODs 248,581 / 83,953 / 21,962; 18.9 m tall cedar/sugi-like conifer, split into sub-trees fir_a/b/c) and `tree_pine_sapling` (Poly Haven `pine_sapling_small`, 398 k → 130,114 / 41,850 / 10,642; scaled 3.9–4.2× into 4.1–5.1 m Japanese red-pine accents). `pine_tree_01` (17.4 M tris, ~905 MB) was rejected as too heavy; South-African dry species and tropical houseplants were rejected as non-native. The CC0 floraZia / ffish.asia Japanese botanical models (keyaki, camphor, sakura) on Sketchfab were investigated but need an authenticated Sketchfab account to download — recorded in `docs/06-asset-sources.md` as a manual future source, not integrated.

**Diversity & density changes in `src/world/vegetation.js`:**
- 10 conifer placements (`tree_fir_01` LOD1 near behind House C / shrine-gap backdrop with shadows; LOD2 in left belt, far-end vista and beyond the paddies), 4 pine accents in the garden gap, right wall strip, House C garden, and a bamboo grove of 3 `bamboo_clump` clumps behind House B/C (LOD0/1, castShadow) with 5 new understory clusters at their feet.
- **Leaf-copy canopy densification:** 14 scanned broadleaf trees (both shade heroes, LOD1 companions, south-wall trees, one mid-distance jacaranda LOD2) each receive an extra leaf-only `InstancedMesh` layer — a rotated/offset/scaled copy of the tree's own scanned leaf geometry (darker inside, lighter outside, no extra shadow pass), making crowns visibly fuller and irregular without duplicating whole trees.
- New sub-tree extraction for bundled conifers/pines (clones cached GLB materials into safe variants; recentres each sub-tree on its trunk base). TREE_SLOTS gained per-subtree role maps for cutout, wind and backlight translucency. Hydrangea spheres stay disabled.
- Budget trim: 9 redundant L2 trees removed, LOD1 rice rows reduced to 4 patches, bamboo/pine/fir counts trimmed. Final: **48 scanned trees**, 136 card trees (distant belts/vista only), 29,284 leaf cards, 67 `rice_growing` patches, 87 ferns, 40 shrubs, 194 clumps, 205 bermuda, 10 nettles. Vegetation raw geometry ≈ **2.8 M tris**; full frame ≈ 4.2–4.6 M tris incl. shadow pass.

## R2.2 Production architecture kit (Priority 2)

`src/library/architecture.js` extended (`buildBlockWall` curve/transforms/gate-pillar modes, new `buildPlasterWall`, `buildGableWall`, `wallCollider`; metadata `KIT_COMPONENTS`/`KIT_NOTES` updated) and **integrated into `src/world/buildings.js`** (same functions, no duplicated geometry):

| Kit component | Scene 01 production placement |
|---|---|
| `buildBlockWall` | Left wall z 1.0–34.5 lat −2.95 h 1.35; right wall z 15.2–36.0 lat 3.05 h 0.85; gate return wall z 15.2 lat 3.24–5.24 h 1.1; gate pillar lat 3.05 h 1.26 |
| `buildPlasterWall`, `buildGableWall` | House C plinth, plaster shell, gable ends |
| `buildKawaraRoof` | House C gabled roof (25°, 0.62 m overhang, eave tile ends, ridge/verge, rafters) + roofs of the 3 distant filler houses |
| `buildSlidingWindow` | 5 windows on House C + filler-house windows |
| `buildSlidingDoor` | House C front entrance + filler-house doors |
| `buildRainGutter` | House C road-side eave gutter + downpipe |
| `wallCollider` | Wall colliders (total Scene 01 colliders unchanged at **45**) |

House A, House B (incl. shoji veranda), the shop + forecourt, props and colliders were preserved untouched. `buildEngawa`, `buildCorrugatedAwning`, `buildEaveRafters` remain showcase/standalone. `library.html` (production build, all views) and `#kit` façade verified with 0 console errors. House C and wall close-ups re-captured (`docs/closeups/10, 11, 18, 56`).

## R2.3 Hero bicycle refinement (Priority 3)

`src/world/bicycle.js` rewritten as a detailed procedural mamachari: lugged step-through frame with clearcoat paint + badge, headset, chainguard + sticker; 44T toothed chainring, 16T cog, individual chain links, crank arms/dust caps, caged pedals with reflectors; 26×1⅜ tyres with procedural tread normal/roughness and sidewall lettering, box-section rims, 32 spokes + nipples (hero), flanged hubs, valves, reflectors; side-pull calipers, pads, ferrules, curved cable housings, brake levers, ribbed grips, bell; shaped vinyl saddle with piping/tacks/springs, rails, seatpost clamp; fenders with rolled edges/stays/rivets, rear rack with spring clamp, wire basket on brackets, dynamo lamp + bottle dynamo, kickstand, plate, reflectors, subtle rust specks; 23 materials.

- `detail:'hero'` (parked interactive bicycle): **131,326 tris**, ~46–51 ms build. `detail:'standard'` (default, memory riders): **55,576 tris**, ~29 ms build. `BIKE` dimension table, pivots, world position and interaction unchanged; riders' hands/feet/saddle alignment and the full memory flow were verified.
- Defect caught in lead QA and fixed: two saddle rail `tubePts()` calls passed the radial-segment count (8/5) as the tube **radius**, producing 8 m-radius chrome tubes visible as giant white arcs across the sky in every wide screenshot. Fixed to radius 0.0042 m (hero) / 0.0036 m (standard). Re-captured all close-ups.

## R2.4 Asset library improvements (Priority 4)

- **Lazy loading:** `Materials.load()` now reads only `manifest.json` and preloads `SCENE01_PRELOAD` (20/25 sets). The 5 unused sets (`worn_asphalt`, `japanese_zelkova_bark`, `sakura_bark`, `sparse_grass`, `leafy_grass`) are fetched only on demand (`get()` upgrades in place, `getAsync()`/`loadSet()` await). Boot: **60 base maps, 0 clones for default-transform materials**.
- **Shared texture resources:** base maps are single shared Texture objects; non-default UV transforms create cached variants keyed by `id:map:repeat:offset:rotation`, shared across materials (141 variants in Scene 01; 201 CPU Texture objects instead of ~270+ naive clones). In three r188 clones also share the GPU upload via `Source`; the library reports unique-source GPU estimate **847.8 MB** (incl. mip chain) and 113.7 MB on disk for the loaded sets.
- **Disposal:** `disposeMaterial`, `disposeSet`, `releaseUnused(usedIds)`, `disposeAll` for materials; `Models.dispose(slot, lod?)`, `clearVariants()`, `disposeAll()`, `preload(list)` for models.
- **Model instancing & safe variants:** `Models.createInstanced(slot, { lod, transforms, materialVariant })` returns one `InstancedMesh` per mesh part with shared geometry/materials; `Models.materialVariant(slot, lod, key, setupFn)` + `Models.safeMaterials(root)` provide cached cloned materials that never mutate the cached GLB materials (vegetation's `extractModelParts` now clones GLB materials into safe variants before patching wind/cutout/backlight).
- **Verified** by `node tools/library_check.mjs` → `docs/library_check.json`: lazy load 20→21→20 sets; base texture shared; variant delta 3 for one new material; `releaseUnused` disposes `sakura_bark`; variant clone does not touch cached material; `createInstanced('tree_small_02', lod 2, 3 transforms)` → 3 InstancedMeshes / 42,354 tris; `dispose('tree_small_02', 2)` removes cache & variants; issues [].

## R2.5 Visual, performance & audio verification (Priority 5)

**Close-up review.** All 45 earlier stills were re-inspected, the full set re-captured from the new build, and the capture tool extended (`tools/closeups.mjs`): now **49 processed stills** in `docs/closeups/` — the original 40 (one canopy camera improved), **9 new first-person eye-level comparisons** (`51_fp_bicycle` … `59_fp_houseA`, camera y = 1.62 m at natural walking distances) and the memory sequence — plus **23 post-off `_raw` comparisons** (wide, road, vending, fp groups) and `42_memory_mid_raw.png` for the memory grade. Raw captures confirm the scene and the memory read without bloom/vignette/grain/heat shimmer (raw present view is more saturated blue; raw memory is warmer/harsher than the graded version).

**GPU frame time** (new: `EXT_disjoint_timer_query_webgl2` around the full render call — shadow maps + scene + post chain — in `src/main.js`, driven by `tools/perf.mjs`, saved to `docs/performance.json`; vsync FPS from rAF; RTX 5060 Ti, headless Chromium 1260 D3D11):

| Viewport / DPR | vsync FPS wide | GPU median wide (post ON) | GPU median wide (post OFF) | GPU median bicycle close | GPU median memory | Draw calls / triangles (wide) |
|---|---|---|---|---|---|---|
| 1600×900 @1.0 | 60.01 | **6.13 ms** (p95 7.30, avg 6.29) | 5.34 ms | 6.28 ms | 6.42 ms | 921 / 4.52 M* |
| 1920×1080 @1.0 | 60.14 | **6.33 ms** (p95 7.38, avg 6.40) | 5.27 ms | 6.11 ms | 6.82 ms | 921 / 4.52 M |
| 1600×900 @1.5 (2400×1350) | 60.03 | **6.60 ms** (p95 7.97, avg 6.71) | 5.35 ms | 6.33 ms | 7.09 ms | 921 / 4.52 M |

_* exact per-run stats from `docs/performance.json`: wide view 921 draw calls / 4,520,398 tris / 334 textures / 537 geometries; bicycle view 728 calls / 4,076,634 tris; memory view 1,190 calls / 4,213,934 tris (all include shadow pass); post-processing costs ≈ 0.8–1.1 ms GPU. Implied headroom at median GPU time: ≈ 142–163 fps wide, ≈ 141–164 fps memory, ≈ 187–190 fps with post off._ GPU mentions are vsync-capped at 60; 0 console errors in every run.

**Audio in a normal browser.** `tools/audio_capture.mjs` launches a **visible (headed) Chromium window** with the default audio device, clicks Start (real user gesture), waits for the recorded layers, then measures the live post-compressor output with an AnalyserNode while recording it to `docs/audio/scene01_soundscape.webm` (Opus stereo 48 kHz, 566,781 bytes: ambient walk with footsteps → memory → return). First headed measurement showed memory at −28.4 dBFS RMS vs ambient −19.8 dBFS (≈ 8.6 dB quieter). After re-balancing the memory mix in `src/audio/soundscape.js` (pad 0.055→0.098, bell 0.10→0.13, tick 0.16→0.18, cicada duck −7.2→−5.8 dB, cicada LP 3000→4200 Hz), second headed capture (`docs/audio/audio_capture.json`): AudioContext `running`, 48 kHz, baseLatency 0.01 s, outputLatency 0.04 s, recorded state `ready`, 6/6 layers; **ambient RMS −18.97 dBFS / peak −4.59 dBFS; memory RMS −25.12 dBFS / peak −10.71 dBFS**; 0 issues. Honest note: levels and capture were verified programmatically in a real visible browser session; the recordings themselves have not been judged by a human ear within this environment — `docs/audio/scene01_soundscape.webm` is provided for that listening pass.

## R2.6 Documentation synchronisation (Priority 6)

- `docs/07-asset-library.md` and `src/library/README.md` **rewritten** for revision 2 (lazy/shared/disposal APIs, 18-slot model table, audio recordings & measured calibration, kit production map, bicycle, pipeline, how new scenes consume the library). Obsolete claims ("audio does not exist / 100% procedural", "16 model slots", "library.html not in build", old Materials API) removed.
- `docs/06-asset-sources.md` addendum: new Poly Haven conifers, floraZia/Sketchfab investigation, rejected candidates, revision-2 totals.
- `README.md` updated (new counts, tools, verification, files) and this report updated.

## R2.7 Remaining limits after revision 2

- Scanned broadleaf species are still airy compared with dense Japanese zelkova/camphor; leaf-copy layers improve fullness substantially but far belts remain stylised card-tree LODs. Species-accurate keyaki/camphor/sakura scans (floraZia) need a manual Sketchfab download.
- Leaf-copy layers do not cast shadows (intentional); far-end LOD2 conifers read slightly wispy at distance.
- Memory riders remain procedural IK figures (standard-detail bicycles, 55.6 k tris each).
- Hydrangea flowers are absent; far-end/tar details still show some repetition.
- GPU timer figures are from headless Chromium on the RTX 5060 Ti; other browsers/GPUs/mobile were not profiled.
- Audio was calibrated by measurement + headed playback verification, not by human listening.
- Scenes 02–08 remain unbuilt.

---

**Revision 3 pointer:** the subsequent visual-realism refinement (full-corridor shadows, yard ground dressing in src/world/grounds.js, macro material variation, conifer LODs, backdrop belts, valley side hills, palette tune) is documented in docs/09-visual-refinement.md with before/after sheets in docs/refinement/.
