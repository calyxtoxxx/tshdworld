# R6 Review — House C and Yard Prototypes

**Baseline:** branch `r4-hyperrealism`, base commit `5e9e20e`. Existing uncommitted R5 roof correction and all user changes were preserved; no commit or push.

## Work inspected

- Blender House C project and self-contained GLB in `docs/r6/house-c/`.
- Keyaki Blender project/GLB in `docs/r6/tree/`.
- Yard splat builder and generated texture change (`tools/r4/build_yard_splat.mjs`, `public/assets/yard_ground_splat.png`).
- Matched current runtime comparisons in `docs/r6/runtime-candidates/` and before/after yard shots in `docs/r6/yard/`.

## Review decisions

### House C Blender/GLB: not accepted for runtime replacement

The candidate is organized, has actual modeled roof pan/cover tiles, openings, timber, foundation and embedded materials. Its size and location fit the existing House C footprint. But matched Three.js facade, wide-yard and first-person views do **not** show a clear realism win over the procedural house. The candidate plaster reads lighter/flatter, glazing response is simpler and tile rows remain very regular. Keep `docs/r6/house-c/house_c.blend` and `.glb` as prototypes; do not replace the procedural runtime house yet.

Evidence: `docs/r6/runtime-candidates/houseC_before_after.png`, `houseC_facade_procedural.png`, `houseC_facade_R6.png`, `yardC_wide_procedural.png`, `yardC_wide_R6.png`, `fp_houseC_procedural.png`, `fp_houseC_R6.png`.

### Keyaki Blender/GLB: prototype only, not integrated

The inspected Blender preview has a substantially modeled tree, but the prototype still reads as an authored stylized branching asset: open fan-like scaffold structure, clustered foliage, sharp/star-like root flare, and angular twig endpoints. It is about **1.30M triangles / 69.5 MB as LOD0 only**, with no lower LODs or runtime wind integration. It is not an acceptable replacement for the production keyaki yet. Preserve under `docs/r6/tree/`; do not register in the public model library or place into the runtime.

Evidence: `docs/r6/tree/evidence/hero.png`, `canopy_branch.png`, `roots.png`; measured details in `docs/r6/tree/README.md` and `stats.json`.

### Yard surface pass: retain provisionally as a localized material correction

The R6 splat edit narrows/recomposes House C’s entry route and reduces the broad pale gravel apron, using existing soil/gravel/dry/litter channels only. It adds no scatter or geometry. The matched ground close-up shows a more earth-dominant step landing and localized drip/splash area; the wide view shows only a modest surface change. This is not terrain reconstruction and does not solve the wide yard’s low-relief appearance. Keep the localized splat edit for now, subject to further visual refinement.

Evidence: matched `docs/r6/yard/baseline/` and `docs/r6/yard/final/` views; the exact data change is in `tools/r4/build_yard_splat.mjs`, with generated map `public/assets/yard_ground_splat.png`.

### R5 roof pass: preserved, local improvement only

The uncommitted House C pan/cover roof relief from the preceding task is retained. It remains a local improvement only, not acceptance of the roof or environment as photoreal.

## Runtime verification of current app (roof + yard changes only; prototype house/tree excluded)

- `cmd /c "npm.cmd run build"`: passed.
- `node tools/qa.mjs`: passed movement, pointer lock, audio, bicycle prompt and memory skip/return; zero issues.
- `node tools/library_check.mjs`: passed lazy load/dispose/share, variants, instancing and disposal; zero issues.
- Fresh captures: `docs/r6/integrated/`; zero console issues.
- `docs/r6/performance.json`: ~60 FPS (vsync capped). Wide-view GPU medians: 7.98 ms at 1600×900, 8.44 ms at 1920×1080, 10.02 ms at 2400×1350 buffer. These metrics support engineering review only; they do not establish realism.

## Not accepted / still open

No R6 Blender/GLB prototype was integrated. House C exterior/opening material depth, truly convincing roof construction, continuous ground geometry/relief, keyaki crown structure, natural woodland composition and distant terrain transitions remain open. The current runtime does not yet pass the photographic environmental realism brief.