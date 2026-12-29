# R5 — House C Hero Environment Baseline Audit

- **Repository:** TSHDWORLD, branch `r4-hyperrealism`, baseline commit `6d5aeaf53cd52ed6d4ec6fb4dd9e632cb94f8739` (2026-12-30).
- **Date:** 2026-12-30.
- **Scope:** House C (Scene 01, The Village Entrance) hero environment only: architecture, yard/ground, botanical and garden-prop assets, materials, reference inputs and evidence. Documentation-only pass; no application code, assets, git config or existing files were changed.
- **Machine-readable inventory:** `docs/r5/asset-manifest.json` (34 asset/environment records; validated with `JSON.parse`; all local `repo_path` and `evidence` paths verified to exist).

## 1. Evidence status: what was inspected vs documented

| Level | Meaning in this report |
|---|---|
| **Observed in source / on disk (this pass)** | Read directly on 2026-12-30: `src/world/buildings.js` (House C block, lines 1604-1700), `src/core/layout.js`, `src/world/yard.js`, `src/world/grounds.js` (House C dressing, kitchen garden, R4 props), `src/world/vegetation.js` (TREE_SLOTS and House C placement entries), `public/assets/models/manifest.json`, `public/assets/textures/manifest.json`, the six R4 documents listed below, and directory/file existence under `public/assets/`, `docs/r4/`, `tools/r4/`. |
| **Documented from R4 records (not independently re-inspected)** | Visually judged statements from `docs/r4/01-asset-quality-audit.md`, `docs/r4/02-reference-board.md`, `docs/r4/04-assets-and-tools.md`, `docs/r4/05-lighting.md`, `docs/r4/06-performance-tests.md`, `docs/r4/R4-REPORT.md`, and licence/provenance claims in `docs/06-asset-sources.md`. |
| **Not performed in this pass** | No application was launched, no renders were re-shot, no GLB/JPEG pixels or Blender files were opened or re-verified, no third-party licence pages or URLs were re-fetched, no photogrammetry or asset-quality measurement was made. Performance and QA figures are quoted from R4 docs only. |

**No asset in this baseline is claimed to be photoreal.** R4's own bottom line (`docs/r4/R4-REPORT.md`, `docs/r4/06-performance-tests.md` §5) states the scene is recognisably procedural real-time 3D and below the hyperrealism target in several areas.

## 2. Concise asset inventory (House C relevant)

See `docs/r5/asset-manifest.json` for the per-asset records (`name`, `repo_path`/`source`, `intended_use`, `condition`, `license`, `action`, `integration_status`, `evidence`).

### Architecture & surfaces
| Asset | Repo path / source | Licence (recorded) | Action | Status |
|---|---|---|---|---|
| House C shell (buildHouseC kit mesh: 9 x 7.5 m, 0.4 m plinth, 3.05 m top, 25° gable roof, sliding door/windows, gutter, AC, broom, pots, stains) | `src/world/buildings.js`; placement `src/core/layout.js` (houseC z -38.0, lateral -12.5) | project-generated | improve | integrated runtime mesh |
| Sand plaster recipe (plasterSand) | `src/world/buildings.js` + `public/assets/textures/white_plaster_rough_01` | CC0-1.0 (Poly Haven) | improve | integrated |
| Roof Tiles 14 (mats.roofTile, 1.5 m kawara scan, 2k) | `public/assets/textures/roof_tiles_14`; source https://polyhaven.com/a/roof_tiles_14 | CC0-1.0 | retain | integrated |
| Brushed concrete (plinth/steps/gutter recipes) | `public/assets/textures/brushed_concrete` | CC0-1.0 | retain | integrated |
| Timber trim (dark_wooden_planks, weathered_plank_siding) | `public/assets/textures/dark_wooden_planks`, `public/assets/textures/weathered_plank_siding` | CC0-1.0 | retain | integrated |
| Retained library/alternative materials (worn_plaster_wall, grey_roof_tiles, grey_roof_tiles_02, gravel_road, roof_tiles, concrete_moss, japanese_wooden_wall) | `public/assets/textures/<id>` | CC0-1.0 | verify | library retained, not active on House C final (except shared recipes) |

### Ground, yard & garden dressing
| Asset | Repo path / source | Licence (recorded) | Action | Status |
|---|---|---|---|---|
| Displaced yard ground mesh + 5-layer PBR splat shader (lat -27.5..-3.25 m, z -57.5..41.5 m; 182x46 grid = 8,601 vertices) | `src/world/yard.js` | project-generated | retain | integrated |
| Yard splat map 1024² RGBA | `public/assets/yard_ground_splat.png` (builder `tools/r4/build_yard_splat.mjs`) | project-generated | retain | integrated |
| Splat layers: grass_ground (base), brown_mud_leaves_01 (soil), gravel_ground_01 (gravel), forest_leaves_04 (litter), grass_path_3 (dry) | `public/assets/textures/<id>` | CC0-1.0 (Poly Haven) | retain | integrated |
| Yard dressing (House C foundation earth, eave gravel, paths, kitchen garden plot z -45.25..-43.05 / lat -11.55..-7.95, fence/crops, firewood, scanned props; R3 addPatch helpers now no-ops) | `src/world/grounds.js` | project-generated | retain | integrated |
| Scanned flat flagstones / chunky stones | `public/assets/models/rock_09`, `public/assets/models/rock_07` | CC0-1.0 | retain | integrated (instanced) |
| Mossy boulder cluster | `public/assets/models/rock_moss_set_01` | CC0-1.0 | retain | integrated (instanced) |
| Clay pots + weed rosettes (bright-r4 material variant) | `public/assets/models/planter_pot_clay`, `public/assets/models/weed_plant_02` | CC0-1.0 | retain / improve | integrated (instanced) |
| Sculta hexagonal stone lantern (tōrō, 1,776 tris, no UVs, flat stone/moss colours) | `public/assets/models/stone_lantern` (builder `tools/r4/sculta/stone_lantern.sc`) | CC0-1.0 project-generated | improve | integrated at lat -13.0, z -43.9 |

### Botanical
| Asset | Repo path / source | Tri counts LOD0/1/2 (manifest) | Licence | Action | Status |
|---|---|---|---|---|---|
| tree_keyaki (Blender-built) | `public/assets/models/tree_keyaki` | 471,060 / 119,994 / 20,930 | CC0-1.0 (bark Poly Haven CC0) | retain | integrated, House C garden LOD1/LOD2 + backdrop |
| tree_sakura (Blender-built) | `public/assets/models/tree_sakura` | 332,610 / 86,026 / 15,640 | CC0-1.0 (bark Poly Haven CC0) | retain | integrated |
| tree_sugi (Blender-built) | `public/assets/models/tree_sugi` | 127,978 / 35,052 / 17,966 | CC0-1.0 (bark Poly Haven CC0) | improve | integrated LOD2 backdrop |
| tree_akamatsu (Blender-built) | `public/assets/models/tree_akamatsu` | 55,008 / 17,116 / 12,240 | CC0-1.0 (bark Poly Haven CC0) | improve | integrated (House C yard pine plus backdrop) |
| tree_fir_01 (Poly Haven fir, backdrop spires) | `public/assets/models/tree_fir_01` | 248,581 / 83,953 / 21,962 | CC0-1.0 | retain | integrated LOD1/LOD2 behind House C |
| bamboo_clump (Asia 3D Assets) | `public/assets/models/bamboo_clump` | 55,664 / 37,820 | CC-BY-4.0 (attribution required) | retain | integrated near House C garden edge |
| Understory: fern_set, grass_clump_set, shrub_03, shrub_04, nettle_plant, grass_bermuda | `public/assets/models/<slot>` | see `public/assets/models/manifest.json` | CC0-1.0 | retain | integrated clusters incl. House C surroundings |
| potted_plant_01 at entry | `public/assets/models/potted_plant_01` | 61,008 / 14,865 | CC0-1.0 | retain | integrated via buildHouseC addPlant |
| Removed/rejected tree slots (tree_jacaranda, tree_island_01/02, tree_small_02, tree_pine_sapling) | `public/assets/models/<slot>` | catalogue retained | CC0-1.0 | verify | library only, not placed |
| Rejected/unplaced (moss_01 rejected 204 tris; shrub_02 unplaced) | `public/assets/models/moss_01`, `public/assets/models/shrub_02` | catalogue retained | CC0-1.0 | verify | library only |

### Environmental gaps, references & evidence
| Item | Repo path / source | Status |
|---|---|---|
| Far card tree belts + far card bush understory | `src/world/vegetation.js` (leftBeltBushes/rightBeltBushes addBush, R3 card tree line) | **Gap** — rebuild candidate; documented visible rows, not verified as replaced |
| R3 meadow shader outside yard splat corridor (paddy banks, right strip, far meadow) | `src/world/terrain.js` (+ `src/world/yard.js` profile match) | **Gap** — improve/verify |
| Photographic reference board (5 local JPGs + sources.json) | `docs/r4/references/`, documented in `docs/r4/02-reference-board.md` | reference-only; licences recorded (CC BY 2.0 / CC BY-SA 2.0), not re-verified this pass |
| Evidence captures/studies | `docs/r4/after/`, `docs/r4/after_r4/`, `docs/r4/before/`, `docs/r4/compare/`, `docs/r4/lighting_final/`, `docs/r4/studies/`, `docs/r4/blender/` | existing R4 evidence, not regenerated this pass |

## 3. Architectural & runtime integration

- **Layout:** `src/core/layout.js` defines `LANDMARKS.houseC = { z: -38.0, lateral: -12.5 }` and `houseC` is built and placed in `src/world/buildings.js` at the House C placement block (merged kit groups `houseCKit`, collider label `house C`). Its position is driven by `roadX(z)` / `roadPos(z, lateral, 0)`.
- **Construction:** `buildHouseC()` in `src/world/buildings.js` composes the architecture kit: `buildPlasterWall` plinth + sand plaster shell, timber posts/bands, `buildKawaraRoof` (mats.roofTile / roofCap), `buildGableWall` ends, `buildRainGutter` with downpipe, `buildSlidingDoor` and five `buildSlidingWindow` openings, concrete steps, AC, broom, two `addPlant` pots, nameplate, meter box, stain/moss decals, vent caps. Window glazing depth and wall micro-geometry are documented as largely R3.
- **Ground:** `createYardGround()` in `src/world/yard.js` ensures five texture sets via `Materials.ensure` (`brown_mud_leaves_01`, `gravel_ground_01`, `forest_leaves_04`, `grass_path_3`, `grass_ground`), loads `assets/yard_ground_splat.png`, builds a custom `MeshStandardMaterial` shader with 13 texture units, and exports `yardGroundHeight(x, z)` consumed by `src/world/grounds.js` so props/plants sit on the displaced surface.
- **Dressing/props:** `src/world/grounds.js` references `yardGroundHeight`, uses `groundsBlocked` guards, and instantiates scanned props through the Model Library (`Models.createInstanced`): `planter_pot_clay`, `weed_plant_02` (material variant `bright-r4`), `rock_moss_set_01`, `rock_07`, `stone_lantern`; stepping stones use `addStonePath`. Asset loading is lazy/cached by the existing library; `docs/r4/06-performance-tests.md` reports library, QA and capture checks passing with `issues: []`.
- **Vegetation:** `src/world/vegetation.js` holds a `TREE_SLOTS` config and an explicit `scannedTrees` placement table with House C-area entries (keyaki/sakura/akamatsu/fir/bamboo, backdrop belt behind House C, saplings). Scanned-tree materials are patched for alpha-test cutout, wind and tint; R4 species use solid 3D leaf/needle geometry. Far card bushes/belts remain in the same file.
- **Lighting context:** `docs/r4/05-lighting.md` documents the selected present preset (sun 2.45, hemi 1.14, env 1.18, exposure 1.01, cloud 0.36, shadow radius 5.0, fog 0.00265) implemented in `src/library/environment.js` and `src/core/sky.js` (paths referenced by the R4 doc; source not re-read in this pass). Lighting is shared across the scene, not House C-specific.

## 4. Evidence pointers (repo-relative)

- R4 summary & change log: `docs/r4/R4-REPORT.md`
- Full model/texture audit register (30 model slots, 36 texture sets): `docs/r4/01-asset-quality-audit.md`, machine-readable `docs/r4/asset_audit.json`
- Reference board & mismatch analysis: `docs/r4/02-reference-board.md`; local references `docs/r4/references/sources.json`, `docs/r4/references/keyaki.jpg`, `docs/r4/references/keyaki_leaves.jpg`, `docs/r4/references/sugi.jpg`, `docs/r4/references/akamatsu.jpg`, `docs/r4/references/satoyama.jpg`
- Sources, licences, toolchain evidence: `docs/r4/04-assets-and-tools.md`, `docs/06-asset-sources.md`, `docs/licenses/ATTRIBUTION.md`; per-asset `meta.json` beside each `public/assets/models/<slot>/` and `public/assets/textures/<id>/`; manifest sources `public/assets/models/manifest.json`, `public/assets/textures/manifest.json`
- Lighting: `docs/r4/05-lighting.md`; images `docs/r4/lighting_final/`
- Performance / regression / limitations: `docs/r4/06-performance-tests.md`; outputs `docs/r4/performance_r4.json`, `docs/r4/qa_r4.json`, `docs/r4/library_check_r4.json`, `docs/r4/headed_walk_r4.json`
- House C visual evidence: `docs/r4/after/18_houseC_facade.png`, `docs/r4/after/56_fp_houseC.png`, `docs/r4/after/60_yardC_wide.png`, `docs/r4/after/61_yardC_ground.png`, `docs/r4/after/62_yardC_garden.png`, `docs/r4/after/65_ground_transition.png`, `docs/r4/after/68_yardC_from_wall.png`, `docs/r4/after/67_vista_lod.png`, `docs/r4/after/55_fp_canopy.png`; R4 viewpoints `docs/r4/after_r4/houseC_facade.png`, `docs/r4/after_r4/fp_houseC.png`, `docs/r4/after_r4/yardC_wide.png`, `docs/r4/after_r4/yardC_ground.png`, `docs/r4/after_r4/yardC_garden.png`, `docs/r4/after_r4/yardC_from_wall.png`, `docs/r4/after_r4/ground_transition.png`, `docs/r4/after_r4/treeline.png`; comparisons `docs/r4/compare/08_18_houseC_facade.png`, `docs/r4/compare/15_61_yardC_ground.png`, `docs/r4/compare/16_62_yardC_garden.png`, `docs/r4/compare/19_67_vista_lod.png`; baselines `docs/r4/before/`
- Isolated studies & project files: `docs/r4/studies/angelo_keyaki_hero.png`, `docs/r4/studies/angelo_keyaki_close.png`, `docs/r4/studies/angelo_keyaki_under.png`, `docs/r4/studies/angelo_sakura_hero.png`, `docs/r4/studies/angelo_sugi_hero.png`, `docs/r4/studies/angelo_akamatsu_hero.png`, `docs/r4/studies/angelo_lantern_hero.png`, `docs/r4/studies/keyaki_baku_sheet.png`; `docs/r4/blender/keyaki_r4.blend`, `docs/r4/blender/keyaki_showcase_r4.blend`, `docs/r4/blender/sakura_r4.blend`, `docs/r4/blender/sugi_r4.blend`, `docs/r4/blender/akamatsu_r4.blend`
- Builders / generated inputs: `tools/r4/blender/build_japanese_trees.py`, `tools/r4/build_yard_splat.mjs`, `tools/r4/build_leaf_textures.mjs`, `tools/r4/fetch_r4_assets.mjs`, `tools/r4/optimize_custom_models.mjs`, `tools/r4/register_sculta.mjs`, `tools/r4/sculta/stone_lantern.sc`, `tools/r4/sculta/stone_lantern_preview.png`, `tools/r4/assets/leaf_keyaki.png`, `public/assets/yard_ground_splat.png`
- Runtime code: `src/world/buildings.js`, `src/core/layout.js`, `src/world/yard.js`, `src/world/grounds.js`, `src/world/vegetation.js`, `src/world/terrain.js`

## 5. Highest visual / technical deficiencies (ranked)

1. **Far card tree belts and far understory cards remain visible (environmental gap).** Beyond the R4/scanned backdrop, R3 card belts still sit in the vista and read as evenly spaced rows from some angles; no baked impostor or photogrammetry replacement is documented as delivered. Evidence: `docs/r4/06-performance-tests.md` §5 item 3, `docs/r4/02-reference-board.md`, `docs/r4/after/67_vista_lod.png`, `docs/r4/compare/19_67_vista_lod.png`, `src/world/vegetation.js`.
2. **Architecture remains largely R3 kit geometry with material/context improvements (partial).** Walls, plaster, window glazing depth and eave/lattice geometry are mostly unchanged clean kit meshes; no per-tile roof mesh geometry; wall micro-imperfections and damp/moss are largely decals/materials. Evidence: `docs/r4/06-performance-tests.md` §4–5 items 7, `docs/r4/04-assets-and-tools.md`, `src/world/buildings.js`.
3. **Vegetation is real 3D but still recognisably procedural, not photoreal.** Keyaki/sakura crowns are more regular than mature wild trees; sugi needle mats are airier than mature forest stands and dense conifers still rely on Poly Haven fir; akamatsu needle pads read as stylised clouds. Evidence: `docs/r4/06-performance-tests.md` §4–5 items 1–2, `docs/r4/R4-REPORT.md`.
4. **Ground coverage outside the yard splat corridor is still R3 meadow.** House C yard is covered, but paddy banks, the right strip and far meadow still use the old meadow shader; splat layer noise/tiling and ground-contact at corridor edges were documented, not independently re-measured. Evidence: `docs/r4/06-performance-tests.md` §5 item 4, `docs/r4/02-reference-board.md`, `src/world/yard.js`, `src/world/terrain.js`.
5. **Stone lantern lacks UVs and scanned granite PBR.** It uses flat project stone/moss colours and holds up at 2–8 m but not extreme macro; scanned granite would require an unwrap pass. Evidence: `docs/r4/04-assets-and-tools.md`, `docs/r4/06-performance-tests.md` §5 item 6, `tools/r4/sculta/stone_lantern.sc`.
6. **Weed albedo correction is a colour multiplier, not re-authored texture.** Some deep-shade/low-angle gutter weeds still read dark; scanned wall/block courses can still show periodicity at >10 m. Evidence: `docs/r4/06-performance-tests.md` §5 items 5 and §4 materials row, `src/world/grounds.js`, `src/world/grounds.js` weed variant `bright-r4`.
7. **Lighting/shadows are shared and not fully physical (secondary).** Uniform-radius PCF soft shadows lack distance-varying contact-hardening; this is global rather than House C-specific. Evidence: `docs/r4/06-performance-tests.md` §5 item 8, `docs/r4/05-lighting.md`.

## 6. Recommended concrete follow-up production task (non-overlapping)

**Task: "House C far-backdrop + corridor edge closure pass (assets + ground only)".**

- **Objective:** eliminate the two environmental gaps visible from House C yard/vista without touching architecture, interior lighting, gameplay, bicycle, audio or memory sequence.
- **Deliverables:**
  1. Replace the far card tree/bush belts visible from House C (`src/world/vegetation.js` left/right belt card rows and `addBush` far understory) with either (a) additional instanced R4 LOD2 keyaki/sakura/sugi/akamatsu + retained fir placements arranged with irregular spacing/scale, or (b) a baked impostor/billboard atlas generated from those R4 GLBs; document which and keep the draw-call budget recorded against the R4 baseline (1,030 calls / 8.92 M tris wide in `docs/r4/06-performance-tests.md`).
  2. Extend or blend the `src/world/yard.js` splat/relief treatment over the visible House C-to-north-west corridor edge and adjacent far-meadow/right-strip transition still using `src/world/terrain.js` R3 meadow, or add a documented edge-blend strip so the seam is not visible from House C yard cameras.
  3. Capture matching before/after evidence for the House C cameras (`docs/r4/after/18_houseC_facade.png`, `60_yardC_wide.png`, `61_yardC_ground.png`, `67_vista_lod.png`, `68_yardC_from_wall.png`, `docs/r4/after_r4/treeline.png`) into a new `docs/r5/evidence/` folder (new files only; do not overwrite R4 images), and record triangle/draw-call deltas.
- **Explicit exclusions:** do not rebuild House C shell/windows/roof geometry, do not change R4 tree GLBs, do not alter lighting presets, and do not change reference/licence files.
- **Acceptance criteria:** from the listed House C cameras no evenly spaced card-tree row is identifiable in the vista; terrain/yard seam shows no visible step or R3 meadow band; R4 regression scripts (`qa.mjs`, `library_check.mjs`, `closeups.mjs`) still report zero issues; manifest/docs updated with measured counts and exact paths. If impostors are not built, the task should state the limitation plainly rather than claim photoreal replacement.

## 7. R5 implementation update (reviewed)

`src/world/vegetation.js` now removes seven left-belt card-tree entries inside the House C wide/from-wall camera cone and substitutes existing LOD2 3D tree placements at their same coordinates: `tree_keyaki` ×2, `tree_sakura` ×2, `fir_c` (the `tree_fir_01` GLB) ×1, `tree_akamatsu` ×1 and `tree_sugi` ×1. The model manifest gives a nominal total of 125,308 triangles. Other distant cards remain; this is a targeted vista correction, not an environment-wide replacement or a photoreal claim. Helper captures are `docs/r5/worker-preview/yardC_wide.png` and `yardC_from_wall.png`; the exact source diff is in `src/world/vegetation.js`. Independent build/QA/performance results are recorded in `docs/r5/production-log.md` and `docs/r5/performance-final.json`; fresh post-change runtime captures are under `docs/r5/final/`.

## 8. Honest limitations of this audit

- The original inventory section was a document/code/manifest review, not a fresh asset-quality or legal licence re-verification. A separate later R5 implementation pass did render the live Three.js application and measure performance; evidence and observations from that pass are recorded above and in `docs/r5/production-log.md`.
- The asset manifest's `condition` fields distinguish **observed in source/on disk** from **documented in R4 records**; visual quality verdicts (pass/partial) are attributed to the R4 documents that made them.
- All third-party licence strings are as recorded by the repository manifests and docs; URLs were not re-fetched on 2026-12-30 by this pass.
