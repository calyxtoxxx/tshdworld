# R6 House C — Blender reconstruction prototype

**Deliverables (all in `docs/r6/house-c/`):**
- `house_c.blend` — organized Blender 5.3.0 production scene (Cycles; packed textures; preview stage, camera, lights and packed reference-board images).
- `house_c.glb` — self-contained building-only GLB (glTF 2.0; 13 embedded JPEG/PNG textures, no external URIs, no cameras/lights/stage).
- `preview.png` — Cycles 1600×1000 hero preview (`Cam_Hero`, 64 samples, OptiX).
- `preview_roof.png` — Cycles roof-tile close-up (`Cam_RoofClose`, 64 samples) for pan/cover/ridge inspection.
- `source/build.js` (Baku Psychoscript for Blender 5.3) and `source/gen_plaster_texture.cjs` (procedural sand-plaster PNG) reproduce the scene; `source/hc_sand_plaster_diff.png` is the generated map.

**Source basis / reference:** proportions and layout follow `buildHouseC` in `src/world/buildings.js` at HEAD `5e9e20e` (read-only, uncommitted House C roof work untouched). Construction references: `docs/r5/realism-correction.md` and `docs/r5/references-used.md` (kawara pan `hiragawara` + cover `marugawara`, `nokigawara` eave caps, `onigawara` ridge ends, shinkabe exposed posts/plaster). No existing tracked file was modified; no runtime/Three.js changes; no commit.

## Geometry / organization
- Blender scene `HouseC_R6`, collections: `HouseC/HC_Structure` (5), `HC_Roof` (8), `HC_Openings` (7), `HC_Details` (2); `Stage_Preview` (ground, forecourt, sun, 2 area fills, 2 cameras) and `Reference_Sources` (2 packed image empties) are not exported.
- **22 building meshes, 13 materials, 90,662 triangles** (46,062 polygons; all building geometry merged/batched per material part; 3 tile objects share `M_Roof_Kawara` = 4 tile draw parts).
- **Structure:** two-tier concrete plinth (9.23 × 7.73 m footprint at top, z −0.08…0.40); 0.18 m sand-plaster walls with real rectangular holes (no boolean/overlay); plaster gable prisms; two concrete entrance steps.
- **Timber:** 4 corner posts, top plates, broken mid-rails and sill belts, exposed quarter posts on all faces, gable tie beams, king posts, collar beams, diagonal struts, louver vents, cedar lattice (`koshi`) over the right frosted window. `M_Timber_Dark` (dark planks), `M_Timber_Cedar` (cedar).
- **Roof (25° gable, deck top 3.10 m at wall, eave ≈2.81 m):** sloped deck, 44 rafters (22/side, 0.46 m spacing), fascia, bargeboards, eave blocking, half-round gutter with 11 brackets and front downpipe at x≈4.20; **952 concave pan tile pieces** (34 rows × 14 lapped courses × 2 slopes) and **1,050 semi-cylindrical cover pieces** (35 seams × 15 staggered courses × 2 slopes), 70 eave-end discs (`nokigawara`), 29-segment 3-course ridge with `onigawara` end blocks/crests.
- **Openings (7 total), all recessed ~0.085 m to glass with 0.15 m deep frames, panes/mullions, exterior sills or threshold, dark interior backing at ~0.17 m and curtains behind glass:** front sliding 3-panel door 2.40×2.00 m at x=−1.90 (kick panels); front 2-pane window 1.50×1.15 m at x=1.35 (ochre partial curtain); front frosted 2-pane window 0.85×1.15 m at x=3.42 behind cedar lattice; +X side 1.30×1.05 m at y=−1.0; −X side frosted 1.20×1.00 m at y=0.5; back 1.20×1.00 m at x=1.5 (cream curtain). Door/window outer positions follow `buildHouseC`. Identity details: nameplate board/plate between door and mid window; meter box + conduit at upper-left facade.
- **Materials:** `M_Roof_Kawara` = Poly Haven `roof_tiles_14` (Rob Tuytel, CC0-1.0, 1.5 m scan) diff/nor_gl/arm wired to glTF base colour/normal/ORM+occlusion; `M_Plaster_Sand` = R6 procedurally generated 1024² tileable sand plaster RGB (not a scan; GLB normal is flat); `M_Timber_Dark` = `dark_wooden_planks` (Amal Kumar, CC0), `M_Timber_Cedar` = `japanese_cedar_planks` (Charlotte Baglioni & Rico Cilliers, CC0), `M_Plinth_Concrete` = `brushed_concrete` (Dario Barresi & Dimitrios Savva, CC0) — all with diff/nor_gl/arm. Plain PBR factors: bronze frame, clear/frosted glass (alpha BLEND; KHR_materials_transmission/ior), interior dark, cream/ochre curtains, gutter metal, nameplate. All 13 GLB images are embedded bufferViews with `uri: null`; all 15 .blend images are packed, no linked libraries.

## Axes, origin and exact bounds
- **Blender (Z-up):** front facade at **−Y** (outer face y = −3.75), width X, +X is the right-hand gable when viewed from the front. Origin = House C local centre on the front/back axis; ground/step datum z ≈ 0; plinth extends to z = −0.08.
- **GLB (glTF Y-up, exporter default):** front facade local **+Z**, width X, floor near Y=0.
- **Exact building bounds (Blender):** X `[−5.175000, 5.175000]` (10.350 m incl. verge/onigawara), Y `[−4.587982, 4.587982]` (9.176 m incl. gutter/downpipe), Z `[−0.080000, 5.183654]` (roof top 5.184 m).
- **Exact building bounds (GLB accessors):** X `[−5.175000, 5.175000]`, Y `[−0.080000, 5.183654]`, Z `[−4.587982, 4.587982]`. Building body is 9.0 × 7.5 m; roof overall 10.1 m wide with 0.62 m front/back eave overhang.
- **Blender version:** 5.3.0 (Baku 0.7.5, build 9664773, 2026-12-18). **GLB:** glTF 2.0, 12,254,768 bytes (11.7 MiB).

## Verification performed
- `.blend` reopened in a fresh Blender 5.3 session: scene `HouseC_R6`, 22 export meshes, 46,062 polys / 90,662 tris, bounds as above, 15 images all `packed=true` (4 Poly Haven texture sets + generated plaster + 2 packed reference images), 0 linked libraries.
- `house_c.glb` binary header/JSON inspected with Node: magic `glTF`, version 2, declared length = file length; 22 nodes/meshes, 13 materials, 13 embedded images, 0 external URIs, 90,662 triangles, accessor bounds as above, no cameras/lights.
- GLB re-imported into a clean Blender 5.3 session via `import_scene.gltf`: 22 meshes, 90,662 tris, bounds identical to source (X ±5.175, Y −4.587982…4.587982, Z −0.08…5.183654), 13 image textures present and packed.
- Previews rendered from the saved scene with Cycles/OptiX at 64 samples; the roof close-up was rendered after fixing pan-tile face winding so the concave tile surfaces are lit from above.

## Known gaps / limitations (for orchestrator review, not self-certified)
- Roof tiles are stylised continuous extruded pan/cover pieces per course, not individually hand-modelled or individually UV-unique `hiragawara/marugawara`; courses show visible lapped steps but edges are straight and some cover/pan interpenetration and coarse silhouette steps are visible at very close range. Eave-end discs and pan lip ends are simplified; ridge courses are simple stacked blocks/arches rather than sculpted `noshi-gawara`.
- No tile moss/weathering geometry; the scan supplies all colour/moss variation (which is greener/darker than the procedural runtime's roof tint). Tile UVs are slope-planar (`x/1.5, s/1.5`), not per-piece; seams are visible.
- Timber hardware (nails, mortises, brackets, rafter shoes) is not modelled. Wall plaster is a generated albedo only (no scan normal in GLB; .blend uses a procedural Bump that the exporter skipped), and low-frequency mottling reads as horizontal bands on large panels.
- Interior behind glazing is a dark backing plane + curtain slabs, not a modelled room; glass uses alpha BLEND + transmission extension (viewer-dependent in engines that ignore KHR_materials_transmission). No reflections/curtain folds.
- No terrain/drip-line/plants/AC/broom/pots/footpath from the runtime House C; preview stage is a neutral ground plane + forecourt slab, not the game environment. Narrow eave-to-wall soffit is represented by blocking/deck/rafters, no full boarded soffit.
- Nameplate is a blank plate (no lettering); meter face is blank. No LODs/collision proxies. Produced as an R6 architectural prototype for inspection; visual acceptance is left to the GPT orchestrator.
