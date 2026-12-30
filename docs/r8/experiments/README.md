# R8 Graphics Experiments — Ledger

All captures use the production Three.js app, fixed 1600×900 cameras, DPR 1, `present` preset, ACES tone mapping, post-processing on unless marked raw. Baseline for each A/B is R7 at commit `7891b99`.

## A — Lighting

- R7 already calibrated direct key/fill, exposure, fog and post (`docs/r7/experiments/look2/`).
- Under the HDRI experiment, lowering hemisphere/environment according to the measured HDRI exposure gave more directional daylight with readable shadows.
- Preliminary HDRI variants: `docs/r8/experiments/hdri_tuned/` (`tuned1` env .60/bg .85/hemi .55, `tuned2` env .50/bg .75/hemi .42/exp 1.0, `tuned3` env .72/bg .85/hemi .30). `tuned2` gave the closest daylight balance.
- **Important final correction:** those exploratory images used rotation `+1.841`. Measuring the brightest HDRI pixel (2048×1024) gives sun direction `[-0.5108, 0.742, 0.4336]` after the correct rotation `-1.8419`. Production `present` now uses that aligned `sunDir`; all `docs/r8/final/` captures use the corrected alignment.

## B — Environment lighting / sky

- `docs/r8/experiments/hdri/`: baseline procedural sky, HDRI IBL only, and HDRI background + IBL (untuned).
- HDRI gives much richer sky reflection and visible photographed cloud structure than the analytical gradient/noise sky. It also produced a brighter/noisier image until env/hemi scales were tuned.
- Final production: Poly Haven CC0 `kloofendal_48d_partly_cloudy_puresky_2k.hdr` (2048×1024 HDR, 5,451,493 bytes) at `public/assets/r8/sky/`. Sky shader samples the real HDR sky for present daylight and blends back to the procedural golden-hour sky during memory; present PBR environment is `PMREMGenerator.fromEquirectangular(hdriTex)`; memory uses the procedural PMREM. Final values: background intensity .75, env scale .52, hemi scale .54, exposure 1.0.
- Memory validation: `docs/r8/final/memory_golden_hour.png` and `tools/r8_memory_check.mjs`: present `uHdriMix=1`, memory blend 1 -> `uHdriMix=0`, return -> `uHdriMix=1`; no console issues.

## C — Shadows and occlusion

- `docs/r8/experiments/post/`:
  - `PCFSoftShadowMap` is removed in Three r188; forcing it logs a warning and falls back to PCF. Rejected.
  - `VSMShadowMap` with radius 4 was tested and is softer/darker around eaves, but the gain over PCF was not clear enough to justify changing the global shadow pipeline. Not retained.
  - SMAA was tested before OutputPass and is retained (see F).
- Installed Three r188 provides GTAO/SSR only under `examples/jsm/tsl/display` (TSL/WebGPU node path). The app uses WebGLRenderer plus many custom GLSL `onBeforeCompile` shaders (wind, macro variation, foliage, yard splat); a full TSL/WebGPU port is not a safe graphics tweak and was not claimed or attempted.
- Result: directional PCF shadow map (4096) with R7 radius 3.5 remains, plus a local reflection probe (E) rather than a fake AO overlay. Contact-shadow quality remains an honest limitation.

## D — Material response

- Existing scanned PBR sets, R7 foliage value correction, macro variation and scanned roughness/AO remain.
- HDRI replaces the low-frequency procedural sky IBL, giving richer environment lighting on plaster, roof, road, foliage and ground. No geometry, scatter or new object assets were added.
- `docs/r8/compare/houseC_r7_vs_r8.png` and `keyaki_woodland_r7_vs_r8.png` show the integrated result.

## E — Reflections

- `docs/r8/experiments/probe/`: baseline R7, local probe only, and probe + tuned HDRI. A local 256px HDR cube probe captured from the front of House C (glass hidden during the capture), prefiltered with PMREM and assigned only to House C clear/frosted glass.
- `docs/r8/experiments/glass_tune/`: env intensity 1.0/1.4/1.8/2.2. Reflection/darkening increases subtly; 2.2 retained for the strongest local glass response.
- Production code: `src/core/reflections.js`, invoked in the boot stages after the yard/ground is built. One-time capture, no repeated per-frame reflection pass.

## F — Image quality

- SMAA tested in linear light before OutputPass: `docs/r8/experiments/post/baseline_*` vs `smaa_*`. Subtle but cleaner silhouettes/edges; retained as `SMAAPass` in `src/core/postfx.js`.
- ACES remained; Neutral and AgX were already rejected in R7. No sharpening, extra grain, vignette or bloom was added.
- Raw captures (post disabled): `docs/r8/final_raw/` and `docs/r8/final/*_raw.png`.

## G — Integrated graphics

- Final runtime captures: `docs/r8/final/` (presentation), `docs/r8/final_raw/` (raw), `docs/r8/final/memory_golden_hour.png` (memory fallback).
- Comparisons: `docs/r8/compare/houseC_r7_vs_r8.png`, `docs/r8/compare/keyaki_woodland_r7_vs_r8.png`.
- Build and QA passed; performance in `docs/r8/performance.json`.