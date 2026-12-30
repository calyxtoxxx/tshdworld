# Mint.gg Scanned Tree Integration — Experiment Report (R9 asset phase)

**Date:** 2026-12-30 · **Branch:** `r4-hyperrealism` · **Base:** `3a46467`
**Captures:** `docs/r9/r9_mint1` (mature-scale placement), `docs/r9/r9_mint2` (shrunk accent iteration)
**Verdict:** REJECTED for this scene. All wiring reverted; repo back at `3a46467`.

## 1. Goal

Replace/augment the procedural canopy trees with genuine photogrammetry scans (the user's
standing requirement: real scanned assets where local tools fall short), using mint.gg's
free CC0 tree collection, run through the existing `tools/assets/optimize_models.mjs`
pipeline and placed via `vegetation.js` scannedTrees.

## 2. Assets and licences

| Slot | Source | Licence | Source scale | Fixup scale |
|---|---|---|---|---|
| tree_kaede | mint.gg Japanese maple | CC0-1.0 | ~1.5 m sapling | ×5.296 → 8 m |
| tree_oak | mint.gg oak | CC0-1.0 | ~1.4 m sapling | ×6.289 → 9 m |
| tree_pine | mint.gg pine | CC0-1.0 | ~1.9 m sapling | ×5.287 → 10 m |

Product pages: `https://mint.gg/free-3d-models/{japanese-maple-tree,oak-tree,pine-tree}`.
CC0 = no attribution required; per-slot `meta.json` recorded sources anyway (repo convention).
Pristine GLBs staged at `%TEMP%\opencode\r9_scout\downloads\trees\`; fixed GLBs, the rebuild
script (`fixup2.cjs`, @gltf-transform/core API) and 480 px atlas previews at
`%TEMP%\opencode\r9_assets\`.

## 3. Conversion

`fixup2.cjs`: uniform scale to mature height, origin sunk to y=0 (bounds verified
ymin 0.000 → ymax 8/9/10). Then `optimize_models.mjs` with per-slot CONFIG
(lod0 keep-full, lod1 ~8K @ e=0.01, lod2 ~3.5K @ e=0.03; tex 2048):
weld → simplify → WebP 2K → quantize → meshopt. Output: kaede 18 806/9 540/9 370 tris,
oak 18 644/8 000/5 182, pine 19 446/8 000/6 362. Manifest merged (29 → 32 slots).
All three GLBs: single mesh, single anonymous material, OPAQUE, no skins/anims.

## 4. Wiring (r9_mint1)

- `TREE_SLOTS` recipes (height 8/9/10 = post-fixup; sway/flutter/backlight per species).
  Single anonymous material ⇒ `treeMatRole` falls back to `'trunk'`: whole-mesh
  height-weighted wind bend, no cutout (textures are opaque).
- `MODEL_LOADS` preload pairs for all 3 slots × 3 LODs.
- `scannedTrees`: kaede z −34.0 lat −6.0 s 0.85 LOD0 (House C road-side yard);
  oak z −24.0 lat −7.5 s 1.00 LOD1 (mid left belt); pine z −52.0 lat −14.0 s 1.05 LOD2
  (far left sentinel). All clear of building pads / road band / paddies per the
  trunkClear + clearance filters.

## 5. Findings — r9_mint1 vs baseline r9_place3

Photometrics stayed healthy (p95 0.739–0.898, clipHi ≤ 1.1%, no console errors;
1 027–1 046 calls, ~9.27–9.29 M tris, 323 textures), but the assets fail visually:

1. **Foliage is a solid colour mass.** The 2048² baseColor atlases are JPEG (no alpha,
   no per-leaf detail): the maple atlas is a flat red field with grey branch streaks;
   the oak has leaf-shaped green clumps but the pine is painted arcs with rust-coloured
   patches and circular atlas-packing artefacts (bottom-left). Rendered, the maple
   canopy reads as flat red slabs (`01_houseC_wide`, `08_vista` top-left).
2. **Uniform upscaling preserves sapling proportions.** A ×5–6.3 scale keeps the
   stocky young-tree trunk/height ratio: the oak renders as a grotesque thick-trunked
   blob dominating `07_treeline`; the maple trunk blocks the House C hero view.
3. **Occlusion.** Kaede at z −34 / lat −6 sits directly between the `01_houseC_wide`
   camera and the House C facade — the hero shot of the hero test area.

## 6. Iteration — r9_mint2 (shrunk accent)

Hypothesis: the solid mass only reads as foliage at small scale, so a 3.2 m
red-leaf *irohamomiji* garden accent is ecologically plausible. Kaede only,
s 0.40, z −30.5 lat −8.0 (north of the House C pad). Result: the canopy renders as
flat red discs arranged like a bonsai umbrella (`01_houseC_wide` left). Still fake
at accent scale. Oak/pine reverted without a second capture (trunk proportions are
scale-invariant; pine rust patches unmitigatable).

## 7. Disposition

- Reverted to `3a46467`: `src/world/vegetation.js`, `tools/assets/optimize_models.mjs`
  (CONFIG entries), `public/assets/models/manifest.json`; deleted the published
  `public/assets/models/tree_{kaede,oak,pine}/` directories.
- Kept as evidence: this report, `docs/r9/r9_mint{1,2}/stats.json` (PNGs gitignored,
  reproducible via `node tools/r9_shoot.mjs <tag>` after re-wiring), and the
  `%TEMP%` staging above.
- Lighting, exposure, gameplay and all R3–R9 work untouched.

## 8. Options going forward

1. **Try the staged open3dmodel.org trees** (10 GLBs, CC BY 4.0 — shippable only with
   attribution in `manifest.json`/meta). Same photogrammetry caveats likely apply at
   mature scale; worth one controlled capture before any placement.
2. **Author mature-scale foliage**: alpha-cutout leaf cards at 15–25 cm leaf size with
   real per-leaf detail (BlenderKit / ambientCG card trees, or hand-built), which is
   what the existing procedural slots effectively are — i.e. stay procedural.
3. **Leave as-is.** The r9_place3 procedural trees already satisfy the photoreal bar;
   the remaining known gap is uniform grass tiling, not canopy trees.