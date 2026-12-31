# R10 — Photorealism Rebalance + Mobile Experience Report

**Date:** 2026-12-31 · **Branch:** `r4-hyperrealism` · **Base:** `9e0f4e7` + the uncommitted phone-access pass
**Final desktop captures:** `docs/r9/r10/` (11 acceptance cameras, 1600×900, `tools/r9_shoot.mjs`)
**Final phone captures:** `docs/mobile/final/` (portrait 390×844 + landscape 844×390, DPR 2, `tools/mobile_check.mjs`)

This closes the open R9 photorealism brief (exposure/look, ground, vegetation, distant hills, QA) and
finishes the phone-access pass with portrait FOV, mobile LODs, safer HUD layout and a repeatable mobile
smoke test. Scene 01 only; the golden-hour memory sequence keeps its procedural sky and restores the
HDRI on return (verified below).

## 1. Photorealism changes

### Lighting, atmosphere and grade
- `src/library/environment.js` (present preset): exposure 1.30 → 1.24, sun 9.0 → 8.4, hemi 0.50 → 0.47,
  env 0.58 → 0.55, warmer key / cooler haze, fog density 0.0012 → 0.0010, grain 0.008 → 0.004,
  bloom 0.04 → 0.035, vignette 0.14 → 0.20. The old stack pushed lit ground to p95 0.77–0.90.
- `src/core/postfx.js`: present-day linear-light look — contrast around 18 % grey, restrained
  saturation (+5 %), cool-shadow / warm-highlight split tone, tiny shadow fill (0.0018–0.0030 linear)
  so shaded eaves stay readable without washing blacks. Memory blends only 38 % toward this look and
  keeps its own warm grade.
- `src/world/terrain.js` mountains: switched from lit `MeshStandardMaterial` (which blew the ridges
  out to pale cut-outs) to `MeshBasicMaterial` with calibrated linear albedo, multi-scale canopy
  mottling, baked aerial haze per layer and `fog:false`. Three ridge layers now read blue-grey far /
  teal mid / forest-green near.
- Side hills: pushed the west/east ridges back (foot −34 / +82), doubled mesh density (1.6 m rows,
  38 columns), and moved them to the same baked basic material with multi-scale forest-cover colour
  and valley-foot mist. They no longer read as a smooth lit green wedge.

### Ground
- `src/world/yard.js`: dry layer swapped from the gravelly `grass_path_3` to scanned `sparse_grass`;
  gains lowered to (0.92, 0.98, 0.90, 0.92), soil/gravel/litter tints deepened, dry coverage reduced
  (threshold 0.34–0.86, ×0.72), normal strength 0.85 → 1.05, env 0.34 → 0.26.
- Fixed a latent overlap bug: the splat overlay could dip ~3.5 cm below the base meadow, so the base
  showed through as polygon patches once macro contrast rose. The overlay now sits at
  `0.024 + relief × 0.5` above the base, and `yardGroundHeight()` follows (+0.026).
- `src/world/terrain.js` base meadow: deeper/cooler green vertex palette (R 0.80→0.62, G 0.88→0.98,
  B 0.74→0.58, lower value), olive rather than sand dry patches, and world-space macro variation
  (`scale 0.085, contrast 0.28`) to break the distant tiling.

### Vegetation and glazing
- `src/world/vegetation.js`: deeper summer foliage palette for card trees, grass and rice; scanned
  tree leaf tints/backlights reduced (keyaki 1.0→0.78, sakura 0.80→0.62, fir 0.66→0.58, sugi/akamatsu/
  bamboo/eoak/spine rebalanced); scanned ground-cover tints and backlights lowered; rice card material
  tinted `0xc2c7b4` and leaf-card material `0xe2e5d8` to stop sun-facing lime/neon patches.
- `src/world/buildings.js`: House C frosted glazing darkened and made more reflective
  (colour `0xb7c6c4`, roughness 0.24, opacity 0.86, env 2.0, clearcoat 1.0, emissive 0.055) so the
  local reflection probe actually reads.

### Memory sequence
- Untouched mechanics: present HDRI → `snapMemory(1)` procedural golden-hour sky → `snapMemory(0)`
  HDRI restored. `node tools/r8_memory_check.mjs`: `uHdriMix 1 → 0 → 1`, `envInt 0.33 → 0.66 → 0.33`,
  `hemi 0.3008 → 0.55 → 0.3008`, 0 issues. Capture: `docs/r8/final/memory_golden_hour.png`.

## 2. Photometric QA (baseline `r9_place3` → final `r10`)

| Shot | mean | p95 | dark<0.03 | clip>0.98 |
|---|---|---|---|---|
| 01_houseC_wide | 0.446 → 0.412 | 0.772 → 0.739 | 3.3 % → 3.5 % | 0 → 0 |
| 02_houseC_facade | 0.465 → 0.435 | 0.777 → 0.749 | 2.5 % → 2.8 % | 0 → 0 |
| 03_ground_foundation | 0.334 → 0.305 | 0.776 → 0.768 | 4.4 % → 4.1 % | 0 → 0 |
| 04_yard_garden | 0.269 → 0.228 | 0.744 → 0.620 | 6.7 % → 6.3 % | 0 → 0 |
| 05_canopy_trunk | 0.385 → 0.367 | 0.898 → 0.903 | 1.0 % → 1.6 % | 1.06 % → 1.29 % (sun disc) |
| 06_trunk_base | 0.340 → 0.319 | 0.830 → 0.839 | 4.6 % → 5.1 % | 0 → 0 |
| 07_treeline | 0.411 → 0.377 | 0.763 → 0.723 | 6.7 % → 6.7 % | 0 → 0 |
| 08_vista | 0.505 → 0.451 | 0.801 → 0.751 | 0.7 % → 1.3 % | 0 → 0 |
| 09_road_edge | 0.396 → 0.345 | 0.771 → 0.687 | 0.1 % → 0.5 % | 0 → 0 |
| 10_fp_approach | 0.460 → 0.432 | 0.776 → 0.749 | 2.9 % → 3.1 % | 0 → 0 |
| 11_fp_explore | 0.428 → 0.391 | 0.803 → 0.755 | 3.2 % → 2.9 % | 0 → 0 |

Result: highlight stacking is gone (p95 mostly 0.69–0.76, no clipped highlights outside the sun disc),
shadows stay in the 2.5–6.7 % range, and the scene reads deeper green / cooler haze instead of a flat
yellow-green sheet. Desktop budget: 1099 draw calls, 9.77 M tris, 27 texture sets / 314 textures
(+`sparse_grass` for the dry lawn layer), 0 console errors.

## 3. Mobile experience

### Rendering budget
- Touch devices use pixel ratio 1, no MSAA HDR target, SMAA still on, and shadow maps 1536 Auto /
  2048 High / 1024 Medium/Low.
- `createVegetation(scene, { mobile })` drops every scanned tree one LOD level (keyaki LOD0 → LOD1,
  LOD1 companions → LOD2, bamboo/eoak/spine likewise). First-frame triangles in the phone emulator:
  **9.63 M → 5.98 M (−38 %)**, draw calls ~1030 portrait / ~1089 landscape.
- Auto mode still steps render resolution down (0.15 per 90-frame window) when average frame time
  exceeds 32 ms.

### Controls and layout
- Portrait FOV widens 62° → 74.9° (formula `62 + (1 − aspect) × 24`, clamped to 80) so the road is not
  cropped; landscape stays 62°.
- Place label moved below the HUD buttons on touch; buttons compacted (121 / 68 / 64 px) and a
  320–380 px rule keeps all three on one row.
- Sound button updates to **Muted** with `aria-pressed`; pause text says **Tap anywhere to keep walking.**
  and the return hint uses `white-space: nowrap`.
- Memory skip button moved to the top-right under the cinema bar so it no longer collides with
  subtitles; toast raised to 31 vh so it clears the Examine prompt.
- Mobile quality preference stored under its own key (`tshd-quality` on touch, `tshd-quality-desktop`
  on desktop) so a phone setting cannot degrade desktop.
- Web manifest now ships 192/512 home-screen icons (`public/icon-192.png`, `public/icon-512.png`).

### Smoke test (`node tools/mobile_check.mjs`)

| Check | Portrait 390×844 | Landscape 844×390 |
|---|---|---|
| Start tap → playing | pass | pass |
| Look drag Δyaw | +0.342 rad | +0.342 rad |
| Joystick walk | 3.98 m in 0.9 s | 4.10 m in 0.9 s |
| Quality cycle / save | Auto → High, saved | Auto → High, saved |
| Sound → Muted | label Muted, pressed true | label Muted, pressed true |
| Pause / resume | pass (touch UI hidden / restored) | pass |
| Examine → memory → skip → return → continue | pass | pass |
| FOV / shadow / tris | 74.9° / 1536 / 5.98 M | 62° / 1536 / 6.05 M |
| Label / button overlap | none | none |
| Console errors / warnings / failed requests | 0 | 0 |

## 4. Verification run

```
cmd /c "npm.cmd run build"          # pass
node tools/qa.mjs                   # pass (0 issues; fixed stale bike coords in the test)
node tools/library_check.mjs        # pass, 0 issues (36 sets, 32 model slots, 27 loaded at boot)
node tools/r8_memory_check.mjs      # pass, HDRI 1→0→1, 0 issues
node tools/r9_shoot.mjs r10         # 11 shots, LOGS none
node tools/mobile_check.mjs         # portrait + landscape, 0 issues
```

`tools/qa.mjs` and `tools/r8_memory_check.mjs` now read the live bicycle position instead of the
pre-R9 z 13.6 coordinates, so the Examine prompt is actually in range again.

## 5. Remaining limits

- The scene is still stylised-realistic rather than photographic: card-tree canopies and low-poly
  scanned LODs remain the main silhouette tell, and House C glazing still reads more frosted than
  mirror-reflective.
- Side-hill forest cover is baked vertex colour, not geometry; it holds at mid-distance but would
  need real tree instances for a close camera.
- Mobile frame rate was not measured on physical hardware; the smoke test verifies controls, LOD
  budget, layout and state flow in emulated Chromium. Auto resolution stepping is the safety net.
- Deferred placement decisions from R9 (road widening, House A ridge, House B eave, card-tree baseY,
  extra bamboo) remain untouched.
