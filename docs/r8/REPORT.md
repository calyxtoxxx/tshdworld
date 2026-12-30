# TSHDWORLD R8 — Real-World Graphics Pipeline Upgrade

**Starting commit:** `7891b9938e1cdfa29d2fe5ab9afa9e8e47a33db6` (`r4-hyperrealism`).
**Date:** 2026-12-30.
**Goal:** improve the existing world's photographic rendering quality without rebuilding the house/tree/ground assets or adding scatter.

## 1. Implemented graphics changes

### Real HDR sky, IBL and sun alignment — `src/core/sky.js`, `src/library/environment.js`

- Added a genuine CC0 Poly Haven HDR sky: `public/assets/r8/sky/kloofendal_48d_partly_cloudy_puresky_2k.hdr` (2048×1024, 5.45 MB; Greg Zaal / Jarod Guest; Poly Haven CC0-1.0).
- `HDRLoader` loads the HDR into a half-float linear texture. Present-day PBR environment lighting uses `PMREMGenerator.fromEquirectangular` on the HDRI; the memory sequence uses the existing procedural PMREM and golden-hour sky.
- The sky shader now blends the HDRI background into the existing procedural memory sky, so the transition to the "Riding Home" memory retains its original golden-hour look.
- Aligned the directional light to the HDRI sun: brightest-pixel measurement gave HDR sun elevation 47.9°, azimuth after rotation `-1.8419 rad`; present `sunDir` is now `[-0.5108, 0.742, 0.4336]`, so sky reflections and cast-shadow direction agree.
- HDRI exposure scaled to the measured environment: background intensity 0.75; env scale 0.52; hemi scale 0.54; exposure 1.0. Memory preset is unchanged.

### House C local reflection probe — new `src/core/reflections.js`

- After terrain, buildings, vegetation and grounds are loaded, a one-time 256px HDR CubeCamera captures the House C surroundings with House C glass hidden, centred just outside the facade at eye height.
- The cube is prefitered through `PMREMGenerator.fromCubemap`; only House C clear/frosted glass materials receive the local reflection environment (`envMapIntensity 2.2`). Other houses/windows remain on the global environment to avoid unintended changes.
- This is a position-appropriate local reflection probe, not an extra per-frame scene pass. It makes the glass respond to nearby foliage/sky/facade instead of a generic sky gradient.

### SMAA anti-aliasing — `src/core/postfx.js`

- Added Three.js `SMAAPass` in linear light immediately before `OutputPass` (existing 4× MSAA render target and ACES/bloom/grade chain retained).
- Reduces foliage/frame-edge aliasing without sharpening filters or extra grain. VSM shadows and removed PCFSoft mode were tested and rejected (see experiment ledger).

### Boot integration — `src/main.js`

- Sky loading stage now awaits `sky.loadHDRI()` and falls back to procedural sky if missing.
- Added one async/visual stage "Resolving House C reflections" after grounds are built.
- Reflection module handle is exposed on the debug API (`window.__TSHD__.modules.reflections`) for QA.

No house, tree, road, terrain, vegetation placement, prop or gameplay asset was rebuilt or added. R7's recessed House C openings, roof relief, foliage value tuning and yard splat remain.

## 2. Controlled experiments (all at fixed cameras, 1600×900, present)

Full detail: `docs/r8/experiments/README.md`.

| Experiment | Evidence | Result |
|---|---|---|
| A — Lighting | `docs/r8/experiments/hdri_tuned/`, R7 `docs/r7/experiments/look2/` | Directional key/fill calibrated; HDRI exposure tuned to `tuned2` balance. Final sun direction aligned to measured HDRI sun. |
| B — Environment lighting | `docs/r8/experiments/hdri/`, `hdri_tuned/` | Real HDR sky gave photographed cloud structure and richer IBL/reflections; tuned background+IBL retained; memory fallback verified. |
| C — Shadows/occlusion | `docs/r8/experiments/post/` | `PCFSoftShadowMap` removed in Three r188 (warning/fallback); VSM softer but not clearly better, rejected. No WebGL GTAO/SSR pass in installed Three r188; TSL/WebGPU migration rejected as incompatible with current custom GLSL pipeline for this pass. |
| D — Materials | `docs/r8/compare/houseC_r7_vs_r8.png`, `docs/r8/final/yardC_ground.png` | HDRI IBL + reflection probe improve response on plaster, roof, road, foliage and glass. No new noise or asset scatter. |
| E — Reflections | `docs/r8/experiments/probe/`, `docs/r8/experiments/glass_tune/` | Local House C probe clearly darkens/reflects surroundings on glass; env intensity 2.2 retained after 1.0–2.2 comparison. |
| F — Image quality | `docs/r8/experiments/post/*smaa*`, `docs/r8/experiments/post/*vsm*`, raw captures | SMAA retained; ACES/Neutral/AgX kept from R7 decision; no post tricks added. |
| G — Integrated | `docs/r8/final/`, `docs/r8/compare/` | Combined result captured and inspected; see visual assessment below. |

## 3. Visual assessment and evidence

**Comparison sheets (R7 → R8):**
- `docs/r8/compare/houseC_r7_vs_r8.png`
- `docs/r8/compare/keyaki_woodland_r7_vs_r8.png`

**Final runtime captures (`docs/r8/final/`, 1600×900, DPR 1, present, post ON):**
`yardC_wide.png`, `houseC_facade.png`, `fp_houseC.png`, `yardC_ground.png`, `yardC_garden.png`, `yardC_from_wall.png`, `ground_transition.png`, `garden.png`, `road_edge.png`, `roof_close.png`, `wall_window_close.png`, `foundation_contact.png`, `houseC_from_woodland.png`, `trunk_base.png`, `canopy_leaves.png`, `treeline.png`, `vista.png`, plus raw close-ups `*_raw.png` where captured and `memory_golden_hour.png`.

**Raw selected captures:** `docs/r8/final_raw/` — `houseC_facade_raw.png`, `fp_houseC_raw.png`, `yardC_wide_raw.png`, `yardC_ground_raw.png`, `yardC_from_wall_raw.png`, `ground_transition_raw.png`, `treeline_raw.png`, `vista_raw.png`, `canopy_leaves_raw.png`.

**What is visibly improved vs R7:**
- The sky is no longer a low-frequency procedural gradient/noise approximation; it shows a real photographed cloudscape and real HDR sky light. It is consistent with the HDRI sun direction and cast shadows.
- Daylight has richer depth and crisper contrast in the sky, while the present day still retains readable shadow detail and the calibrated R7 tone.
- House C windows are now darker, locally reflective glass with surrounding-environment response instead of bright flattish blue/white panels. The effect is clearest in `yardC_ground.png`, `yardC_from_wall.png`, and `wall_window_close.png`.
- Foliage and plaster/roof/road materials receive richer environment lighting without additional geometry or scatter.
- The golden-hour memory sequence still falls back to its original procedural sky; verified by `docs/r8/final/memory_golden_hour.png` and `tools/r8_memory_check.mjs`.

**What remains artificial / not photoreal:**
- Tree branching/foliage silhouettes are still visibly procedural; HDRI lighting cannot fix the underlying low-poly/stylized crown structure.
- Ground still reads as a textured/displaced surface rather than photographic soil/grass at wide distance; there is no ground-contact SSAO/GI implementation.
- Glass reflection is a one-time static local probe, not screen-space or planar reflection; curtains remain simple flat pale surfaces in close-up.
- Roof surface is regular and still game-asset-like at close range; plaster weathering is broad and uniform.
- Distant terrain/woodland edges are simplified; HDRI cloudscape may look more vivid than a hazy Japanese summer reference, so it is a visual improvement rather than an exact reference match.
- No full GI, temporal anti-aliasing, GTAO or SSR was implemented; VSM/PCFSoft were evaluated and rejected. This pass is a substantive rendering-pipeline improvement, **not** a claim of photographic acceptance.

## 4. Technical verification

- `cmd /c "npm.cmd run build"`: passed after all final changes (Vite 7.3.8, 49 modules).
- `node tools/qa.mjs`: passed — state playing, pointer lock true, audio 48 kHz, walk 2.60 m, strafe 1.11 m, mouse look −1.516, bicycle prompt, memory enter/skip/return, `issues: []`.
- Memory check (`node tools/r8_memory_check.mjs`): `hdriLoaded=true`, present `uHdriMix=1`, envInt `.4992`, hemi `.4212`, sun `3.0`; memory blend `1` → `uHdriMix=0`, envInt `.66`, hemi `.55`; returned present → `uHdriMix=1`. Zero issues; golden-hour screenshot saved.
- `node tools/library_check.mjs`: passed lazy load/dispose, texture sharing, variants, safe variants, instancing/disposal, `issues: []` (tracked `docs/library_check.json` restored to HEAD so old evidence was not overwritten).
- Runtime captures: standard 13-shot pass, extra close pass, raw selected pass and memory check — all zero console/page issues. Standard capture info: calls 786, tris 8,719,226, geometries 591, textures 314, programs 102 at 1600×900. (Counters vary with view/state; performance harness wide = 1,040 calls, 9,231,100 tris, 314 textures.)
- HDRI asset: 2048×1024 half-float HDR, 5,451,493 bytes, embedded in `public/assets/r8/sky/`; license/source recorded in `docs/r8/asset-manifest.json` and `docs/r8/REPORT.md`.

### Performance (fresh `node tools/perf.mjs --out docs/r8/performance.json`, run alone)

| Viewport / DPR | FPS (vsync) | Wide GPU median / p95 | Raw GPU median | Bike GPU median | Memory GPU median | Issues |
|---|---:|---:|---:|---:|---:|---:|
| 1600×900 @1.0 | 60.03 | **8.99 / 9.91 ms** | 7.23 ms | 8.33 ms | 8.95 ms | 0 |
| 1920×1080 @1.0 | 60.12 | **9.93 / 10.67 ms** | 7.41 ms | 9.21 ms | 9.56 ms | 0 |
| 1600×900 @1.5 (2400×1350 buffer) | 60.13 | **11.55 / 12.13 ms** | 8.39 ms | 11.12 ms | 10.55 ms | 0 |

Compared with R7 (8.51 / 9.91 / 11.27 ms wide medians), R8 costs about +0.5 ms at 900p, +0.02 ms at 1080p and +0.3 ms at 2400×1350 while staying vsync-capped at ~60 FPS. Performance is supporting evidence, not visual acceptance.

## 5. Files

**Modified source**
- `src/core/sky.js` — HDRI loader, present HDRI/procedural memory blend, HDRI PMREM, sun-aligned rotation, env/hemi scaling.
- `src/core/postfx.js` — SMAA pass before OutputPass.
- `src/library/environment.js` — present sunDir alignment to HDRI, exposure 1.0, HDRI scales.
- `src/main.js` — async HDRI boot stage, reflection-probe stage, debug module exposure.

**New source/assets**
- `src/core/reflections.js`
- `public/assets/r8/sky/kloofendal_48d_partly_cloudy_puresky_2k.hdr`

**New R8 evidence/tools/docs**
- `docs/r8/REPORT.md`, `docs/r8/asset-manifest.json`, `docs/r8/experiments/README.md`
- `docs/r8/experiments/{hdri,hdri_tuned,probe,post,glass_tune}/`
- `docs/r8/compare/{houseC_r7_vs_r8,keyaki_woodland_r7_vs_r8}.png`
- `docs/r8/final/`, `docs/r8/final_raw/`, `docs/r8/performance.json`
- `tools/r8_memory_check.mjs`, `tools/r8_compare.mjs`

## 6. Tools and delegation

- **Orchestrator:** GPT-6 Luna — pipeline audit, controlled graphics experiments, HDRI inspection/alignment, visual acceptance review, source integration, regression and performance verification.
- **DeepSeek worker (Marin):** no new R8 model/asset production task; the scope was explicitly graphics/runtime pipeline, and the orchestrator executed the controlled experiments and integration. R7 worker output remained unchanged and preserved.
- **Tools actually used in R8:** Three.js 0.188 WebGLRenderer/EffectComposer/SMAAPass/HDRLoader/PMREMGenerator/CubeCamera, Vite/Node, Playwright/Chromium runtime captures and QA, PowerShell/Node HTTP fetch for Poly Haven CC0 HDR. No Blender/Baku production was used because no new geometry was needed; no such claim is made.

## 7. Next task

The highest-value next graphics correction is **ground/vegetation contact and material response**: implement a viable WebGL-compatible contact-occlusion/ambient-occlusion approximation or a lighter WebGPU/TSL prototype tested against this runtime, and tune foliage/ground shading under the new HDRI. Do not rebuild models or add scatter as a substitute.