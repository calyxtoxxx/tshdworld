# R5 Visual Realism Correction — Milestone Record

## Orchestration and constraints

- Orchestrator: GPT-6 Luna. Helper: `marin/deepseek-v4.1-flash-1214` through Marin.
- Target: House C, TSHDWORLD, branch `r4-hyperrealism`, base revision `5e9e20e`.
- Accepted visual priority: repair existing assets/material relationships, not increase environmental density. No new asset downloads, environment scatter, global lighting changes, or gameplay/audio edits in this pass.
- No commit or push performed.

## Visual audit (images were inspected, not inferred from metrics)

Fresh current-runtime baseline: `docs/r5/final/houseC_facade.png`, `yardC_wide.png`, `ground_transition.png`. Additional relevant images inspected directly: satoyama/keyaki/sugi/akamatsu/keyaki-leaf photos in `docs/r4/references/`, existing `roof_tiles_14` color/normal/ARM maps, House A eave view `docs/r4/after/14_houseA_eave_tiles.png`, and House C/R4 photos. The audit recorded five ranked defects and specific corrections in `docs/r5/realism-correction.md`; reference provenance and inspection limits are in `docs/r5/references-used.md`.

Selected defect: **House C roof-surface construction.** In the unchanged facade camera, the dark weathered roof material presented as a near-continuous slab. Existing eave caps/ridge existed, but the body lacked sufficient visible pan/cover separation. The scanned tile maps already contain authentic surface color and micro-relief, so simply applying another map/noise was rejected. Published construction references consulted: Government of Japan Nihongawara tile categories (`marugawara`, `hiragawara`, `nokigawara`, `onigawara`), JAANUS kawarabuki description of broad concave pans and semi-cylindrical cover tiles, and the existing CC0 Poly Haven `roof_tiles_14` scan. The Commons `Kura eaves.JPG` metadata was checked (Kenchikuben, CC BY-SA 3.0), but the file server returned HTTP 429; its pixels were not inspected and it was not used to set geometry.

## Actual implementation

Marin DeepSeek changed only the House C roof construction block in `src/world/buildings.js`:

- Keeps the existing `buildKawaraRoof` slope deck as backing.
- Adds House-C-only merged relief mesh over both roof planes, using the existing `roofTile` material; no global material or other house changes.
- Aligns 34 cover-tile columns to the existing eave-cap pitch (~0.297 m), at ~0.299 m course exposure; adds 544 modeled round cover-tile pieces and 561 modeled concave pan pieces, with lapped/staggered courses.
- Added geometry reported by independent inspection of the actual diff: **40,766 vertices, 66,266 triangles, one merged mesh/draw call**. No texture/assets added.
- Files modified/created: `src/world/buildings.js`; evidence and scripts under `docs/r5/roof-pass/`.

## Controlled visual evidence

The original source revision `5e9e20e` was checked out into a detached temporary worktree (outside the production repository folder) with the same assets/dependencies. Its capture script had to be built from source because the historical revision has no `dist/`; then original and revised captures were made from matching `tools/r4/capture.mjs` camera coordinates, present preset, 1600×900, DPR 1. Comparison sheet: `docs/r5/roof-pass/before-after-proof.png`.

- Matching wide facade pair: `docs/r5/roof-pass/baseline/houseC_facade.png` vs `docs/r5/roof-pass/houseC_facade.png`.
- Matching yard-wide pair: `docs/r5/roof-pass/baseline/yardC_wide.png` vs `docs/r5/roof-pass/yardC_wide.png`.
- Matching fixed close camera: `docs/r5/roof-pass/baseline-close/houseC_roof_close.png` vs `docs/r5/roof-pass/final-close/houseC_roof_close.png`.
- Additional close views: `roofC_closeup_eave.png`, `roofC_closeup_back.png`, `roofC_closeup_slope.png`. The slope shot is visibly occluded by a foreground branch/foliage and is retained as an imperfect view, not the primary evidence.
- Capture condition: same coordinates, target, 1600×900, device scale 1, present preset; same application code other than House C roof addition. The baseline and revised full-scene counters vary slightly due to application generated state/mesh variation; this is a photographic framing/lighting match, not pixel-identical stochastic content. No camera/exposure manipulation was applied.

**Visual result:** in facade/wide views the roof surface now has row-level relief and visually ties into the prior eave edge. In the fixed close-up, pan/cover rows and overlaps read more clearly. It is a visible local improvement, but does not make the overall project photoreal; roof still reads as dense repeated tiles and foreground branches cross the roof in the close camera. No claim is made that the roof passes all real-world construction scrutiny.

## Verification

- `cmd /c "npm.cmd run build"` passed on the revised branch (Vite 7.3.8, 45 modules).
- `node tools/qa.mjs` passed after the roof change: pointer lock, 48 kHz audio, movement, bicycle prompt/memory/skip/return, zero console/page issues.
- Runtime captures report zero console/page issues. Revised facade capture info: 613 calls, 6,815,164 triangles, 587 geometries, 303 textures, 95 programs. (`__TSHD__.info()` snapshot depends on camera/render pass; don’t compare directly with the performance harness total.)
- Performance rerun `docs/r5/roof-pass/performance.json`: roughly 60 FPS, vsync capped, zero issues; wide GPU median/p95 7.78/9.09 ms at 1600×900 DPR 1, 8.27/9.33 ms at 1920×1080 DPR 1, 8.57/9.71 ms at 2400×1350 buffer. The added pass is one merged draw; FPS is not used as visual acceptance evidence.
- `git diff --check` passed.

## Not accepted / still open

This milestone passes only the **first local roof-geometry comparison**, not the R5 environment acceptance standard. Other five-item audit issues remain: facade/timber/plinth material transitions, keyaki canopy hierarchy/density, ground/path composition, glazing/opening material-depth response. Far vegetation and terrain coverage issues in prior `docs/r5/audit.md` remain too. Further changes require their own evidence-backed, single-priority passes.

## R6 continuation note (2026-12-30)

R6 baseline captures are in `docs/r6/baseline/` and `docs/r6/current-baseline/`. A localized House C path/apron/dripline splat edit changed `tools/r4/build_yard_splat.mjs` and regenerated `public/assets/yard_ground_splat.png`; matched captures are in `docs/r6/yard/baseline/` and `docs/r6/yard/final/`. The new House C Blender/GLB and keyaki Blender/GLB prototypes remain unintegrated and unaccepted after matched runtime review. See `docs/r6/REVIEW.md` for the explicit inspection results, defects, and verification. No commit/push; pre-existing R5 roof changes were preserved.
