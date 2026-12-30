# R9 Placement & Grounding Pass — Report

**Date:** 2026-12-30 · **Branch:** `r4-hyperrealism` · **Base:** `3fca7ec` (all R9 changes uncommitted pending permission)
**Captures:** `docs/r9/r9_place1` (first full recapture), `r9_place2` (superseded intermediate), `r9_place3` (final)

Scope: every fix from `docs/r9/placement_audit.md` (28 items) that was decided for this pass, plus the
bundler revert that landed after the first recapture. Photometric QA via `tools/r9_shoot.mjs`
(11 viewpoints, 1600×900, locked lighting: sunInt 9.0 / hemiInt 0.50 / envInt 0.58 / exposure 1.3 / fog 0.0012).

## 1. Changes applied

### src/world/terrain.js
- Gutter profile `profR` deepened (bottom −0.36 / −0.38); ditch colouring `deep = smoothstep(−0.035, −0.34, y)`.
- Grate frames re-seated on the ditch floor (y −0.345, cx ROAD_HALF+0.245).
- Farm track widened to lat 4.36..5.56; wheel highlight re-centred at 4.96.
- Paddy bunds raised to `bh = 0.30`; `by` reverted 0.06 → −0.02 (crest +0.13 vs apron −0.09; bottom −0.17
  sunk so no face is coplanar with the meadow at −0.09 → no z-fight).

### src/core/layout.js
- Block wall moved −2.95 → −3.35 (bicycle/wall coordination).
- Bicycle re-seated upright at z 12.3, lat −2.96 (between wall pilasters at 10.6 / 13.8).
- `polesZ` 33.5 → 36.6 and 15.4 → 14.8 (poles out of the right-wall z-run; wire sag is a fixed
  meter value per span). Residual ~5 mm graze with the gate pillar corner accepted as plausible.

### src/world/buildings.js
- House C left wall raised 1.35 → 1.75.
- House C gutter centre hz+0.695 → hz+0.655 so the eave drip (tip 0.62) lands inside the gutter.

### src/main.js
- Bicycle y −0.016.
- Collider loop now consumes vegetation colliders (`{minX,maxX,minZ,maxZ,label}`, Array.isArray-guarded).

### src/world/vegetation.js
- New `meshGroundY(wx, wz)`: mirrors the *visible* meadow / bank / gutter mesh profiles
  (leftLat/leftY, bankLat/bankY, profR) plus the yard-noise rule (yard offset only where lat ≤ −9.2).
  Tree and verge-grass placement now seats on what is actually rendered instead of the flat
  `t.y ?? −0.04` / `−0.075` constants (audit defects 22 / 23: table y values were not origin offsets,
  the trees simply floated 5–9 cm and the verge tufts were buried).
- `grassOK` left-wall exclusion band follows the wall move (lat −3.26..−3.44).
- Bund tuft roots 0.03 / 0.026 → 0.13 / 0.126 (new crest +0.13).
- Three south-approach trees moved out of the gutter ditch — the corridor builder runs the gutter for
  the full road length, so these trunks stood in the ditch: keyaki z 41.6 lat −2.3 → −3.05;
  sakura z 44.4 lat 2.7 → 3.0; sakura z 38.9 lat 2.2 → 3.05.
- Fir sentinel scales raised 0.78–0.95 → 1.05–1.25 (scans are 14.0–18.8 m; real sugi run 15–30 m).
- Return now exposes `colliders`: trunk AABBs for scanned trees with |lat| < 3.3 (r ≈ 0.22·s + 0.10).

## 2. Captures & photometrics

| Capture | p95 range | clipHi | Notes |
|---|---|---|---|
| `r8_baseline` | 0.60–0.69 | 0 | pre-R9 lighting |
| `r9_light1/2` | 0.74–0.90 | 0 | locked lighting ladder winners |
| `r9_place1` | 0.744–0.898 | 0 (05: 0.0106) | first full recapture after placement fixes |
| `r9_place2` | same | same | **superseded** — captured mid-bundler-fix (tufts 0.13 vs unreverted crest 0.21); history only |
| `r9_place3` | 0.744–0.898 | 0 (05: 0.0106) | final; stats identical to place1 within noise |

`05_canopy_trunk` clipHi 0.0106 is the intentional sun disc through the canopy (same as baseline ladder).
Scene budget unchanged where it should be: 1039 draw calls (baseline 1040), 9.23M tris, 314 textures,
48 colliders (+3 trunk colliders), no console errors in any capture.

## 3. Visual verdict (r9_place3)

- **01 / 10:** trunks seated on meadow; no float anywhere. The large diagonal forked trunk left of frame
  is the tree asset's own silhouette, not a placement error.
- **04 (hero yard):** downpipe ties into the eave gutter; planters, AC unit and garden fence all contact
  the ground; reads plausible at close range.
- **09 (road edge):** verge trees now stand behind the wall, clear of the ditch; verge tufts seat on the
  bank slope; gutter shadow line continuous.
- **07 / 08:** bunds, irrigation channel and guardrail read correctly; pole/wire runs clear of the wall;
  mountains still flat/pale cut-outs (known gfx-queue item, not placement).

Cosmetic issues that remain are texture/shading, not placement: uniform grass tiling (needs the scanned
ground PBR sets), flat mountain rings, sparse card canopies. All queued in the gfx report.

## 4. Deferred / open decisions

- Road widening 4.2 → 5.5–6.0 m: DEFERRED to a dedicated roadside-redesign pass (`placement_audit.md`).
- Card-tree default `baseY = −0.05` (audit defect 3, `vegetation.js:777`) untouched — changing the default
  affects every card tree without an explicit y; needs its own audit.
- House A ridge 7.63 m (defect 8), House B eave −0.15/0.2, House B path gap 0.77 m, gate pillar / return
  wall to 1.5 m, +2–4 bamboo clumps (defect 2): pending user decision.
- Next phase: asset integration per the scout report (`C:\Users\ADMIN\AppData\Local\Temp\opencode\r9_scout\REPORT.md`):
  mint.gg CC0 textured trees → models.js manifest; ambientCG / Poly Haven ground PBR → textures manifest
  (pack rough+AO → ARM); Poly Haven HDRIs beside `assets/r8/sky/`. open3dmodel.org geometry would need
  CC BY 4.0 attribution; Commons photos are refs only, never shipped.