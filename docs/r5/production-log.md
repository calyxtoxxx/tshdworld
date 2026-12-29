# TSHDWORLD R5 — House C production log

## Baseline and scope

- **Date:** 2026-12-30
- **Repository / baseline:** `calyxtoxxx/tshdworld`, branch `r4-hyperrealism`, HEAD `6d5aeaf53cd52ed6d4ec6fb4dd9e632cb94f8739` at start of work.
- **Git state at start:** clean. No R5 branch or implementation existed. Existing `main` / R3 and R4 history were left intact.
- **Focus:** House C (Scene 01) and its immediate environment. No commit, push, reset, or change to OpenCode/provider configuration.

## Completed and directly verified

1. **Project audit:** read the House C builder and placement, layout, yard/grounding, vegetation, asset library manifests, R4 report/asset audit/performance limits, plus production capture and QA tooling. Existing House C is a 9 × 7.5 m sand-plaster shell with concrete plinth, 25° gabled kawara roof, timber trim, physically modeled sliding openings, gutter/downpipe, entry steps and service details. R4 already supplies displaced yard ground, five-layer PBR splat, scanned ground dressing and Blender-authored Japanese species. The old distant card belts remain outside this hero asset set.
2. **Independent documentation helper (Marin DeepSeek):** created `docs/r5/asset-manifest.json` (34 records) and `docs/r5/audit.md`. Independently checked JSON parsing and all manifest local paths/evidence references (139 unique local paths: 111 files and 28 directories; zero missing). The audit differentiates repository evidence from claims merely recorded in R4 docs.
3. **Fresh Three.js runtime capture:** production build succeeded; `tools/r4/capture.mjs` launched the built application and saved six matched present-preset views under `docs/r5/baseline/`:
   - `houseC_facade.png`
   - `fp_houseC.png`
   - `yardC_wide.png`
   - `yardC_ground.png`
   - `yardC_garden.png`
   - `ground_transition.png`
   Browser capture reported **0 issues**. Runtime renderer snapshot: 599 calls, 6,439,145 triangles, 581 geometries, 303 textures, 95 programs, 26/36 texture sets and 41 model files loaded.
4. **Interaction/audio regression:** `node tools/qa.mjs` passed. Pointer lock true; audio running at 48 kHz; walk 2.63 m, strafe 1.11 m, mouse yaw delta −1.516 rad; bicycle prompt appeared; `E` entered memory; skip returned in 2.161 s with bicycle visible and memory blend zero; no console/page issues.
5. **Performance baseline:** `node tools/perf.mjs --out docs/r5/performance-baseline.json` completed three viewport profiles. Wide-view median GPU time: 9.31 ms at 1600×900 DPR 1, 8.12 ms at 1920×1080 DPR 1, 8.59 ms at 1600×900 DPR 1.5 (2400×1350 drawing buffer). Memory median: 9.32 / 8.67 / 8.85 ms. Each reported ~60 fps (vsync capped) and zero issues. These are fresh machine-specific measurements, not a universal target.
6. **Blender asset inspection:** opened the existing `docs/r4/blender/keyaki_r4.blend` in a Baku Blender 5.3 session and inspected its scene/object/material inventory (two LOD0 meshes: bark and leaf, with bark/leaf materials). Saved `docs/r5/keyaki_asset_inspection.png`, a three-angle Workbench contact sheet (hero, canopy silhouette, root/trunk). This verifies the scene file opens and the broad silhouette/root form is present; this is not a Cycles/PBR/material-quality render and does not validate exported GLBs in Three.js.

## Visual assessment from inspected captures

- **Strengths:** House C has genuinely modeled wall/plinth depth, roof and eave forms, window/door recesses and frames, service items, and real landscape contact/dressing. The yard is more than a flat textured plane; the runtime shows integrated path, planted beds, tree canopy and foreground ground variation.
- **Largest remaining issues:** distant woods still include visible evenly repeated card-tree structure; distant trunks/ground read schematic in places. Yard transitions have sparse low plants and exposed, uniform-looking ground in the wide view. House trim/openings and roof details are convincing as game-ready construction but not photographic close-up geometry/materials. The current screenshots do not establish a true indoor room/house interior asset.
- **Standard:** do not label the baseline photoreal. The R4 report itself states it is not a photograph and documents geometry/vegetation limitations.

## Current bounded implementation task

A second Marin DeepSeek helper was assigned one isolated source scope, `src/world/vegetation.js`: replace only a small subset of visible distant House C card trees with existing real 3D scanned/Blender tree LODs; preserve all hero/near flora, terrain, lighting, architecture, gameplay and remaining far-card coverage. Acceptance requires a successful build, fresh `yardC_wide` and `yardC_from_wall` browser captures, and orchestrator inspection of the actual diff and images. This work is pending review; no helper self-assessment is treated as acceptance.

## Files created in this phase

- `docs/r5/asset-manifest.json`
- `docs/r5/audit.md`
- `docs/r5/production-log.md` (this file)
- `docs/r5/performance-baseline.json`
- `docs/r5/keyaki_asset_inspection.png`
- `docs/r5/keyaki_asset_inspection.cells.json`
- Six images in `docs/r5/baseline/`

No R4 evidence was overwritten. No commits or pushes were made.
## R5 implementation — reviewed delivery

Marin DeepSeek delivered the bounded backdrop edit. I reviewed the actual `src/world/vegetation.js` diff and both runtime captures. Seven card-tree instances in the House C view cone were removed and replaced at the same coordinates by existing LOD2 3D tree assets (keyaki ×2, sakura ×2, fir_c, akamatsu, sugi). This preserves other distant card belts and all hero/near trees. Nominal LOD triangle addition from the repository model manifest is **125,308 triangles**, with no new downloads or textures. The wide runtime view now has less visible card-tree repetition, though distance composition remains stylized and this is not a photoreal finish. Worker’s first preview capture reports 620 calls / 7,031,342 triangles and zero issues; final post-review verification is running separately.

### Updated deliverable
- `src/world/vegetation.js`: one bounded vista-backdrop replacement.
- `docs/r5/worker-preview/yardC_wide.png`, `yardC_from_wall.png`: helper’s actual runtime captures.
- No other application systems or baseline/R4 assets were changed.
## Independent post-change verification

- Production build: `cmd /c "npm.cmd run build"` passed (Vite 7.3.8, 45 modules).
- Regression: `node tools/qa.mjs` passed: pointer lock, 48 kHz audio, WASD/mouse movement, bicycle prompt, memory enter/skip/return, zero console/page issues.
- Fresh final runtime captures: `docs/r5/final/yardC_wide.png`, `yardC_from_wall.png`, `houseC_facade.png`, `ground_transition.png`; zero capture issues. Runtime info: 601 draw calls, 6,489,027 triangles, 586 geometries, 303 textures, 95 programs.
- Performance rerun: `docs/r5/performance-final.json`; wide GPU median/p95: 7.81/9.06 ms at 1600×900 DPR 1; 8.66/10.44 ms at 1920×1080 DPR 1; 9.50/10.53 ms at 2400×1350 drawing buffer. ~60 fps (vsync capped); zero reported issues at all three settings. Device: RTX 5060 Ti / Chromium 1260 / ANGLE D3D11.
- Final wide runtime counters from the performance harness: 1,035 draw calls, 9,000,401 triangles (includes renderer/shadow views); House C capture `info()` counters are a different viewpoint/time snapshot and report 601 calls / 6,489,027 triangles. The helper earlier reported its own capture snapshot as 620 / 7,031,342. These are not directly comparable to the initial baseline screenshot's 599 / 6,439,145 because those counts depend on camera and renderer state; no claim of draw-call reduction is made.
- `git diff --check` passed. Current modified tracked source is only `src/world/vegetation.js`; documentation, captures and JSON deliverables are new under `docs/r5/`. Working branch remains `r4-hyperrealism`; no commit/push.