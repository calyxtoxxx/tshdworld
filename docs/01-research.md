# Milestone 1 · Reference Research

**Project:** THE SUMMER WE LEFT BEHIND — immersive photorealistic Three.js memory world
**Scope of this document:** reference research for the village vertical slice (Scene 01, Village Entrance, and its bicycle memory) and the connected world it will grow into.
**Status:** Milestone 1 (research & layout). Research is complete for Scene 01; references for Scenes 02–08 are collected here as planning input only.
**Default date for "current":** 2026-12-28.
**Companion documents:** `02-world-layout.md` (where things are), `03-tech-audit.md` (how they are built), `04-visual-direction.md` (how they should look).

> **Method.** All photographic and factual sources below came back from live web searches on 2026-12-28. No URL is hand-typed from memory. Japanese-language technical pages are cited for standards and dimensions; Wikimedia Commons, Unsplash, Pexels and PAKUTASO pages are cited for what the world actually looks like. Commons file pages must still be checked individually for licence and attribution before any pixels are reused (see `03-tech-audit.md` §6).

```
STATUS LEGEND (shared by all Milestone 1 docs)
  [built]     verified in the repository today (src/core/*, src/world/terrain.js)
  [slice]     part of the vertical slice delivered with this milestone (vegetation, buildings,
              props, bicycle, memory, soundscape, main) — all browser-verified
  [planned]   designed and placed on the map, not implemented
```

---

## 1. Creative frame & rules

**One sentence:** a quiet Japanese country village on a midsummer afternoon, seen by someone who came back after a long time, where the only trace of Jay and Sunghoon is what the place remembers.

### 1.1 The rules

| # | Rule | What it means in the build | Fails if… |
|---|------|----------------------------|-----------|
| R1 | **The world is the main attraction.** | Every scene must be worth standing in with no UI and no objective: road, gutters, wall, paddies, poles and wires carry the first impression. Memory is a layer on top, never a replacement for the place. | A scene only "works" while a memory plays or a prompt is visible. |
| R2 | **Jay and Sunghoon exist only inside memories.** | No present-day NPCs, no ghost outlines, no portraits in the HUD. They appear as silhouettes / moving figures with bicycles / hands or shoulders in frame, inside the warm-graded cinematic layer, and nowhere else. | A figure is visible in present time, or a present-day prop is labelled with their name. |
| R3 | **Present-day is empty, not abandoned.** | Emptiness is signalled by *use without people*: swept gutters, a parked bicycle, a stocked vending machine, mown bunds, a shop with its shutter half up, water in the paddies. No broken glass, no collapse, no "20 years later" vines. | The village reads as ruins, disaster area, or post-apocalypse. |
| R4 | **Lived-in, ordinary, recent.** | Wear is weather, not decay: sun-bleached asphalt, algae at the base of concrete, rust streaks under brackets, dust on a vending machine's lower skirt. | Every surface is uniformly rusty/grungy, or uniformly clean. |
| R5 | **Restraint over spectacle.** | The strongest effect allowed is afternoon light and real-world composition. Bloom is subtle, fog is thin, heat shimmer is a hint. | Lens flares, heavy god-rays, neon, giant moons, particle fireflies in daylight. |
| R6 | **Memory is revisiting, not a level.** | Entering a memory re-uses the real environment with the memory palette, letterbox and diegetic sound; leaving returns to the exact present pose, lighting and audio state. | A memory teleports to a separate diorama or changes geometry between present and memory. |
| R7 | **Ambiguity is deliberate (Scene 06).** | The forest memory ends on a small unexplained detail (a sound, a displacement, a second set of footprints). No creature, no jump scare, no generic monster. | Horror iconography or an explained supernatural entity. |
| R8 | **No AI-generated imagery, ever.** | Textures are procedural (canvas + tileable noise → albedo / normal / roughness). Geometry is procedural. Later hero assets come from Blender, licensed scans, or licensed photography. | Any generated image, "AI-upscaled" texture or synthetic stock enters the repo. |

### 1.2 Tone anchors

- *The Summer Hikaru Died* is a reference for **atmosphere, not plot**: midsummer heat, cicada saturation, a familiar village made slightly too still, tenderness under unease. No body horror, no manga iconography, no characters copied.
- The emotional register is **nostalgic, sun-heavy, unhurried, bittersweet**. The final scene (08) should feel like the light just before the day ends, with nothing dramatic said.

---

## 2. Photographic & factual references

**Count: 78 reference links** (78 unique URLs), each returned by a live web search on 2026-12-28. Each entry: **ID · source — title · URL · what it informs.** "Photo" = visual reference; "Standard" = dimension, code or engineering fact; "Editorial" = cultural/seasonal context; "Engine" = API reference used in docs 03–04.

### A. Road, gutters, walls & rural streetscape

| ID | Source — title | URL | Informs |
|----|----------------|-----|---------|
| A1 | Wikimedia Commons — File:Concrete-block,japan.JPG | https://commons.wikimedia.org/wiki/File:Concrete-block,japan.JPG | Real unfilled CMU wall in Japan: block proportion, mortar recess, grey-green weathering. |
| A2 | Pexels — Rural Mountain Road in Nakatsugawa, Japan | https://www.pexels.com/photo/rural-mountain-road-in-nakatsugawa-japan-34580342 | Narrow rural asphalt, canopy overhang, how the road edge dissolves into vegetation. |
| A3 | Pexels — Japanese Countryside with Rice Fields and Houses | http://www.pexels.com/photo/japanese-countryside-with-rice-fields-and-houses-32063338 | Road–paddy–house relationship at eye level; where utility poles sit relative to the lane. |
| A4 | Pexels — Japanese Rural Residential Area with Rice Fields | http://www.pexels.com/photo/japanese-rural-residential-area-with-rice-fields-32063683 | How close houses sit to paddies without a sidewalk; roof and wall silhouettes. |
| A5 | Unsplash — Rural landscape with car on road, rice paddies, and houses | https://unsplash.com/photos/rural-landscape-with-car-on-road-rice-paddies-and-houses-tgsTAO8MxEQ | Car-to-road scale, flat valley composition, horizon line height. |
| A6 | Pexels — Aerial View of a Road and Rice Fields | https://www.pexels.com/photo/aerial-view-of-a-road-and-rice-fields-20370624 | Plot geometry: bund grid, lane width vs. paddy size, how the road threads between plots. |
| A7 | e-Gov 法令検索 — 道路構造令 (Road Structure Ordinance) | https://laws.e-gov.go.jp/law/345CO0000000320?occasion_date=20260801 | Statutory lane widths by road class; basis for the 4 m rural-lane figure. |
| A8 | 伊勢崎市道路構造条例 | https://www.city.isesaki.lg.jp/section/d1w_reiki/H424901010038/H424901010038_j.html | Municipal example: type 3 class 5 / type 4 class 4 lanes standardised at 4.0 m (3.0 m only by exception). |
| A9 | 国土交通省 — 道路構造令について（1） (PDF) | https://www.mlit.go.jp/road/sign/pdf/kouzourei_full.pdf | Lane-width table by class (3.0–3.5 m) and shoulder allowances for rural roads. |
| A10 | 郡家コンクリート工業 — かんたん側溝（U型側溝） | https://kooge.co/ready-made/32 | U-shaped concrete side gutter: open vs. slotted-lid variants and why lids are used at driveways. |
| A11 | 兵庫県コンクリート製品協会 — 上ふた式側溝 | https://hyogo-cpa.org/c/c04/c04m13/ | Covered U-gutter (traffic-bearing) — grate detail, frame flush with asphalt. |
| A12 | 兵庫県コンクリート製品協会 — 落ちふた式側溝 | https://hyogo-cpa.org/c/c04/c04m14/ | Open U-gutter with drop-in grating: the everyday "road edge with steel bars" look. |
| A13 | 農林水産省 — 8.3 構造 (PDF) | https://www.maff.go.jp/j/nousin/attach/pdf/noudou-17.pdf | Official note that U-shaped gutters and lids follow JIS A 5372 / MLIT standard designs; covers load classes. |
| A14 | ふり～つ～る — ブロックの寸法・規格一覧 | https://freetool.run-digital.com/tools/block-size | JIS basic block 390 × 190 mm, thicknesses 100/120/150/190 mm, module 400 × 200 mm including joints. |
| A15 | スペック早見表 — コンクリートブロック 寸法・規格 早見表 | https://hayamihyou.net/concrete-block | Confirms JIS A 5406 module dimensions and tolerances for hollow blocks. |
| A16 | マチダコーポレーション — 素地ブロック（スタンダードブロック） | http://www.machidacorp.co.jp/product_i/c01/standardblock | Manufacturer product table (length × width × height in mm) cross-checking 390 × 190 × 120. |

### B. Utility poles & wires

| ID | Source — title | URL | Informs |
|----|----------------|-----|---------|
| B1 | Wikimedia Commons — Category:Utility poles in Japan | https://commons.wikimedia.org/wiki/Category:Utility_poles_in_Japan | Visual variety of concrete poles: crossarms, transformers, guy wires, signage bands, ad placards. |
| B2 | Wikimedia Commons — File:Japan's Oldest Concrete Utility Pole.jpg | https://commons.wikimedia.org/wiki/File:Japan's_Oldest_Concrete_Utility_Pole.jpg | Tapered concrete pole silhouette and surface weathering close up. |
| B3 | Wikimedia Commons — File:Hakodate-Concrete-Utility-Pole.jpg | https://commons.wikimedia.org/wiki/File:Hakodate-Concrete-Utility-Pole.jpg | Pole fittings at the top: insulators, brackets, cable bundles, number plate. |
| B4 | Unsplash — A street with power lines leading to a distant mountain | https://unsplash.com/photos/a-street-with-power-lines-leading-to-a-distant-mountain-80nE2_B_neY | The read of wires against sky and mountain: how a few catenary lines pull the eye north. |
| B5 | Unsplash — Utility poles and buildings in Japan | https://unsplash.com/photos/utility-poles-and-buildings-in-japan-PY6qUZ5M-os | Wire density in a built-up frame vs. the much sparser rural single-pole line we want. |
| B6 | 距離の森 — 電柱トリビア（電柱間の距離） | https://kyorio.com/trivia/utility-pole | States poles are typically placed about 30–50 m apart. |
| B7 | 電柱図鑑 — 電柱の高さは何メートル？柱長10〜16mの標準と間隔 | https://denchu-zukan.com/komarigoto/takasa-to-kankaku | Common pole lengths ~10–16 m; cites a utility's 40–50 m standard span for high/low-voltage lines. |
| B8 | 日本コンクリート工業 — ポール 製品情報 | https://www.ncic.co.jp/products/pole/info.html | Manufacturer range: 6–17 m overall length, top diameter 120–220 mm; gives the taper ratio. |

### C. Houses, roofs & engawa

| ID | Source — title | URL | Informs |
|----|----------------|-----|---------|
| C1 | Wikimedia Commons — File:Japanese House - Engawa.jpg | https://commons.wikimedia.org/wiki/File:Japanese_House_-_Engawa.jpg | Engawa boards, edge beam, sliding glass/storm doors behind, garden threshold in front. |
| C2 | Wikimedia Commons — File:Garden and engawa in Japan (158).jpg | https://commons.wikimedia.org/wiki/File:Garden_and_engawa_in_Japan_(158).jpg | View *from* a tatami room across the engawa into a small garden — the framing for Scene 07. |
| C3 | Wikimedia Commons — Category:Vernacular architecture of Japan | https://commons.wikimedia.org/wiki/Category:Vernacular_architecture_of_Japan | Survey set of ordinary houses: plaster + dark timber + kawara combinations, additions, carports. |
| C4 | Wikimedia Commons — File:Old Japanese houses Museum Shirakawa.JPG | https://commons.wikimedia.org/wiki/File:Old_Japanese_houses_Museum_Shirakawa.JPG | Timber-and-plaster wall layering and deep eaves on a preserved farmhouse. |
| C5 | Unsplash — Traditional japanese house amidst rice fields and hills | https://unsplash.com/photos/traditional-japanese-house-amidst-rice-fields-and-hills-ZKOc8X7R_EA | Farmhouse grain and roof mass seen from the paddy edge (note: autumn light, not ours). |
| C6 | 鶴弥（三州瓦）— 屋根勾配 | https://www.try110.com/kawara/blog/entry-5028.html | Tiles-maker classification: "standard" kawara pitch 4–5.5 sun (21.8°–28.8°), steep above 5.5 sun. |
| C7 | コンクルー — 4寸勾配は何度？（角度21.8°） | https://www.concrew.co.jp/tools/slope-calculator/sun/4 | Confirms the sun-pitch conversion: 4 sun = rise 4 per 10 run = 21.8°. |
| C8 | Wikipedia — Engawa | https://en.wikipedia.org/wiki/Engawa | Definition and typical construction/role of the veranda strip between tatami room and garden. |
| C9 | NAJGA — Japanese Garden Handbook, Ch. 34: The Architectural Interface | https://najga.org/japanese-gardens-the-architectural-interface | Engawa usually about 1 m wide, untreated fine-grained boards, covered by overhanging eaves. |
| C10 | Highlighting Japan (Gov. of Japan) — The Merits of Traditional Japanese Houses: A Perspective from the Engawa | https://www.gov-online.go.jp/eng/publicity/book/hlj/html/201811/201811_06_en.html | Cultural reading of the engawa as the inside/outside threshold; supports how Scene 07 frames the garden. |

### D. Vending machine, shop & roadside commerce

| ID | Source — title | URL | Informs |
|----|----------------|-----|---------|
| D1 | Wikimedia Commons — File:Japanese vending machines (DSCN0712).jpg | https://commons.wikimedia.org/wiki/File:Japanese_vending_machines_(DSCN0712).jpg | Front elevation: display window rows, coin panel, delivery flap, lower skirt stain. |
| D2 | Wikimedia Commons — Category:Vending machines in Japan | https://commons.wikimedia.org/wiki/Category:Vending_machines_in_Japan | Range of machine types and placements (single unit against a wall, pairs in a nook). |
| D3 | ダイドードリンコ — 自動販売機の高さは何cm？ | https://www.dydo.co.jp/jihankiconsul/column/detail/column_121.html | Industry standard heights 183 cm or 207 cm, 183 cm dominant; feet sit on a base slab. |
| D4 | サントリー — 標準型自動販売機のサイズ・大きさ・収容本数 | https://www.suntory.co.jp/softdrink/jihanki/vending-machine/standard | Manufacturer standard-machine dimensions and can/bottle capacity for display-row counts. |
| D5 | じはんきプレス — 自販機の設置スペース・寸法完全ガイド | https://jihanki.club/articles/vending-machine-size-dimensions-guide | Typical sizes: ~580–700 mm wide (slim) to ~1,000–1,190 mm (standard), 670–850 mm deep, ~1,830 mm tall. |
| D6 | Wikimedia Commons — File:Syokusenkan-Taiyo Yui-Kambara shop.jpg | https://commons.wikimedia.org/wiki/File:Syokusenkan-Taiyo_Yui-Kambara_shop.jpg | Small rural shopfront: shallow awning, signage band, goods spilling to the roadside. |
| D7 | Wikimedia Commons — File:Japanese Storefront.jpg | https://commons.wikimedia.org/wiki/File:Japanese_Storefront.jpg | Older timber/plaster storefront proportions for the single-storey shop in Scene 04. |

### E. Rice fields & irrigation

| ID | Source — title | URL | Informs |
|----|----------------|-----|---------|
| E1 | Wikimedia Commons — Category:Paddy fields in Japan | https://commons.wikimedia.org/wiki/Category:Paddy_fields_in_Japan | Seasonal range of paddies; bund treatment; how water reads as a pale mirror under bright sky. |
| E2 | Wikimedia Commons — File:Oyama Senmaida in Summer.JPG | https://commons.wikimedia.org/wiki/File:Oyama_Senmaida_in_Summer.JPG | July paddy green, water sheen, edge planting and mountain backdrop. |
| E3 | Wikimedia Commons — File:Satoyama landscape near Hida, Gifu.jpg | https://commons.wikimedia.org/wiki/File:Satoyama_landscape_near_Hida,_Gifu.jpg | The satoyama composite: paddies at the valley floor, forested slope behind, haze on ridges. |
| E4 | Wikimedia Commons — Category:Irrigation canals in Japan | https://commons.wikimedia.org/wiki/Category:Irrigation_canals_in_Japan | Lined and concrete channels, slab footbridges, how channels run parallel to the lane. |
| E5 | IRRI Rice Knowledge Bank — Water management | http://www.knowledgebank.irri.org/step-by-step-production/growth/water-management?print=1&tmpl=component-category | Bunds at least ~20 cm high to avoid overtopping; low spillway levees keep ponded depth around 5–10 cm. |
| E6 | IRRI Rice Knowledge Bank — How to construct bunds | http://www.knowledgebank.irri.org/step-by-step-production/pre-planting/land-preparation/how-to-construct-bunds | Bund construction and 3–5 cm spillway setting; justifies narrow earth ridges between plots. |
| E7 | PAKUTASO — Shimoshimoakasaka Terraced Rice Fields with Water Reflection | https://www.pakutaso.com/en/20250306076700.html | Early-summer flooded paddy reflections; sky-to-water colour relationship. |
| E8 | PAKUTASO — Koshibaru River from Edo Bridge, Tachiarai | https://www.pakutaso.com/en/20161108330post-9673.html | Rural river next to farmland: low banks, bridge railing, river width read from a bridge. |

### F. Vegetation, forest, river & mountains

| ID | Source — title | URL | Informs |
|----|----------------|-----|---------|
| F1 | Wikimedia Commons — Category:Satoyama | https://commons.wikimedia.org/wiki/Category:Satoyama | Mixed satoyama vegetation: coppice, bamboo edge, cedar plantation, grassy embankments. |
| F2 | Wikimedia Commons — File:林道（兵庫県五台山）P1060768.jpg | https://commons.wikimedia.org/wiki/File:%E6%9E%97%E9%81%93%EF%BC%88%E5%85%B5%E5%BA%AB%E7%9C%8C%E4%BA%94%E5%8F%B0%E5%B1%B1%EF%BC%89P1060768.jpg | Forest road surface, canopy closure and the dim, green-brown floor for Scene 06. |
| F3 | Wikimedia Commons — File:Japan, Nara - Kasugayama primeval forest 2007 1.jpg | https://commons.wikimedia.org/wiki/File:Japan,_Nara_-_Kasugayama_primeval_forest_2007_1.jpg | Dense broadleaf/evergreen mix, trunk spacing, understory shadow depth. |
| F4 | Wikimedia Commons — File:Bridge over the Tadami River.jpg | https://commons.wikimedia.org/wiki/File:Bridge_over_the_Tadami_River.jpg | River valley bridge read and water colour in a forested Japanese valley. |
| F5 | Unsplash — Rural road leading to misty mountains under cloudy sky | https://unsplash.com/photos/rural-road-leading-to-misty-mountains-under-cloudy-sky-AHAOF3Lw_lo | Layered mountain silhouettes behind paddies and houses; ridge-to-sky contrast falloff. |
| F6 | Unsplash — Terraced rice fields among lush green mountains under clear sky | https://unsplash.com/photos/terraced-rice-fields-among-lush-green-mountains-under-clear-sky-Ey7Riu0FRv0 | Clear-sky summer palette: sky blue, cumulus white, slope green. |
| F7 | PAKUTASO — Rural Bus Stop with Wooden Roof Amid Rice Fields | https://www.pakutaso.com/en/20241037298post-52520.html | Roadside wooden shelter proportions — candidate reference if a bus stop is added near Scene 04. |

### G. School — planned, Scene 03

| ID | Source — title | URL | Informs |
|----|----------------|-----|---------|
| G1 | Wikimedia Commons — File:Old Mitsuke School front 1a.jpg | https://commons.wikimedia.org/wiki/File:Old_Mitsuke_School_front_1a.jpg | Meiji-era schoolhouse massing: symmetrical facade, central entrance, tall windows. |
| G2 | Wikimedia Commons — Category:Fukiya elementary school | https://commons.wikimedia.org/wiki/Category:Fukiya_elementary_school | Former wooden elementary school (Okayama): classroom wings, corridor rhythm, faded paint. |
| G3 | Wikimedia Commons — Category:Former elementary schools in Japan | https://commons.wikimedia.org/wiki/Category:Former_elementary_schools_in_Japan | Pool of real closed/repurposed rural schools for Showa-era reference. |
| G4 | Wikimedia Commons — File:Japanese high school classroom.jpg | https://commons.wikimedia.org/wiki/File:Japanese_high_school_classroom.jpg | Desk rows, blackboard wall, window side — layout for the after-school classroom memory. |
| G5 | Wikimedia Commons — File:JapaneseClassroom.jpg | https://commons.wikimedia.org/wiki/File:JapaneseClassroom.jpg | Elementary classroom with cubbies and wall displays; what "ordinary classroom" clutter looks like. |
| G6 | Wikimedia Commons — Category:Classrooms in Japan | https://commons.wikimedia.org/wiki/Category:Classrooms_in_Japan | Broad classroom reference set for desks, chairs, curtains, ceiling lights. |
| G7 | PAKUTASO — Old Wooden School Corridor with Classroom Sign | https://www.pakutaso.com/en/20230641160post-47404.html | Wooden school corridor: floorboard sheen, door transoms, sign plates, daylight from one side. |
| G8 | PAKUTASO — Empty Wooden School Corridor with Retro Classroom Doors | https://www.pakutaso.com/en/20230623159post-47375.html | Same corridor type, emptier and cooler in tone; supports the "after everyone left" mood. |

### H. Light, weather & summer soundscape

| ID | Source — title | URL | Informs |
|----|----------------|-----|---------|
| H1 | 気象庁 — 夏に入道雲（にゅうどうぐも）が多いのは？ | https://www.jma.go.jp/jma/kids/kids/faq/a2_05.html | Why towering summer cumulus dominates the afternoon sky; grounds the cloud layer. |
| H2 | The Japan Times — What's a Japanese summer without the noisy cicada? | https://features.japantimes.co.jp/cicada | Species-by-species call descriptions and season timing (minmin, abura, tsukutsukuboshi, higurashi). |
| H3 | Nippon.com — Cicadas in Japan | https://www.nippon.com/en/articles/-/13995 | Cultural framing of the cicada chorus as *the* sound of Japanese summer. |
| H4 | 気象庁 — 夕立（ゆうだち）はなぜ降るの？ | https://www.jma.go.jp/jma/kids/kids/faq/a1_04.html | Summer afternoon convective showers: why the sky can build and collapse within an hour. |
| H5 | Wikimedia Commons — File:Aburazemi 07z7315.ogg | https://commons.wikimedia.org/wiki/File:Aburazemi_07z7315.ogg | Real *aburazemi* recording — candidate texture for the midday cicada bed (check licence first). |
| H6 | Wikimedia Commons — File:Min-min cicada (Hyalessa maculaticollis).webm | https://commons.wikimedia.org/wiki/File:Min-min_cicada_(Hyalessa_maculaticollis).webm | Real *minminzemi* call — the piercing "miin-min-min" layer of the soundscape. |
| H7 | Wikimedia Commons — File:Singing cicada (Tsuku-tsuku boushi).webm | https://commons.wikimedia.org/wiki/File:Singing_cicada_(Tsuku-tsuku_boushi).webm | Real *tsukutsukuboshi* call — the late-afternoon / end-of-summer voice for memories and Scene 08. |
| H8 | CoCoRo — Japan's Summer Has a Sound Calendar: Cicadas, Semi-Shigure, and the Arrival of Autumn | https://cocoro.faag.co.jp/en/japan-summer-sound-calendar-semi-shigure | Seasonal ordering of cicada species; ties present afternoon (mid-summer voices) vs. late-afternoon memory (tsukutsukuboshi / higurashi). |

### I. Engine & tooling references (used in `03-tech-audit.md`, `04-visual-direction.md`)

| ID | Source — title | URL | Informs |
|----|----------------|-----|---------|
| I1 | three.js docs — WebGPURenderer | https://threejs.org/docs/pages/WebGPURenderer.html.md | `three/webgpu` renderer with automatic WebGL 2 fallback; TSL requirement for custom materials. |
| I2 | three.js — TSL Guide | https://threejs.org/tsl | Node-based shading language used by the planned WebGPU path. |
| I3 | three.js docs — OutputPass | https://threejs.org/docs/pages/OutputPass.html | OutputPass performs tone mapping and colour-space conversion at the end of a composer chain. |
| I4 | three.js docs — EffectComposer | https://threejs.org/docs/pages/EffectComposer.html | Pass ordering model for the post chain. |
| I5 | three.js manual — Post Processing | https://threejs.org/manual/pages/post-processing.html | Why tone mapping must live in OutputPass when a composer is used. |
| I6 | three.js manual — Post-Processing with WebGPURenderer | https://threejs.org/manual/pages/webgpu-postprocessing.html | The separate node-based post stack that the WebGPU path would use later. |

---

## 3. Architecture & streetscape notes

Dimensions marked **[std]** are supported by the sources above; **[est]** are team estimates or design choices for this project; **[built]/[slice]** show what the current code actually does.

### 3.1 Road corridor

| Element | Real-world reference | Our value | Status |
|---------|----------------------|-----------|--------|
| Rural lane width | 4.0 m standard for low-class lanes; 3.0 m as a narrowing exception (A7, A8, A9). Many village lanes sit at 4–5 m **[std]** | **4.2 m** asphalt (`ROAD_HALF = 2.1`) | [built] |
| Sidewalks | Not provided on low-class rural lanes; pedestrians share the asphalt or walk the gutter lid | **None** | [built] |
| Crown | Typical 1.5–2.5 % crossfall **[est]** | 3.5 cm crown at centre → ≈1.7 % over 2.1 m | [built] |
| Side gutter | U-shaped concrete side ditch (JIS A 5372 family), open or with drop-in grating; 0.3–0.6 m wide **[std]** (A10–A13) | **0.55 m** wide each side, channel 16 cm deep below asphalt | [built] |
| Gutter grates | Steel/ductile grating set every few metres, often every slab length (2–4 m) or at inlets; **[est]** | Simple bar grates every **9.5 m** on both sides (deliberately sparse to avoid visual noise) | [built] |
| Corridor | Road + both gutters ≈ 5.0–5.6 m | **5.3 m** (`EDGE = 2.65`) | [built] |
| S-curve | Country lanes weave around plots and houses | `roadX(z) = 1.4·sin((z+6)·0.022) + 0.4·sin(0.05z+0.7)`; max heading ≈ **2.9°**, total drift ≈ ±1.6 m | [built] |
| Wheel tracks | Two darker polished tracks where tyres run | Vertex-colour darkening centred at \|lat\| ≈ 0.95 m and 1.55 m | [built] |
| Edge grime | Dust and moss at the gutter lip | Vertex-colour darkening for \|lat\| 1.75 → 2.1 m | [built] |

**Reading:** the lane should feel *just* wide enough for one kei truck and a bicycle side by side, with no kerb, no paint, no shoulder. The gutters are the de-facto footpath and the place where the bicycle lives.

### 3.2 Concrete block (CMU) walls

- JIS A 5406 basic block: **390 × 190 mm** face, thickness **100 / 120 / 150 / 190 mm**, planning module **400 × 200 mm** including 10 mm joints **[std]** (A14, A15, A16).
- Unfilled "posed" walls (no render, no paint) weather to warm grey with dark mortar lines, algae at the base and in damp joints, and occasional efflorescence **[est from A1]**.
- **Our wall:** `blockWall` z 1.0 → 34.5 m at lateral −2.95 m, **1.35 m** tall [built]. The block texture tile is **0.8 m × 0.8 m = 2 blocks × 4 courses**, i.e. exactly the 400 × 200 mm module [built].
- Typical Japanese garden walls are 1.0–1.8 m; 1.35 m lets a standing viewer see the garden and house roof over it while still concealing the bicycle's upper half from some angles **[est]**.
- The wall is a *score line* for the first-person walk: it funnels the view toward the bicycle, the vending glow and the poles.

### 3.3 Utility poles & overhead wires

- Spacing: typically **30–50 m**; one utility's published standard span is 40–50 m; 30–50 m is the commonly quoted range **[std]** (B6, B7).
- Length: **10–16 m** common in distribution; product range 6–17 m, top diameter 120–220 mm, tapering ~13 mm per metre **[std]** (B7, B8).
- **Our poles:** six poles at z = **33.5, 15.4, −3.8, −22.6, −41.5, −60.5 m**, lateral **+2.94 m** → spacings **18.1, 19.2, 18.8, 18.9, 19.0 m**. This is roughly **half** the real-world span, compressed so six poles fit the 94 m slice and keep wires in almost every frame [built positions; heights are [slice]].
- Height target for the slice: **10–12 m** above ground, with a high-voltage crossarm near the top, a transformer on one or two poles, and 2–3 low-voltage / telecom bundles sagging 0.6–1.2 m between poles **[est]**.
- Wires are the cheapest way to make the sky feel *inhabited*: they should cross the frame diagonally, never form a symmetrical grid.

### 3.4 Houses, kawara roofs & engawa

- **Roof pitch:** Japanese *sun* pitch = rise in sun per 1 shaku (10 sun) of run. 4 sun = **21.8°**, 5 sun = **26.6°**, 6 sun = **31.0°**. A Sanzhou-tile maker classes **4–5.5 sun (21.8°–28.8°) as standard** and ≥ 5.5 sun as steep **[std]** (C6, C7). Design range for our houses: **4.5–5.5 sun ≈ 24–29°**; mark as [est] per house until buildings.js fixes it.
- **Roof form:** open gable (*kirizuma*) for house B and C, hip-and-gable or simple gable for house A; deep eaves (0.6–0.9 m) so the wall below sits in shade **[est]**.
- **Kawara:** dark blue-grey to charcoal, slightly glossy (roughness ≈ 0.55–0.70), with lipped overlapping courses and a pronounced ridge; lichen and a little warm rust bloom break the colour **[est from texture generator, built]**.
- **Engawa:** a timber veranda strip along the garden side of a tatami room, usually **about 1 m wide**, untreated fine-grained boards, under the eave overhang **[std]** (C9, C8). It is the threshold where Scene 02/07 memories sit: camera may look from tatami → engawa → garden, or sit on its edge.
- **Plaster + timber:** weathered cream/ochre lime plaster above, dark vertical cedar siding below or beside, algae and rain-streak staining below sills and eave drips [built textures; C3, C4].
- **House mix in the slice:** A = two-storey weathered plaster (the House, Scenes 02 & 07), B = older dark wood with closed shutters, C = far house at the road bend. No two should share a wall tint or roof tone.

### 3.5 Vending machines & the local shop

- Machine size: height **1.83 m** (industry standard; 2.07 m also allowed), width ~**0.58–1.19 m** depending on type, depth ~**0.67–0.85 m**; standard units commonly ~1.0 × 0.74 × 1.83 m **[std]** (D3, D5). **Our target: 1.00 × 0.75 × 1.83 m** (W × D × H) [slice].
- Real machines stand on a small concrete plinth, have a lit display window (11–13 rows), a coin/bill panel, a delivery flap at ~0.85–0.95 m, and a recycling bin beside them **[est from D1, D2]**.
- **In the slice:** vending at z = **10.4 m**, lateral **+3.62 m**, in a recessed nook just past the right wall's end (z = 15). It is the bright colour accent on the right side and a daytime landmark from the start [built position; model [slice]].
- **The local shop (Scene 04):** single-storey, timber/plaster or light metal cladding with a shallow awning, a bench (outdoor seating) and crates in front; no convenience-store branding, no neon. Real reference D6, D7. Position z = −2.2 m, lateral +9.2 m [built landmark].

### 3.6 Rice paddies & irrigation

- **Ponding depth:** commonly **5–10 cm** at the base of the seedlings, with bunds **≥ 20 cm** high and 3–5 cm spillway notches **[std]** (E5, E6).
- **Our paddies:** mud plane at **y = −0.07**, water plane at **y = −0.035** (≈ 3.5 cm of water [built], a little shallower than the 5–10 cm norm — intentional so the mud reads through the shallow water and plants stand clear). Bunds **0.14 m high × 0.42 m wide** [built] — slightly lower than the ≥ 20 cm guideline; acceptable for the slice, flagged for Scene 05 if bund walking becomes a path.
- Water look: dark green-brown body (0x37422f), roughness 0.05, envMapIntensity 1.9, scrolling ripple normals → mirrors sky and poles, never bright cyan [built].
- **Irrigation channel:** concrete U-channel on the right side of the road, lat **3.30 → 4.34 m**, z −11.4 → −73.5 m, 0.50 m deep, water surface at y = −0.30 [built]. Slab footbridges at z = −30.5 and z = −50.5 [built]. A grass verge (~0.6 m) and a muddy farm track (~1.5 m, lat 4.85) run beside it [built].
- Paddy plots: Field A is split into three plots by bunds at z = −26 / −47.5 m (plot 1 z −11.5 → −26, plot 2 −26.5 → −47, plot 3 −47.5 → −72) [built]; Field B at z +16.5 → +39 [built].

### 3.7 School (planned, Scene 03)

- Target reference: a **Showa-era rural elementary/junior-high building**, 1–2 storeys, timber or rendered concrete, long corridor along one side, tall steel-framed windows on the sunny side, a plain gable or low-pitched roof — not a Meiji theme-park school like Old Mitsuke, which is kept only as a massing reference (G1–G3, G7, G8).
- Memory room: standard classroom of ~6.5 × 8 m with 30–35 desk-chairs in rows facing a blackboard, windows on the left side (Japanese classroom convention: light from the corridor side varies, but west-facing afternoon sun rakes across desks is the target) **[est]** (G4–G6).
- No cherry trees, no school-song signboards, no festival bunting in the present-day school yard.

---

## 4. Weathering & material notes (how research maps to `src/core/textures.js`)

All textures are canvas-generated, tileable, 256–512 px, producing albedo (sRGB) + normal (linear) + roughness maps via `buildPBR` [built].

| Surface | Generator | What the references show | Encoded cues (roughness, staining) |
|---------|-----------|--------------------------|-------------------------------------|
| Asphalt | `genAsphalt` 512 | Sun-bleached grey with fine aggregate, sealed crack networks, patchy dust | Roughness 0.86 ± 0.05, hairline tar cracks, lighter worn strip |
| Concrete | `genConcrete` 512 | Cool-warm grey, pores, vertical drip streaks, green algae in damp zones | Roughness 0.88, grime patches, algae tint |
| Block wall | `genBlockWall` 512 | 390 × 190 mm blocks, recessed mortar, per-block colour jitter, basal algae | Roughness 0.90, mortar darker and recessed, bevel via normal |
| Plaster | `genPlaster` 512 (cream / white / sand / ochre) | Patchy lime plaster, drip staining under eaves, mould at the plinth | Roughness 0.86, stain + algae blending |
| Wood siding | `genWoodSiding` 512 | Weathered cedar boards going grey-brown, gaps, grain streaks | 8 boards / 1.6 m tile, roughness 0.82 |
| Kawara | `genRoofTile` 512 | Slate-blue tiles, wave ridges, shadow under each course lip, lichen/rust blooms | Tile ≈ 1.2 m × 1.0 m (6 cols × 4 courses), roughness 0.62, strong normal |
| Corrugated sheet | `genCorrugated` 256 | Ribbed galvanised sheet, streaked grime, rust at edges | Roughness 0.52 → 0.82 with rust |
| Painted metal | `genPaintedMetal` 256 | Chalky paint, scratches, grime, rust creeping from edges | Roughness 0.32 → 0.72; used for vending, shutters, rails |
| Bark / soil / gravel | `genBark`, `genSoil`, `genGravel` 256/512 | Fissured bark with lichen; dark humus with moss; pebbly pale gravel | Roughness 0.92–0.93 |
| Foliage cards | `genLeafCluster`, `genGrassClump`, `genRicePlant` 512 | Layered leaf masses, mixed hue (green → yellow-green), lit outer leaves | Alpha cards; outer leaves lighter, inner darker |

**Rule of restraint:** one weathering cue per surface region (e.g. algae at the wall base OR drip streaks under the eave), never all at once. Clean margins stay clean: the top course of a wall, the tread of a step, the centre of the road.

---

## 5. Lighting & atmosphere research notes

### 5.1 Mid-summer afternoon (present)

- Sun direction from `sky.js`: **(−0.62, 0.74, 0.30)** → elevation **≈ 47°**, azimuth **≈ 64° west of south** (behind-left of a viewer facing north). High enough for short, crisp shadows; late enough that light rakes across the road from the left-rear and poles throw readable shadows across the asphalt [built].
- Sun colour **linear (1.00, 0.93, 0.82)**, intensity **3.7**; hemisphere sky 0x9dc4f5 / ground 0x6d7355 at **0.55**; environment **0.72**; exposure **1.0** [built].
- Sky: zenith (0.085, 0.24, 0.58), horizon (0.58, 0.76, 0.93), haze (0.69, 0.81, 0.93). Cumulus layer coverage 0.55 on a virtual plane with cheap sun-direction self-shadowing — the towering summer cumulus of H1, kept white-warm on the lit side and blue-grey underneath [built shader].
- Haze: `FogExp2` density **0.0036**, colour (0.67, 0.79, 0.91); horizon haze band mixes 75 % haze below ~11° elevation; three mountain rings are tinted bluer with distance (near 0.085/0.13/0.085 → far 0.14/0.19/0.24) [built]. Rough fog factors: **~3 % at 50 m, ~12 % at 100 m, ~40 % at 200 m** [computed from the density].
- Bounce: warm concrete bounce is faked physically (hemisphere ground tint + environment) rather than with extra lights; albedo should stay bright on sunlit concrete so IBL does the work [built/est].

### 5.2 Late-afternoon memory

- Sun direction **(−0.80, 0.40, 0.45)** → elevation **≈ 23.5°**, azimuth ≈ 61° west of south: same side of the sky, lower and longer shadows [built].
- Sun colour **linear (1.00, 0.60, 0.32)**, intensity **3.3**; zenith (0.13, 0.19, 0.44), horizon (1.00, 0.56, 0.32), haze (0.98, 0.66, 0.44), fog (0.93, 0.66, 0.45) at density **0.0056**; hemi sky 0xf3b98a / ground 0x5b4634 at 0.42; env 0.52; cloud coverage 0.70 [built].
- Sound: cicada species shift toward *tsukutsukuboshi* / evening *higurashi*, fewer *minminzemi* (H2, H7, H8); one notch quieter and more reverberant than the present.
- The palette is designed to be reached by **blending**, not switching: `sky.setMemoryTarget(1)` eases the blend exponentially (`dt × 1.6`), and `snapMemory` refreshes the PMREM environment [built].

### 5.3 Heat shimmer

- Physical shimmer is density-driven refraction near hot surfaces; for us it is a **post effect**: a tiny, horizon-weighted, time-varying UV displacement (≈ 0.5–1.5 px at 1080p at most), strongest above asphalt and paddy water in the distance and zero within ~4 m of the camera [est, vertical-slice GradePass].
- Not allowed: full-screen wobble, heat distortion on HUD text, shimmer in the memory layer (late afternoon is calmer).

### 5.4 Soundscape (cicadas & summer air)

| Layer | Species / source | Season placement | Reference |
|-------|------------------|------------------|-----------|
| Midday bed (present) | *minminzemi* (Hyalessa maculaticollis) + *aburazemi* | High summer, peak afternoon | H2, H5, H6 |
| Distance / density | Cicada chorus swelling and dropping together ("semi-shigure") | Used as spatial beds at forest edge and tree lines | H3, H8 |
| Late afternoon / memory | *tsukutsukuboshi* (Meimuna opalifera), then *higurashi* (Tanna japonensis) at dusk | Memory layer and Scenes 05/08 lead-in | H2, H7, H8 |
| Non-biological | Light wind in rice and grass, gutter water trickle, chain freewheel, bicycle bell, distant kei-truck far off, vending hum | Present-day diegetic loop | [est] |

Recordings on Commons (H5–H7) are listed as **reference listening only** until licence and attribution are checked; the vertical slice's soundscape is synthesised/recorded in-house (see `03-tech-audit.md` §5.4 and §6).

---

## 6. What we deliberately avoid

| Avoid | Why | Substitute |
|-------|-----|------------|
| "Japan filter" clichés: torii every 50 m, paper lanterns by day, cherry petals in summer, giant red sun, Mount Fuji stand-in | They turn a real place into a theme park and break R4/R5 | One small shrine *gap* with steps into trees at z = −27 (no grand gate in the slice), real summer markers: paddies, cicadas, cumulus, vending machine |
| Anime / cel-shaded look: outlined edges, flat gradients, glowing hair highlights, speed lines | Photorealistic is the brief; anime belongs to the source work, not to this world | PBR textures, ACES tone mapping, natural lens behaviour |
| AI-generated images or textures | Unverifiable provenance, licensing risk, generic "slop" detail | Procedural textures now; Blender assets and licensed scans/photos later (see 03) |
| Fake abandonment: rusted wrecks, broken windows, collapsed roofs, vines swallowing the road, "silent hill" fog | Contradicts R3: the village is *empty right now*, not dead | Subtle evidence of use: swept gutter, half-open shutter, stocked vending machine, water in the paddies, bicycle parked in the gutter |
| Crushed blacks, teal-and-orange grade, Instagram filters | Dates the image and fights the natural palette | Warm late-afternoon palette only inside memories; present stays neutral-daylight |
| Over-lit HDR, heavy bloom, lens flares, dust particles everywhere | Reads as game-trailer, not memory | Subtle bloom, grain ≤ 2 %, dust motes only in sun shafts inside memories |
| Quest markers, minimap, collectibles counter, XP, chimes on pickup | Breaks immersion and the memory frame | Thin reticle, single-line contextual prompt, diegetic sound only |
| A visible monster / ghost for Scene 06 | "Ambiguous detail" is scarier and truer to the brief | A sound that stops, a displaced leaf litter, a second silhouette at the edge of the frame that is not there on return |
| Showing Jay or Sunghoon in the present | Breaks R2 | Their presence exists only as bicycle, belongings and memory |
| Exoticising or mocking rural Japan | Respect for the place is the point | Ordinary, specific, maintained, unremarkable in the best way |

---

## 7. Research gaps & follow-ups

| Gap | Needed for | Next step |
|-----|------------|-----------|
| Licence check on individual Commons photos/audio (H5–H7, A1, C1–C4, D1, D6, D7, F2–F4, G1–G8) | Any reuse beyond visual study | Open each file page; record author, licence, attribution text; prefer CC0/CC-BY over CC-BY-SA; PAKUTASO/Unsplash/Pexels have their own terms |
| Measured proportions for house A (eaves depth, window module, engawa depth) | Scene 02/07 | Decide from C1, C2, C9: engawa 0.9–1.0 m, eave overhang 0.75 m, plaster band vs. timber band split |
| Showa school exact facade rhythm | Scene 03 | Shortlist 3 Commons files from G2/G3, derive window bay module (est. 1.8 m) |
| Pole hardware count (crossarms, transformer, telecom closure) | Poles in Scene 01 | Pick a single "type pole" from B1/B3 and repeat with variation |
| Cicada layer loudness / spectral balance | Soundscape mix | Reference H2, H8 descriptions; tune by ear in-engine; no field recording required for slice |
| Kei truck / bus-stop reference (optional dressing) | Scene 04 roadside | Dormant: F7 (bus shelter) and Commons Kei truck category were found in the search log but not used in the slice |

---

*End of `01-research.md`. Next: `02-world-layout.md` for coordinates and scene placement.*
