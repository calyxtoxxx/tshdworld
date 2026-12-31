# The Summer We Left Behind

**An immersive photorealistic JayHoon memory world — Scene 01: The Village Entrance (vertical slice + photorealism / asset-library upgrade).**

A quiet Japanese countryside in midsummer, inspired by the atmosphere and environmental storytelling of *The Summer Hikaru Died*. Jay and Sunghoon are never in the present-day world; they only come back inside the memories held by the objects they left behind.

![Village entrance — present day (R4)](docs/r4/after/01_entrance_start.png)


> **R4 Hyperrealism Reconstruction (branch `r4-hyperrealism`)** — asset-quality audit, Blender-built Japanese trees (keyaki, sakura, sugi, akamatsu) with real 3D leaves/needles, Sculta-built stone lantern, displaced multi-layer PBR yard ground (retiring the R3 decal blobs), scanned natural stepping stones/roof tiles/props, redesigned soft summer daylight and a full before/after verification set. Start with [docs/r4/R4-REPORT.md](docs/r4/R4-REPORT.md).

---

## Quick start

Requirements: Node.js 20+ (tested on Node 24), a WebGL2-capable browser, and a GPU for the intended experience.

```powershell
cd F:\tshdworld
cmd /c "npm.cmd install"
cmd /c "npm.cmd run dev"        # http://127.0.0.1:5173  (library showcase: /library.html)
```

Production build and local preview:

```powershell
cmd /c "npm.cmd run build"
cmd /c "npm.cmd run preview"    # http://127.0.0.1:4173  (showcase: /library.html)
```

> On this machine PowerShell blocks `npm.ps1`, so use `cmd /c "npm.cmd …"`.

### Playing on a phone (same Wi-Fi)

The dev and preview servers listen on all network interfaces (`0.0.0.0`). Start one of them, then open the **Network** URL Vite prints in a browser on your phone — for example `http://192.168.1.20:5173/`. If Vite only shows localhost, run `ipconfig` on Windows and use the PC's IPv4 address; allow Node.js through Windows Firewall on the private network if prompted.

Phones and tablets automatically get:
- **Touch controls**: a virtual joystick at bottom-left to walk (push it to the edge to walk briskly), drag anywhere on the rest of the screen to look, tap the **Examine** prompt on screen, tap **Tap to skip** during a memory, and use the top-right **Quality** / **Sound** / **Pause** buttons (the Sound button reads **Muted** when off).
- **Lighter rendering**: pixel ratio capped at 1, 1536 shadow map in Auto (2048 High, 1024 Medium/Low), no MSAA on the HDR post target (SMAA still applies), and scanned trees drop one LOD level (hero zelkova LOD0 → LOD1, companions → LOD2), cutting the mobile triangle load by roughly two-fifths (~38%). Resolution steps down automatically if the frame rate stays below ~31 fps.
- **Quality control**: the top-right **Quality** button cycles **Auto → High → Medium → Low** (saved in `localStorage`, separate from desktop). Auto adapts resolution; High locks full mobile quality; Medium renders at 0.8 scale with a 1024 shadow map; Low renders at 0.65 scale, 1024 shadows, and disables bloom + SMAA. Desktop can use `window.__TSHD__.setQuality('low')` or `__TSHD__.quality`.
- **Portrait & landscape**: works in both orientations (manifest declares `orientation: "any"`, no orientation lock). Portrait widens the vertical FOV (62° → ~75°) so the road is not cropped; the place label sits below the HUD buttons and memory subtitles no longer collide with the skip button.
- **Responsive UI**: safe-area-aware HUD, start/pause screens and controls adapted to portrait, narrow (320–380 px) and short landscape phones. Pinch-zoom and pull-to-refresh are disabled during play. Home-screen install icons are included in the web manifest.
- **Mobile smoke test**: `node tools/mobile_check.mjs` drives the real touch handlers in emulated portrait + landscape Chromium and writes screenshots + `mobile_check.json` to `docs/mobile/`.

### Grounding, collisions & physics checks

- A shared surface sampler (`src/world/surface.js`) drives the walker, props and vegetation: road crown, the real 0.38 m gutter ditch (solid grate bars at `-0.322`), banks, the yard splat overlay, vending apron and shop forecourt. The camera dips into the gutter when you cross it and rises onto the paved nooks.
- Props, ground dressing, scanned trees, card-LOD trunks/bushes and paddy-bund grass are all seated on that sampled surface; the faded traffic cone and the firewood stack no longer hover or sink, and the House B path now reaches the veranda.
- Tree-trunk colliders cover the playable corridor and right-side nooks (59 colliders total). Run `node tools/physics_check.mjs` to verify floor heights, prop grounding, instance seating and collision blocking; see `docs/physics/REPORT.md`.

Open the app, wait for the road to load, click **Step onto the road**, then click once inside the view if the browser asks for pointer lock. Headphones recommended: the soundscape now layers real recorded abura-zemi / minmin-zemi cicadas, hototogisu and uguise calls, breeze in leaves and birds over the procedural spatial hums.

### Controls

| Input | Action |
|---|---|
| `W` `A` `S` `D` / arrows | Walk at human pace |
| Mouse | Look around (pointer lock) |
| `Shift` | Brisk walk |
| `E` | Examine an object when the prompt appears |
| `Space` | Skip the current memory |
| `M` | Mute / unmute sound |
| `H` | Toggle the help panel |
| `Esc` | Pause / release the mouse |
| `Shift+R` | Return to the start of the road (convenience) |

**Touch (phone/tablet):** left joystick — walk (edge = brisk) · drag screen — look · tap prompt — examine · tap **Tap to skip** — skip memory · top-right **Quality** / **Sound** / **Pause** buttons.

### The experience in one minute

1. You arrive at the south end of the village road, looking north toward the wooded bend and the mountains.
2. Walk down the road. Scanned concrete-block walls and old plaster/timber houses line the left; a vending machine, a small shop (Murakami Shoten), rice paddies and a scanned tree line line the right; utility poles and sagging wires follow the curve.
3. A dark green city bicycle leans against the block wall on the left. Walk toward it and look at it until the prompt appears, then press **E**.
4. The afternoon turns to warm late light and the road fills with a memory: Jay and Sunghoon riding home, laughing. Watch it, or press **Space** to skip.
5. You return to the exact spot you were standing. The road is empty again. The bicycle has not moved.

---

## Status

Per the brief, the world is built as one vertical slice at a time. **Milestone 1 (research & layout)**, **Milestone 2 (Scene 01)**, **Milestone 3 (bicycle memory)** and the **Scene 01 photorealism / master asset library upgrade** are implemented and browser-verified. Scenes 02–08 are laid out and specified, not built.

| Phase | Scope | Status | Evidence |
|---|---|---|---|
| Milestone 1 | Research, visual direction sheet, connected world map, technology & asset audit | Done | `docs/01-research.md` … `docs/04-visual-direction.md` |
| Milestones 2–3 | Scene 01 village entrance, first-person exploration, bicycle interaction + riding-home memory | Done | `src/`, `docs/screenshots/` |
| Scene 01 upgrade | Scanned PBR textures & models, close-range architecture detail, recorded ambient audio, reusable material/model/environment/architecture libraries, close-up QA, walkthrough | Done | `docs/06-asset-sources.md`, `docs/07-asset-library.md`, `docs/08-upgrade-report.md`, `docs/closeups/`, `library.html` |
| Scene 01 revision 3 | Visual realism pass: full-corridor sun shadows, yard ground variation & lived-in gardens (`src/world/grounds.js`), clustered understory, macro material variation, conifer LOD upgrade, background tree belts, forested valley side hills, palette tune, before/after refinement sheets + headed walking inspection | Done | `docs/09-visual-refinement.md`, `docs/refinement/` |
| Scene 01 revision 2 | Native Japanese vegetation (conifers, pines, bamboo grove, leaf-copy canopy densification), architecture kit integrated into real Scene 01 construction, hero bicycle rewrite, library lazy-loading/shared textures/safe variants/disposal, GPU-timer performance + headed-browser audio capture | Done | `docs/08-upgrade-report.md` §Revision 2, `docs/07-asset-library.md`, `docs/closeups/`, `docs/performance.json`, `docs/audio/` |
| Milestones 4–5 | House interior, school, shop interior, riverside, wooded path, photograph room, final location | Not built (layout only) | `docs/02-world-layout.md` |

---

## What is in the upgraded Scene 01

- **Rendering**: Three.js 0.188, WebGL2 renderer, ACES tone mapping, 4096 shadow map, PMREM sky IBL, HDR post chain (subtle bloom → custom grade pass with heat shimmer, vignette, film grain and memory warmth → output pass). The scene remains convincing with post-processing disabled (`docs/closeups/*_raw.png`).
- **Sky & light**: analytic sky dome with sun disc, glow and drifting clouds; `src/library/environment.js` holds six lighting presets (`present`, `memory`, `morning`, `overcast`, `dusk`, `night`); Scene 01 blends present afternoon ↔ late-afternoon memory.
- **Road system**: scanned asphalt (`asphalt_02`) with metre UVs, vertex-baked wheel tracks/crown/edges, 15 irregular repair patches, 2 trench repairs, 16 tar crack seals, scanned brushed-concrete U-gutters with algae/dirt shading, cast grates, irrigation channel with physical water and footbridge slabs, flooded paddies (physical water, `farm_soil` mud, grass bunds), gravel farm track, meadow terrain with cut-outs, three hazy mountain rings.
- **Architecture**: scanned concrete-block walls, plastered/timber houses A/B/C with real tiled roof geometry (eave tile ends, ridge caps, verge tiles, rafters, gutters, downpipes), pleated linen curtains behind physical glass, laundry, balcony, engawa veranda, shoji, kawara/corrugated roofs, storefront with bespoke signboard, sagging striped linen awning, bench, crates, real plastic stools and potted plants.
- **Landscape & yards (revision 3)**: full-corridor sun shadows (House C, north gardens, far tree line); subtle yard undulation + mottled/dry meadow variation; `grounds.js` ground dressing — 163 organic scanned-material soil/gravel/moss/dry patches, 42 stepping stones across 7 paths, fenced kitchen garden with crops + herb bed, 53-log firewood stack, 802 fallen leaves, 111 pebbles, 43 twigs and 809 clustered understory plants around foundations, fences and tree bases; forested west/east valley side hills closing the horizon; world-space macro-variation shader on roofs, plaster, block walls, concrete, wood and asphalt.
- **Vegetation**: 79 scanned trees as the primary near/hero representation — broadleaf heroes/garden trees (`tree_island_01/02`, `tree_small_02`, `tree_jacaranda`), 10 tall conifers (`tree_fir_01`, cedar/sugi-like), 4 pine accents (`tree_pine_sapling`) and a 3-clump bamboo grove (`bamboo_clump`) — with real trunks, branches and individual leaf geometry, instanced per mesh/LOD, alpha-tested shadows, wind sway + backlight. 14 broadleaf trees carry a leaf-copy canopy densification layer. 136 distant card trees remain as LOD belts only. Scanned grass clumps, ferns, shrubs and nettles; 67 `rice_growing` patches along near paddy edges plus deeper-green card rice bulk; wind waves and gusts.
- **Roadside props**: concrete utility poles with insulators, transformer, guard sleeve, streetlight and swaying wires; detailed vending machine with emissive drink display, point light, fence, recycle bin and concrete apron; pipe guardrail, curve mirror, signs, traffic cones.
- **Bicycle & memory**: fully detailed procedural hero mamachari by the wall (clearcoat frame, toothed chainring, individual chain links, cable housings, calipers, tyres with sidewall lettering, 32-spoke wheels, wire basket, saddle with springs, rack, dynamo lamp, bell; 131 k tris hero / 55.6 k standard for memory riders); the 26 s "Riding Home" memory with two IK riders on bicycles, cinematic camera, letterbox, six subtitle beats, restrained pad/freewheel/bell and exact-pose return.
- **Audio**: recorded Wikimedia Commons layers (abura-zemi chorus, minmin-zemi, wind + leaves, garden birds, hototogisu, uguise) in Ogg/MP3 with seamless loops, layered over synthesized cicadas, wind, spatial pole/vending hums, footsteps, and the memory mix (re-balanced in a headed browser: ambient −18.97 dBFS RMS, memory −25.12 dBFS RMS); live capture in `docs/audio/scene01_soundscape.webm`; graceful synth-only fallback if files fail.
- **Asset library**: 25 scanned CC0 PBR texture sets, **18** optimised GLB model slots with LODs (Meshopt + WebP + meshoptimizer simplification), lazy-loading material library with shared textures & disposal, model library with instancing helpers & safe material variants, 6 lighting presets, production-tested architecture kit (block walls, House C and filler houses built with kit components), and a live showcase at `library.html`.

---

## Reusable master asset library

| Module / asset | Location | What it gives later scenes |
|---|---|---|
| Scanned PBR texture sets (25) | `public/assets/textures/` + `manifest.json` | Asphalt, concrete, block wall, plaster, roof tiles, timber, bark, soil, grass, gravel, corrugated iron, painted/rusty metal, linen — each with scanned physical tile size |
| Optimised models (18 slots, multi-LOD) | `public/assets/models/` + `manifest.json` | Broadleaf trees, conifers, pines, grass/ferns/shrubs, potted plants, rice, bamboo, plastic stool (Poly Haven CC0; Asia 3D Assets CC BY 4.0) |
| Material library | `src/library/materials.js` | `Materials.get(id, opts)` / `Materials.clone()` — UVs in metres, cached MeshStandardMaterials, fallbacks |
| Model library | `src/library/models.js` | `Models.loadModel(slot, lod)` / `Models.instantiate()` with Meshopt + Draco + WebP |
| Lighting presets | `src/library/environment.js` | Six atmosphere presets driving sky, sun, IBL, fog, exposure and post |
| Architecture kit | `src/library/architecture.js` | `buildBlockWall`, `buildPlasterWall`, `buildGableWall`, `buildKawaraRoof`, `buildSlidingWindow`, `buildSlidingDoor`, `buildEngawa`, `buildRainGutter`, `buildCorrugatedAwning`, `buildEaveRafters`, `wallCollider` — production-used for Scene 01 walls, House C and filler houses |
| Showcase | `library.html`, `src/library/showcase.js` | Live gallery: material swatches, model turntable/LODs, kit test façade, wind grove, lighting switcher |
| Recorded audio (6 layers) | `public/assets/audio/` + `manifest.json` | Loop/one-shot environmental layers with source/licence metadata |
| Documentation | `docs/07-asset-library.md`, `src/library/README.md` | APIs, LOD tables, presets, texel-density standard, pipeline commands, how new scenes consume the library |

Asset fetch and optimisation are reproducible: `node tools/assets/fetch_assets.mjs` → `node tools/assets/optimize_models.mjs`. Licences and attribution: `docs/06-asset-sources.md`, `docs/licenses/ATTRIBUTION.md`, `docs/licenses/AUDIO_ATTRIBUTION.md`.

---

## Project structure

```text
F:\tshdworld
├─ index.html                  main app shell (title, HUD, cinema overlay, pause, help, credits)
├─ library.html                TSHDWORLD Asset Library showcase (Vite entry)
├─ package.json / vite.config.js
├─ public/
│  ├─ assets/textures/         25 scanned Poly Haven PBR sets + manifest.json + meta.json
│  ├─ assets/models/           18 optimised GLB slots (LOD0/1/2) + manifest.json
│  ├─ assets/audio/            6 recorded layers (ogg + mp3) + manifest.json
│  └─ libs/draco/              DRACOLoader decoder files
├─ src/
│  ├─ main.js                  boot, libraries load, state machine, interaction, memory flow, debug API
│  ├─ styles.css
│  ├─ core/
│  │  ├─ rng.js                seeded RNG + tileable noise helpers
│  │  ├─ layout.js             world coordinates, road curve, LANDMARKS
│  │  ├─ textures.js           procedural texture fallback library
│  │  ├─ sky.js                sky dome shader + preset-driven sun/IBL/fog
│  │  └─ postfx.js             bloom + grade (heat shimmer, vignette, grain, memory warmth)
│  ├─ library/
│  │  ├─ materials.js          Master Material Library
│  │  ├─ models.js             Model Library (LOD, Meshopt, Draco, WebP)
│  │  ├─ environment.js        lighting presets
│  │  ├─ architecture.js       Japanese rural architecture kit
│  │  ├─ showcase.js           showcase page logic
│  │  └─ README.md             library developer reference
│  ├─ world/
│  │  ├─ terrain.js            road, patches, gutters, grates, channel, paddies, meadow, valleys, mountains
│  │  ├─ grounds.js            yard ground patches, stepping stones, kitchen garden, firewood, leaf/pebble/twig litter, clustered understory
│  │  ├─ buildings.js          block walls, houses A/B/C, shop + forecourt, filler
│  │  ├─ props.js              poles, wires, vending machine, guardrail, signs, mirror, cones
│  │  ├─ vegetation.js         scanned trees/ground cover/rice, far card belts, wind
│  │  └─ bicycle.js            procedural mamachari
│  ├─ gameplay/
│  │  ├─ player.js             first-person controller
│  │  ├─ riders.js             memory riders & bicycles
│  │  └─ memory.js             "Riding Home" cinematic
│  └─ audio/
│     └─ soundscape.js         recorded + synthesized spatial audio
├─ tools/
│  ├─ assets/fetch_assets.mjs      download curated CC0 / CC-BY sources
│  ├─ assets/optimize_models.mjs   LOD simplification, WebP, Meshopt, manifests, textures publish
│  ├─ shoot.mjs                    gameplay screenshots + FPS/console capture + memory cycle
│  ├─ closeups.mjs                 close-up quality review capture (wide/road/wall/houses/shop/vending/bike/veg/infra/water/fp/landscape/memory + raw mode)
│  ├─ headed_walk.mjs              visible-browser walking inspection (click, keys, mouse look, memory, GPU timer, screenshots)
│  ├─ compare_refinement.mjs       before/after comparison sheet generator (docs/refinement/)
│  ├─ perf.mjs                     vsync FPS + GPU frame time (EXT_disjoint_timer_query_webgl2) → docs/performance.json
│  ├─ audio_capture.mjs            headed-browser audio verification + RMS + WebM capture → docs/audio/
│  ├─ library_check.mjs            lazy load / texture sharing / safe variants / instancing / disposal checks
│  ├─ qa.mjs                       audio / pointer-lock / movement / skip-memory checks
│  └─ walkthrough.mjs              records docs/walkthrough.webm
└─ docs/
   ├─ 01-research.md … 04-visual-direction.md   Milestone 1 deliverables
   ├─ 05-milestones.md       milestone status & first-phase verification
   ├─ 06-asset-sources.md    client links investigation, provenance, licences, audit table
   ├─ 07-asset-library.md    reusable library reference
   ├─ 08-upgrade-report.md   upgrade QA log (revision 2), defects fixed, performance, limits
   ├─ 09-visual-refinement.md revision 3 realism refinement: baseline defects, changes, before/after, performance, limits
   ├─ refinement/            before/ after/ captures (30 viewpoints each), 11 compare_*.png sheets, walk_01..walk_11 headed screenshots
   ├─ headed_walk.json       headed-browser walking inspection report + GPU timings
   ├─ licenses/              ATTRIBUTION.md, AUDIO_ATTRIBUTION.md, CC texts
   ├─ screenshots/           gameplay / memory stills from the production build
   ├─ closeups/              close-up QA stills (incl. fp eye-level set + landscape/yard group) + post-off (_raw) comparisons + memory raw
   ├─ audio/                 scene01_soundscape.webm (live headed-browser capture) + audio_capture.json
   ├─ performance.json       GPU frame-time + vsync + renderer stats per viewport
   ├─ library_check.json     runtime verification of lazy load / disposal / instancing / variants
   └─ walkthrough.webm       uninterrupted browser walkthrough (1:11, video only)
```

---

## Verification summary (production build, RTX 5060 Ti, headless Chromium 1260 / ANGLE D3D11)

| Check | Result |
|---|---|
| Build | `vite build` passes; main app + library showcase entries |
| Frame rate — 1600×900 DPR 1 / 1920×1080 DPR 1 / 1600×900 DPR 1.5 | **60.01 / 60.13 / 60.14 fps** wide view; **60.0–60.2 fps** during memory (vsync-capped) — see `docs/performance.json` |
| GPU frame time (EXT_disjoint_timer_query_webgl2, full render call) | median **6.58 ms** @1600×900 (post off 5.94 ms), **6.82 ms** @1920×1080, **7.46 ms** @DPR 1.5; bicycle 5.57–5.97 ms; memory 6.69–7.89 ms → ≈134–152 fps headroom at 60 Hz (headed Chromium: 5.5–6.8 ms while walking) |
| Wide view | 1,036 draw calls, 6.26 M triangles incl. shadow pass, 341 textures, 593 geometries, 94 programs; library 20/25 sets, 60 base maps, 150 transform variants, 847.8 MB unique-source GPU estimate |
| Console errors / warnings | 0 in closeups, shoot, click-start, QA and library showcase runs |
| Bicycle memory | prompt → E → memory → return with exact saved pose; Space skip works |
| Audio (headed Chromium, real output) | AudioContext running @ 48 kHz, baseLatency 0.01 s, outputLatency 0.04 s, 6/6 recorded layers; ambient RMS −19.69 dBFS / peak −4.46 dBFS, memory RMS −25.16 dBFS / peak −10.21 dBFS (latest headed capture); live capture `docs/audio/scene01_soundscape.webm` |
| Library runtime checks | `node tools/library_check.mjs` → `docs/library_check.json` (lazy load/dispose, shared textures, variant cache, safe variants, instancing, disposal; issues []) |
| Close-up QA | `docs/closeups/` (65 processed stills incl. first-person eye-level + landscape/yard group + memory, 33 post-off raw), `node tools/closeups.mjs all`; before/after sheets in `docs/refinement/compare_*.png` |
| Walkthrough | `docs/walkthrough.webm` - 1:10.88, 1280x720 VP9, 22.4 MB, prompt true, final state playing |

Full details and honest limits: `docs/09-visual-refinement.md` (revision 3) and `docs/08-upgrade-report.md` (revision 2).

---

## Licence & attribution

- **Poly Haven** textures (25) and models (14): CC0 1.0 (credited voluntarily; sources in `public/assets/*/manifest.json`).
- **"Asia 3D Assets" by PandhuWibowo** — https://github.com/PandhuWibowo/asia-3d-assets — licensed under **CC BY 4.0**; used models `rice_growing`, `rice_plants`, `bamboo_clump`, `plastic_stool` (hero web GLBs), converted/optimised (simplification, quantisation, meshopt compression) with no visual redesign. Attribution is shown in the app's start screen, help panel and `docs/licenses/ATTRIBUTION.md`.
- **Recorded audio**: Wikimedia Commons files under CC BY 2.1 JP, CC BY-SA 4.0 and public domain — per-file authors, licences, edits and measurements in `docs/licenses/AUDIO_ATTRIBUTION.md`.
- **Design brief and characters**: the project author. Built with Three.js (MIT), Vite (MIT), Playwright (Apache-2.0), gltf-transform (MIT); UI fonts via Google Fonts (OFL, optional network stylesheet with local fallbacks).
- **No AI-generated imagery** is used as an asset anywhere: every texture/model is scanned (Poly Haven / Asia 3D Assets), procedural, or hand-authored canvas graphics.