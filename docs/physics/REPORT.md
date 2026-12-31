# R11 — Asset Physics / Grounding & Collision Pass

**Date:** 2026-12-31 · **Branch:** `r4-hyperrealism` · **Base:** `bac90b8`
**Audit tool:** `node tools/physics_check.mjs` → `docs/physics/r11/physics_check.json` + 4 spot screenshots
**Desktop captures:** `docs/r9/r11/` (11 acceptance cameras) · **Phone:** `docs/mobile/final/`

Scope: make every placed asset meet the surface it is supposed to stand on and make the walker
collide with the world instead of passing through it. No scene redesign, no asset replacement; the
R10 look and the golden-hour memory sequence are unchanged.

## 1. What was physically wrong

- The first-person walker had its own simplified floor formula: it floated ~0.36 m above the real
  gutter ditch and stayed at a flat `0.01` over the vending apron and shop forecourt.
- The R10 yard overlay raised the rendered lawn by 2.4–4.5 cm, but most ground dressing (stepping
  stones, pebbles, leaves, twigs, garden fence, crops, firewood, understory plants) still sampled the
  old base meadow height and was partially buried.
- Card-LOD trees and bushes were rooted at flat constants (`-0.07` / `-0.05`) while the meadow is
  `-0.09` plus yard undulation, leaving 2–9 cm of floating trunk on distant belts.
- Scanned grass clumps and bermuda tufts on the paddy bunds were still placed at `0.036–0.04` after
  R9 raised the bund crest to `+0.13` — the roots were 9 cm inside the earth.
- The faded traffic cone on the grass bank was placed at `y = -0.075` while the bank is `-0.034`,
  burying its rubber base ~4 cm.
- House B's road → veranda path stopped 0.77 m short of the veranda.
- Tree trunk colliders only covered `|lat| < 3.3`; trunks near the right-side nooks were not solid.

## 2. Changes

### Shared surface sampler — `src/world/surface.js` (new)
One source of truth for the visible height at any world XZ, matching the rendered meshes:
- asphalt crown (`0.035 m` centre), gutter profile down to `-0.38 m`, solid cast-iron grate tops at
  `-0.322 m`, left/right meadow and bank profiles, the yard splat overlay (including its soft edge
  fade), the vending apron (`0.010 m`) and the shop forecourt (`0.013 m`).
- Exports `baseSurfaceY`, `pavedSurfaceY`, `surfaceY` (assets/vegetation), `playerGroundY`
  (camera floor), `isGrateAt` and the shared profile tables.

### Walker floor + smoothing — `src/gameplay/player.js`
- `groundY()` now calls `playerGroundY()`: the camera dips into the real 0.38 m gutter when crossing
  it, stands on grate bars, and rises onto the apron / forecourt slabs. Eye height is smoothed over
  abrupt edges (`exp(-20·dt)`) and snaps on teleport/pause.
- `surfaceAt()` now uses the same grate test (including the z=36 grate that the old `k > 0` check missed).

### Yard overlay — `src/world/yard.js`
- Exported `YARD_BOUNDS` and `yardOverlayFade(x, z)`; `yardGroundHeight()` now includes the real edge
  fade (it previously added the full lift even at the boundary) and the mesh builder uses the same
  helper.

### Ground dressing — `src/world/grounds.js`
- Every placement now samples `surfaceY()` instead of `terrainGroundY()` / `yardGroundHeight()`:
  stepping stones, pebbles, leaves, twigs, garden fence posts/rails, crops, firewood, understory
  plants, pots, mossy rocks, loose stones, weeds and the stone lanterns.
- Garden crops lowered 1.8 cm so roots enter the soil; firewood stack lowered 3 cm so the bottom row
  rests on the ground instead of hovering 2.5 cm.
- House B path: added one trodden patch and a stepping stone at the veranda edge, closing the 0.77 m
  gap.

### Vegetation — `src/world/vegetation.js`
- Replaced the local profile mirror with `surfaceY()` for every scanned tree, grass tuft and
  understory placement.
- Card-LOD tree trunks now start at `surfaceY(bx, bz) - 0.012`; card bushes at
  `surfaceY(px, pz) - 0.01`.
- Scanned grass clumps / bermuda on paddy bunds moved from `0.036–0.04` to the `0.128` crest; base
  meadow clumps re-seat themselves on `surfaceY` when given the old flat `-0.07x` values.
- Trunk colliders widened from `|lat| < 3.3` to `|lat| < 6.4` inside the playable z range:
  **48 → 59 colliders**.

### Props + bicycle — `src/world/props.js`, `src/main.js`
- Traffic cones sample `surfaceY()` (apron cone stays at 0.010, bank cone sits at -0.033 instead of
  being buried).
- Parked bicycle is seated on `surfaceY(BIKE_POS.x, BIKE_POS.z) - 0.002` instead of a magic `-0.016`.
- Debug API exposes `__TSHD__.surfaceY(x, z)` and `__TSHD__.playerGroundY(x, z)` for the audit tool.

## 3. Audit results (`docs/physics/r11/physics_check.json`)

| Check | Result |
|---|---|
| Surface / camera at road centre | 0.035 / 0.035 / eye 0.037 ✓ |
| Road edge | 0.002 / 0.002 ✓ |
| Gutter ditch | -0.370 / -0.370 / eye -0.368 ✓ |
| Grate at z=36 | -0.322 / -0.322 / eye -0.320 ✓ |
| Left verge | 0.002 ✓ |
| Vending apron | 0.010 ✓ |
| Shop forecourt | 0.013 ✓ |
| Yard overlay at House C | -0.041, +0.049 above the -0.09 base ✓ |
| Localized props (bicycle, vending, bin, 2 cones, 3 sign/mirror posts, houses A/B/C, shop, firewood, fence posts) | 14/14 grounded (no float > 2.5 cm; deep plinths allowed to -0.5 m) ✓ |
| Scattered instances (pebbles 115, leaves 799, twigs 43, fence posts 23, crops 28) | 0 floating, 0 over-sunk; mean gap -0.002 … +0.020 m ✓ |
| Collider block test (walk into vending cabinet) | stops 0.778 m from cabinet centre, 59 colliders ✓ |
| Console errors / warnings | 0 ✓ |

Regression checks after the pass: `qa.mjs` pass (walk/strafe/look, audio, prompt, memory skip),
`r8_memory_check.mjs` pass (HDRI 1→0→1, env 0.33→0.66→0.33), `mobile_check.mjs` portrait +
landscape pass (0 issues), `r9_shoot.mjs r11` LOGS none, photometry identical to R10 within ±0.002
mean, 1099 draw calls, 9.74 M tris, 59 colliders.

## 4. Still deferred (design decisions, not physics bugs)

- Road widening 4.2 → 5.5–6.0 m and the coupled wall/pole/bike/vending shift.
- Gate pillar / return wall height, House A ridge, House B eave height, extra bamboo clumps.
- No rigid-body simulation was added: the world is static, so this pass covers placement, ground
  contact, walkable floor height and collision proxies rather than dynamic falling/stacking physics.
