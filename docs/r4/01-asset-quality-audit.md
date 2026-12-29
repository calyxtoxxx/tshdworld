# R4 — Asset Quality Audit (Scene 01)

_Register generated from the live manifests and R4 inspection decisions: `docs/r4/asset_audit.json`. Date: 2026-12-29._

## Method

1. **Inventory** every model slot (30) and texture set (36) from `public/assets/models/manifest.json` and `public/assets/textures/manifest.json`.
2. **Inspect the actual scene from R3** at 0.3–1 m (close-up), 1–3 m (interaction), 5–15 m (environment) and landscape distance using the R3 close-up set now preserved in `docs/r4/before/` (captured fresh from commit `2b4e35d` before any R4 change).
3. **Inspect originals, not thumbnails**: triangle counts, LOD ratios, bounds/real-world scale, texture maps/resolution and material setup from the manifests and GLB JSON; isolated Cycles studies rendered through Angelo (`docs/r4/studies/angelo_*.png`); Baku workbench contact sheet of the rebuilt keyaki (`docs/r4/studies/keyaki_baku_sheet.png`); Sculta inspection/render of the stone lantern (`tools/r4/sculta/stone_lantern_preview.png`).
4. **Re-test each candidate inside the village** after integration (screenshots in `docs/r4/after/`, `docs/r4/after_r4/`). Reject or modify anything that looks artificial at normal player distance.

## Headline findings

- **The weak link was not polygon count.** R3 already had 5.9 M rendered triangles, but its hero trees (Poly Haven *Island Tree 01/02*, *Jacaranda*) were non-Japanese species built from flat leaf cards, scaled 1.7–2.75×, with visible cut-out silhouettes in close-up. They failed both the species check and the close-up check and were removed from all placements.
- **Ground dressing was the second failure.** The 163 alpha-masked ground “patches” were flat ellipses with painted edges; the yard remained a lawn with objects on top. These are retired. R4 maps all ground transitions inside a displaced multi-layer PBR splat material (`src/world/yard.js`).
- **Several downloaded assets were visually unsuitable despite being licensed and high-poly:** `moss_01` (204 tris of 3 cm cards), `gravel_road` (red-packed-earth, made paths look terracotta), `leaf_scattered_gravel` (dark mulch on paths), `roof_tiles` (wrong clay colour), `weed_plant_02` (albedo so dark it rendered nearly black — fixed with a linear colour multiplier).
- **Downloads are not automatically good:** `rock_07`/`rock_09` are tiny scan props (7–17 cm); they were repurposed deliberately (scaled/flattened/embedded) as natural stepping stones and loose garden stones, and read correctly at 1–3 m.
- **A Blender/Baku/Sculta production pipeline filled the gaps that asset libraries could not:** four regional tree species with real 3D leaf/needle geometry and a Sculta-built stone lantern.

## Models — complete register (30 slots)

| Slot | Name | License | LOD tris (0 / 1 / 2) | Decision | Audit notes |
|---|---|---|---|---|---|
| `tree_jacaranda` | Jacaranda Tree | CC0-1.0 | 219k / 79k / 37k | REPLACED (removed from placements; kept in library) | Poly Haven CC0 scan. 3.86M source tris reduced to 219k/79k/37k LODs, 1k/2k textures. Non-Japanese species with flat bipinnate leaf cards and angular silhouettes; read as generic cut-out foliage in R3 close-ups (docs/refinement/before/30_canopy_leaves.png). Scale 19.5 m; species/environment mismatch. Replaced by Blender-built tree_keyaki / tree_sakura / tree_akamatsu with true 3D leaves. |
| `tree_island_01` | Island Tree 01 | CC0-1.0 | 215k / 69k / 18k | REPLACED (removed from placements; kept in library) | Poly Haven CC0 scan, 1.60M source tris -> 215k/69k/18k, 1k textures. Generic tropical "island" broadleaf, 5.0 m tall previously scaled 2.0-2.75x, making leaves visibly large/flat and trunks chunky; failed close-up and regional-species checks. Replaced by R4 Blender trees. |
| `tree_island_02` | Island Tree 02 | CC0-1.0 | 158k / 49k / 12k | REPLACED (removed from placements; kept in library) | Poly Haven CC0 scan, 1.07M source tris -> 158k/49k/12k, 1k textures. Same issues as island_01 (3.4 m shrubby tree scaled up 1.6-1.9x, flat cut-out leaf clusters). Replaced by R4 Blender trees. |
| `tree_small_02` | Tree Small 02 | CC0-1.0 | 179k / 55k / 14k | REPLACED in placements (kept in library) | Poly Haven CC0 scan, 2.06M source tris -> 179k/55k/14k, 1k. Leaf cards readable as flat cutouts at <3 m; generic sapling habit. Replaced by LOD2 sakura/akamatsu saplings in yards. |
| `grass_clump_set` | Grass Medium 02 | CC0-1.0 | 7.8k / 7.8k / 3.0k | RETAINED | Poly Haven CC0 Grass Medium 02, 7.8k/3k tris, 1k. Real blades, fine at 1-3 m; used in clusters, not as lawn filler. |
| `fern_set` | Fern 02 | CC0-1.0 | 6.2k | RETAINED | Poly Haven CC0 Fern 02, 6.2k tris, 1k. Arching fronds with real silhouette; passes close-up. |
| `potted_plant_01` | Potted Plant 01 | CC0-1.0 | 61k / 15k | RETAINED | Poly Haven CC0, 61k/15k tris. Terracotta pot with real foliage; passes close-up. |
| `potted_plant_02` | Potted Plant 02 | CC0-1.0 | 45k / 10k | RETAINED | Poly Haven CC0, 45k/10k. Small potted plant; passes at 1-3 m. |
| `shrub_03` | Shrub 03 | CC0-1.0 | 8.3k | RETAINED | Poly Haven CC0, 8.3k tris. Small leafy stems; good understory filler. |
| `shrub_04` | Shrub 04 | CC0-1.0 | 25k | RETAINED | Poly Haven CC0, 25k tris. Low dense shrub cushion; good garden bed mass. |
| `nettle_plant` | Nettle Plant | CC0-1.0 | 20k | RETAINED | Poly Haven CC0, 20k tris. Weed accent around bamboo/field edges; appropriate. |
| `grass_bermuda` | Grass Bermuda 01 | CC0-1.0 | 0.9k / 0.9k | RETAINED | Poly Haven CC0, 941 tris. Low single tuft; used for crack weeds and cluster filler. |
| `rice_growing` | rice_growing | CC-BY-4.0 | 128k / 19k / 3.9k | RETAINED | Asia 3D Assets CC-BY-4.0, 128k/19k/3.9k tris. Close-up rice blades are real geometry; appropriate for paddy rows. |
| `rice_plants` | rice_plants | CC-BY-4.0 | 199k / 50k | RETAINED | Asia 3D Assets CC-BY-4.0, 199k/50k. Higher-detail paddy accents; good density and colour. |
| `bamboo_clump` | bamboo_clump | CC-BY-4.0 | 56k / 38k | RETAINED | Asia 3D Assets CC-BY-4.0, 55k/38k tris. 8.4 m clump, real leaf geometry with alpha mask, good close-up silhouette. Species appropriate. |
| `plastic_stool` | plastic_stool | CC-BY-4.0 | 19k | RETAINED | Asia 3D Assets CC-BY-4.0, 18.6k. Shop forecourt prop, unchanged. |
| `tree_fir_01` | Fir Tree 01 | CC0-1.0 | 249k / 84k / 22k | RETAINED (selective backdrop use) | Poly Haven CC0 "Fir Tree 01" (3 bundled conifers), 248k/84k/22k tris, 2k textures, 18.9 m. Dense needle twig geometry and convincing bark; reads as a tall conifer close to sugi. Not native Japanese cedar in botany, but passes silhouette/material checks at >15 m; kept for tall background spires alongside the R4 sugi. LOD2 rejected for near use (sticks) - only LOD1 near, LOD2 far. |
| `tree_pine_sapling` | Pine Sapling Small | CC0-1.0 | 130k / 42k / 11k | REPLACED in placements (kept in library) | Poly Haven CC0 1.0-1.3 m sapling, 130k/42k/11k. Scaled 3.9-4.2x in R3 to fake a pine, producing distorted proportions and skinny limbs. Replaced by R4 Blender-built akamatsu with needle pads. |
| `moss_01` | Moss 01 | CC0-1.0 | 0.2k / 0.2k | REJECTED (not used) | Poly Haven CC0. Downloaded for moss patches but the GLB contains only 204 tris of tiny 3 cm cards; unsuitable as a ground cover at yard scale. Not placed. |
| `rock_moss_set_01` | Rock Moss Set 01 | CC0-1.0 | 36k / 9.0k | ADOPTED (LOD1) | Poly Haven CC0, 63k source -> 36k/9k tris, 1k. A 2.6 m cluster of mossy boulders; placed partly sunk in shady garden corners. Texture/material quality good; 9k LOD1 holds up at 2-5 m. |
| `rock_07` | Rock 07 | CC0-1.0 | 15k / 6.5k | ADOPTED (repurposed, LOD1) | Poly Haven CC0 single rock, 14.8k/6.5k tris, 1k. 17x32x14 cm natural stone; squashed/embedded and scaled 2-4x as chunky stepping stones and loose garden stones. Passes close-up; replaces R3 procedural 10-gon discs. |
| `rock_09` | Rock 09 | CC0-1.0 | 12k / 5.5k | ADOPTED (repurposed, LOD1) | Poly Haven CC0 flat stone, 12.4k/5.5k tris, 1k. 7x14x3 cm; stretched and scaled ~4.4x as flat flagstones in stepping-stone paths. Natural irregular outline and scanned surface; passes at 1-3 m. |
| `weed_plant_02` | Weed Plant 02 | CC0-1.0 | 11k / 4.2k | ADOPTED with material correction (LOD1) | Poly Haven CC0 rosette, 11k/4.2k tris, 1k. Inspection found base albedo is very dark (mean sRGB ~39/42/18) and rendered near-black at first; fixed with a bright linear colour multiplier (5.6,6.4,3.4) in a shared material variant. Now reads green at gutter edges, pots and bed edges. |
| `planter_pot_clay` | Planter Pot Clay | CC0-1.0 | 3.1k | ADOPTED | Poly Haven CC0, 3.1k tris, 1k. 26 cm clay pot; paired with a weed rosette as planted pots by House C and House B. Passes close-up. |
| `shrub_02` | Shrub 02 | CC0-1.0 | 27k / 12k | ADDED to library, NOT PLACED | Poly Haven CC0, 52k/12k tris, 1k. 2.3 m shrub; inspected and registered for later use, not placed this pass (existing fern/shrub clusters retained). |
| `tree_keyaki` | Japanese Zelkova (Keyaki) — Blender-built R4 | CC0-1.0 | 471k / 120k / 21k | NEW - BUILT IN BLENDER | Project-generated in Blender 5.3 (tools/r4/blender/build_japanese_trees.py): vase-shaped multi-lead crown, 5 buttress roots, 37.6k curved 3D leaves (12 tris each, real vertex-colour variation), scanned Poly Haven japanese_zelkova_bark (1k). LODs 471k/120k/20.9k tris. 8.0 m tall. Rendered in Cycles via Angelo and inspected in Baku; placed as the two hero shade trees + mid/background belts. |
| `tree_sakura` | Sakura (Somei Yoshino) — Blender-built R4 | CC0-1.0 | 333k / 86k / 16k | NEW - BUILT IN BLENDER | Project-generated Blender 5.3. Spreading low-branched umbrella habit, 26.3k curved 3D leaves, sakura_bark scan (1k). LODs 333k/86k/15.6k tris. 4.5 m tall; placed in yards and background belt. |
| `tree_sugi` | Japanese Cedar (Sugi) — Blender-built R4 | CC0-1.0 | 128k / 35k / 18k | NEW - BUILT IN BLENDER | Project-generated Blender 5.3. Straight tapering trunk, whorled drooping branches, 112.8k real 3D awl needles, japanese_cedar_bark scan. LODs 128k/35k/18k tris. 16.8 m; placed in the background belt. Note: needle mats remain airier than a mature forest sugi; Poly Haven fir spires retained where denser silhouettes are needed. |
| `tree_akamatsu` | Japanese Red Pine (Akamatsu) — Blender-built R4 | CC0-1.0 | 55k / 17k / 12k | NEW - BUILT IN BLENDER | Project-generated Blender 5.3. Leaning S-curved trunk, 4 scaffold limbs with layered needle pads, 54k paired needle blades, pine_bark scan. LODs 55k/17k/12k tris. 6.6 m; placed in the gap garden, House C yard and right strip. |
| `stone_lantern` | Japanese stone lantern (toro) — Sculta-built R4 | CC0-1.0 | 1.8k | NEW - BUILT IN SCULTA-PIPE | Sculta 0.6.0 CSG build (tools/r4/sculta/stone_lantern.sc): 1.78k tris, watertight, 1.96 m hexagonal toro with cut-out fire box, curved roof, finial and mossy foot. Placed in House C and House A gardens; Cycles study rendered via Angelo. |

## Texture sets — complete register (36 sets)

| Id | Name | Resolution / scan size | License | Decision | Audit notes |
|---|---|---|---|---|---|
| `asphalt_02` | Asphalt 02 | 2k / 3.0 m | CC0-1.0 | RETAINED (primary road surface) | Poly Haven CC0 2k, 3 m scan. Fine aggregate detail passes close-up; macro shader prevents tiling. |
| `asphalt_06` | Asphalt 06 | 1k / 3.0 m | CC0-1.0 | RETAINED (patch decal) | Poly Haven CC0 1k, 3 m. Used for darker repair patches. |
| `worn_asphalt` | Worn Asphalt | 1k / 2.0 m | CC0-1.0 | RETAINED in library | Poly Haven CC0 1k. Not central after road rebuild. |
| `brushed_concrete` | Brushed Concrete  | 2k / 2.5 m | CC0-1.0 | RETAINED | Poly Haven CC0 2k, 2.5 m. Gutters/channel/stepping plinths; pores and stains read well. |
| `concrete_floor_worn_001` | Concrete Floor Worn 001 | 1k / 3.0 m | CC0-1.0 | RETAINED | Poly Haven CC0 1k. Supporting concrete surfaces. |
| `concrete_block_wall_03` | Concrete Block Wall 03 | 2k / 1.8 m | CC0-1.0 | RETAINED | Poly Haven CC0 2k, 1.81 m. Retiled to 390x190 mm CB; block texture passes at 1-3 m, macro shader breaks repetition. |
| `white_plaster_rough_01` | White Plaster Rough 01 | 2k / 1.0 m | CC0-1.0 | RETAINED | Poly Haven CC0 2k, 1 m. Rough plaster base; macro streaks/moss added. |
| `worn_plaster_wall` | Worn Plaster Wall | 2k / 1.8 m | CC0-1.0 | RETAINED | Poly Haven CC0 2k, 1.8 m. Weathered filler-house plaster. |
| `grey_roof_tiles` | Grey Roof Tiles | 2k / 3.0 m | CC0-1.0 | RETAINED in library (no longer primary roofTile) | Poly Haven CC0 2k, 3 m. Tile pattern too regular/clean for the main roofs; replaced on main roofs by roof_tiles_14. |
| `grey_roof_tiles_02` | Grey Roof Tiles 02 | 1k / 1.5 m | CC0-1.0 | RETAINED (secondary roofs + ridge/caps) | Poly Haven CC0 1k, 1.5 m. Still used for roofTile2 (skirt roofs) and roof caps. |
| `weathered_plank_siding` | Weathered Plank Siding | 2k / 1.6 m | CC0-1.0 | RETAINED | Poly Haven CC0 2k. Aged timber walls; good grain. |
| `dark_wooden_planks` | Dark Wooden Planks | 2k / 2.0 m | CC0-1.0 | RETAINED | Poly Haven CC0 2k, 2 m. Fences, trim, floorboards. |
| `japanese_cedar_planks` | Japanese Cedar Planks | 1k / 1.1 m | CC0-1.0 | RETAINED | Poly Haven CC0 1k. Veranda/engawa timber. |
| `japanese_wooden_wall` | Japanese Wooden Wall | 1k / 1.8 m | CC0-1.0 | RETAINED | Poly Haven CC0 1k. Shed/filler cladding. |
| `japanese_zelkova_bark` | Japanese Zelkova Bark | 1k / 1.8 m | CC0-1.0 | RETAINED + ADOPTED into tree_keyaki | Poly Haven CC0 1k, 1.8 m. Used for the R4 Blender keyaki GLB. |
| `sakura_bark` | Sakura Bark | 1k / 1.6 m | CC0-1.0 | RETAINED + ADOPTED into tree_sakura | Poly Haven CC0 1k, 1.6 m. Used for R4 Blender sakura GLB. |
| `farm_soil` | Farm Soil | 2k / 2.0 m | CC0-1.0 | RETAINED in library (yard soil layer now uses brown_mud_leaves_01) | Poly Haven CC0 2k. Dark farm soil; replaced for splat layer because it lacks fine organic litter. |
| `grass_ground` | Grass Ground | 2k / 2.5 m | CC0-1.0 | RETAINED (base grass layer) | Poly Haven CC0 2k, 2.51 m. Base layer of the R4 yard splat and meadow. |
| `sparse_grass` | Sparse Grass | 1k / 2.0 m | CC0-1.0 | RETAINED in library | Poly Haven CC0 1k. Dry lawn accents. |
| `leafy_grass` | Leafy Grass | 1k / 2.0 m | CC0-1.0 | RETAINED in library | Poly Haven CC0 1k. |
| `gravel_road` | Gravel Road | 1k / 2.0 m | CC0-1.0 | REPLACED in yard path layer | Poly Haven CC0 1k. Red-brown packed earth (not clean gravel); first splat attempt read as a terracotta path, so replaced by gravel_ground_01. |
| `worn_corrugated_iron` | Worn Corrugated Iron | 2k / 1.8 m | CC0-1.0 | RETAINED | Poly Haven CC0 2k. Shed roofs/walls; reads well. |
| `rusty_painted_metal` | Rusty Painted Metal | 1k / 2.2 m | CC0-1.0 | RETAINED | Poly Haven CC0 1k. |
| `painted_metal_shutter` | Painted Metal Shutter | 1k / 2.0 m | CC0-1.0 | RETAINED | Poly Haven CC0 1k. Shop shutters. |
| `rough_linen` | Rough Linen | 1k / 0.3 m | CC0-1.0 | RETAINED | Poly Haven CC0 1k. Curtains/laundry. |
| `brown_mud_leaves_01` | Brown Mud Leaves 01 | 2k / 1.3 m | CC0-1.0 | ADOPTED (yard soil layer) | Poly Haven CC0 2k, 1.3 m. Red-brown soil with tiny green sprouts; tuned via shader tint to warm earth; used in R4 yard splat. |
| `leaf_scattered_gravel` | Leaf Scattered Gravel | 2k / 1.8 m | CC0-1.0 | INSPECTED, NOT USED in final layer | Poly Haven CC0 2k, 1.8 m. Dark pebble/mulch appearance read as asphalt/mulch on paths; rejected from path layer (kept in library). |
| `forest_leaves_04` | Forest Leaves 04 | 2k / 1.5 m | CC0-1.0 | ADOPTED (leaf-litter layer) | Poly Haven CC0 2k, 1.5 m. Brown fallen leaves; used under trees/bamboo in yard splat. |
| `concrete_moss` | Concrete Moss | 2k / 3.0 m | CC0-1.0 | ADDED to library, NOT YET USED | Poly Haven CC0 2k, 3 m. Dense green moss; inspected as moss reference, not applied this pass. |
| `roof_tiles_14` | Roof Tiles 14 | 2k / 1.5 m | CC0-1.0 | ADOPTED (main roofTile) | Poly Haven CC0 2k, 1.5 m. Irregular dark grey kawara-like tiles with strong relief and per-tile tone variation; replaces grey_roof_tiles on House A/B/C and filler roofs. |
| `roof_tiles` | Roof Tiles | 2k / 2.0 m | CC0-1.0 | INSPECTED, NOT USED | Poly Haven CC0 2k, 2 m. Beige clay tiles; wrong colour for Japanese kawara, rejected. |
| `japanese_camphor_bark` | Japanese Camphor Bark | 1k / 1.8 m | CC0-1.0 | ADDED to library, NOT USED in final | Poly Haven CC0 1k, 1.8 m. Good grey-brown camphor bark; kept for future camphor tree, keyaki uses japanese_zelkova_bark. |
| `japanese_cedar_bark` | Japanese Cedar Bark | 1k / 1.0 m | CC0-1.0 | ADOPTED into tree_sugi | Poly Haven CC0 1k, 1x2 m. Red-brown fibrous cedar bark used in R4 sugi GLB. |
| `pine_bark` | Pine Bark | 1k / 2.0 m | CC0-1.0 | ADOPTED into tree_akamatsu | Poly Haven CC0 1k, 2 m. Flaking red-brown pine bark used in R4 akamatsu GLB. |
| `grass_path_3` | Grass Path 3 | 1k / 1.0 m | CC0-1.0 | ADOPTED (dry/worn grass layer) | Poly Haven CC0 1k. Dry sparse grass/trodden earth layer in yard splat. |
| `gravel_ground_01` | Gravel Ground 01 | 2k / 3.0 m | CC0-1.0 | ADOPTED (yard gravel layer) | Poly Haven CC0 2k, 3 m. Fine pale sandy gravel; replaced gravel_road in splat paths and eave aprons. |

## Retain / replace summary

- **Replaced from placements (R3 library assets):** `tree_island_01`, `tree_island_02`, `tree_jacaranda`, `tree_small_02`, `tree_pine_sapling` → replaced by `tree_keyaki`, `tree_sakura`, `tree_sugi`, `tree_akamatsu` (Blender-built). Their files remain in the library for compatibility.
- **Retained (pass quality checks):** `tree_fir_01` (background spires only), `bamboo_clump`, `rice_growing`, `rice_plants`, `grass_clump_set`, `fern_set`, `shrub_03`, `shrub_04`, `nettle_plant`, `grass_bermuda`, `potted_plant_01/02`, `plastic_stool`, all wall/wood/concrete/metal/fabric textures used by the buildings, `asphalt_02/06`, `brushed_concrete`, `grey_roof_tiles_02`, `grass_ground`.
- **Modified / repurposed:** `rock_07`, `rock_09` (repurposed stepping/loose stones), `weed_plant_02` (brightness-corrected material variant), `roof_tiles_14` (adopted as main roof material replacing `grey_roof_tiles`), `gravel_ground_01` (adopted for path layer replacing `gravel_road`).
- **New library assets:** `moss_01` (rejected, not placed), `rock_moss_set_01`, `rock_07`, `rock_09`, `weed_plant_02`, `planter_pot_clay`, `shrub_02` (registered, not placed), `tree_keyaki`, `tree_sakura`, `tree_sugi`, `tree_akamatsu`, `stone_lantern`.
- **Source & license of every new asset** is in `docs/r4/04-assets-and-tools.md` and the manifests (`meta.json` alongside each asset). All new Poly Haven assets are CC0-1.0; all Blender/Sculta builds are project-generated CC0 with Poly Haven bark textures (CC0) or flat project colours.
