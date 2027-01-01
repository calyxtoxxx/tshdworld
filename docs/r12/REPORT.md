# R12 — Photoreal finish pass (Scene 01)

_2027-01-01. Branch `r4-hyperrealism` (pushed to `main` for deploy)._

## Goal
Push the present-day afternoon look of Scene 01 closer to a photographed frame: physical contact
shading, airborne atmosphere and photographic lens signature — without regressing mobile, the
memory sequence or frame budget.

## What was added

### 1. Ground-truth ambient occlusion (GTAO)
- three r188 removed the classic `GTAOPass` from `examples/jsm/postprocessing` (only the WebGPU TSL
  node remains). The r187 pass + its two shaders are **vendored** into `src/core/gtao/`
  (`GTAOPass.js`, `GTAOShader.js`, `PoissonDenoiseShader.js`) with imports re-pointed to the
  installed three addons (`Pass.js`, `CopyShader.js`, `SimplexNoise.js`).
- Wired into `src/core/postfx.js` right after `RenderPass`: half-resolution AO + Poisson denoise
  (16 samples, radius 0.62 m, `blendIntensity 0.9`), multiplied into the HDR beauty buffer before
  bloom/grade. Adds contact darkening under eaves, foundations, plants, poles and curbs.
- Quality-gated: on for desktop **Auto/High**, off for **Medium/Low** and all touch devices.
- Measured cost on RTX 5060 Ti (1600×900): GPU median 8.03 → 9.24 ms, still 60 fps at all three
  perf configs (see `docs/performance.json`).

### 2. Airborne atmosphere (`src/world/atmosphere.js`)
- 480 GPU points (220 on touch): sunlit dust motes + drifting seeds in a camera-following 16×8×16 m
  wrap volume. Prevailing breeze along the road, per-particle sway, slow seed descent, seamless
  wrap fade, world-size point sizing that stays perspective-correct on resize, sub-pixel fade so
  distant motes never alias into fireflies. Disabled on Low quality.

### 3. Photographic lens signature (`GradeShader` in `src/core/postfx.js`)
- Mild barrel distortion (wide 62° view) and radial chromatic aberration that grows toward the
  frame edge (`uDistort -0.020`, `uCA 0.0022`), applied in linear light before tone mapping.
  Memory grade, heat shimmer, vignette and grain are unchanged.

### 4. Tooling
- New `tools/r12_check.mjs`: boots the production build, verifies AO + motes are on at High quality,
  captures fixed-camera on/off stills (`docs/r9/r12/`) and asserts a measurable pixel delta for
  each effect (AO 0.054 mean delta, motes 0.00009) with 0 console errors. Report:
  `docs/r9/r12/r12_check.json`.
- Fixed stale bike coordinates in `tools/perf.mjs` (R9 moved the bicycle to z 12.3; perf's memory
  step never started). Now uses the live bicycle position like `qa.mjs`.
- `__TSHD__` debug API: `setAO(on)`, `aoEnabled`, `setMotes(on)`, `motes`, `modules.atmosphere`;
  `info()` reports `ao` / `motes`.

## Verification (all green)
- `npm run build` — ok.
- `node tools/r12_check.mjs` — pass (aoDefault/motesDefault true, deltas above, issues []).
- `node tools/r9_shoot.mjs r12` — 11 stills, LOGS none, photometry consistent with R10.
- `node tools/qa.mjs` — pass, 0 issues (memory skip return 2162 ms).
- `node tools/physics_check.mjs` — pass, 0 issues.
- `node tools/r8_memory_check.mjs` — HDRI 1→0→1 restored, 0 issues.
- `node tools/library_check.mjs` — pass, 0 issues.
- `node tools/mobile_check.mjs` — pass, 0 issues (ao false, motes true on touch).
- `node tools/perf.mjs` — 60 fps, 0 issues; GPU median 9.24 / 10.45 / 11.27 ms (1600×900, 1080p, 2400×1350).

## Fix: House C roof penetration
- The `tree_akamatsu` LOD1 pine at z −31.2 / lat −10.8 (2.3 m off House C's north eave) had needle
  pads and its trunk clipping straight through the north roof slope and west gable. Found by
  species-bisection captures (hide each scan slot, fixed cameras). Moved to z −26.5 / lat −11.5,
  7 m clear of the eave line — composition of the hero vista is preserved.
- Swept House A, House B and the shop roofs at elevated cameras: no other penetrations.
- Re-verified: r12_check, qa, physics_check, r9_shoot r12 (LOGS none).

## Fix: plants and boulders strewn across the road near House B
- Two oversized-asset scale bugs in `src/world/grounds.js`:
  - `weeds` (weed_plant_02, 1.5 × 2.0 m at s=1) were placed at scale 1.5–2.5 at the wall foot →
    2.4–3.7 m rosettes carpeting the road along z 0–9. Scaled to 0.3× (≈0.5–0.7 m verge plants),
    right-side weeds nudged off the asphalt lip, pot weeds scaled to fit their clay pots.
  - `stepping_stones_chunky` (rock_07, 2 m long at s=1) used scale 1.9–2.35 × stone size →
    3–5 m red boulders spilling onto the road at the House B path; `loose_garden_stones` used
    rock_07 at 1.4–2.2× (3–4 m boulders beside the road). Chunky stones now 0.42–0.56×, loose
    stones 0.3× — proper 0.4–1 m stones; both paths still read correctly.
- Diagnosed by per-child hide bisection + instance-matrix probes against the fixed cameras.
- Re-verified: r12_check, qa, physics_check, r9_shoot r12 (LOGS none).

## Remaining limits
- AO is screen-space: thin cards/leaf edges can show slight darkening (no visible artifacts in the
  11 acceptance views).
- Motes are unlit (no per-pixel sun occlusion), tuned to stay subtle against bright sky.
- 4k HDRI rejected: raw .hdr would exceed the 25 MiB Cloudflare asset cap; 2k sky stays.