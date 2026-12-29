# Third-Party Attribution and Credits

This file is the source of truth for third-party credits shown in the app and in the repository. It belongs with `docs/06-asset-sources.md` (provenance and licence audit, 2026-12-28) and `docs/licenses/CC-BY-4.0.txt` / `docs/licenses/CC0-1.0.txt` (verbatim licence texts).

It covers only material that is distributed with the project. If an asset listed below is dropped from the build before release, remove its row from the distributed copy of this file; CC BY 4.0 obligations apply to material actually distributed.

---

## 1. Asia 3D Assets - CC BY 4.0 (attribution required)

The following models come from **Asia 3D Assets** and are used under the Creative Commons Attribution 4.0 International licence. This block can be copied verbatim into the app's credits panel, `README.md` and any distribution notice.

```text
Asia 3D Assets - Creative Commons Attribution 4.0 International (CC BY 4.0)

"Asia 3D Assets" by PandhuWibowo, https://github.com/PandhuWibowo/asia-3d-assets, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)

Changes: The models were converted and optimised for the web. They were packaged as binary glTF (.glb), their textures were downsized and repacked for web delivery, and their geometry was optimised for real-time rendering. No artistic or visual redesign was made.

Models used:
- Growing rice (rice_growing) - assets/nature/rice_growing
- Rice plants (rice_plants) - assets/nature/rice_plants
- Bamboo clump (bamboo_clump) - assets/nature/bamboo_clump
- Plastic stool (plastic_stool) - assets/furniture/plastic_stool

Source repository: https://github.com/PandhuWibowo/asia-3d-assets
Licence: https://creativecommons.org/licenses/by/4.0/ (full legal code: docs/licenses/CC-BY-4.0.txt)
```

**Optional candidates (add only if they are actually incorporated into the build):**

- Wooden crate (`wooden_crate`) - `assets/market/wooden_crate`
- Potted plant (`potted_plant`) - `assets/interiors/potted_plant`

**Exact attribution line from the upstream README ("Licence" section), unchanged:**

```text
"Asia 3D Assets" by PandhuWibowo, https://github.com/PandhuWibowo/asia-3d-assets, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)
```

What we changed (CC BY 4.0 section 3(a)(1)(B) requires an indication of modifications):

- Downloaded the author's web-optimised hero files (`<name>_hero_web.glb` from the `hero` release) through `tools/assets/fetch_assets.mjs`.
- Converted/optimised them through our `gltf-transform` pipeline into the project's embedded GLBs for Three.js: textures downsized/repacked, geometry optimised, external resources removed. No visual redesign, no added or removed parts.

Not used from this repository: characters, heads, hair and clothing (which would also require the Microsoft Rocketbox notice), landmarks (which would also require "OpenStreetMap contributors"), vehicles, buildings, street furniture and other Indonesian-specific items.

---

## 2. Poly Haven - CC0 1.0 (no attribution required; credited voluntarily)

All assets below are from Poly Haven, https://polyhaven.com, licensed under CC0 1.0 Universal (public domain dedication). Poly Haven does not require credit; we credit the authors and link every source anyway. Full legal code: `docs/licenses/CC0-1.0.txt`.

Changes: textures were downloaded from the Poly Haven API at 1k or 2k (diffuse, OpenGL normal, ARM pack and displacement maps) and are repacked/used in materials; models were downloaded as 1k glTF packages and optimised (geometry simplification/LOD, texture resizing, GLB embedding) with `gltf-transform`. CC0 permits any modification and commercial use.

### 2.1 Textures (25)

| Asset | Author(s) | Source |
|---|---|---|
| Asphalt 02 | Rob Tuytel | https://polyhaven.com/a/asphalt_02 |
| Asphalt 06 | Jan Martens | https://polyhaven.com/a/asphalt_06 |
| Worn Asphalt | Amal Kumar | https://polyhaven.com/a/worn_asphalt |
| Brushed Concrete | Dario Barresi, Dimitrios Savva | https://polyhaven.com/a/brushed_concrete |
| Concrete Floor Worn 001 | Dimitrios Savva, Rico Cilliers | https://polyhaven.com/a/concrete_floor_worn_001 |
| Concrete Block Wall 03 | Charlotte Baglioni | https://polyhaven.com/a/concrete_block_wall_03 |
| White Plaster Rough 01 | Rob Tuytel | https://polyhaven.com/a/white_plaster_rough_01 |
| Worn Plaster Wall | Dimitrios Savva | https://polyhaven.com/a/worn_plaster_wall |
| Grey Roof Tiles | Rob Tuytel | https://polyhaven.com/a/grey_roof_tiles |
| Grey Roof Tiles 02 | Rob Tuytel | https://polyhaven.com/a/grey_roof_tiles_02 |
| Weathered Plank Siding | Dimitrios Savva | https://polyhaven.com/a/weathered_plank_siding |
| Dark Wooden Planks | Amal Kumar | https://polyhaven.com/a/dark_wooden_planks |
| Japanese Cedar Planks | Charlotte Baglioni, Rico Cilliers | https://polyhaven.com/a/japanese_cedar_planks |
| Japanese Wooden Wall | Charlotte Baglioni | https://polyhaven.com/a/japanese_wooden_wall |
| Japanese Zelkova Bark | Charlotte Baglioni | https://polyhaven.com/a/japanese_zelkova_bark |
| Sakura Bark | Charlotte Baglioni | https://polyhaven.com/a/sakura_bark |
| Farm Soil | Amal Kumar | https://polyhaven.com/a/farm_soil |
| Grass Ground | Charlotte Baglioni | https://polyhaven.com/a/grass_ground |
| Sparse Grass | Amal Kumar | https://polyhaven.com/a/sparse_grass |
| Leafy Grass | Charlotte Baglioni | https://polyhaven.com/a/leafy_grass |
| Gravel Road | Amal Kumar | https://polyhaven.com/a/gravel_road |
| Worn Corrugated Iron | Jenelle van Heerden, Dimitrios Savva | https://polyhaven.com/a/worn_corrugated_iron |
| Rusty Painted Metal | Amal Kumar | https://polyhaven.com/a/rusty_painted_metal |
| Painted Metal Shutter | Dario Barresi, Rico Cilliers, Charlotte Baglioni | https://polyhaven.com/a/painted_metal_shutter |
| Rough Linen | colormass, Rico Cilliers | https://polyhaven.com/a/rough_linen |

### 2.2 Models (12)

| Asset | Author(s) | Source |
|---|---|---|
| Island Tree 01 | Rob Tuytel, Rico Cilliers | https://polyhaven.com/a/island_tree_01 |
| Island Tree 02 | Rob Tuytel, Rico Cilliers | https://polyhaven.com/a/island_tree_02 |
| Jacaranda Tree | Rob Tuytel, Rico Cilliers | https://polyhaven.com/a/jacaranda_tree |
| Tree Small 02 | Rico Cilliers | https://polyhaven.com/a/tree_small_02 |
| Grass Medium 02 | Rico Cilliers | https://polyhaven.com/a/grass_medium_02 |
| Fern 02 | Rob Tuytel, Rico Cilliers | https://polyhaven.com/a/fern_02 |
| Potted Plant 01 | Rico Cilliers | https://polyhaven.com/a/potted_plant_01 |
| Potted Plant 02 | Rico Cilliers | https://polyhaven.com/a/potted_plant_02 |
| Shrub 03 | Rico Cilliers | https://polyhaven.com/a/shrub_03 |
| Shrub 04 | Rico Cilliers | https://polyhaven.com/a/shrub_04 |
| Nettle Plant | Rob Tuytel, Rico Cilliers | https://polyhaven.com/a/nettle_plant |
| Grass Bermuda 01 | Rico Cilliers | https://polyhaven.com/a/grass_bermuda_01 |

---

## 3. Fonts

- **Cormorant Garamond** and **Inter** are loaded through the Google Fonts stylesheet in `src/styles.css` (`https://fonts.googleapis.com/css2?family=Cormorant+Garamond:...&family=Inter:...`). Both families are published under the SIL Open Font License 1.1. The stylesheet is a network request; if the fonts are later self-hosted, ship the OFL licence text with the font files.

## 4. Software

| Software | Licence | Use |
|---|---|---|
| three.js 0.188.0 | MIT | Runtime renderer |
| Vite 7.x | MIT | Development server and build |
| Playwright (playwright-core 1.x) | Apache-2.0 | QA and capture tooling |
| glTF-Transform (`@gltf-transform/cli` 4.5.x and friends) | MIT | Asset optimisation pipeline |
| Blueprint Bin guide catalogue (`portons/blueprintbin`) | MIT (site); upstream repositories under their own licences | Read as engineering references only; no code from Blueprint Bin or its cited repositories is copied into this project |

## 5. No AI-generated imagery

No AI-generated or AI-upscaled images, textures, sky panoramas or audio are used in this project. All imagery in the build is procedural or in-engine code, CC0 (Poly Haven; ambientCG if adopted later), CC BY 4.0 (Asia 3D Assets, credited above) or in-engine captures of our own world.
---

## 6. R4 additions (2026-12-30)

**New Poly Haven models (CC0 1.0, https://polyhaven.com):** rock_07, rock_09, rock_moss_set_01, weed_plant_02, planter_pot_clay, shrub_02, moss_01 (not placed).**New Poly Haven textures (CC0 1.0):** brown_mud_leaves_01, gravel_ground_01, forest_leaves_04, grass_path_3, roof_tiles_14, roof_tiles (not used), japanese_camphor_bark (not used), japanese_cedar_bark, pine_bark, leaf_scattered_gravel (not used), concrete_moss (not used).

**New project-generated assets (CC0 1.0):** tree_keyaki, tree_sakura, tree_sugi, tree_akamatsu (Blender 5.3 procedural geometry; bark scans Poly Haven CC0), stone_lantern (Sculta-Pipe CSG), generated leaf textures and yard splat map. No AI-generated imagery is used.

**Reference photographs** in docs/r4/references (not shipped in the application build): Drew Avery (CC BY 2.0), F. D. Richards (CC BY-SA 2.0), goonmirk (CC BY 2.0), Dakiny (CC BY 2.0); see docs/r4/references/sources.json.

