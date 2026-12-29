# Asset Sources, Licences and Provenance - Scene 01 Upgrade

**Status:** working provenance record for the Scene 01 (Village Entrance) photorealism upgrade and the reusable master asset library.
**Audit date:** 2026-12-28. Every URL and count in this document was checked live on that date with `curl.exe` and/or Node `fetch` against the public endpoints named in each section. Counts on third-party sites change; re-run the checks if this document is used later.
**Scope of the upgrade:** `docs/06-asset-sources.md` and `docs/licenses/` only. This document does not change code and describes what the pipeline *will* consume, not what is already shipped.

**Files in this record**

| File | Purpose |
|---|---|
| `docs/06-asset-sources.md` | This document: sources investigated, manifest, verdicts, audit table, techniques, open questions |
| `docs/licenses/ATTRIBUTION.md` | Exact third-party attribution block to be shown in the app / repo |
| `docs/licenses/CC-BY-4.0.txt` | Verbatim Creative Commons Attribution 4.0 International legal code (fetched from `https://creativecommons.org/licenses/by/4.0/legalcode.txt`, HTTP 200) |
| `docs/licenses/CC0-1.0.txt` | Verbatim CC0 1.0 Universal legal code (fetched from `https://creativecommons.org/publicdomain/zero/1.0/legalcode.txt`, HTTP 200) |
| `tools/assets/fetch_assets.mjs` (owned by the lead) | The downloader this manifest follows; the exact list below matches its `TEXTURES`, `MODELS` and `ASIA_MODELS` exports |

---

## 1. Client-provided links - what they actually are

### 1.1 `https://t.co/XBuBfT30HA` -> Asia 3D Assets (GitHub) - **asset source, accepted selectively**

**Resolution (verified).** `curl.exe -o NUL -w "%{http_code} %{redirect_url}"` returns `301 -> https://github.com/PandhuWibowo/asia-3d-assets`; following redirects reaches HTTP 200 at that URL.

**What it is.** A GitHub repository of free, game-ready 3D models of everyday Indonesian / South-East Asian life, with a Blender-script build pipeline, a web gallery, a scene mixer and a small three.js game. It is a young community project: the GitHub API (`https://api.github.com/repos/PandhuWibowo/asia-3d-assets`) on audit day reported `created_at 2026-12-25`, `pushed_at 2026-12-28`, 114 stars, 13 forks, default branch `main`, licence `CC-BY-4.0` (LICENSE file confirms "Creative Commons Attribution 4.0 International"), repository size about 1.72 GB.

**Contents and formats (from README, CATALOG.md, git tree and release API).**

- README: "213 of them so far, at real size, free for commercial work"; 22 categories (git tree `assets/` counts: buildings 30, characters 23, clothing 5, furniture 9, gear 2, hair 11, heads 10, instruments 8, interiors 12, landmarks 9, market 3, nature 18, parts 20, products 14, street 18, vehicles 14, water 7).
- Files are **GLB with PBR materials**; README states they are tested in Godot 4.8, Blender 5.3 and three.js (and that Unity/Unreal had not been reported as tested). One unit is one metre, front faces +Z, origin on the ground in the middle.
- Most models ship a base `.glb` plus `_lod1` / `_lod2` files in `assets/<category>/<name>/`, with `info.json` (size in metres, triangle counts, parts, materials), `hero.json`, previews.
- **Hero versions:** release tag `hero` ("Hero models, 8K to 1K", published 2026-12-27) carries **745 assets**, about **34.4 GB** in total, as `<name>_hero_{1k,2k,4k,8k,web}.glb`. README says 149 of 213 models have a hero version so far. A second release, `monochrome`, carries grey versions of categories (not used).
- README licence section (verbatim attribution line):

  > "Asia 3D Assets" by PandhuWibowo, https://github.com/PandhuWibowo/asia-3d-assets, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)

  and "Use, change, and sell the assets under CC BY 4.0. Put this line in your credits, and say if you changed something."
- Additional notices in README: characters, heads and jackets also need `LICENSE-Rocketbox.txt` (Microsoft Rocketbox, MIT); landmarks also need "OpenStreetMap contributors" (ODbL); scripts in `tools/` are MIT (`tools/LICENSE`).
- `CREDITS.md` origin table: vehicles, clothes, buildings, street furniture, instruments, **plants**, terrain, etc. are "made in this project" under CC BY 4.0; **photo textures** of wood, roof tiles, metal, plaster, concrete, bamboo, thatch, bark, soil and rock come from **Poly Haven (CC0), some recoloured**; build scripts MIT; character bodies/faces from Microsoft Rocketbox; motion from CMU mocap. CREDITS does not mention AI image generation; the assets are described as hand-modelled or Blender-scripted. We record that as the project's own statement, not as an independent audit.

**Relevant items (metadata verified via each folder's `info.json`, `hero.json`, `CATALOG.md`, and the `hero` release asset list).**

| Repo folder | Title | Base tris (LOD1 / LOD2) | Hero tris | Size (m, L x W x H) | `hero_web.glb` size | Cold-download URL (HEAD -> 200) | Decision |
|---|---|---|---|---|---|---|---|
| `assets/nature/rice_growing` | Growing rice | 300 (200 / 72) | 132,712 | 1.49 x 1.51 x 0.74 | 0.7 MB (715,084 B) | `https://github.com/PandhuWibowo/asia-3d-assets/releases/download/hero/rice_growing_hero_web.glb` | **Take** (in `fetch_assets.mjs` as `rice_growing`) |
| `assets/nature/rice_plants` | Rice plants | 300 (200 / 72) | 1,017,968 | 1.77 x 1.72 x 0.98 | 1.7 MB (1,763,308 B) | `.../releases/download/hero/rice_plants_hero_web.glb` | **Take** (in `fetch_assets.mjs` as `rice_plants`); heavy source, test instancing cost |
| `assets/nature/bamboo_clump` | Bamboo clump | 41,480 (2,880 / 812) | 442,998 | 7.59 x 6.95 x 9.24 | 0.6 MB (625,660 B) | `.../releases/download/hero/bamboo_clump_hero_web.glb` | **Take** (in `fetch_assets.mjs` as `bamboo_clump`) for grove edges / Scene 06 backdrop |
| `assets/furniture/plastic_stool` | Plastic stool | 4,604 (1,396 / 176) | 18,598 | 0.37 x 0.37 x 0.46 | 0.3 MB (277,640 B) | `.../releases/download/hero/plastic_stool_hero_web.glb` | **Take** (in `fetch_assets.mjs` as `plastic_stool`) for the shop frontage |
| `assets/market/wooden_crate` | Wooden crate | 1,992 (1,992 / 264) | 123,008 | 0.46 x 0.62 x 0.29 | 1.5 MB (1,617,972 B) | `.../releases/download/hero/wooden_crate_hero_web.glb` | **Evaluated, not in the current downloader** - candidate for the shop / library props |
| `assets/interiors/potted_plant` | Potted plant | 848 (496 / 304) | 190,280 | 0.82 x 0.88 x 1.05 | 2.5 MB (2,605,452 B) | `.../releases/download/hero/potted_plant_hero_web.glb` | **Evaluated, not in the current downloader** - Poly Haven `potted_plant_01/02` already cover this slot |

Raw (non-release) folder URL pattern: `https://github.com/PandhuWibowo/asia-3d-assets/tree/main/assets/<category>/<name>`; direct raw files: `https://raw.githubusercontent.com/PandhuWibowo/asia-3d-assets/main/assets/<category>/<name>/<name>.glb`.

**What we take.** Four `hero_web.glb` files (total 3.38 MB) for rice (two growth stages), bamboo clump and plastic stool; the two optional shop props (`wooden_crate`, `potted_plant`) are documented as candidates but are not downloaded by the current `fetch_assets.mjs`. They fill slots where a scanned-PBR look matters (close-up rice at the paddies, bamboo at the field edge, the shop stool) and where Poly Haven has no equivalent (rice, bamboo, generic plastic stool).

**What we reject.** Everything Indonesian-specific or human/landmark-based: vehicles (becak, angkot, ojol), warung/bakso stalls, joglo, gamelan, tropical market produce, signage/labels, all characters/heads/hair/clothing (also triggers the Rocketbox notice), all landmarks (also triggers the OSM ODbL notice), buildings, street furniture and water. These are culturally wrong for a Japanese countryside and would mislead the scene's setting. Rejecting characters and landmarks also keeps the attribution obligation to one CC BY 4.0 line.

**Caveats recorded honestly.** (1) The repository is three days old at audit time and hero models are still being added; pin the commit / release asset checksums when assets are committed to our pipeline. (2) We verified metadata, HTTP availability and licence text only; we have **not** visually inspected the downloaded GLBs in this research pass - that is part of the pipeline QA. (3) `hero_web.glb` is the author's own web-optimised variant (not one of the 1k-8k files); its final triangle count is not published in `hero.json` (only the 1k-8k hero triangle counts are), so our pipeline must measure it after download.

**Integration path and Blender role.** `fetch_assets.mjs` downloads each `hero_web.glb` into `<temp>/tshd-assets-src/models_src/<slot>/` with a `meta.json` carrying the CC BY 4.0 attribution string ("converted to optimized GLB (no visual changes)"). The production path is GLB -> `gltf-transform` optimisation (see the note in section 2) -> `public/assets/models/...`; no Blender import is required. Blender is used only as an optional inspection / QA / re-export tool, and any Blender re-export counts as a modification that must still be stated under CC BY 4.0.

---

### 1.2 `https://t.co/nbFILmyw0Z` -> Blueprint Bin - **technique knowledge base, not an asset library**

**Resolution (verified).** `301 -> https://blueprintbin.com/browse`; following redirects reaches HTTP 200. The HTML `<meta name="description">` reads: "Engineering guides to game-engine techniques, each tied to the open-source code it describes. For coding agents and the people who direct them."

**What it actually is.** A catalogue of engineering guides ("blueprints") to game-engine techniques. Each guide explains how one open-source repository implements one technique, with the source cited at a pinned commit. It is explicitly **not** a source of 3D models, textures, HDRIs or code to paste:

- `https://blueprintbin.com/index.json` (HTTP 200, application/json, 533,986 bytes) was fetched and parsed: **21 goals, 264 techniques, 22 packs, 482 guide entries** (`specs`). Categories of the 264 techniques: Rendering 51, Procgen 31, Physics 26, Tools 21, Netcode 19, Performance 15, Gameplay 15, Engine 14, Animation 13, AI 9, Terrain 8, Camera 8, Vegetation 7, Atmosphere 7, UI 7, Water 5, Audio 5, World 3.
- The site is a single-page app: `/browse`, `/explore`, `/packs`, `/docs` all return the same HTML shell. The publicly exposed data routes are `/index.json`, `/guides/<implementation-id>.json`, `/format.mjs`, `/config.js`, `/llms.txt`, `/docs/*.md` and `/changelog.md`. `/llms.txt` (HTTP 200) also advertises an MCP endpoint at `https://blueprintbin.com/api/mcp` ("no sign-in needed to read"; we did not connect to it) and a CLI used from a clone. No `sitemap.xml`.
- **We fetched 19 full guide files** via `https://blueprintbin.com/guides/<id>.json` (all HTTP 200, e.g. `guides/grass-rendering--maxliebscher-weedsjs.json`, 14,976 bytes) - see section 6.
- Source of the site itself: `https://github.com/portons/blueprintbin`, MIT licence, 37 stars at audit (GitHub API).
- Guide status/origin (from `/docs/guides.md` and the guide JSON): badges such as `"status": "Verified draft"`, `"origin": "pipeline"` (drafted by a model, audited by a second, checked against the repository) or `"curated"` (written by hand), `"checked": "2026-12-28"`. Upstream licences shown in the manifest are MIT / Apache-2.0 / CC0 / BSD / etc., sometimes `null` ("no upstream licence declared"). A guide is a secondary description, not the upstream code.
- **Rule of use (quoted from `/format.mjs`):** "Read the linked upstream source to understand the mechanism, then write an original implementation for the target project. Never copy, paste or transliterate upstream code, whatever its license." `/docs/start.md`: "Guides explain. They never contain upstream code and never suggest copying it, whatever the license."

**What we take.** Design ideas only, for the Scene 01 upgrade (section 6): distance-thinned grass scatter, baked tree impostors for far backdrop, scatter chunk LOD / hysteresis, height fog, AO/shadow stability, water foam, LOD simplifier caveats, a lightweight frame profiler. Each future implementation must be original code written for this repo in JS / GLSL / WebGL2.

**What we reject / do not use.** No assets to download; no upstream code to copy; guides for unrelated domains (netcode, physics, UI, AI, gameplay systems) and GPU-heavy techniques that do not fit a WebGL2 Three.js vertical slice in this phase (compute-shader wind pages, nanite-style meshlet pipelines, FFT oceans, volumetric cloud raymarch with temporal resolve, LUT atmospheric scattering) are deferred to a later wave.

**Blender role.** None directly; Blueprint Bin informs shader and pipeline choices, not Blender content. One guide (`mesh-texture-baking`) describes a Blender-baking workflow relevant if we later bake maps ourselves.

---

## 2. Poly Haven asset manifest selected for this phase

**Source verification (2026-12-28).**

- `https://api.polyhaven.com/assets?t=textures` -> 878 textures; `?t=models` -> 522 models; `?t=hdris` -> 1,088 HDRIs (HTTP 200 each).
- All 37 selected asset pages `https://polyhaven.com/a/<id>` returned HTTP 200 (checked individually).
- `https://api.polyhaven.com/files/<id>` was called for every selected texture and model: every requested resolution and map exists (see size note below).
- `https://polyhaven.com/license` (HTTP 200) states: all HDRIs, textures and 3D models "are all licensed as CC0"; "You do not need to give credit or attribution when using them (although it is appreciated)."
- Poly Haven's API offered the authors, physical dimensions (`dimensions`, millimetres), `polycount`, `max_resolution` and tags used in the tables below.

**Downloader mapping (`tools/assets/fetch_assets.mjs`).** For each texture id + resolution the downloader fetches `Diffuse` -> `diff.jpg`, `nor_gl` -> `nor_gl.jpg`, `arm` -> `arm.jpg` (AO in R, roughness in G, metalness in B - the packed map), `Displacement` -> `disp.jpg` from `https://api.polyhaven.com/files/<id>`. For each model it fetches the `gltf` at **1k** (`.gltf` + all `include` files) into `<temp>/tshd-assets-src/models_src/<slot>/`. Everything else (previews, `.blend`, USD, FBX, 8k/16k variants) is not downloaded.

**Measured download weight at audit time (from the files API sizes):** the 25 texture sets total about **141 MB** (11 sets at 2k ~ 105 MB, 14 sets at 1k ~ 36 MB); the 12 glTF model packages at 1k total about **426 MB** (dominated by `jacaranda_tree` 204.7 MB, `tree_small_02` 96.3 MB, `tree_island_01` 63.3 MB, `tree_island_02` 44.0 MB); the 4 Asia `hero_web.glb` files total 3.38 MB.

### 2.1 Textures (25)

All are CC0; source URL for each row is `https://polyhaven.com/a/<id>`.

| id | Res | Maps (all JPG, present at res) | Author(s) (API) | Tile size (API `dimensions`, mm) | Role in Scene 01 / reusable library |
|---|---|---|---|---|---|
| `asphalt_02` | 2k | diff 2.9 / nor 4.7 / arm 1.2 / disp 1.1 MB | Rob Tuytel | 3000 x 3000 | Primary road asphalt for the main village road surface (layered with geometry + decals) |
| `asphalt_06` | 1k | 0.8 / 0.8 / 0.4 / 0.4 MB | Jan Martens | 3000 x 3000 | Secondary asphalt: crossroad, driveways, shop forecourt, road patches / blend breaker |
| `worn_asphalt` | 1k | 0.9 / 1.4 / 1.1 / 0.7 MB | Amal Kumar | 2000 x 2000 | Road edges and decay zones (tags: petals, plant debris, sticks, cracked) - verge blending and memory/present variation |
| `brushed_concrete` | 2k | 3.4 / 3.4 / 3.5 / 1.4 MB | Dario Barresi, Dimitrios Savva | 2500 x 2500 | Concrete gutter liners, kerb/slab tops, drain surrounds, concrete apron |
| `concrete_floor_worn_001` | 1k | 0.1 / 0.1 / 0.1 / 0.1 MB | Dimitrios Savva, Rico Cilliers | 3000 x 3000 | Worn concrete: gutter bottoms, culvert/grates surrounds, shop threshold |
| `concrete_block_wall_03` | 2k | 3.0 / 3.2 / 1.9 / 0.8 MB | Charlotte Baglioni | 1810 x 1810 | CMU concrete-block walls along the road (tags: uneven, weathered, exterior) |
| `white_plaster_rough_01` | 2k | 2.6 / 1.2 / 1.4 / 1.0 MB | Rob Tuytel | 1000 x 1000 | White/light plaster house walls (houses A/B/C, storehouse) |
| `worn_plaster_wall` | 2k | 3.0 / 2.8 / 1.6 / 0.4 MB | Dimitrios Savva | 1800 x 1800 | Weathered / chipped plaster walls, wall bases, old outbuildings |
| `grey_roof_tiles` | 2k | 1.9 / 1.4 / 0.5 / 0.4 MB | Rob Tuytel | 3000 x 3000 | Primary kawara-style grey roof tile surface for house roofs |
| `grey_roof_tiles_02` | 1k | 0.4 / 0.5 / 0.2 / 0.1 MB | Rob Tuytel | 1500 x 1500 | Second roof variant, roof edges / ridge pieces, distant roof LODs |
| `weathered_plank_siding` | 2k | 2.3 / 2.4 / 1.8 / 0.6 MB | Dimitrios Savva | 1570 x 1570 | Weathered timber siding on houses, sheds, fences |
| `dark_wooden_planks` | 2k | 2.8 / 2.8 / 3.0 / 0.5 MB | Amal Kumar | 2000 x 2000 | Dark timber: eaves, fascia, shop front boards, doors (also library interiors later) |
| `japanese_cedar_planks` | 1k | 0.7 / 0.7 / 0.7 / 0.2 MB | Charlotte Baglioni, Rico Cilliers | 1130 x 1130 | Japanese cedar board siding / interior paneling (vertical planks) |
| `japanese_wooden_wall` | 1k | 0.4 / 0.8 / 0.4 / 0.2 MB | Charlotte Baglioni | 1820 x 1820 | Japanese exterior overlapping-plank wall - storehouse and house gable walls |
| `japanese_zelkova_bark` | 1k | 1.0 / 1.0 / 0.6 / 0.5 MB | Charlotte Baglioni | 1800 x 1800 | Bark for procedural / backdrop tree trunks (and any untextured source trunks) |
| `sakura_bark` | 1k | 0.9 / 1.1 / 0.9 / 0.4 MB | Charlotte Baglioni | 1600 x 1600 | Second bark variant, roadside / garden trees |
| `farm_soil` | 2k | 2.7 / 5.6 / 3.6 / 1.5 MB | Amal Kumar | 2000 x 2000 | Paddy soil, field earth, bund and plough furrows (ploughed soil) |
| `grass_ground` | 2k | 3.6 / 5.7 / 3.7 / 2.5 MB | Charlotte Baglioni | 2510 x 2510 | Dry-grass/dirt ground base under meadows and field margins (tags: dry, dead grass, turf) |
| `sparse_grass` | 1k | 0.9 / 1.4 / 0.9 / 0.7 MB | Amal Kumar | 2000 x 2000 | Sparse grass on road verges, bund tops, wall bases |
| `leafy_grass` | 1k | 1.1 / 1.4 / 1.0 / 0.7 MB | Charlotte Baglioni | 2000 x 2000 | Lush grass / verge blend near irrigation channels and wetter ground |
| `gravel_road` | 1k | 0.7 / 0.9 / 0.3 / 0.4 MB | Amal Kumar | 2000 x 2000 | Gravel shoulders, driveways, field tracks (reused for Scene 06 path later) |
| `worn_corrugated_iron` | 2k | 3.1 / 4.1 / 2.7 / 0.9 MB | Jenelle van Heerden, Dimitrios Savva | 1800 x 1800 | Corrugated shed/shop roofs, fences and lean-to walls |
| `rusty_painted_metal` | 1k | 0.5 / 0.5 / 0.4 / 0.2 MB | Amal Kumar | 2200 x 2200 | Rusted painted steel: guardrail posts, brackets, utility hardware, old shutters |
| `painted_metal_shutter` | 1k | 0.6 / 0.7 / 0.6 / 0.3 MB | Dario Barresi, Rico Cilliers, Charlotte Baglioni | 2000 x 2000 | Shop roller shutter, metal cabinets, vending-machine casing upgrade |
| `rough_linen` | 1k | 0.8 / 0.9 / 1.1 / 0.8 MB | colormass, Rico Cilliers | 271 x 271 | Cloth: shop awning canvas, noren / curtains, fabric accents |

Notes: `japanese_wooden_wall`, `concrete_block_wall_03`, `weathered_plank_siding`, `worn_asphalt`, `farm_soil`, `grass_ground` and `japanese_cedar_planks` were published recently per API `date_published` (2025-2026) - all were live and verified. `rough_linen` is a small 271 mm weave tile (good for cloth, not for large tarpaulins without visible repetition - consider triplanar or larger-scale blending if it reads as noisy on the awning).

### 2.2 Models (12)

All are CC0; source URL for each row is `https://polyhaven.com/a/<id>`. The 1k glTF package is downloaded by the pipeline; `polycount` is the **original source** polygon count reported by the Poly Haven API, before any optimisation. Dimensions are the API `dimensions` triple converted from millimetres to metres (not re-oriented).

| id (slot in `fetch_assets.mjs`) | Res | Author(s) (API) | Source polycount | Dimensions (m, API X x Y x Z) | 1k glTF package | Role in Scene 01 / reusable library |
|---|---|---|---|---|---|---|
| `island_tree_01` (`tree_island_01`) | 1k | Rob Tuytel, Rico Cilliers | **3,729,692** | 12.46 x 4.82 x 5.03 | 63.3 MB, 10 files | Hero broadleaf tree near the road / field edge; wind-swept coastal canopy, gnarled trunk. Near + mid LOD |
| `island_tree_02` (`tree_island_02`) | 1k | Rob Tuytel, Rico Cilliers | **1,762,064** | 8.49 x 4.08 x 3.41 | 44.0 MB, 10 files | Second broadleaf tree variant; roadside / house-side tree |
| `jacaranda_tree` (`tree_jacaranda`) | 1k | Rob Tuytel, Rico Cilliers | 312,356 | 24.17 x 18.03 x 19.83 | 204.7 MB, 10 files | Very large spreading tree (24 m) for paddies' far edge / vista backdrop - not for tight road placement |
| `tree_small_02` (`tree_small_02`) | 1k | Rico Cilliers | **4,652,585** | 2.92 x 4.29 x 4.65 | 96.3 MB, 10 files | Small understory / garden tree by houses and shop; heaviest source mesh of the set |
| `grass_medium_02` (`grass_clump_set`) | 1k | Rico Cilliers | **1,043,926** | 3.58 x 1.41 x 1.45 | 0.8 MB, 4 files | Meadow grass clump set: replaces procedural grass tufts along road verges; scatter with the Blueprint Bin chunk-LOD / thinning ideas |
| `fern_02` (`fern_set`) | 1k | Rob Tuytel, Rico Cilliers | 6,232 | 1.97 x 1.72 x 0.43 | 1.1 MB, 4 files | Ferns in shade, ditch banks and under trees; ground-cover scatter |
| `potted_plant_01` (`potted_plant_01`) | 1k | Rico Cilliers | 96,030 | 0.59 x 0.64 x 1.35 | 6.0 MB, 7 files | Terracotta potted plant at the shop front / house entrance (replaces procedural terracotta pots) |
| `potted_plant_02` (`potted_plant_02`) | 1k | Rico Cilliers | 69,806 | 0.70 x 0.66 x 0.84 | 2.5 MB, 7 files | Second potted plant variant (lower, wider) for grouping by the shop |
| `shrub_03` (`shrub_03`) | 1k | Rico Cilliers | 16,955 | 1.37 x 0.15 x 0.40 | 1.6 MB, 4 files | Low field/meadow shrub for wall bases and field margins |
| `shrub_04` (`shrub_04`) | 1k | Rico Cilliers | 47,813 | 0.75 x 0.19 x 0.28 | 1.8 MB, 4 files | Leafy undergrowth shrub, second variant |
| `nettle_plant` (`nettle_plant`) | 1k | Rob Tuytel, Rico Cilliers | 46,195 | 1.08 x 0.09 x 0.22 | 2.4 MB, 4 files | Weed / nettle clumps along block walls, gutter edges and fence lines |
| `grass_bermuda_01` (`grass_bermuda`) | 1k | Rico Cilliers | 223,596 | 3.14 x 1.07 x 1.06 | 1.4 MB, 4 files | Short grass / verge turf along road edges and in gutter seams |

Note: the selected Poly Haven trees are not Japanese species specifically (the library has no Japanese cedar/pine/zelkova tree model; the Japanese-named assets at audit are bark and wood textures plus `japanese_stone_wall`, `tatami_mat`, `japanese_sycamore`). They are realistic broadleaf scans used for believable silhouette, branching and leaf geometry; species accuracy is handled through placement and bark choice. The API marks `lods: true` for `island_tree_01` and the `polycount` figures above are the full-resolution source meshes; the files API does not expose whether the 1k `gltf` package embeds extra LOD nodes, so confirm the actual triangle counts after download (the 44-205 MB glTF package sizes indicate full-resolution geometry).

### 2.3 Optimisation note: source -> `gltf-transform`

(Description of the intended pipeline owned by the lead in `tools/assets/`; figures above are source measurements, not post-optimisation results.)

- **Why it is needed.** Source trees range from 0.3 M to 4.65 M triangles and 44-205 MB per 1k glTF package; `grass_medium_02` is ~1.04 M triangles; even `potted_plant_01/02` are 70-96 k triangles. Shipping these directly for dozens of instanced placements is impossible in a WebGL2 Three.js scene.
- **Texture side.** Source 1k glTF packages already carry 1k textures; output textures are resized/repacked to the library standard (diffuse + normal + packed ORM; alpha for leaves is kept), with `gltf-transform` (`resize`, `webp`/`ktx2` options, `dedup`, `prune`, `flatten`) and embedded resource URLs rewritten (the Poly Haven `.gltf` references external `.bin`/`.jpg` files that must be bundled or converted to a single `.glb`).
- **Geometry side.** `weld`, `join`/`dedup`, `prune`, `simplify` (meshoptimizer, attribute-aware; error tolerance and ratio per slot) to produce near/mid/far LODs for trees and high-count scatter assets (trees, grass clumps, ferns, shrubs, potted plants, bermuda grass), then `meshopt` compression and instancing-ready single-material/single-primitive output. The Blueprint Bin `mesh-lod-virtual-geometry` guide (section 6) documents the seam/border failure modes to check after simplification.
- **LOD policy implied by the audit table.** Full scanned trees near the camera; decimated mid LOD; for far backdrop, either a strongly decimated mesh or a baked silhouette atlas (Blueprint Bin `tree-impostor-capture`), replacing the old procedural leaf cards. Procedural cards remain only for far backdrop LODs.
- **Budget target (to be confirmed against the tech audit).** Source packages total ~426 MB + ~141 MB textures; the shipped Scene 01 payload must end up far below that. Per-asset triangle budgets are an open question (section 7).
- **Asia 3D Assets note.** Our downloaded `hero_web.glb` files are already web variants, but they still pass through the same `gltf-transform` step and get embedded into optimised GLBs. The attribution line records this change ("converted to optimized GLB (no visual changes)").
- **CC0 / CC BY compatibility.** Both licences allow modification and redistribution; Poly Haven requires nothing, Asia 3D Assets requires the attribution line plus a statement of changes (section 4).

---

## 3. Other professional sources evaluated

| Source | What was verified (2026-12-28) | Licence / access | Verdict for this project |
|---|---|---|---|
| **ambientCG** (`https://ambientcg.com`) | API `https://ambientcg.com/api/v2/full_json` works without a key: `type=Material&limit=3&include=downloadData,imageData,tagData` -> 200 JSON (`numberOfResults` 2075 for Material); `type=Atlas` 61, `Decal` 127, `Substance` 214, `HDRI` 441, `Terrain` 5; unfiltered total 2975. (The v2 `type=PlainTexture` and `type=3DModel` filters returned the full 2975 set, so I do not quote separate counts for those.) Docs `https://docs.ambientcg.com/asset-types/` list Material (PBR), Atlas (PBR), Decal (PBR), Photo Texture (Plain), Substance, HDRI, 3D Model, Terrain. Download attributes observed via API: `1K-JPG, 2K-JPG, 4K-JPG, 8K-JPG, 1K-PNG, 2K-PNG, 4K-PNG, 8K-PNG` ZIPs for materials/atlases/decals/terrains; HDRIs `1K-16K`; Substance `.sbsar`. EXR/TIFF formats were **not** observed in the API responses. | `https://docs.ambientcg.com/license/` (200): "All ambientCG assets are provided under the Creative Commons CC0 1.0 Universal License"; credit not required ("Created using <asset name> from ambientCG.com, licensed under the Creative Commons CC0 1.0 Universal License" if you wish). | **Evaluated CC0 fallback, not downloaded this phase.** Poly Haven covers all Scene 01 material slots; ambientCG stays the first fallback for future materials (2,075 PBR materials, direct ZIPs, CC0, no account). |
| **Quixel Megascans / Fab** (`https://www.fab.com`, `https://quixel.com`) | Quixel news dated **2026-11-05**, "Update: Megascans are going free again" (200): "We're making the full Quixel Megascans library free on Fab." Fab EULA page (200) Standard License summary: use commercially or privately; modify; distribute incorporated in Projects; "Use the assets with any compatible tools (usage is not limited to Unreal Engine)"; not required to give credit; "You may not: Resell or redistribute the asset for free on a standalone basis or allow others to do the same." Fab Standard Licence assets are claimed to a Fab/Epic account library (not anonymous direct URLs); the EULA's summary notes Personal and Professional tiers grant the same scope of rights. | Fab Standard License (account-bound, not CC0); older Megascans acquisitions may carry UE-only terms. | **Not used.** Not because of price (it is free on Fab as of 2026-11-05), but because: (1) no anonymous direct download - assets must be claimed to an Epic/Fab account; (2) the licence is not CC0 and forbids standalone redistribution, so raw source files cannot be committed to a public GitHub repo that anyone can clone; (3) Poly Haven CC0 already covers materials and plants without account or legal review. Revisit only if a hero asset is indispensable and the repo/asset hosting model changes. |
| **Sketchfab** (`https://sketchfab.com`) | `https://sketchfab.com/developers/download-api/guidelines` (200): "Downloading models requires users to be authenticated with a Sketchfab account." Downloadable models are offered by owners under Creative Commons licences (CC0, CC BY, and NC/ND/SA variants); support article "Downloading 3D models" notes a model is only free to download if the owner enables it. | Mixed per-model CC licences; account required; CC BY needs credit, NC/ND are not acceptable for this project. | **Not used.** Account-gated, licence varies per upload, provenance of scans is harder to verify. Poly Haven is our usable scan source; Asia 3D Assets covers the CC BY gap. |
| **Professional vegetation libraries / photogrammetry marketplaces** | Not individually audited in this pass (no product names or prices asserted). Market norm: paid seat/enterprise EULAs with account login and per-project restrictions, often forbidding redistribution of source files. | Commercial EULA, account-bound. | **Not used for this phase / public repo.** Re-evaluate only for licensed production with legal review; not needed for the CC0 + CC BY set above. |
| **Audio sources** | No audio downloaded in this phase. Existing Scene 01 soundscape is synthesised in-house (`src/audio/soundscape.js`). | Recorded CC0 environmental audio (cicadas, wind, water) is being investigated separately; any recording must be CC0 or CC BY with recorded source URL and attribution. | Deferred to the separate audio pass; nothing to attribute yet. |
| **AI-generated imagery** | Not sourced anywhere. | Excluded by project rule (`docs/03-tech-audit.md` section 3.1: zero AI-generated or AI-upscaled images, textures, sky panoramas or audio). | **Explicitly excluded** from finished assets. Photos in memory scenes (Scene 07) must be in-engine captures of our own world. |

---

## 4. Licence and attribution compliance

| Component / source | Licence | Attribution required? | What we do |
|---|---|---|---|
| Poly Haven textures (25) and models (12) | CC0 1.0 Universal (`https://polyhaven.com/license`) | No ("You do not need to give credit or attribution") | Credit voluntarily in `docs/licenses/ATTRIBUTION.md` and the repo README/credits; each asset keeps its `https://polyhaven.com/a/<id>` source URL and author names in the manifest. Modified forms (gltf-transform optimisation) are allowed under CC0. |
| Asia 3D Assets models (`rice_growing`, `rice_plants`, `bamboo_clump`, `plastic_stool`; candidates `wooden_crate`, `potted_plant`) | CC BY 4.0 (`https://creativecommons.org/licenses/by/4.0/`) | **Yes** - exact line plus statement of changes | Ship the exact attribution line below in the app credits, `README.md` and `docs/licenses/ATTRIBUTION.md`; state that models were converted/optimised into GLB; list the models and sources. |
| Fonts: Cormorant Garamond & Inter | SIL Open Font License 1.1 | OFL requires the licence/notice with redistributed font files; Google Fonts stylesheet is a network dependency | `src/styles.css` currently uses `@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:...&family=Inter:...')` (URL verified HTTP 200, `text/css`); Google Fonts specimen/licence pages for both returned HTTP 200. These are optional network stylesheets: if the project later self-hosts fonts, bundle the OFL text. No font files are committed to the repo today. |
| three.js `0.188.0` (installed) | MIT | Retain copyright + licence notice | Dependency licence; notice is preserved in the bundle. |
| Vite `7.3.8` (installed, `package.json` `^7.2.0`) | MIT | Retain notice | Build tool dependency. |
| Playwright (`playwright-core 1.66.1`, installed, `^1.57.0`) | Apache-2.0 | Retain notice | QA / screenshot tooling dependency. |
| `@gltf-transform/cli 4.5.1` (and `core`/`functions` 4.5.1) | MIT | Retain notice | Build-time asset optimisation tool. |
| Blueprint Bin (`portons/blueprintbin`, guides) | Site/code MIT; upstream repositories under their own licences (MIT / Apache-2.0 / CC0 / BSD / etc., as listed in the manifest) | Not applicable - **no code copied** | Guides are read for concepts only; any implementation is original code. Upstream licences are recorded as facts in section 6. |
| Creative Commons legal texts | CC BY 4.0 and CC0 1.0 legal codes | n/a | Stored verbatim in `docs/licenses/CC-BY-4.0.txt` and `docs/licenses/CC0-1.0.txt`. |

**Exact Asia 3D Assets attribution line (verbatim from README "Licence" section):**

```text
"Asia 3D Assets" by PandhuWibowo, https://github.com/PandhuWibowo/asia-3d-assets, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)
```

**Statement of changes (required by CC BY 4.0 section 3(a)(1)(B)):** models were converted to optimised binary glTF (GLB) for the web: textures were resized/repacked and geometry was optimised; no artistic or visual redesign was made. The full credit block, per-model source links and the Poly Haven credit list are in `docs/licenses/ATTRIBUTION.md`.

**Where the credits must appear at release:** `docs/licenses/ATTRIBUTION.md` (source of truth), `README.md` (credits section), and an in-app credits panel or start-screen credits link (implementation is the lead's; this document only defines the text). If any of the four Asia models is dropped before release, remove its row from the attribution list (CC BY obligations apply to material actually distributed).

**No AI-generated imagery.** Every image, texture and model entering the finished build is either procedural/in-engine code, CC0 (Poly Haven, ambientCG fallback), CC BY 4.0 (Asia 3D Assets) or in-engine capture. No generative image, AI-upscaled texture, synthetic sky panorama or AI audio is used. Blueprint Bin guides are text references only.

---

## 5. Scene 01 asset audit: Retain / Improve / Replace / Create

Classification recorded from the lead's decisions for the upgrade. "Existing" refers to the current procedural Scene 01 build (`src/world/*`, `src/core/*`, `src/gameplay/*`). The treatment column names the source assets from sections 1-2 where they apply.

| Decision | Existing Scene 01 asset / system | Treatment in the upgrade |
|---|---|---|
| **Retain** | Bicycle | Keep geometry and interaction; improve materials (upgrade metal, rubber, painted surfaces) |
| **Retain** | Concrete block wall structure | Keep layout/massing; improve with scanned `concrete_block_wall_03` + added geometry detail (section 5 "Improve") |
| **Retain** | Vending machine | Keep model and placement; surface detail via `painted_metal_shutter` / material pass |
| **Retain** | Shop facade | Keep structure and layout; surfaces moved to Improve list (awning/sign, shutter, plaster, timber) |
| **Retain** | Houses A / B / C structure | Keep massing and footprints; roofs, walls, timber, windows improved with scanned PBR |
| **Retain** | Utility poles, wires | Keep poles/wires; hardware can take `rusty_painted_metal` / `painted_metal_shutter` materials |
| **Retain** | Road / gutter system (layout, profile, grate placement) | Keep the procedural layout and collision; surfaces moved to Improve list |
| **Retain** | Sky / lighting system | Keep the sky and lighting system; optional later refinement with Blueprint Bin height-fog / scattering ideas (section 6) |
| **Retain** | Memory sequence logic | Keep gameplay logic untouched |
| **Retain** | First-person controller | Keep unchanged |
| **Retain** | UI / HUD | Keep unchanged (credits link may be added at release) |
| **Improve** (scanned PBR textures + added geometry detail) | Asphalt road | `asphalt_02` (2k) primary, `asphalt_06` / `worn_asphalt` (1k) for patches, edges and debris; add edge wear, cracks geometry/decals and shoulder transition |
| **Improve** | Concrete gutters / grates | `brushed_concrete`, `concrete_floor_worn_001`; add bevels, joints, grate geometry and dirt in seams |
| **Improve** | Concrete block wall | `concrete_block_wall_03` (2k); add cap stones, per-block relief where read close-up, moss/dirt at the base |
| **Improve** | Plaster walls | `white_plaster_rough_01`, `worn_plaster_wall`; staining, cracks and exposed patches as geometry/decals |
| **Improve** | Roof tiles / roof edge | `grey_roof_tiles` (2k) + `grey_roof_tiles_02` (1k); ridge caps, eaves, gutters as geometry |
| **Improve** | Wood siding / timber | `weathered_plank_siding`, `dark_wooden_planks`, `japanese_cedar_planks`, `japanese_wooden_wall`; trims, battens, eaves geometry |
| **Improve** | Windows / glass | Better frames, reflections, grime, interior darkness/curtains (use `rough_linen` where fabric is visible) |
| **Improve** | Shop awning / sign | `rough_linen` canvas, `worn_corrugated_iron` for lean-to; geometry folds/supports; fictional sign art |
| **Improve** | Corrugated metal | `worn_corrugated_iron` (2k) + `rusty_painted_metal` on sheds, fences, lean-tos |
| **Improve** | Guardrail | `rusty_painted_metal` + `painted_metal_shutter` on rail/posts; bolts, posts, reflectors as geometry |
| **Improve** | Signs | Cleaner geometry, weathered paint, fictional Japanese-rural copy (no real brands) |
| **Improve** | Water | Flow/ripple/foam refinement (Blueprint Bin `water-surface-effects` idea for foam / downwind gate); reflective gutter and paddy water |
| **Replace** | Procedural leaf-card trees near the road | Replaced by scanned Poly Haven tree models with real branching and leaf geometry: `island_tree_01`, `island_tree_02`, `tree_small_02` (near/mid), `jacaranda_tree` (far, large). Procedural cards remain **only** for far backdrop LODs (or get replaced there by baked impostor atlases) |
| **Replace** | Procedural ground grass tufts near the road | Replaced by scanned `grass_medium_02` clumps, `grass_bermuda_01`, `fern_02`, with `nettle_plant`, `shrub_03`, `shrub_04` for wall bases / undergrowth |
| **Replace** | Procedural terracotta pots / stools at the shop | Replaced by real models: `potted_plant_01`, `potted_plant_02`, `plastic_stool` (Asia 3D Assets; `wooden_crate` optional) |
| **Replace** | Procedural rice cards | Upgraded with Asia 3D Assets hero rice models (`rice_growing`, `rice_plants`) where performance allows; keep card/LOD fallback at distance if instancing budget is exceeded |
| **Create** | Asset library | Master reusable library: material library (scanned PBR sets + future ambientCG fallback), model library (Poly Haven plants + Asia props, slot naming), environment / lighting presets, architecture kit, wind / audio systems |
| **Create** | Close-up QA capture tooling | Repeatable close-up capture (camera rigs + scripts on top of the Playwright tooling in `tools/`) to verify textures, geometry detail and provenance credits across assets |

---

## 6. Blueprint Bin techniques that inform this phase

All rows below were fetched as full guide JSON on 2026-12-28 from `https://blueprintbin.com/guides/<implementation id>.json` (HTTP 200; listed in `index.json` with `status: "Verified draft"`). Licence = upstream repository licence as reported by Blueprint Bin (a fact about the source, **not** permission to copy; all implementations must be original code). Techniques are grouped: the first eight are the most relevant, the remainder were also fetched and inform secondary decisions.

| Technique (id) | Guide fetched: repo @ commit, stack, upstream licence | Entry URL | Idea we can borrow (summary of the guide) | Use in this phase |
|---|---|---|---|---|
| **Grass and foliage rendering** (`grass-rendering`) | `maxliebscher/WeedsJS` @ ceb06436, JavaScript / Three.js TSL, MIT; also fetched `brunosimon/folio-2025` @ 70764a94, JavaScript, MIT | `https://blueprintbin.com/guides/grass-rendering--maxliebscher-weedsjs.json` ; `...--brunosimon-folio-2025.json` | WeedsJS: each tile keeps one stably ordered toroidal scatter of instances, moves roots with two analytic clump fields, and thins with distance by drawing a prefix of that order (density falls with squared distance, no reshuffle). Folio-2025: a fixed population of triangular blades wraps around a moving XZ centre and is shaped by terrain data, camera-facing and wind-bent per vertex. | Roadside grass scatter from `grass_medium_02` / `grass_bermuda_01`: dense near the path, thinning by prefix count toward distance, deterministic across reloads. We write our own instanced/vertex-shader code. |
| **Tree impostor capture** (`tree-impostor-capture`) | `SamG-Coder/ProcThreeTree` @ bbe13c79, Three.js, MIT; also fetched `VictorZakharov/threejs-nanites` @ 33a38f68, TypeScript, MIT and `SamG-Coder/SmartImposter` @ a38419b6 (ray-traced impostors, Rust/GLSL, MIT) | `https://blueprintbin.com/guides/tree-impostor-capture--samg-coder-procthreetree.json` ; `...--victorzakharov-threejs-nanites.json` | ProcThreeTree: render a tree orthographically from a grid of directions (default hemi-octahedral), one supersampled tile at a time, into a two-texture atlas (e.g. 12x12 tiles of 128 px, SS 2 -> 1536 px atlas, ~18 MB RGBA8); a camera-facing card trimmed to the outline samples it through a lookup texture in the vertex shader. threejs-nanites: bake four elevation rings (0/30/60/90 deg) into albedo + normal atlases and draw far trees as relit quads that blend two elevations and cross-fade with geometry by complementary dither (cost: e.g. 9 tree types -> 4608x1024 atlas, ~36 MiB RGBA16F per atlas). | Far backdrop LOD beyond the scanned trees, replacing remaining procedural leaf cards: bake atlases offline for `island_tree_01`, `island_tree_02`, `jacaranda_tree` (far backdrop only) and `tree_small_02`. If the far backdrop must respond to the present/memory sun colour, the albedo+normal elevation-atlas variant (threejs-nanites) is the better fit; ProcThreeTree is capture-only and its guide notes it does not detail relighting, received shadows or wind on the card. |
| **Scatter chunk LOD** (`scatter-chunk-lod`) | `NicoZweifel/bevy_feronia` @ 49de7b61, Rust, Apache-2.0 | `https://blueprintbin.com/guides/scatter-chunk-lod--nicozweifel-bevy-feronia.json` | Divide a scatter area into a fixed grid of chunks that split near the viewer and merge when left behind, with per-level density (defaults 1.0 / 0.2 / 0.1 / 0.0 at distances 30 / 90 / 270) and thresholds padded by the child radius + a small buffer plus a 5% fade to prevent flicker at boundaries. | CPU-side grass/shrub/fern scatter for the verges and paddy edges: fewer instances and cheaper LODs with distance, hysteresis so the player walking the road never sees popping. |
| **Paged wind field** (`paged-wind-field`) | `NicoZweifel/bevy_feronia` @ 49de7b61, Rust / WESL, Apache-2.0 | `https://blueprintbin.com/guides/paged-wind-field--nicozweifel-bevy-feronia.json` | Wind as a sparse GPU velocity field around the focus: 16-cubed-texel pages borrowed through a relocatable page table (defaults: 5x3x5 box = 75 pages, 4 B/texel, 1.23 MB per pool), rewritten every frame by compute and sampled trilinearly by world position. | We do not port compute pages to WebGL2. Borrow the low-cost essence: one shared low-resolution world-space wind texture/function (direction + strength + gusts) sampled by all foliage materials so trees, grass and bamboo sway coherently, with localised gust zones near the camera. |
| **Atmospheric height fog** (`atmospheric-height-fog`) | `TokisanGames/Sky3D` @ 6924a090, Godot shader / GDScript, no upstream licence declared (`null`) | `https://blueprintbin.com/guides/atmospheric-height-fog--tokisangames-sky3d.json` | A depth-reconstructed fullscreen pass computes ray length and direction per pixel, then composites exponential height fog whose opacity depends on elevation and ray length and whose colour comes from sun- and moon-dependent scattering (with a horizon-ray guard for the sea-level intersection). | Upgrade the retained sky/lighting system's fog in the post-processing composite: analytic height fog (thicker in the paddies, thinner on the mountain silhouettes) tinted by the sun direction, for both the present afternoon and the warmer memory palette. Written from the maths, no Godot code. |
| **Ambient occlusion** (`ambient-occlusion`) | `N8python/n8ao` @ d86b3e5c, JavaScript, CC0-1.0; also listed: `GameTechDev/XeGTAO` (MIT) | `https://blueprintbin.com/guides/ambient-occlusion--n8python-n8ao.json` | Estimate visibility per pixel from projected hemisphere probes, denoise in a small pass, and accumulate a finite history while the camera matrices are unchanged; defaults N=16 probes (high N=64), radius 5 scene units. Warning: history must be invalidated when geometry changes without camera movement, or it ghosts. | Contact darkening at wall bases, under eaves, in gutters and beneath the shop awning, which sells scanned PBR detail. N8AO is CC0 and JS, so it could be evaluated as a dependency later; for now the guide informs an original lightweight AO or baked vertex/AO-map approach. |
| **Shadow maps** (`shadow-maps`) | `google/filament` @ e0f90eb5, C++ / FS, Apache-2.0; also listed `TheRealMJP/Shadows` (MIT), etc. | `https://blueprintbin.com/guides/shadow-maps--google-filament.json` | Pack directional cascades and spot/point views into texture-array atlas layers, stabilise directional cascade projections on a texel grid so edges do not swim as the camera moves, and choose depth comparison or filtered exponential moments per receiver (PCF 1/4 taps, EVSM). | Keep the retained lighting system stable during first-person walking: texel-snapped sun shadow frustum around the player, cascade choice for near road details vs. house/tree mid-range, alpha-tested leaf geometry in the shadow pass. Concepts only (no JS library). |
| **Water surface effects** (`water-surface-effects`) | `directed-games/directed-ocean` @ c34cef7b, JavaScript, MIT; also listed `ivanfioravanti/open-water-webgpu`, `owenyuwono/poseidon`, `SebLague/Fluid-Sim`, etc. | `https://blueprintbin.com/guides/water-surface-effects--directed-games-directed-ocean.json` | Take the smaller eigenvalue of the horizontal displacement Jacobian to find where choppy flow compresses the surface, keep that in an advected, exponentially decaying history per cascade, gate by wind-facing normal, and break it into lace with a baked Worley/value-noise foam texture. | Irrigation channel / gutter flow now and the Scene 05 river later: a cheap flow-map + Jacobian-style compression foam for gutter water rather than a full FFT ocean. |
| Volumetric clouds (`volumetric-clouds`) | `Onyro/onyro-tools` @ 62c0fc01, JavaScript, MIT | `https://blueprintbin.com/guides/volumetric-clouds--onyro-onyro-tools.json` | Analytic per-cell ellipsoid "towers" give an approximate distance field for ray skipping, plus Worley lobes/erosion and a half-resolution march with temporal resolve and a small cloud shadow map. | Later wave (summer cumulus are iconic for the sky): heavy for this phase; retain the current sky shader and revisit only if cloud quality becomes the limiting factor. |
| Sky and atmospheric scattering (`atmospheric-scattering`) | `takram-design-engineering/three-geospatial` @ b012ad06, TypeScript / GLSL, MIT | `https://blueprintbin.com/guides/atmospheric-scattering--takram-design-engineering-three-geospatial.json` | Build transmittance / irradiance / scattering LUTs in resumable GPU slices (Bruneton-style) and recover sky radiance and camera-to-surface aerial perspective by lookup; default volumes are large (256x128x32, tens of MB). | Later wave for mountain-ring aerial perspective and physically based sky colour; too heavy for the retained sky system in this phase. |
| Mesh LOD and virtual geometry (`mesh-lod-virtual-geometry`) | `zeux/meshoptimizer` @ 67a14bf4, C++, MIT | `https://blueprintbin.com/guides/mesh-lod-virtual-geometry--zeux-meshoptimizer.json` | Pass-based quadric edge-collapse simplifier: error from position plus attribute quadrics, vertex classes lock borders and UV/normal seams; failure modes include cracks at seams, nothing simplifying on faceted meshes, and shrinking borders. | Informs `gltf-transform simplify` settings for trees/clumps: preserve UV seams and borders, check for cracks/holes after decimation, and produce per-slot LOD ratios with measured visual checks. |
| Procedural tree growth (`procedural-tree-growth`) | `dgreenheck/ez-tree` @ dcf309bd, JavaScript, MIT | `https://blueprintbin.com/guides/procedural-tree-growth--dgreenheck-ez-tree.json` | Grow branch frames and leaf placements once from a single seeded random stream; mesh every LOD from the stored skeleton without new random draws so all levels share the same silhouette. | Only if a procedural backdrop tree remains after the scanned-tree replacement (e.g. distant forest wall): generate LODs from one skeleton. Primary trees are scanned Poly Haven models. |
| Mesh texture baking (`mesh-texture-baking`) | `EL4CTEO/blender-skills` @ d26a1324, Python (Blender/Cycles), MIT | `https://blueprintbin.com/guides/mesh-texture-baking--el4cteo-blender-skills.json` | Bake material inputs through emission (Base Color, Metallic, Alpha) and derive curvature from normal-map R/G or Pointiness, then restore the temporary node graph; defaults 2048 px, 64 samples, 16-texel margin. | Optional Blender step for baking detail from high-poly procedural or kit-bashed parts (shop awning, bicycle parts, gutters) into our own maps if needed; not a source of textures. |
| Spatial audio (`spatial-audio`) / Audio mixer (`audio-mixer`) | `kcat/openal-soft` @ c240aa6d (C++, no licence declared); `jarikomppa/soloud` @ e82fd32c (C++, no licence declared) | `https://blueprintbin.com/guides/spatial-audio--kcat-openal-soft.json` ; `.../audio-mixer--jarikomppa-soloud.json` | OpenAL Soft: HRIR blending and ambisonic decoding - too heavy for WebAudio. SoLoud: a shared voice budget that skips mixing inaudible voices and renders filterable buses into parents. | Audio pass only: borrow the voice-budget idea (cap simultaneous cicada/wind emitters, cull inaudible ones) on top of WebAudio; no HRTF engine port. |
| Low-overhead frame profiler (`frame-profiler-instrumentation`) | `EmbarkStudios/puffin` @ 65e2bfe6, Rust, Apache-2.0; also listed `wolfpld/tracy` | `https://blueprintbin.com/guides/frame-profiler-instrumentation--embarkstudios-puffin.json` | Record nested scope timings into a thread-local buffer behind a cheap enabled flag, submit a completed root tree at an explicit frame boundary, and drain batches per frame; about 31 bytes per scope plus payload. | Dev-only instrumentation (toggled off by default) around scene update / scatter update / render / postfx to verify the asset upgrade stays within frame budget; `performance.now()` scopes, not a dependency. |

**Index-only / not fetched in depth:** the manifest also lists `mesh-lod-virtual-geometry` alternatives (three-nanite, bevy, three.js meshlets, niagara), `grass-rendering` alternatives (`corporateshark/lightweightvk_ai`, `gokayfem/glsl-studies`, `NicoZweifel/bevy_feronia`), `tree-impostor-capture` alternatives (`Onyro/onyro-tools`, `FrogCosmonaut/cosmo_tree_gen`, `software-mansion/typegpu-kit`, `corporateshark/lightweightvk_ai`), `shadow-maps` alternatives (mote, spark-shadow, TheRealMJP/Shadows), and `water-surface-effects` alternatives listed above. They were read only as `index.json` summaries, not full guides. In total **19 guide files** were fetched in full (every valid guide id attempted returned HTTP 200; one earlier 404 was my own mistyped id - guide ids concatenate the slugged GitHub owner and repo, e.g. `victorzakharov`, not `victor-zakharov`).

**Honest limits of this section.** (1) Guides are marked "Verified draft" and pipeline-origin; I read summaries, mechanisms, integration notes, costs and risks from the public JSON, not every cited source file. (2) Numbers quoted (defaults, atlas sizes, page counts) are the guide author's description of the upstream source, not our own benchmarks. (3) Nothing here has been implemented or benchmarked in this repo yet.

---

## 7. Open questions and next wave

1. **Material switch and texel budget.** Which Scene 01 surfaces move to scanned 2k/1k maps first, and what is the GPU texture memory ceiling? 25 sets are downloaded (11 at 2k, 14 at 1k); confirm which need 2k, whether to compress (KTX2/Basis or WebP) and whether `rough_linen` tiles acceptably at 271 mm or needs triplanar/large-scale blending.
2. **Tree polygon budget and LOD chain.** Source trees are 0.3 M-4.65 M triangles (44-205 MB glTF). Define target triangle counts for near / mid / far LODs per tree slot, whether `jacaranda_tree` (24 m, 205 MB source) is used at all in Scene 01 or only as far backdrop, and whether far backdrop uses decimated meshes or baked impostor atlases (Blueprint Bin `tree-impostor-capture`). Blender (or headless three.js) would be needed for offline atlas baking.
3. **Asia 3D Assets `hero_web.glb` verification.** Triangle counts of the author's `hero_web` files are not published (`hero.json` lists only 1k-8k hero tris: 132,712 / 1,017,968 / 442,998 / 18,598). Measure the downloaded GLBs, inspect them visually, decide instancing limits for `rice_plants` (hero source 1.02 M tris) across paddies, and pin the release assets / commit hash + checksums. Decide whether to add `wooden_crate` and `potted_plant` `hero_web.glb` (1.5 MB / 2.5 MB) to the shop props.
4. **Credit surfaces.** Decide where the credits UI lives (start screen link, pause menu, separate credits panel) and add the `docs/licenses/ATTRIBUTION.md` block to `README.md`; include a short "No AI-generated imagery" provenance note.
5. **Wind and grass implementation choice.** Pick between a lightweight vertex-shader wind shared texture (paged-wind-field essence), the grass-rendering thinning law, and the scatter chunk-LOD structure; benchmark against the frame budget with the dev profiler idea before committing.
6. **Fog / AO / shadows in the retained sky and lighting system.** Height fog and texel-stable shadow cascades are candidates; AO (N8AO CC0 as dependency vs. in-house/baked) needs an early test because the memory sequence swaps geometry and would need history invalidation.
7. **Audio.** CC0 field recordings are being investigated separately; no audio is included or attributed yet. Any recording must carry a recorded source URL and licence before use.
8. **ambientCG fallback.** First fallback for materials Poly Haven lacks (e.g. very specific road markings, tatami, roof variants); download via API Zips, CC0. Not needed for Scene 01 today.
9. **Fab / Megascans policy question.** Megascans is free on Fab since 2026-11-05, but account-bound and under the Fab Standard License (no standalone redistribution), so it cannot go into the public repo as raw files. If hero assets are later considered indispensable, the lead must decide on hosting/licence policy first; default is not to use.
10. **Next-wave scenes (library reuse).** The Poly Haven API index (seen during this audit, **not yet individually verified or downloaded**) lists further candidates worth auditing for later scenes: `tatami_mat`, `tatami_mat_borderless`, `japanese_stone_wall`, `japanese_sycamore`, `japanese_camphor_bark`, `japanese_cedar_bark`, `japanese_hackberry_bark`, `chinese_cedar_bark` (textures); `pine_tree_01`, `fir_tree_01`, `fir_sapling`, `pine_sapling_small/medium`, `planter_pot_clay`, `planter_box_01..03`, `modular_electricity_poles`, `street_lamp_01/02`, `water_manhole_cover`, `tree_stump_01/02`, `moss_01`, `weed_plant_02`, `dandelion_01`, `bark_debris_01`, `dead_tree_trunk`, `pine_roots`, `potted_plant_04`, `anthurium_botany_01`, `calathea_orbifolia_01` (models). Each needs the same manifest treatment (author, polycount, res, role) before use.
11. **Blueprint Bin usage hygiene.** Guide files are addressed by `<technique>--<slug(repo)>[--<slug(variant)>]` exactly as listed in `index.json` (a hand-shortened id returns 404 JSON); re-check `index.json` before relying on guide ids, and treat guides as secondary descriptions (the site itself recommends reading the pinned upstream source). Its MCP endpoint (`/api/mcp`, advertised in `/llms.txt`) was not tested.

---

## Appendix - verification log (2026-12-28)

| Check | Result |
|---|---|
| `curl.exe` `https://t.co/XBuBfT30HA` | 301 -> `https://github.com/PandhuWibowo/asia-3d-assets` -> 200 |
| `curl.exe` `https://t.co/nbFILmyw0Z` | 301 -> `https://blueprintbin.com/browse` -> 200 |
| GitHub API repo / license / releases / tree for `PandhuWibowo/asia-3d-assets` | 200; CC-BY-4.0; `hero` release 745 assets (34,366 MB); tree 2,741 entries; repo created 2026-12-25 |
| `raw.githubusercontent.com/.../info.json`, `hero.json`, `CATALOG.md`, `CREDITS.md`, `tools/LICENSE` | 200 |
| `HEAD` (follow redirects) of 6 `hero_web.glb` release URLs | 200 each (4 in downloader + 2 optional) |
| `https://blueprintbin.com/index.json` | 200, 533,986 bytes; 264 techniques / 482 specs / 22 packs / 21 goals |
| `https://blueprintbin.com/guides/<id>.json` for 19 valid ids | 19 of 19 HTTP 200; guide files 10-28 KB (one mistyped id returned 404, then fetched correctly) |
| `https://blueprintbin.com/llms.txt`, `/docs/start.md`, `/docs/guides.md`, `/format.mjs`, `/config.js` | 200 |
| GitHub API `portons/blueprintbin` | 200; MIT; 37 stars |
| Poly Haven API counts and files API | textures 878, models 522, HDRI 1,088; all 25 texture sets x 4 maps and 12 glTF 1k packages present |
| `https://polyhaven.com/a/<id>` for all 37 ids | 200 each |
| `https://polyhaven.com/license` | 200; CC0 text confirmed |
| ambientCG API (`full_json`) and docs | 200; Material 2075, Atlas 61, Decal 127, Substance 214, HDRI 441, Terrain 5; CC0 1.0 licence page confirmed |
| `https://quixel.com/news/update-megascans-are-going-free-again` | 200; dated 2026-11-05; "making the full Quixel Megascans library free on Fab" |
| `https://www.fab.com/eula` | 200; Standard License summary text confirmed |
| `https://sketchfab.com/developers/download-api/guidelines` | 200; "Downloading models requires users to be authenticated with a Sketchfab account" |
| `https://fonts.googleapis.com/css2?family=Cormorant+Garamond...&family=Inter...` and both Google Fonts licence pages | 200 |
| `node_modules` licence fields | three 0.188.0 MIT; vite 7.3.8 MIT; playwright-core 1.66.1 Apache-2.0; @gltf-transform/cli 4.5.1 MIT |
| `creativecommons.org/licenses/by/4.0/legalcode.txt`, `.../zero/1.0/legalcode.txt` | 200; saved to `docs/licenses/CC-BY-4.0.txt`, `docs/licenses/CC0-1.0.txt` |

---

## Addendum — Revision 2 (2026-12-29)

This revision adds native Japanese vegetation species, production-tests the architecture kit and refines hero assets. Provenance updates:

### New Poly Haven models selected (CC0, 1K textures, optimised with the same pipeline)

| Slot | Poly Haven id | Source tris | Shipped LOD tris | Role |
|---|---|---:|---|---|
| `tree_fir_01` | `fir_tree_01` | 6,982,937 | 248,581 / 83,953 / 21,962 | Tall conifer (18.9 m) — Japanese cedar/sugi-like sentinels and backdrop; split into three sub-trees (fir_a/b/c) |
| `tree_pine_sapling` | `pine_sapling_small` | 398,144 | 130,114 / 41,850 / 10,642 | Young pine scaled 3.9–4.2× into 4.1–5.1 m Japanese red pine (matsu) accents |

Source files: https://polyhaven.com/a/fir_tree_01 and https://polyhaven.com/a/pine_sapling_small (downloaded by `tools/assets/fetch_assets.mjs`, converted by `tools/assets/optimize_models.mjs`). Together with the original selection the library now ships **25 scanned PBR texture sets** and **18 model slots** (14 Poly Haven + 4 Asia 3D Assets).

### Additional source investigated: floraZia / ffish.asia (CC0 Japanese botanical models)

A web search for CC0 scanned Japanese trees surfaced the floraZia.com / ffish.asia collection on Sketchfab (CC0 models of ケヤキ *Zelkova serrata*, クスノキ *Cinnamomum camphora*, ソメイヨシノ / ヤマザクラ cherry, etc., e.g. https://sketchfab.com/ffishAsia-and-floraZia). The models are CC0, but Sketchfab downloads require an authenticated Sketchfab account (no anonymous direct download); florazia.com itself exposes specimen/DNA records, not downloadable glTF files. **Verdict:** not integrated automatically; recorded as the preferred manual source if the team later wants species-accurate keyaki/camphora/sakura hero trees. Current tree diversity is achieved with Poly Haven broadleaf scans plus the two new conifer species and densified leaf-copy canopies.

### Rejected candidates in this pass

- `pine_tree_01` (Poly Haven, 17.4 M tris, ~905 MB source bin) — too heavy to download/optimise for the marginal gain over `fir_tree_01` + scaled `pine_sapling_small`.
- `searsia_burchellii/lucida`, `quiver_tree_*` (dry South-African species) — not appropriate for a humid Japanese summer.
- `pachira_aquatica_01`, `anthurium_botany_01` (tropical houseplants) — not roadside/garden species.

### Audio (already shipped in the first upgrade pass, re-verified in revision 2)

The six Wikimedia Commons recordings listed in `docs/licenses/AUDIO_ATTRIBUTION.md` are shipped in `public/assets/audio/` and were re-captured in a visible Chromium window with the system audio output (`tools/audio_capture.mjs`, `docs/audio/scene01_soundscape.webm`, `docs/audio/audio_capture.json`). See `docs/08-upgrade-report.md` §Second pass for the measured levels.


## R4 asset additions (2026-12-30)

See docs/r4/04-assets-and-tools.md for the complete R4 source/licence table (new Poly Haven CC0 models/textures, Blender-built Japanese trees, Sculta-built stone lantern, generated leaf/splat textures) and docs/r4/01-asset-quality-audit.md for the per-asset inspection decisions.

