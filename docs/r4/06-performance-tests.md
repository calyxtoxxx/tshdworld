# R4 — Performance, Regression & Visual Verification

All measurements on the local RTX 5060 Ti 16 GB (Chromium 1260, ANGLE D3D11), production build `npm run build`, 2026-12-30.

## 1. Rendered performance (`node tools/perf.mjs` → `docs/r4/performance_r4.json`)

| Viewport / DPR | vsync FPS (wide) | GPU median wide ON | GPU p95 wide | GPU median wide raw (post off) | bicycle close | memory |
|---|---|---|---|---|---|---|
| 1600×900 @1.0 | 60.00 | **8.03 ms** | 9.42 ms | 7.17 ms | 7.15 ms | 9.33 ms |
| 1920×1080 @1.0 | 60.09 | **8.81 ms** | 9.86 ms | 7.05 ms | 7.91 ms | 9.45 ms |
| 1600×900 @1.5 (2400×1350) | 60.01 | **9.99 ms** | 11.08 ms | 7.72 ms | 9.37 ms | 10.00 ms |

- Implied headroom at median: 124.5 fps (1600×900), 113.5 fps (1080p), 100.1 fps (2400×1350) — comfortably inside the 16.7 ms 60 fps frame budget.
- R3 baseline (`docs/09-visual-refinement.md`): 6.58 / 6.82 / 7.46 ms wide. R4 adds ≈ +1.45 to +2.53 ms GPU for four higher-fidelity tree species with real 3D leaves (hero keyaki LOD0 alone is 471k tris × 2, 37.6k leaves each), the displaced splat ground mesh + 5-layer PBR shader, scanned stone clusters/weeds/pots and new roof/ground textures.
- Wide view (`perf.mjs`, first attract/wide pose): **1,030 draw calls, 8,919,352 triangles**, 303 textures, 581 geometries, 95 programs. R3 was 1,036 calls / 6.26 M tris. Close-up views are lighter (e.g. House C walk 606 calls / 6.81 M tris).
- Library at boot: 26/36 texture sets loaded (153.8 MB source; ~1,183.7 MB unique-source GPU estimate), 41 model files loaded, 147 texture variants, 6 material variants; the other 10 sets remain lazy-loaded and pass disposal checks.

## 2. Headed interactive walk (`node tools/headed_walk.mjs` → `docs/r4/headed_walk_r4.json`)

- Visible Chromium window, real click on Start, keyboard walking, mouse look, teleport to bicycle, prompt → `E` → memory → `Space` skip → `pausedReturn` → continue, walk House C stretch and south past House B/A.
- Result: prompt true, stateAfterSkip `pausedReturn`, 11 screenshots refreshed under `docs/refinement/walk_01..walk_11.png`, **0 console/page errors**.
- GPU timer samples while moving (1440×860 window): entrance walk median 9.14 ms (p95 9.91), House C walk 7.73 ms (p95 8.20), south walk 8.32 ms median (p95 10.05). Note: in this automated headed run the browser did not grant pointer lock on first click (`locked:false`; audio still running, state `playing`); the test's pause/resume guard handled a focus-loss pause and the walk/interaction flow still completed. Headless QA (below) confirms pointer lock works (`locked:true`).

## 3. Automated regression (`qa.mjs`, `library_check.mjs`)

- **`node tools/qa.mjs`** (`docs/r4/qa_r4.json`): state `playing`, pointer `locked:true`, audio running 48 kHz, walk 2.63 m, strafe 1.11 m, mouse-look yaw -1.516 rad, prompt visible, `E`→memory, skip return 2.149 s, pose preserved, bicycle visible, memory blend 0, `issues: []`.
- **`node tools/library_check.mjs`** (`docs/r4/library_check_r4.json`): 36 texture sets / 30 model slots in catalogue, lazy load + dispose, texture sharing, variant cache, releaseUnused, safe variants, GPU instancing (3 instances / 3 instanced meshes / 42,354 tris), model disposal all pass, `issues: []`.
- **`node tools/closeups.mjs all --out docs/r4/after`**: 66 PNGs (59 world views + memory sequence/return + raw comparisons), **ISSUES 0**. Baseline before set `docs/r4/before/`: 66 PNGs, 0 issues.
- **`node tools/r4/capture.mjs --out docs/r4/after_r4 --preset present --shots all`**: 36 R4 viewpoints, **ISSUES 0**.
- **`node tools/r4/compare_sheets.mjs`**: 20 labeled before/after sheets in `docs/r4/compare/`.
- **`node tools/r4/lighting_compare.mjs --out docs/r4/lighting_final`**: 20 lighting comparison PNGs, **ISSUES 0**.
- **`npm run build`**: succeeds (Vite 7, 46 modules).

## 4. Visual acceptance against the brief's checklist

Legend: Pass / Partial / Fail — judged from actual rendered app captures, not automated assertions.

| Rejection condition | R4 verdict | Evidence & honest note |
|---|---|---|
| Vegetation still looks like generic game assets | **Improved / Partial** | Hero and near trees are now region-specific Blender builds with real 3D leaves/needles; generic island/jacaranda removed from placements. Some background LOD2 crowns still read as simplified clusters and far card belts remain visible beyond the new backdrop. |
| Trees have flat or repetitive silhouettes at close range | **Pass for keyaki/sakura near; Partial for conifers** | `after/55_fp_canopy.png`, `study angelo_keyaki_close.png`: individual curved leaves, branch-to-leaf attachment, under-canopy structure. Conifer needle mats are airier than mature forest sugi; akamatsu pads are stylised clouds. |
| Leaves look like obvious cutouts | **Pass (new trees)** | All four R4 species use solid 3D leaf/needle geometry with vertex colour and translucency/backlight in three.js; no alpha cards. Retained Poly Haven bamboo/ferns still use alpha masks (real geometry cards, not flat screen sprites). |
| Ground transitions resemble painted blobs | **Pass** | R3 decal blobs retired; `after/61_yardC_ground.png`, `65_ground_transition.png`: ragged noise-warped transitions inside one continuous PBR splat material, plus displaced mesh relief and scattered debris. |
| Ground still reads as a flat green plane | **Pass for House C/B/A yards** | Displaced 8.6k-vertex yard mesh + 5-layer PBR (albedo/normal/roughness/AO), scanned gravel paths, soil rings, leaf litter, dry grass, natural stones, clay pots, weeds, mossy rocks, lantern. Right-side paddy banks/meadow outside the overlapped yard region still rely on R3 meadow shader. |
| Architecture still looks like clean game geometry | **Partial** | New irregular dark kawara roof texture, stronger relief, macro moss/streaks, layered plinth/soil/gravel contact, added garden props. Window glazing, plaster imperfections and wall micro-geometry are largely R3; some eave/window geometry remains clean. |
| Lighting still has aggressively hard sunlight and shadows | **Pass** | Soft PCF radius 5, sun 2.45, raised hemisphere+IBL fill, new sky/haze; before/after road and yard sheets show open, soft shadows. |
| Highlights clipped / unnaturally bright | **Pass** | ACES retained at exposure 1.01, lower sun, softer sky disc; white plaster retains detail in `after/12_houseA_facade.png`. |
| Materials look like repeating scanned textures | **Improved / Partial** | Roof tiles_14 irregular tiles + macro variation; splat uses 5 blended layers with world-space noise drift; wall/asphalt macro retained. Some scanned wall brick/block courses still show periodicity at >10 m. |
| Assets convincing only from one angle | **Partial** | Trees, stones, lantern and ground were checked from multiple angles (Cycles 3-view Baku sheet + Angelo hero/under/close studies + in-scene captures). Thin needle pads and some leaf clusters look thinner edge-on. |
| Final scene only marginally different from R3 | **No — clearly beyond marginal** | 20 before/after sheets; hero vegetation species rebuilt, ground system replaced, roof material replaced, lighting redesigned, stepping stones/props replaced, +2.7 M triangles of real organic geometry. It is still a real-time WebGL scene and not a photograph — see limitations. |

## 5. Remaining limitations (not minimised)

1. **Not photoreal.** R4 moves the scene substantially toward photographic credibility but it is still recognisably procedural real-time 3D. Procedural trees lack photogrammetry-level twig irregularity, bark crevice geometry and leaf-perfect phyllotaxis; their crowns are more regular than mature wild keyaki/sakura.
2. **Conifer density.** The custom sugi and akamatsu have correct species habits and real 3D needles, but their needle mats are sparser than a dense forest canopy. Dense mid-distance conifers still rely on the retained Poly Haven fir scan.
3. **Background card belts.** Beyond the scanned-tree backdrop, R3's card tree belts are still present in the vista (`after/67_vista_lod.png`, right paddy edge) and read as evenly spaced rows from some angles.
4. **Ground region coverage.** The new splat mesh covers the left house-side corridor (lat -28…-3.25 m, z -58…42 m). Paddy banks, the right strip and far meadow still use the R3 meadow material (now lit by R4 light). Relighting/meadow shading outside the corridor was not rebuilt.
5. **Weed albedo fix is a colour multiplier**, not a re-authored texture; a few gutter weeds still read dark in deep shade/low camera angles.
6. **Sculta lantern has no UVs**; it uses flat stone/moss colours rather than scanned granite PBR. It holds up at 2–8 m as a garden accent but not in extreme macro.
7. **Architecture surfaces:** wall, plaster, window and gutter geometry are mostly R3; improvements are material/macro/context based. No per-tile roof mesh geometry beyond existing eave caps was added.
8. **Shadows are uniform-radius PCF**, not contact-hardening PCSS; they are much softer than R3 but lack physically varying penumbra with distance.
9. **Baku/Angelo scope:** Baku staged/validated the keyaki .blend and contact sheet; it was not used to generate every species. Angelo is the Blender 5.3.1 build used for Cycles studies. Sculta was limited to the hard-surface lantern.
10. **Headed walk pointer lock** was not granted in the final automated visible-window run (headless QA confirms lock works); the test guard resumed gameplay and all interaction/memory checks passed.
