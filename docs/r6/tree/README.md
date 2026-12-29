# R6 — Japanese Zelkova (Keyaki) prototype (scoped, not integrated)

Status: **prototype asset only**. Nothing outside `docs/r6/tree/` was edited by this task; no commits/push.

## Deliverables (all under `docs/r6/tree/`)

| Path | What |
|---|---|
| `keyaki_r6.blend` | Self-contained Blender 5.3 project, 3 mesh objects in 4 collections, 2 materials, 3 packed images, no cameras/lights/worlds |
| `keyaki_r6_lod0.glb` | Self-contained GLB LOD0 (3 meshes, 2 materials, 3 embedded images, no external URIs) |
| `textures/keyaki_bark_r6_albedo.png` | 1024² bark albedo tinted from the retained CC0 Poly Haven `japanese_zelkova_bark` scan (source `diff.jpg`) |
| `textures/keyaki_leaf_r6_albedo.png` | 512² authored leaf albedo (midrib, 10 pairs of lateral veins, mottling, yellow blotches) |
| `build_keyaki_r6.js` | Authoring script (Baku 0.7.5 / Blender 5.3, Psychoscript JS). Rebuilds everything from the seed 600613 |
| `render_evidence.js` | Adds a temporary studio (ground at Z=0, sun, fill, sky) to the live session and renders the three stills; studio is never saved into the asset .blend |
| `validate_blend.js`, `validate_glb_reimport.js`, `parse_glb.cjs` | Inventory / GLB re-import / GLB JSON checks |
| `stats.json` | Generation-time statistics |
| `evidence/hero.png`, `evidence/canopy_branch.png`, `evidence/roots.png` | 1400×1050 EEVEE (Blender 5.3) renders: full tree, canopy/branch hierarchy, root flare at ground |
| `evidence/blend_inventory.json` | Fresh-session inventory of the saved .blend |
| `evidence/glb_reimport.json` | GLB imported into an empty Blender scene, measured |
| `evidence/gltf_transform_inspect.txt`, `evidence/glb_json_summary.json` | glTF-Transform inspection and GLB JSON material/image/attribute summary |

Stale files `inspect_keyaki_r6.js` and `evidence/keyaki_r6_blender_contact.*` in this folder were written by another process during this run against an intermediate build; they are **not** part of this deliverable and are left untouched.

## Measured asset facts

- Blender 5.3.0 via Baku 0.7.5 daemon; coordinates: Blender Z-up, metres. Local ground plane Z=0; roots are modelled to about −0.29 m so they bury into terrain. Front = −Y in Blender (+Z after glTF Y-up conversion).
- Bounds (Blender, all objects): X −5.364…5.324, Y −6.054…5.661, Z −0.288…9.612.
  - Above-ground height: **9.61 m**; crown X 10.69 m, crown Y 11.72 m (including fine wet twig tips); trunk fork starts ≈ 2.4–2.8 m.
- Triangles: **1,297,520** total, 1,174,543 vertices.
  - `KEYAKI_TrunkRootsScaffolds` (trunk + 13 roots/forked roots + 9 scaffolds): 5,792 tris / 3,417 verts.
  - `KEYAKI_FineBranches` (levels 2–5: secondaries, tertiaries, twigs, sub-twigs): 225,964 tris / 181,488 verts.
  - `KEYAKI_Leaves`: 1,065,764 tris / 989,638 verts = **76,126** leaves × 14 tris, 13 authored vertices per leaf.
- Branch hierarchy: 8,097 tube branches (1 trunk, 22 scaffolds/root-forks, 80 secondaries, 504 tertiaries, 3,018 twigs, 4,472 lateral sub-twigs) plus 7,987 leafy shoot axes; 5 radial orders down to 3-sided sub-twigs.
- Foliage: 3D leaf mesh with 4 blade rows + tip, serrated outline (wide tooth → sinus → 2nd tooth → acuminate tip), midrib fold, edge fold, arch and droop, two-ranked alternate arrangement along shoots, 22 % paired leaves, terminal rosettes. Vertex colours carry per-leaf tint: ~22 % deep green, 34 % mid, 22 % bright, 14 % yellow-green, 5 % bronze/red accent, 3 % chlorotic yellow.
- Materials (names): `keyaki_bark_r6` (base colour 1024² tinted scan + 1024² normal map + vertex colour, roughness 0.88, specular 0.32), `keyaki_leaf_r6` (base colour 512² authored albedo × vertex colour, roughness 0.46, specular 0.48). Both double-sided.
- Textures embedded: bark albedo PNG 1024² (1.82 MB), leaf albedo PNG 512² (0.16 MB), bark normal JPG 1024² (0.28 MB). No external image URIs in the GLB; all three images are `packed: true` in the .blend and `bufferView`-embedded in the GLB. No downloads or new third-party assets were used.
- File sizes: `keyaki_r6.blend` 124.3 MB, `keyaki_r6_lod0.glb` 69.5 MB.

## Validation actually run

1. Fresh session opened `keyaki_r6.blend` → 3 mesh objects, 4 collections, 2 materials, 3 packed images, 0 cameras/lights/worlds; per-object tri counts and bounds match `stats.json` (see `evidence/blend_inventory.json`).
2. `keyaki_r6_lod0.glb` imported into an empty scene → 3 objects, 1,297,520 tris, 1,174,543 verts, materials `keyaki_bark_r6`/`keyaki_leaf_r6`, 3 packed images, bounds identical to the .blend (see `evidence/glb_reimport.json`).
3. glTF-Transform `inspect` → generator "Baku native glTF exporter", glTF 2.0, extensionsUsed `KHR_materials_specular`, extensionsRequired none, attributes POSITION/NORMAL/TEXCOORD_0/COLOR_0 on all meshes, 2 materials (bark with baseColor + normal textures, leaf with baseColor texture), 3 images (2 PNG, 1 JPEG).
4. GLB JSON parse → 3 embedded images, `uri: null` for all, 3 meshes, 2 materials, no missing dependencies (see `evidence/glb_json_summary.json`).

## Reproduce

```powershell
# from F:\\tshdworld
ba --session keyaki-r6 session.reset --width 1400 --height 1050 --samples 64
ba --session keyaki-r6 script F:\\tshdworld\\docs\\r6\\tree\\build_keyaki_r6.js --root F:\\tshdworld\\docs\\r6\\tree --timeout_ms 900000
ba --session keyaki-r6 script F:\\tshdworld\\docs\\r6\\tree\\render_evidence.js --root F:\\tshdworld\\docs\\r6\\tree --timeout_ms 600000
# validation
ba --session keyaki-r6-check session.open --path F:\\tshdworld\\docs\\r6\\tree\\keyaki_r6.blend
ba --session keyaki-r6-check script F:\\tshdworld\\docs\\r6\\tree\\validate_blend.js --root F:\\tshdworld\\docs\\r6\\tree
ba --session keyaki-r6-glb session.reset
ba --session keyaki-r6-glb script F:\\tshdworld\\docs\\r6\\tree\\validate_glb_reimport.js --root F:\\tshdworld\\docs\\r6\\tree
node docs/r6/tree/parse_glb.cjs
node node_modules/@gltf-transform/cli/bin/cli.js inspect docs/r6/tree/keyaki_r6_lod0.glb
```

`build_keyaki_r6.js` expects its fs root to be `docs/r6/tree` (outputs `keyaki_r6.blend`, `keyaki_r6_lod0.glb`, `stats.json`, `textures/`) and reads the retained scan at `public/assets/textures/japanese_zelkova_bark/{diff,nor_gl}.jpg`. The build is deterministic (mulberry32 seed 600613); no external network access is used.

## What differs from the R4 keyaki (factual)

- R4: 6 golden-angle limbs with straight-ish paths, 5 roots, 37,606 leaves, 471k tris, 8.03 m bounds height, crown roughly 8.5 m across.
- R6: 9 explicit asymmetric scaffolds built as quadratic arcs in an out/up frame (outward first, then upward), 3 extra upper fill limbs, 13 irregular roots (several forked) with fluted/flared trunk, 5 branching orders, 76,126 serrated leaves with per-leaf variegation and 14-tri serration, 1.30 M tris, 9.61 m above ground, ~10.7 × 11.7 m crown footprint. Deliberate crown voids create openings in the silhouette. UV-wrap seam on tapering tubes was removed by using a constant circumferential tiling per branch.

## Deviations from the photos / honest limitations

- `docs/r4/references/keyaki.jpg` shows a compact, container-grown/bonsai-style specimen: very short thick trunk, low fork, crown clearly wider than tall and tightly rounded. The prototype is a field-grown mature tree instead: fork at ~2.4–2.8 m, one dominant leader to 9.6 m, crown about 1.1× wider than tall, more open and irregular than the photo. It is not a match of that specimen's compactness.
- Leaf gloss/translucency: reference leaves are glossy and backlit. The GLB uses opaque double-sided Principled/glTF materials with no subsurface/translucency, so backlit glow and wet gloss are weaker than the photo. Leaf albedo is authored/procedural, not scanned.
- Leaf size/shape: a single 14-tri serrated ovate leaf template is reused with size/roll/tint variation; real keyaki leaves vary more in outline and some read large/angular in the canopy close-up.
- Bark tone was darkened by tinting the retained CC0 scan; the structural furrows remain those of the scan. No moss/lichen, wounds, dead wood, epicormic trunk shoots, flowers or fruit.
- Roots are modelled into the ground (ends below Z=0) and assume a flat local ground plane at Z=0; there is no terrain/soil integration in this scoped deliverable.
- Renders are EEVEE studio stills with a simple flat ground and three lights; no Cycles or in-scene integration render was produced in this pass. The asset is not registered in the library or placed in any scene.
- Only LOD0 was produced; no LOD1/LOD2, collision mesh, wind setup, or runtime material was authored. At 1.30 M tris / 69.5 MB GLB it is heavier than R4 LOD0 (471k / 26.7 MB); a lower-density LOD is still required before runtime use.
