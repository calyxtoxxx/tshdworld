# Scene 01 — Final Environment Realism Refinement (Revision 3)

_Starting revision: `abd489be5c2534713b5a9d463ebcb1f6b7175d69` (R2). Scope: Scene 01 only — ground, vegetation ecology, tree silhouette/LODs, material repetition, architecture–landscape relationship, lighting, visual verification. No new external assets were added in this pass; every change builds on the existing asset library, kit, terrain and vegetation systems._

## 1. Baseline inspection — what actually looked weak

The previous revision's reports were checked against the rendered captures (`docs/closeups/01_entrance_start.png`, `30_canopy_leaves.png`, `51_fp_bicycle.png`, `55_fp_canopy.png`, `56_fp_houseC.png`, `59_fp_houseA.png`, `58_fp_garden.png`, `16_houseB_facade.png`) and the running app:

| Defect found in the renders | Root cause |
|---|---|
| House C's yard and the area behind it were a flat, uniform green plane with evenly scattered tufts; the garden view (`58`) showed a bare lawn to a pale horizon | No ground variation beyond one grass texture; the terrain meadow was flat (`y = −0.09`); little field evidence of paths, beds, wear or litter |
| House C, its yard, the trees behind it and the far vista had **no cast shadows at all** | Directional-light shadow camera (±38 m around z = +6) only covered roughly z > −28; everything north of House B was outside the frustum |
| Tall conifers in the mid/far distance looked like wispy bare sticks | `tree_fir_01` LOD2 (22 k tris) needle geometry is too sparse for 10–20 m tall silhouettes |
| Horizon behind houses and tree lines read as a pale empty plain; distant card-tree belts looked like rows of lollipops | Meadow extended to the mountain ring with only sparse card belts; no nearby forested valley slopes |
| Roof tiles, plaster, block walls and asphalt repeated visibly at large scale | Scanned 1.5–3 m tiles repeated across 9–12 m surfaces with uniform tone |
| Undergrowth appeared in a few isolated clusters rather than ecological groups around foundations, fences, tree bases and beds | Scanned plant placement was sparse and not tied to edges/structures |
| Loose ground details (leaves, pebbles, twigs, worn earth, stepping stones') were absent | Not implemented |

## 2. Changes implemented

### 2.1 Lighting & shadows
- **Shadow frustum now covers the whole playable corridor**: target moved to `(roadX(−16), 0, −15)`, light distance 128 m, ortho bounds ±58 / ±60 m (was ±38 / ±34 around z = +6), bias −0.0004, normalBias 0.045 (`src/core/sky.js`). House C, its yard, the north gardens, the far tree line and the vista now receive real sun shadows (compare `56`, `58`, `60`, `62`, `68` before/after).
- **Present palette rebalanced** (`src/library/environment.js`): `sunInt 4.4 → 4.15`, `hemiInt 0.72 → 0.80`, `envInt 0.9 → 0.96`, `exposure 1.06 → 1.03`, `cloudAmt 0.42 → 0.34` — slightly less harsh sun, more ambient separation in shadow, deeper blue summer sky with fewer washed-out cloud masses. Post-processing chain untouched.

### 2.2 Ground, terrain & lived-in yards
- **Terrain** (`src/world/terrain.js`): added `terrainYardOffset()` / `terrainGroundY()` — subtle undulation (≤ ~0.07 m, wavelengths 7–31 m) on the left house/garden side of the road, ramping from zero at the gutter edge; meadow ribbon rows follow it (normals recomputed). `meadowColor()` gained local grass mottling, fine speckle, dry/straw patches and a less uniform near-road green. Road asphalt received the macro-variation shader (below).
- **New module `src/world/grounds.js`** (boot stage "Dressing the yards and gardens", instanced; adds 163 ground patches, 42 stepping stones, 111 pebbles, 802 fallen leaves, 43 twigs, 53 firewood logs, 28 crops, 23 fence posts and 809 clustered understory plants — see §7):
  - **Organic ground decals**: 7 alpha-masked scanned-material patch families (soil, dark garden soil, gravel, trodden earth/gravel path, moss, dry grass, worn grass) built as 2 irregular-fan `InstancedMesh` variants per material with procedural feathered masks and linear-space gain lifting the dark scans to warm mid-tone earth. Placed deliberately: soil beds along every house/engawa foundation, gravel eave borders, worn entrance paths, kitchen-garden plot, dry/moss/worn lawn variation, tree-base litter zones, shop/shed/wall feet.
  - **Stepping-stone paths** (irregular flattened 10-gon stones, instanced, per-stone scale/yaw/tint): House C steps → road; road → kitchen garden; House C front path → pine/garden side; road → House C yard; House B engawa → road; House B → field shed; House A garden gate path.
  - **House C kitchen garden**: fenced plot (wooden stake-and-rail fence with gate gap, 23 posts + merged rails) on dark soil with 28 instanced leafy crop rosettes in 5 rows (two species/scale classes, one harvested gap); small herb bed beside House B engawa.
  - **Firewood stack** at House C's north wall (53 instanced logs, 5 courses).
  - **Ground debris**: fallen leaves (802 instanced curled-leaf quads, brown/amber/olive per-instance colours) concentrated under broadleaf trees, bamboo floor, garden beds and drift lines along wall feet/gutters; 111 pebbles along soil rims/foundations; 43 twigs under trees and in beds.
  - **Clustered understory**: ~65 hand-placed cluster specs (809 placed plants: 146 ferns, 111 shrubs, 9 nettles, 206 grass clumps, 337 grass_bermuda) tied to foundations, corner damp zones, garden-plot perimeter, tree/pine/bamboo bases, fence lines, shed and shop corners, wall feet — not uniform scatter. Built from safe cloned GLB material variants + instanced variant parts (cutout, no mutation of cached models).

### 2.3 Trees, vegetation ecology & distant landscape
- **Conifer LOD fix** (`src/world/vegetation.js`): five `tree_fir_01` placements that read as wispy sticks (left belt behind House A, behind House C, and the three far-end vista conifers) upgraded from LOD2 to LOD1 (+310 k tris) — silhouettes now dense at every distance.
- **Wider background belts**: +31 scanned trees in total — 24 LOD2 broadleaf/jacaranda trees across three overlapping backdrop belts (south of House A, mid-garden, west/north-west behind House C), 5 young `tree_small_02` saplings (scale 0.72–0.90) for age structure, and 2 extra LOD1 conifers; final scanned-tree count **79** (was 48). Together they bury the pale horizon and layer crowns in front of the card belts.
- **Leaf-copy denudation fix**: each leaf-copy layer now also gets non-uniform per-copy scale jitter (x/z ±7 %, y ±10 %) so the extra crown layers no longer read as identical rescaled silhouettes.
- **Valley side hills** (`src/world/terrain.js`, `createSideHills()`): three forested ridge meshes — west near ridge (foot at x = −29 rising to ~29 m, mottled deep forest greens, high-frequency canopy silhouette/bump), west far ridge, and an east ridge beyond the paddies — so views over gardens and roofs meet green wooded slopes instead of the flat pale meadow/meadow-fog strip. They sit beneath the existing distant mountain rings (which remain visible above).

### 2.4 Material anti-repetition (macro variation)
- `src/library/materials.js` gained an optional `macro` parameter (world-space 3-octave value-noise fbm injected after `<map_fragment>`): modulates albedo brightness, adds vertical rain/weathering streaks, low-frequency moss/algae tint and optional warm drift; cached `onBeforeCompile` with its own program cache key. No extra textures or draw calls.
- Applied with tuned parameters to: `roofTile` & `roofTile2` (moss 0.60, streak 0.22), `plasterCream/White/Sand` (moss 0.30–0.45, streaks 0.55–0.60), `blockA/B/C` (moss 0.55, streak 0.35), `concrete`, `woodSiding`, kit `buildKawaraRoof` tile & trim materials, kit `buildBlockWall` blocks, and the asphalt road material. Roofs no longer show an obviously repeating 3 m lichen pattern; walls and asphalt gain large-scale tonal drift.

### 2.5 Architecture–landscape relationship
No houses were rebuilt: House A, House B (shoji veranda), the shop/forecourt and the kit-built House C/filler houses/walls are preserved. Their grounding was improved instead through soil/gravel eave borders, foundation planting bands, stepping-stone paths from every entrance, garden plot/fence, firewood, shed path, debris and shadows (see §2.2).

## 3. Files and systems modified

| File | Change |
|---|---|
| `src/world/grounds.js` | **New module** — yard dressing (patches, paths/stones, garden plot + fence + crops, firewood, leaves/pebbles/twigs, clustered understory) |
| `src/world/terrain.js` | Yard undulation + ground height helpers, richer meadow colouring, side hills, road macro variation |
| `src/core/sky.js` | Expanded shadow frustum/target for full-corridor shadows |
| `src/library/environment.js` | Present lighting palette rebalanced |
| `src/library/materials.js` | New optional `macro` world-space variation in the material builder |
| `src/world/buildings.js` | Macro variation enabled on plaster, block, concrete, wood siding, roofs |
| `src/library/architecture.js` | Macro variation enabled on kit roof tile/trim and CMU block materials |
| `src/world/vegetation.js` | Conifer LOD upgrades, background belts + saplings, leaf-copy scale jitter |
| `src/main.js` | New grounds boot stage, module export, per-frame update hook |
| `tools/closeups.mjs` | New `landscape` shot group (60–69); all groups incl. landscape |
| `tools/headed_walk.mjs` | **New** headed-browser walking inspection (real click/keys/mouse, memory, memory skip, GPU timer, screenshots) |
| `tools/compare_refinement.mjs` | **New** before/after sheet generator |
| `docs/refinement/` | before/after captures (30 viewpoints each) + 11 side-by-side comparison sheets + walk_01..walk_11 headed screenshots |
| `docs/performance.json`, `docs/headed_walk.json` | Refreshed measurements |

- **Grounds statistics (runtime)**: `{ patches: 163, stones: 42, pebbles: 111, leaves: 802, twigs: 43, logs: 53, crops: 28, ferns: 146, shrubs: 111, nettles: 9, clumps: 206, bermuda: 337, fencePosts: 23 }`; vegetation `scannedTrees: 79`, card trees 136, leaf cards 29,284, card bushes 60, scanned ferns/shrubs/nettles 87/40/7 (vegetation.js) plus the grounds clusters above, rice patches 67 + card rice.

## 4. New assets & references

- **Newly downloaded/integrated assets: none.** This pass uses only the existing Poly Haven CC0 textures/models, Asia 3D Assets CC BY 4.0 models, Wikimedia Commons audio and procedural code already licensed in `docs/06-asset-sources.md`. (Sketchfab floraZia models remain un-integrated; they require an authenticated download and are NOT claimed as used.)
- **Real photographic/architectural references consulted** (live web search, 2026-12-29) to guide the yard composition:
  - Inubashiri (犬走り) — the narrow gravel/earthen strip around a Japanese house's foundation/eaves: https://suumo.jp/article/oyakudachi/oyaku/chumon/c_knowhow/inubashiri/ and https://use-i.co.jp/8000/8004_3/jisyo_a/8004_a022.html (informed the gravel eave borders + drip-line gravel patches)
  - Satoyama landscape near Hida, Gifu — Wikimedia Commons: https://commons.wikimedia.org/wiki/File:Satoyama_landscape_near_Hida,_Gifu.jpg (valley-side forested slopes forming the horizon behind village gardens)
  - Farmhouse + rice fields, PAKUTASO: https://www.pakutaso.com/en/20210900265post-36845.html (transition between yard, paddy and houses)
  - Overgrown roadside gutter/ditch weeds, PAKUTASO: https://www.pakutaso.com/20210437112post-34367.html (cluster placement along drainage edges rather than even scatter)
  - Satoyama biodiversity & landscape management (MDPI): https://www.mdpi.com/2071-1050/11/2/454 (mosaic of managed garden plots, secondary woodland edge and understory)

## 5. Before / after — same camera positions

`docs/refinement/before/` (captured from R2 `abd489b` before any change) and `docs/refinement/after/` contain 30 identical viewpoints; `docs/refinement/compare_core_1..7.png` and `compare_landscape_1..4.png` are side-by-side sheets.

| Viewpoint(s) | What visibly changed |
|---|---|
| `01_entrance_start`, `02_road_center`, `03_three_quarter_road`, `04b_looking_south` | Deeper summer sky, slightly softer sun with more ambient separation; macro variation on roofs/walls/asphalt; new west/east forested slopes above the roofline; backdrop trees thicken the left tree line |
| `55_fp_canopy`, `30_canopy_leaves` | Denser, less uniform canopy volume (leaf-copy scale jitter, fuller conifer LODs, hill behind the tree line) |
| `56_fp_houseC`, `68_yardC_from_wall`, `60_yardC_wide`, `61_yardC_ground`, `62_yardC_garden`, `65_ground_transition` | House & roof now cast real shadows across the yard; former flat green lawn replaced by soil/gravel/moss/worn patches, stepping-stone path & gateway path, fenced kitchen garden with crops, foundation ferns/shrubs, pebbles/leaves, dirt + gravel eave borders, bamboo/trees with closed horizon |
| `58_fp_garden`, `66_distant_treeline` | Understory clusters and litter under the big tree/bamboo, firewood at House C, path to the field shed, layered backdrop trees + west hills instead of a pale horizon |
| `59_fp_houseA`, `12_houseA_facade`, `14_houseA_eave_tiles` | Macro-variation on plaster/tiles/blocks, garden beds + gravel eave border behind the wall (partly visible over it), west wooded ridge replacing the pale plain at the left horizon |
| `63_yardB_wide`, `64_yardA_wide`, `16_houseB_facade`, `17_houseB_veranda` | Foundation planting, soil/gravel borders, stepping stones, expanded shadow coverage (House B side yard previously unshadowed beyond z≈−28), backdrop conifers now dense |
| `67_vista_lod` | Far-end conifers now use LOD1 silhouettes (no bare-stick look), background trees overlap card belts, side hills layer behind |
| `51_fp_bicycle` … `54_fp_vending`, `57_fp_gutter`, `69_road_edge` | Preserved hero props/interaction; marginally richer gutters/edges, unchanged readability |

Raw-mode comparisons (`*_raw.png`, post disabled) were re-captured for wide, road, vending, fp and landscape groups plus memory (`42_memory_mid_raw.png`) to confirm the improvement is in the scene/material/lighting, not post-processing.

## 6. Performance (measured, RTX 5060 Ti, Chromium 1260 D3D11)

Headless `node tools/perf.mjs` → `docs/performance.json` (GPU timer `EXT_disjoint_timer_query_webgl2` around the full render call; vsync through rAF):

| Viewport / DPR | vsync FPS wide | GPU median wide ON | GPU median wide OFF (raw) | bicycle close | memory |
|---|---|---|---|---|---|
| 1600×900 @1.0 | 60.01 | **6.58 ms** (p95 7.71, avg 6.65) | 5.94 ms | 5.57 ms | 6.69 ms |
| 1920×1080 @1.0 | 60.13 | **6.82 ms** (p95 7.87, avg 6.91) | 5.87 ms | 5.68 ms | 7.30 ms |
| 1600×900 @1.5 (2400×1350) | 60.14 | **7.46 ms** (p95 8.45, avg 7.53) | 6.09 ms | 5.97 ms | 7.89 ms |

- R2 baseline was 6.13 / 6.33 / 6.60 ms wide; the refinement adds ≈ +0.45–0.9 ms GPU (grounds dressing, conifer LOD1, background trees, macro shader) and remains comfortably inside the 16.7 ms frame budget: **≈ 134–152 fps implied headroom** at median.
- Wide view (measured in perf.mjs): **1,036 draw calls, 6.26 M triangles** (R2: 921 calls / 4.52 M; +1.74 M tris from conifer LOD1s, 31 new scanned trees, grounds plants/debris and the larger shadow frustum). Renderer memory: 593 geometries, 341 textures, 94 programs at 1600×900. Bicycle view 840 calls / 5.82 M; memory view 1,293 calls / 5.93 M. Library still lazy-loads 20/25 sets with 150 transform variants / 847.8 MB unique-source GPU estimate.
- Headed browser (`docs/headed_walk.json`, 1440×860 window): GPU median 5.28 ms walking from entrance, 5.44 ms walking the House C stretch, 6.61 ms walking south past House B/A; memory and audio flowing; 0 console errors.

## 7. Verification & regression tests

| Test | Result |
|---|---|
| `node tools/closeups.mjs all` + raw-also groups (`wide,road,vending,fp,landscape`) | 0 console errors/warnings; 98 PNGs in `docs/closeups` (65 processed stills incl. 59 world shots + memory sequence/return + memory raw, 33 post-off `_raw` comparisons) |
| `node tools/compare_refinement.mjs` | 11 side-by-side before/after sheets generated |
| `node tools/perf.mjs` | see §6; 0 issues |
| `node tools/headed_walk.mjs` (visible Chromium, real pointer lock, keyboard walking, mouse look) | prompt true → E → memory → Space skip → `pausedReturn`; continued walking; 11 screenshots `docs/refinement/walk_01..walk_11.png`; 0 console errors |
| `node tools/shoot.mjs all` / `click` | full road/bicycle/memory/return flow re-captured; 0 console issues (click mode initially hit a transient timeout in the parallel batch and passed cleanly when re-run alone) |
| `node tools/qa.mjs` | audio running 48 kHz, pointer lock, movement, prompt, E→memory, skip→pausedReturn in ~2.1 s, pose preserved, issues [] |
| `node tools/library_check.mjs` | lazy load/dispose, shared textures, variant cache, safe variants, instancing, disposal all pass |
| `node tools/audio_capture.mjs` (headed, real output) | AudioContext running @ 48 kHz, 6/6 recorded layers; ambient −19.69 dBFS RMS / peak −4.46 dBFS, memory −25.16 dBFS RMS / peak −10.21 dBFS; `docs/audio/scene01_soundscape.webm` refreshed; 0 issues |
| `node tools/walkthrough.mjs` | `docs/walkthrough.webm` re-recorded on the refined build (1:10.88, 1280×720 VP9, 22.4 MB, prompt true, final state playing) |

## 8. Remaining visual limitations (honest)

- Scanned broadleaf trees are still airier than mature Japanese zelkova/camphor; leaf-copy layers widen crowns but close inspection can still reveal repeated leaf clusters, and far belts remain card LODs (now partly hidden by scanned backdrop trees and hills).
- The valley side hills are a purpose-built low-poly forest mass with vertex-colour mottling — convincing as a mid-distance backdrop, but they contain no real tree geometry if the camera gets close (not reachable in Scene 01; a future scene extending west would need real hillside trees).
- Ground decals are still stylised organic ellipses; from very steep angles overlapping patch decals can read as soft blobs, and their edges are alpha-feathered rather than displaced geometry.
- Grounds understory plants (ferns/shrubs added by `grounds.js`) are static — no wind shader on those instanced clusters (existing vegetation.js plants and trees still animate).
- Some distant rice/card trees and far filler houses remain visibly simplified at the far end of the road.
- Lighting was tuned from captured renders (headless + headed); no HDR display/colour-managed monitor calibration was performed.
- Memory riders remain the procedural IK characters from R2.