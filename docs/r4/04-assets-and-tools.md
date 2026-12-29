# R4 — New Assets, Sources & Toolchain Evidence

## 1. Newly built assets (project-generated, CC0-1.0)

| Asset | Build tool & script | Geometry | Textures | Project / output files | In-scene use |
|---|---|---|---|---|---|
| **tree_keyaki** (Japanese zelkova) | Blender 5.3.1, `tools/r4/blender/build_japanese_trees.py --species keyaki` | Vase crown from 6 ascending scaffold limbs on a short flared trunk, 5 buttress roots, multi-level branches, **37,606 curved 3D leaves** (12 tris/leaf) at LOD0. LODs: **471k / 120k / 20.9k tris**. Height 8.0 m. | Scanned bark `japanese_zelkova_bark` (Poly Haven CC0, 1k diff + nor_gl, embedded); generated `tools/r4/assets/leaf_keyaki.png` (512², midrib/lateral veins, 12-tone vertex-colour variation in COLOR_0) | `docs/r4/blender/keyaki_r4.blend`, `docs/r4/blender/keyaki_showcase_r4.blend` (Baku staged), `public/assets/models/tree_keyaki/*.glb` | Two hero shade trees (LOD0), mid trees (LOD1), background belts (LOD2) |
| **tree_sakura** (Somei Yoshino type) | Blender 5.3.1, same script `--species sakura` | Low-branched spreading umbrella crown from 5 limbs; **26,345 3D leaves** with drooping shoots. LODs **333k / 86k / 15.6k tris**. Height 4.47 m. | `sakura_bark` (Poly Haven CC0); `leaf_sakura.png` | `docs/r4/blender/sakura_r4.blend`, `public/assets/models/tree_sakura/*.glb` | Yards, right strip, background belts; young saplings |
| **tree_sugi** (Japanese cedar) | Blender 5.3.1, same script `--species sugi` | Straight tapering 16.8 m trunk; whorled drooping branches with sub-branches; **112,846 real 3D awl needles** (2 tris each) at LOD0. LODs **128k / 35k / 18k tris**. | `japanese_cedar_bark` (Poly Haven CC0); `leaf_sugi.png` | `docs/r4/blender/sugi_r4.blend`, `public/assets/models/tree_sugi/*.glb` | Background belts (LOD2); tall vertical accent |
| **tree_akamatsu** (Japanese red pine) | Blender 5.3.1, same script `--species akamatsu` | Leaning S-curved trunk with 4 scaffold limbs + secondaries; flattened **needle pads** (54,000 needles, 2 tris each) at tips and mid-branch. LODs **55k / 17k / 12k tris**. Height 6.65 m. | `pine_bark` (Poly Haven CC0); `leaf_pine.png` | `docs/r4/blender/akamatsu_r4.blend`, `public/assets/models/tree_akamatsu/*.glb` | Gap garden pair, House C yard, right strip, backdrop/saplings |
| **stone_lantern** (toro) | Sculta 0.6.0 Sculta-Pipe CSG, `tools/r4/sculta/stone_lantern.sc` | 1,776 tris, watertight (Sculta lint clean), 1.96 m hexagonal lantern: bevelled base/plinth, tapered shaft, collar, fire box with cut-out windows, hex roof, lotus, finial + noise-deformed moss foot. | Flat project materials `lantern_stone` /`lantern_moss` (no UVs; scanned PBR was not applicable without unwrapping) | `tools/r4/sculta/stone_lantern.sc`, `stone_lantern.glb`, `stone_lantern_preview.png` (Sculta render), `public/assets/models/stone_lantern/` | House C and House A gardens as focal props |

All four tree GLBs and the lantern were registered into the existing Model Library manifest with bounds/LOD metadata (`tools/r4/optimize_custom_models.mjs`, `tools/r4/register_sculta.mjs`), so they load through the same lazy Model Library, variants, instancing and disposal path as the rest of the scene.

## 2. Newly downloaded assets (Poly Haven, all CC0-1.0)

**Textures** (fetched + published by `tools/r4/fetch_r4_assets.mjs`, 2k/1k diff + nor_gl + arm; `meta.json` alongside each set):

| Id | Source | Use / decision |
|---|---|---|
| `brown_mud_leaves_01` | https://polyhaven.com/a/brown_mud_leaves_01 | Soil layer of yard splat (adopted, warm-tinted) |
| `gravel_ground_01` | https://polyhaven.com/a/gravel_ground_01 | Pale gravel path / eave apron layer (adopted) |
| `forest_leaves_04` | https://polyhaven.com/a/forest_leaves_04 | Leaf litter layer under trees/bamboo (adopted) |
| `grass_path_3` | https://polyhaven.com/a/grass_path_3 | Dry / worn grass layer (adopted) |
| `roof_tiles_14` | https://polyhaven.com/a/roof_tiles_14 | Main roof tile material replacing grey_roof_tiles (adopted) |
| `japanese_cedar_bark` | https://polyhaven.com/a/japanese_cedar_bark | Embedded in tree_sugi GLB |
| `pine_bark` | https://polyhaven.com/a/pine_bark | Embedded in tree_akamatsu GLB |
| `leaf_scattered_gravel` | https://polyhaven.com/a/leaf_scattered_gravel | Inspected, rejected from path layer (too dark/mulch-like); kept in library |
| `roof_tiles` | https://polyhaven.com/a/roof_tiles | Inspected, rejected (beige clay colour); kept in library |
| `japanese_camphor_bark` | https://polyhaven.com/a/japanese_camphor_bark | Kept in library for future camphor tree; not used in final scene |
| `concrete_moss` | https://polyhaven.com/a/concrete_moss | Kept in library; not yet applied |

**Models** (fetched + optimised to Meshopt/WebP multi-LOD GLB by `tools/r4/fetch_r4_assets.mjs`):

| Slot | Source | LOD tris | Notes |
|---|---|---|---|
| `rock_09` | https://polyhaven.com/a/rock_09 | 12.4k / 5.5k | Repurposed as flat stepping-stone slabs (scaled ~4x, embedded) |
| `rock_07` | https://polyhaven.com/a/rock_07 | 14.8k / 6.5k | Repurposed as chunky stepping stones + loose garden stones |
| `rock_moss_set_01` | https://polyhaven.com/a/rock_moss_set_01 | 36k / 9k | Mossy rock clusters in shady garden corners |
| `weed_plant_02` | https://polyhaven.com/a/weed_plant_02 | 11.1k / 4.2k | Gutter/wall-foot/pot weeds; brightened via material variant |
| `planter_pot_clay` | https://polyhaven.com/a/planter_pot_clay | 3.1k | Clay pots with planted weed rosettes |
| `shrub_02` | https://polyhaven.com/a/shrub_02 | 27k / 12k | Registered for future use; not placed this pass |
| `moss_01` | https://polyhaven.com/a/moss_01 | 204 | Rejected (only 204 tris of 3 cm cards); not placed |

**Generated textures**: `tools/r4/build_leaf_textures.mjs` writes leaf veining albedo maps into `tools/r4/assets/leaf_*.png`; `tools/r4/build_yard_splat.mjs` writes the 1024² RGBA yard splat map `public/assets/yard_ground_splat.png` (plus debug preview `docs/r4/yard_splat_preview.png`). No AI-generated images are used anywhere; leaf maps and splat are deterministic procedural images made for this project.

**Reference photographs** (not shipped in the app): see `docs/r4/02-reference-board.md` and `docs/r4/references/sources.json` (CC BY / CC BY-SA, attributed).

## 3. Toolchain verification & actual operations performed

| Tool | Verified | Actual operations performed | Evidence |
|---|---|---|---|
| **Blender 5.3.1** | `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe` (background mode, Python API) | Wrote and ran `tools/r4/blender/build_japanese_trees.py`: procedural 3D skeleton + mesh generation (tapered UV-mapped bark tubes with buttress flare/roots, curved 3D leaf meshes with vertex colours, 3D conifer needle blades), material node authoring with scanned bark + generated leaf textures, packed textures, saved four `.blend` project files, exported 12 GLBs (4 species × 3 LODs). Also ran `render_tree_preview.py` for early iteration renders. | `docs/r4/blender/*_r4.blend`, `tools/r4/assets/models/*_lod*.glb`, `tools/r4/assets/models/*_stats.json` |
| **Baku 0.7.5** (`ba` CLI, in-process Blender daemon) | `ba --session r4probe` + `ba --session r4keyaki session.open ...`; script probe returned scene object count | Opened `keyaki_r4.blend` in session `r4keyaki` (2 tree meshes, 2 materials, 470k polys); ran Psychoscript `tools/r4/baku_keyaki_stage.js`: inspected objects/materials, constructed a presentation stage (ground plane + material, sun light, area fill light, camera), set Cycles/AgX render settings, saved `keyaki_showcase_r4.blend`, and rendered a 3-view workbench contact sheet (Hero / Canopy from below / Trunk & roots) through `ba.render.contact_sheet`. | `docs/r4/blender/keyaki_showcase_r4.blend`, `docs/r4/studies/keyaki_baku_sheet.png`; tool probe output preserved in report; Baku sessions shut down at end (see §4) |
| **Angelo** (`Angelo.exe`, Blender 5.3.1 background build) | `angelo --background --python-expr` returned `ANGELO_PROBE 5.3.1 3` | Rendered the final independent **Cycles** studies (AgX, denoise, 28 samples, 800²) used to judge each rebuilt asset under physically based light: keyaki hero/close-up/under-canopy, sakura, sugi, akamatsu, and the Sculta lantern. | `docs/r4/studies/angelo_keyaki_hero.png`, `angelo_keyaki_close.png`, `angelo_keyaki_under.png`, `angelo_sakura_hero.png`, `angelo_sugi_hero.png`, `angelo_akamatsu_hero.png`, `angelo_lantern_hero.png` |
| **Sculta 0.6.0** (`sculta.exe`) | `sculta doctor --json` → ok; `sculta eval` / `inspect` / `render` used | Built the `stone_lantern` via Sculta-Pipe CSG (`tools/r4/sculta/stone_lantern.sc`): bevels, cuts for fire-box windows, revolves, union, noise deform on the moss ring; lint clean/watertight (1,322 + moss body faces; 1,776 tris final GLB). Rendered iso preview and inspected; exported GLB; registered into Model Library. | `tools/r4/sculta/stone_lantern.sc`, `stone_lantern.glb`, `stone_lantern_preview.png`, `public/assets/models/stone_lantern/` |

**Documented limitations of tool use**

- Baku was used for scene staging, inspection and workbench contact-sheet validation of the keyaki project file, not as the primary generator for all four tree meshes (the deterministic Python generator in Blender was faster and reproducible for 300k+ tri organic meshes). Angelo is a Blender 5.3.1 build and was used as the Cycles render engine; no unique Angelo-only modelling feature is claimed. Sculta is a CSG/CAD-style modeller and is not suitable for organic foliage, so it was used only for the hard-surface stone lantern and not forced on trees.
- Sculta GLB has no UV channel; the lantern uses flat project stone/moss colours. Applying scanned granite PBR to it would need an unwrap pass in Blender (listed under remaining limitations).

## 4. Session / cleanup notes

- Baku sessions `r4probe` and `r4keyaki` were shut down after use (`ba --session ... session.shutdown`).
- Scratch probe files under `tools/r4/` that are not part of the reproducible pipeline were removed; the pipeline scripts kept are `fetch_r4_assets.mjs`, `build_leaf_textures.mjs`, `build_yard_splat.mjs`, `optimize_custom_models.mjs`, `register_sculta.mjs`, `build_asset_audit.mjs`, `build_japanese_trees.py`, `render_tree_preview.py`, `baku_keyaki_stage.js`, `stone_lantern.sc`, `capture.mjs`, `lighting_compare.mjs`, `compare_shells...` (see `tools/r4/`).
