# TSHDWORLD — R4 Hyperrealism Reconstruction & Asset Quality Overhaul

_Branch: `r4-hyperrealism` (created from R3 `main` @ `2b4e35d`). Scope: Scene 01 — The Village Entrance only. Bicycle, interaction, audio and memory sequence verified intact._

## Final delivery index

| # | Deliverable | Where |
|---|---|---|
| 1 | Complete asset-quality audit | [`01-asset-quality-audit.md`](01-asset-quality-audit.md) + machine-readable [`asset_audit.json`](asset_audit.json) — all 30 model slots & 36 texture sets with inspect/decision notes |
| 2 | Before-and-after visual comparisons | `before/` (R3 baseline, 66 PNGs) • `after/` (R4, same 66 cameras) • `compare/` (20 labeled side-by-side sheets) • `after_r4/` (36 extra R4 viewpoints) |
| 3 | Actual new / rebuilt 3D assets | `public/assets/models/tree_keyaki`, `tree_sakura`, `tree_sugi`, `tree_akamatsu`, `stone_lantern` (+ `rock_07`, `rock_09`, `rock_moss_set_01`, `weed_plant_02`, `planter_pot_clay` adopted) |
| 4 | Blender project files | `docs/r4/blender/keyaki_r4.blend`, `sakura_r4.blend`, `sugi_r4.blend`, `akamatsu_r4.blend`, plus Baku-staged `keyaki_showcase_r4.blend` |
| 5 | Sources & licenses of new assets | [`04-assets-and-tools.md`](04-assets-and-tools.md) + per-asset `meta.json` + `docs/licenses/ATTRIBUTION.md` |
| 6 | Evidence of Blender / Baku / Angelo / Sculta use | [`04-assets-and-tools.md`](04-assets-and-tools.md) §3; `studies/angelo_*.png`, `studies/keyaki_baku_sheet.png`, `tools/r4/sculta/stone_lantern_preview.png`, build scripts & stats JSON |
| 7 | Lighting comparisons & chosen result | [`05-lighting.md`](05-lighting.md) + `lighting_final/` (3 candidates + present × 5 cameras) |
| 8 | Final Three.js application screenshots | `after/`, `after_r4/`, memory sequence in `after/41..44_*.png`, headed walk `docs/refinement/walk_*.png` |
| 9 | Performance measurements | [`06-performance-tests.md`](06-performance-tests.md) §1, `performance_r4.json` |
| 10 | Automated & interactive regression | `06-performance-tests.md` §2–3, `qa_r4.json`, `library_check_r4.json`, `headed_walk_r4.json` |
| 11 | Remaining limitations | `06-performance-tests.md` §5 (full list, not minimised) |
| 12 | Final commit hash & repository | See final section below (branch `r4-hyperrealism`, https://github.com/calyxtoxxx/tshdworld) |

## What actually changed (summary)

### 1. Asset audit & replacement decisions
- Audited every model/texture in the live scene + isolated renders. Rejected/removed from placements: `tree_island_01`, `tree_island_02`, `tree_jacaranda`, `tree_small_02`, `tree_pine_sapling` (non-Japanese species, flat card foliage, scaled-up proportions); rejected `moss_01` (204-tri card); rejected `leaf_scattered_gravel` and `roof_tiles` after in-scene tests; fixed `weed_plant_02` albedo darkness; repurposed `rock_07`/`rock_09` as natural stepping stones.
- Retained assets that passed inspection: Poly Haven fir (backdrop), bamboo, rice, ferns/grasses/shrubs, potted plants, concrete/plaster/block/wood scans.
- Full reasoning and per-asset notes: `01-asset-quality-audit.md`.

### 2. Real 3D asset production (Blender / Baku / Angelo / Sculta)
- **Blender 5.3.1** procedural geometry pipeline (`tools/r4/blender/build_japanese_trees.py`) built four regionally distinct Japanese trees as real meshes, not cards:
  - **Keyaki / Japanese zelkova** — vase crown, 6 ascending scaffold limbs, buttress roots, 37,606 curved 3D leaves at LOD0 (471k tris), scanned zelkova bark; LODs 471k/120k/21k; two hero trees + belts.
  - **Sakura** — spreading umbrella crown, 26,345 3D leaves, 333k/86k/15.6k tris; yards and background.
  - **Sugi / Japanese cedar** — 16.8 m straight trunk, whorled drooping branches, 112,846 real 3D awl needles at LOD0 (128k/35k/18k); background belt.
  - **Akamatsu / Japanese red pine** — leaning S-curved trunk, 4 scaffolds, flattened needle pads (54,000 needles, 55k/17k/12k tris); gap garden, House C yard, right strip.
  - Each species has its own trunk structure, branch architecture, crown silhouette, leaf/needle geometry and scanned bark; leaves carry per-leaf vertex-colour variation and use the existing wind/backlight shader with no alpha cards. Multi-LOD GLBs are registered in the Model Library and instanced.
- **Baku 0.7.5** opened `keyaki_r4.blend`, inspected the meshes/materials, built a presentation stage (ground, sun, area fill, camera), saved `keyaki_showcase_r4.blend` and rendered a 3-view workbench contact sheet (`studies/keyaki_baku_sheet.png`) confirming geometry from hero, under-canopy and trunk/root angles.
- **Angelo (Blender 5.3.1)** rendered the independent **Cycles** studies for keyaki (hero, leaf close-up, under-canopy), sakura, sugi, akamatsu and the lantern under AgX physical lighting (`studies/angelo_*.png`).
- **Sculta 0.6.0** built the 1.96 m hexagonal **stone lantern (tōrō)** with Sculta-Pipe CSG (bevels, fire-box window cuts, revolves, moss foot; lint clean/watertight; 1,776 tris), rendered preview and GLB, now placed in House C and House A gardens. Sculta was not forced onto organic foliage.

### 3. Vegetation & understory
- Hero/near/mid Island/Jacaranda/sapling trees replaced by the R4 species above; leaf-copy duplication removed for the new trees.
- Added scanned Poly Haven mossy rock clusters, clay pots with planted rosettes, loose natural stones, and brightness-corrected weed rosettes clustered at gutter edges, wall feet, paths and pots.
- Far background fillers replaced with denser LOD2 keyaki/sakura/sugi/akamatsu (larger LOD2 diamond leaves for silhouette mass); R3 card belts remain furthest back (limitation).

### 4. Ground & terrain reconstruction
- Retired the 163 flat alpha-masked ground decal blobs in `src/world/grounds.js`.
- New `src/world/yard.js`: 8,601-vertex displaced ground mesh over the house-side corridor (lat -27.5…-3.25 m, z -57.5…41.5 m) with 2–6 cm micro-relief, matching the base meadow at its boundary, shaded by a custom multi-layer PBR splat material: scanned grass / brown earth / pale sandy gravel / leaf litter / dry grass, each with its own albedo, normal, roughness and AO, blended through a precomputed 1024² RGBA splat map (`public/assets/yard_ground_splat.png`, built by `tools/r4/build_yard_splat.mjs`) plus world-space noise warping so edges are ragged and organic, not ellipses. 13 texture units, under WebGL's 16 limit.
- House C yard now has a graffiti-free physical story: gravel drip-line/apron at the plinth, ragged soil band, entry/kitchen-garden/pine paths, dark soil kitchen plot, leaf litter under trees/bamboo, dry sunny patches, displaced relief, natural stepping stones, scanned rocks, pots, weeds, mossy rocks and a stone lantern.
- Stepping stones rebuilt from scanned `rock_09` flat slabs and `rock_07` chunky stones (per-stone yaw/tilt/scale/embedding) replacing uniform 10-gon discs.
- New ground textures downloaded and inspected: adopted `gravel_ground_01`, `brown_mud_leaves_01`, `forest_leaves_04`, `grass_path_3`; rejected `leaf_scattered_gravel` (too dark) after first-pass in-scene test.

### 5. Lighting redesign
- Three candidate setups captured and compared (soft late-morning / lightly clouded / diffused afternoon haze) in `docs/r4/lighting_final/`; selected **soft late-morning with raised cloud cover, shadow radius 5.0, sun 2.45, hemi 1.14, env 1.18, exposure 1.01**.
- Sky shader redesigned: softer multi-scale sun disc/glow, warm horizon scattering, wispier silver-lined clouds, stronger haze band; PMREM environment generated from the same sky.
- Shadows softened via per-preset PCF radius (5.0) instead of hard radius-1 cut-outs; post grade now receives per-preset heat/vignette/grain/bloom; memory golden-hour preset re-balanced.
- Detailed write-up: `05-lighting.md`.

### 6. Architecture & surfaces
- Main/skirt/filler roofs switched from regular blue-grey tiles to new `roof_tiles_14` (irregular dark kawara-like scan, 1.5 m) with stronger normal relief and macro moss/streak variation.
- Kept macro anti-repetition shader on plaster, block, concrete, wood and asphalt; added soil/gravel drip lines, ground relief, weeds, loose stones and pots at foundations for better ground contact.
- Not rebuilt: window glazing depth, full per-tile roof geometry, wall micro-imperfections (listed as limitations).

### 7. Reference matching
- `02-reference-board.md` collects licensed photographic references (5 local images + web references) and a category-by-category "what R3 got wrong → R4 change" table; changes above were driven from it.

## Performance & regression snapshot

- 1600×900 wide: **8.03 ms** GPU median (vsync 60 fps, p95 9.42 ms, implied 124.5 fps); 1080p 8.81 ms; 2400×1350 9.99 ms. Wide view 1,030 calls / 8.92 M tris / 303 textures / 581 geometries / 95 programs; boot 26/36 sets, 41 model files loaded.
- `qa.mjs`: pointer lock true, audio 48 kHz, walk/strafe/mouse-look, prompt→E→memory→skip→pose preserved, issues [].
- `library_check.mjs`: lazy load/dispose, sharing, variants, instancing, disposal all pass, issues [].
- `closeups.mjs all`: 66 captures, issues 0; `capture.mjs` 36 captures, issues 0; `lighting_compare.mjs` 20 captures, issues 0; `compare_sheets.mjs` 20 sheets.
- `headed_walk.mjs`: 11 screenshots, prompt true, memory/skip/return, 0 console errors; GPU medians 9.14 / 7.73 / 8.32 ms while moving.

## Honest bottom line

R4 replaces the scene's weakest assets (generic card trees, painted ground blobs, hexagonal stepping stones, clean regular roof tiles, hard sun) with real Blender-built 3D vegetation, a displaced multi-layer PBR ground system, scanned natural stones/roofs, Sculta-built lantern, additive scanned props and a softer, PBR-coherent summer daylight rig. It is a clear, visible step beyond R3 across the required comparisons. It is **not** a photoreal photograph: crown regularity, conifer needle density, far card belts, architecture geometry detail and the right-side/far meadow remain below the hyperrealism target, and those limits are listed plainly in `06-performance-tests.md` §5.

## Repository & commit

- Repository: https://github.com/calyxtoxxx/tshdworld
- Working branch: `r4-hyperrealism` (R3 preserved on `main` at `2b4e35d`)
- R4 commit: see `git log -1 --format=%H` on `r4-hyperrealism` (recorded in the final chat message).
