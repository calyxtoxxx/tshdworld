# R9 — open3dmodel.org mature-scale tree experiment (o3d)

Status: **ACCEPTED** at capture tag `r9_o3d4` (commit pending permission).
Baseline: `r9_place3`. Iterations: `r9_o3d1` → `r9_o3d2` → `r9_o3d3` → `r9_o3d4`.
Date: 2026-12-30. Capture tool: `tools/r9_shoot.mjs` (11 fixed acceptance cameras, 1600x900).

## 1. Objective

Add genuine photogrammetry-scanned trees at mature scale to the countryside scene, replacing
procedural canopy mass where the scans read better, while keeping every R9 acceptance camera
(especially the House C hero shots) at baseline photometry. Controlled iterate-and-capture cycle;
visual authority per shot, statistical QA per `stats.json`.

## 2. Sources and licences

| Slot | Asset | Source | Licence |
|---|---|---|---|
| `tree_eoak` | English oak (flowering), scanned | Open 3D Models (open3dmodel.org) | CC BY 4.0 |
| `tree_spine` | Scots pine (flowering), scanned | Open 3D Models (open3dmodel.org) | CC BY 4.0 |

Licence verified on the source page at download time (staging notes: `r9_scout/REPORT.md`,
`gltf_results.json`). CC BY 4.0 attribution string shipped in
`public/assets/models/ATTRIBUTION.md`: "Open 3D Models (open3dmodel.org), CC BY 4.0".
Harvest/ginkgo/birch/maple scans were staged but not selected.

## 3. Pipeline

`tools/assets/optimize_models.mjs` CONFIG entries for both slots; weld/simplify/quantize all
succeed on KHR_mesh_quantization input (prune emits warnings only):

- oak: 207,468 → 59,924 → 17,916 tris (1.19 / 0.48 / 0.22 MB per LOD)
- pine: 130,844 → 44,968 → 14,187 tris (0.97 / 0.41 / 0.17 MB per LOD)

`manifest.json` auto-merged to 32 models. Published under `public/assets/models/tree_eoak|tree_spine`.

## 4. Asset facts (from GLB POSITION accessor ranges)

- Oak: 28.3 m above ground; placed at s 0.32 → 9.1 m specimen.
- Pine: 15.0 m above ground; **root mass extends to y −2.39** (taproot/lateral/rootlets) — buried by
  the `y: −0.04` placement and invisible, no origin fixup needed (same check passed for oak bark, ymin 0.00).
- Pine canopy: needle sprays span y 7.94–14.58 and ±7.38 m horizontally → an open-grown **broad,
  round crown (h/w ≈ 1.0)**, not a narrow conical pine. The wide silhouette seen in 08_vista is
  faithful to the scan, not a scaling bug. Trunk base ⌀0.51 m, slender.
- glTF `baseColorFactor` is linear. The leaf-material patch **replaces** `mat.color` with
  `leafTint × (0.80, 0.88, 0.78)` (vegetation.js ~:1797), so leafTint is an absolute albedo,
  not a multiplier on the source factor.

## 5. Placement iterations

| Tag | Oak (z, lat, s) | Pine (z, lat, s) | Verdict |
|---|---|---|---|
| `r9_place3` | — | — | baseline |
| `r9_o3d1` | −26.0, −10.5, 0.32 | −60.0, −16.0, 0.60 | iterate: oak inside hero view cone + west-cast shadow across House C yard (01/02/10 mean −0.06/−0.06/−0.05); pine invisible; raw source leaf factor renders too dark |
| `r9_o3d2` | −46.0, −19.5, 0.32 | −52.0, −11.0, 0.60 | hero clean (all Δ ≈ 0.000); oak frames 04 nicely (−0.015, canopy over sky top-right); pine still occluded behind House C east edge in 08 |
| `r9_o3d3` | unchanged | −52.0, **−5.5**, 0.60 | pine visible in 08 on the left verge but reads pale silver (glaucous tint + sun-facing needles + exposure 1.3) |
| `r9_o3d4` | unchanged | unchanged, tint [0.17,0.30,0.24], backlight 0.08 | **accept** — crown lum 0.493 → 0.415 vs control box 0.412/0.413 (sway noise ±0.001); reads as mid-green glaucous conifer |

Final placements (vegetation.js `scannedTrees`):

- oak: lod 0, z −46.0, lat −19.5, s 0.32, yaw 1.7, y −0.04, leafTint [0.34, 0.52, 0.24]
- pine: lod 1, z −52.0, lat −5.5, s 0.60, yaw 4.2, y −0.04, leafTint [0.17, 0.30, 0.24], backlight 0.08

Both clear the runtime `trunkClear` test (House C padded block lat −18.3..−6.7 / z −44.4..−31.6;
House B padded lat −16.85..−5.95 / z −17.7..−3.3). Every move was confirmed by capture, since the
runtime silently rejects failing placements.

## 6. Photometric QA: r9_o3d4 vs baseline r9_place3 (mean Δ, 11 shots)

| Shot | Δmean | Note |
|---|---|---|
| 01_houseC_wide | 0.000 | hero restored (o3d1 was −0.060) |
| 02_houseC_facade | −0.002 | noise |
| 03_ground_foundation | 0.000 | |
| 04_yard_garden | −0.013 | oak canopy over sky top-right; composition improved (tree frames garden) |
| 05_canopy_trunk | 0.000 | |
| 06_trunk_base | +0.001 | |
| 07_treeline | +0.001 | oak reads as mid-ground crown merged with grove |
| 08_vista | −0.001 | pine is a small frame fraction at 23 m |
| 09_road_edge | −0.001 | |
| 10_fp_approach | −0.004 | sky/leaf shimmer, ground Δ 0.000 |
| 11_fp_explore | 0.000 | |

Capture logs clean (`LOGS none`) on every iteration.

## 7. Visual QA notes

- **01/02/10 (hero):** unchanged from baseline; no canopy intrusion, no shadow on House C yard.
- **04_yard_garden:** the big forked trunk on the right is the pre-existing grove tree (present in
  baseline); the oak adds broadleaf rosette clusters top-centre and mild sky occlusion. House wall,
  vegetable patch and fence remain unobstructed.
- **07_treeline:** oak crown merges with the grove mass behind House C — intended mid-ground read.
- **08_vista:** lone pine sentinel on the left verge past House C, before the road bends out of
  sight (vistaZ −58). Sight line clears House C's east edge, so the crown reads unoccluded.
  Broad round crown is the scan's true silhouette.
- **05/06/09/11:** unaffected (trees outside frame).

## 8. Findings and lessons

1. **Build and capture must run sequentially.** `r9_shoot.mjs` serves `dist/` through its own
   `vite preview`; running build and capture in parallel produced a capture byte-identical to the
   previous tag (first `r9_o3d2` run). Always build → verify coords in bundle → capture.
2. **Full-frame means hide ≤2%-of-frame objects.** Use region box probes (mean RGB over a crop)
   with a control box to separate signal from wind-sway noise (±0.001 lum).
3. **Whole-frame pixel diffs are confounded** by leaf wind sway plus a ~1 px capture shift; the
   diagonal 'changed' band is shimmer, not the new object.
4. **`leafTint` is an absolute albedo replacement** scaled by (0.80, 0.88, 0.78); raw scan
   baseColorFactors (dark greens) render as dark blobs — tints must be re-authored to scene foliage range.
5. **Sun-facing glaucous needles blow out to silver** at exposure 1.3; conifer tints need ~2x
   luminance reduction and backlight cut to read as pine.
6. Scots pine is not a native Japanese species; kept as an asset-integration test at a roadside
   verge position where a non-native sentinel reads plausibly. Native conifers (fir_a/b/c,
   tree_akamatsu, tree_sugi) remain the ecological default.

## 9. Compliance and follow-ups

- CC BY 4.0 attribution shipped; source GLBs and meta.json retained in the staging area.
- Uncommitted after this pass: `src/world/vegetation.js`, `tools/assets/optimize_models.mjs`,
  `public/assets/models/manifest.json`, `public/assets/models/ATTRIBUTION.md`, published
  `tree_eoak`/`tree_spine` dirs, `docs/r9/r9_o3d1..4` captures, this report.
- Deferred unchanged (pending user decision): House A ridge 7.63 m, House B eave −0.15/0.2,
  path gap 0.77 m, gate pillar/return wall 1.5 m, +2–4 bamboo clumps, card-tree baseY −0.05;
  GFX queue (side-hill sun term, vertex-AO bake, leaf backlight, grade contrast, AgX decision).
