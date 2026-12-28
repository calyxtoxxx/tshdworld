# The Summer We Left Behind

**An immersive photorealistic JayHoon memory world — Scene 01: The Village Entrance (vertical slice + photorealism / asset-library upgrade).**

A quiet Japanese countryside in midsummer, inspired by the atmosphere and environmental storytelling of *The Summer Hikaru Died*. Jay and Sunghoon are never in the present-day world; they only come back inside the memories held by the objects they left behind.

![Village entrance — present day](docs/closeups/01_entrance_start.png)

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
| Milestones 4–5 | House interior, school, shop interior, riverside, wooded path, photograph room, final location | Not built (layout only) | `docs/02-world-layout.md` |

---

## What is in the upgraded Scene 01

- **Rendering**: Three.js 0.188, WebGL2 renderer, ACES tone mapping, 4096 shadow map, PMREM sky IBL, HDR post chain (subtle bloom → custom grade pass with heat shimmer, vignette, film grain and memory warmth → output pass). The scene remains convincing with post-processing disabled (`docs/closeups/*_raw.png`).
- **Sky & light**: analytic sky dome with sun disc, glow and drifting clouds; `src/library/environment.js` holds six lighting presets (`present`, `memory`, `morning`, `overcast`, `dusk`, `night`); Scene 01 blends present afternoon ↔ late-afternoon memory.
- **Road system**: scanned asphalt (`asphalt_02`) with metre UVs, vertex-baked wheel tracks/crown/edges, 15 irregular repair patches, 2 trench repairs, 16 tar crack seals, scanned brushed-concrete U-gutters with algae/dirt shading, cast grates, irrigation channel with physical water and footbridge slabs, flooded paddies (physical water, `farm_soil` mud, grass bunds), gravel farm track, meadow terrain with cut-outs, three hazy mountain rings.
- **Architecture**: scanned concrete-block walls, plastered/timber houses A/B/C with real tiled roof geometry (eave tile ends, ridge caps, verge tiles, rafters, gutters, downpipes), pleated linen curtains behind physical glass, laundry, balcony, engawa veranda, shoji, kawara/corrugated roofs, storefront with bespoke signboard, sagging striped linen awning, bench, crates, real plastic stools and potted plants.
- **Vegetation**: 28 scanned Poly Haven trees as the primary near/hero representation (real trunks, branches and individual leaf geometry; instanced per mesh/LOD with alpha-tested shadows, wind sway and backlight translucency), distant card-tree belts as LOD only, scanned grass clumps, ferns, shrubs and nettles, 105 Asia 3D Assets `rice_growing` patches along the near paddy edges plus deeper-green card rice bulk, wind waves and gusts.
- **Roadside props**: concrete utility poles with insulators, transformer, guard sleeve, streetlight and swaying wires; detailed vending machine with emissive drink display, point light, fence, recycle bin and concrete apron; pipe guardrail, curve mirror, signs, traffic cones.
- **Bicycle & memory**: procedural mamachari by the wall; the 26 s "Riding Home" memory with two IK riders on bicycles, cinematic camera, letterbox, six subtitle beats, restrained pad/freewheel/bell and exact-pose return.
- **Audio**: recorded Wikimedia Commons layers (abura-zemi chorus, minmin-zemi, wind + leaves, garden birds, hototogisu, uguise) in Ogg/MP3 with seamless loops and measured calibration, layered over synthesized cicadas, wind, spatial pole/vending hums, footsteps, and the memory mix; graceful synth-only fallback if files fail.
- **Asset library**: 25 scanned CC0 PBR texture sets, 16 optimised GLB model slots with LODs (Meshopt + WebP + meshoptimizer simplification), material/model/environment/architecture-kit modules, and a live showcase at `library.html`.

---

## Reusable master asset library

| Module / asset | Location | What it gives later scenes |
|---|---|---|
| Scanned PBR texture sets (25) | `public/assets/textures/` + `manifest.json` | Asphalt, concrete, block wall, plaster, roof tiles, timber, bark, soil, grass, gravel, corrugated iron, painted/rusty metal, linen — each with scanned physical tile size |
| Optimised models (16 slots, multi-LOD) | `public/assets/models/` + `manifest.json` | Trees, grass/ferns/shrubs, potted plants, rice, bamboo, plastic stool (Poly Haven CC0; Asia 3D Assets CC BY 4.0) |
| Material library | `src/library/materials.js` | `Materials.get(id, opts)` / `Materials.clone()` — UVs in metres, cached MeshStandardMaterials, fallbacks |
| Model library | `src/library/models.js` | `Models.loadModel(slot, lod)` / `Models.instantiate()` with Meshopt + Draco + WebP |
| Lighting presets | `src/library/environment.js` | Six atmosphere presets driving sky, sun, IBL, fog, exposure and post |
| Architecture kit | `src/library/architecture.js` | `buildBlockWall`, `buildKawaraRoof`, `buildSlidingWindow`, `buildSlidingDoor`, `buildEngawa`, `buildRainGutter`, `buildCorrugatedAwning`, `buildEaveRafters` |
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
│  ├─ assets/models/           16 optimised GLB slots (LOD0/1/2) + manifest.json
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
│  │  ├─ terrain.js            road, patches, gutters, grates, channel, paddies, meadow, mountains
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
│  ├─ closeups.mjs                 close-up quality review capture (45 stills + raw mode)
│  ├─ qa.mjs                       audio / pointer-lock / movement / skip-memory checks
│  └─ walkthrough.mjs              records docs/walkthrough.webm
└─ docs/
   ├─ 01-research.md … 04-visual-direction.md   Milestone 1 deliverables
   ├─ 05-milestones.md       milestone status & first-phase verification
   ├─ 06-asset-sources.md    client links investigation, provenance, licences, audit table
   ├─ 07-asset-library.md    reusable library reference
   ├─ 08-upgrade-report.md   upgrade QA log, defects fixed, performance, limits
   ├─ licenses/              ATTRIBUTION.md, AUDIO_ATTRIBUTION.md, CC texts
   ├─ screenshots/           gameplay / memory stills from the production build
   ├─ closeups/              45 close-up QA stills + 13 post-off (_raw) comparisons
   └─ walkthrough.webm       uninterrupted browser walkthrough (1:09, video only)
```

---

## Verification summary (production build, RTX 5060 Ti, headless Chromium 1260 / ANGLE D3D11)

| Check | Result |
|---|---|
| Build | `vite build` passes; main app + library showcase entries |
| Frame rate — 1600×900 DPR 1 / 1920×1080 DPR 1 / 1600×900 DPR 1.5 | **60.0 / 60.1 / 60.1 fps** wide view; **60.0 fps** during memory (vsync-capped) |
| Wide view | 822 draw calls, 3.58 M triangles incl. shadow pass, 269 textures, 506 geometries, 59 programs |
| Console errors / warnings | 0 in closeups, shoot, click-start, QA and library showcase runs |
| Bicycle memory | prompt → E → memory → return with exact saved pose; Space skip works |
| Audio | AudioContext running @ 48 kHz; 6 recorded layers loaded (Ogg/MP3 fallback tested); measured RMS/peak in `docs/licenses/AUDIO_ATTRIBUTION.md` |
| Close-up QA | `docs/closeups/` (45 + 13 raw), `node tools/closeups.mjs all` |
| Walkthrough | `docs/walkthrough.webm` — 1:09.04, 1280×720 VP9, 23.5 MB, prompt true, final state playing |

Full details and honest limits: `docs/08-upgrade-report.md`.

---

## Licence & attribution

- **Poly Haven** textures (25) and models (12): CC0 1.0 (credited voluntarily; sources in `public/assets/*/manifest.json`).
- **"Asia 3D Assets" by PandhuWibowo** — https://github.com/PandhuWibowo/asia-3d-assets — licensed under **CC BY 4.0**; used models `rice_growing`, `rice_plants`, `bamboo_clump`, `plastic_stool` (hero web GLBs), converted/optimised (simplification, quantisation, meshopt compression) with no visual redesign. Attribution is shown in the app's start screen, help panel and `docs/licenses/ATTRIBUTION.md`.
- **Recorded audio**: Wikimedia Commons files under CC BY 2.1 JP, CC BY-SA 4.0 and public domain — per-file authors, licences, edits and measurements in `docs/licenses/AUDIO_ATTRIBUTION.md`.
- **Design brief and characters**: the project author. Built with Three.js (MIT), Vite (MIT), Playwright (Apache-2.0), gltf-transform (MIT); UI fonts via Google Fonts (OFL, optional network stylesheet with local fallbacks).
- **No AI-generated imagery** is used as an asset anywhere: every texture/model is scanned (Poly Haven / Asia 3D Assets), procedural, or hand-authored canvas graphics.