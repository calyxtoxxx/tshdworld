// Builds docs/r4/asset_audit.json from the live manifests + the R4 inspection decisions.
import fs from 'node:fs';
const models = JSON.parse(fs.readFileSync('public/assets/models/manifest.json', 'utf8')).models;
const textures = JSON.parse(fs.readFileSync('public/assets/textures/manifest.json', 'utf8'));
const M = {
  tree_jacaranda: ['vegetation/tree', 'REPLACED (removed from placements; kept in library)', 'Poly Haven CC0 scan. 3.86M source tris reduced to 219k/79k/37k LODs, 1k/2k textures. Non-Japanese species with flat bipinnate leaf cards and angular silhouettes; read as generic cut-out foliage in R3 close-ups (docs/refinement/before/30_canopy_leaves.png). Scale 19.5 m; species/environment mismatch. Replaced by Blender-built tree_keyaki / tree_sakura / tree_akamatsu with true 3D leaves.'],
  tree_island_01: ['vegetation/tree', 'REPLACED (removed from placements; kept in library)', 'Poly Haven CC0 scan, 1.60M source tris -> 215k/69k/18k, 1k textures. Generic tropical "island" broadleaf, 5.0 m tall previously scaled 2.0-2.75x, making leaves visibly large/flat and trunks chunky; failed close-up and regional-species checks. Replaced by R4 Blender trees.'],
  tree_island_02: ['vegetation/tree', 'REPLACED (removed from placements; kept in library)', 'Poly Haven CC0 scan, 1.07M source tris -> 158k/49k/12k, 1k textures. Same issues as island_01 (3.4 m shrubby tree scaled up 1.6-1.9x, flat cut-out leaf clusters). Replaced by R4 Blender trees.'],
  tree_small_02: ['vegetation/tree', 'REPLACED in placements (kept in library)', 'Poly Haven CC0 scan, 2.06M source tris -> 179k/55k/14k, 1k. Leaf cards readable as flat cutouts at <3 m; generic sapling habit. Replaced by LOD2 sakura/akamatsu saplings in yards.'],
  tree_fir_01: ['vegetation/tree', 'RETAINED (selective backdrop use)', 'Poly Haven CC0 "Fir Tree 01" (3 bundled conifers), 248k/84k/22k tris, 2k textures, 18.9 m. Dense needle twig geometry and convincing bark; reads as a tall conifer close to sugi. Not native Japanese cedar in botany, but passes silhouette/material checks at >15 m; kept for tall background spires alongside the R4 sugi. LOD2 rejected for near use (sticks) - only LOD1 near, LOD2 far.'],
  tree_pine_sapling: ['vegetation/tree', 'REPLACED in placements (kept in library)', 'Poly Haven CC0 1.0-1.3 m sapling, 130k/42k/11k. Scaled 3.9-4.2x in R3 to fake a pine, producing distorted proportions and skinny limbs. Replaced by R4 Blender-built akamatsu with needle pads.'],
  bamboo_clump: ['vegetation/tree', 'RETAINED', 'Asia 3D Assets CC-BY-4.0, 55k/38k tris. 8.4 m clump, real leaf geometry with alpha mask, good close-up silhouette. Species appropriate.'],
  rice_growing: ['vegetation/crop', 'RETAINED', 'Asia 3D Assets CC-BY-4.0, 128k/19k/3.9k tris. Close-up rice blades are real geometry; appropriate for paddy rows.'],
  rice_plants: ['vegetation/crop', 'RETAINED', 'Asia 3D Assets CC-BY-4.0, 199k/50k. Higher-detail paddy accents; good density and colour.'],
  grass_clump_set: ['vegetation/groundcover', 'RETAINED', 'Poly Haven CC0 Grass Medium 02, 7.8k/3k tris, 1k. Real blades, fine at 1-3 m; used in clusters, not as lawn filler.'],
  fern_set: ['vegetation/groundcover', 'RETAINED', 'Poly Haven CC0 Fern 02, 6.2k tris, 1k. Arching fronds with real silhouette; passes close-up.'],
  shrub_03: ['vegetation/groundcover', 'RETAINED', 'Poly Haven CC0, 8.3k tris. Small leafy stems; good understory filler.'],
  shrub_04: ['vegetation/groundcover', 'RETAINED', 'Poly Haven CC0, 25k tris. Low dense shrub cushion; good garden bed mass.'],
  nettle_plant: ['vegetation/groundcover', 'RETAINED', 'Poly Haven CC0, 20k tris. Weed accent around bamboo/field edges; appropriate.'],
  grass_bermuda: ['vegetation/groundcover', 'RETAINED', 'Poly Haven CC0, 941 tris. Low single tuft; used for crack weeds and cluster filler.'],
  potted_plant_01: ['prop', 'RETAINED', 'Poly Haven CC0, 61k/15k tris. Terracotta pot with real foliage; passes close-up.'],
  potted_plant_02: ['prop', 'RETAINED', 'Poly Haven CC0, 45k/10k. Small potted plant; passes at 1-3 m.'],
  plastic_stool: ['prop', 'RETAINED', 'Asia 3D Assets CC-BY-4.0, 18.6k. Shop forecourt prop, unchanged.'],
  moss_01: ['vegetation/groundcover', 'REJECTED (not used)', 'Poly Haven CC0. Downloaded for moss patches but the GLB contains only 204 tris of tiny 3 cm cards; unsuitable as a ground cover at yard scale. Not placed.'],
  rock_moss_set_01: ['rock/prop', 'ADOPTED (LOD1)', 'Poly Haven CC0, 63k source -> 36k/9k tris, 1k. A 2.6 m cluster of mossy boulders; placed partly sunk in shady garden corners. Texture/material quality good; 9k LOD1 holds up at 2-5 m.'],
  rock_07: ['rock/prop', 'ADOPTED (repurposed, LOD1)', 'Poly Haven CC0 single rock, 14.8k/6.5k tris, 1k. 17x32x14 cm natural stone; squashed/embedded and scaled 2-4x as chunky stepping stones and loose garden stones. Passes close-up; replaces R3 procedural 10-gon discs.'],
  rock_09: ['rock/prop', 'ADOPTED (repurposed, LOD1)', 'Poly Haven CC0 flat stone, 12.4k/5.5k tris, 1k. 7x14x3 cm; stretched and scaled ~4.4x as flat flagstones in stepping-stone paths. Natural irregular outline and scanned surface; passes at 1-3 m.'],
  weed_plant_02: ['vegetation/weed', 'ADOPTED with material correction (LOD1)', 'Poly Haven CC0 rosette, 11k/4.2k tris, 1k. Inspection found base albedo is very dark (mean sRGB ~39/42/18) and rendered near-black at first; fixed with a bright linear colour multiplier (5.6,6.4,3.4) in a shared material variant. Now reads green at gutter edges, pots and bed edges.'],
  planter_pot_clay: ['prop', 'ADOPTED', 'Poly Haven CC0, 3.1k tris, 1k. 26 cm clay pot; paired with a weed rosette as planted pots by House C and House B. Passes close-up.'],
  shrub_02: ['vegetation/groundcover', 'ADDED to library, NOT PLACED', 'Poly Haven CC0, 52k/12k tris, 1k. 2.3 m shrub; inspected and registered for later use, not placed this pass (existing fern/shrub clusters retained).'],
  tree_keyaki: ['vegetation/tree (R4 built)', 'NEW - BUILT IN BLENDER', 'Project-generated in Blender 5.3 (tools/r4/blender/build_japanese_trees.py): vase-shaped multi-lead crown, 5 buttress roots, 37.6k curved 3D leaves (12 tris each, real vertex-colour variation), scanned Poly Haven japanese_zelkova_bark (1k). LODs 471k/120k/20.9k tris. 8.0 m tall. Rendered in Cycles via Angelo and inspected in Baku; placed as the two hero shade trees + mid/background belts.'],
  tree_sakura: ['vegetation/tree (R4 built)', 'NEW - BUILT IN BLENDER', 'Project-generated Blender 5.3. Spreading low-branched umbrella habit, 26.3k curved 3D leaves, sakura_bark scan (1k). LODs 333k/86k/15.6k tris. 4.5 m tall; placed in yards and background belt.'],
  tree_sugi: ['vegetation/tree (R4 built)', 'NEW - BUILT IN BLENDER', 'Project-generated Blender 5.3. Straight tapering trunk, whorled drooping branches, 112.8k real 3D awl needles, japanese_cedar_bark scan. LODs 128k/35k/18k tris. 16.8 m; placed in the background belt. Note: needle mats remain airier than a mature forest sugi; Poly Haven fir spires retained where denser silhouettes are needed.'],
  tree_akamatsu: ['vegetation/tree (R4 built)', 'NEW - BUILT IN BLENDER', 'Project-generated Blender 5.3. Leaning S-curved trunk, 4 scaffold limbs with layered needle pads, 54k paired needle blades, pine_bark scan. LODs 55k/17k/12k tris. 6.6 m; placed in the gap garden, House C yard and right strip.'],
  stone_lantern: ['prop/architecture (R4 built)', 'NEW - BUILT IN SCULTA-PIPE', 'Sculta 0.6.0 CSG build (tools/r4/sculta/stone_lantern.sc): 1.78k tris, watertight, 1.96 m hexagonal toro with cut-out fire box, curved roof, finial and mossy foot. Placed in House C and House A gardens; Cycles study rendered via Angelo.'],
};
const T = {
  asphalt_02: ['road', 'RETAINED (primary road surface)', 'Poly Haven CC0 2k, 3 m scan. Fine aggregate detail passes close-up; macro shader prevents tiling.'],
  asphalt_06: ['road', 'RETAINED (patch decal)', 'Poly Haven CC0 1k, 3 m. Used for darker repair patches.'],
  worn_asphalt: ['road', 'RETAINED in library', 'Poly Haven CC0 1k. Not central after road rebuild.'],
  brushed_concrete: ['concrete', 'RETAINED', 'Poly Haven CC0 2k, 2.5 m. Gutters/channel/stepping plinths; pores and stains read well.'],
  concrete_floor_worn_001: ['concrete', 'RETAINED', 'Poly Haven CC0 1k. Supporting concrete surfaces.'],
  concrete_block_wall_03: ['masonry', 'RETAINED', 'Poly Haven CC0 2k, 1.81 m. Retiled to 390x190 mm CB; block texture passes at 1-3 m, macro shader breaks repetition.'],
  white_plaster_rough_01: ['plaster', 'RETAINED', 'Poly Haven CC0 2k, 1 m. Rough plaster base; macro streaks/moss added.'],
  worn_plaster_wall: ['plaster', 'RETAINED', 'Poly Haven CC0 2k, 1.8 m. Weathered filler-house plaster.'],
  grey_roof_tiles: ['roof', 'RETAINED in library (no longer primary roofTile)', 'Poly Haven CC0 2k, 3 m. Tile pattern too regular/clean for the main roofs; replaced on main roofs by roof_tiles_14.'],
  grey_roof_tiles_02: ['roof', 'RETAINED (secondary roofs + ridge/caps)', 'Poly Haven CC0 1k, 1.5 m. Still used for roofTile2 (skirt roofs) and roof caps.'],
  weathered_plank_siding: ['wood', 'RETAINED', 'Poly Haven CC0 2k. Aged timber walls; good grain.'],
  dark_wooden_planks: ['wood', 'RETAINED', 'Poly Haven CC0 2k, 2 m. Fences, trim, floorboards.'],
  japanese_cedar_planks: ['wood', 'RETAINED', 'Poly Haven CC0 1k. Veranda/engawa timber.'],
  japanese_wooden_wall: ['wood', 'RETAINED', 'Poly Haven CC0 1k. Shed/filler cladding.'],
  japanese_zelkova_bark: ['bark', 'RETAINED + ADOPTED into tree_keyaki', 'Poly Haven CC0 1k, 1.8 m. Used for the R4 Blender keyaki GLB.'],
  sakura_bark: ['bark', 'RETAINED + ADOPTED into tree_sakura', 'Poly Haven CC0 1k, 1.6 m. Used for R4 Blender sakura GLB.'],
  farm_soil: ['ground', 'RETAINED in library (yard soil layer now uses brown_mud_leaves_01)', 'Poly Haven CC0 2k. Dark farm soil; replaced for splat layer because it lacks fine organic litter.'],
  grass_ground: ['ground', 'RETAINED (base grass layer)', 'Poly Haven CC0 2k, 2.51 m. Base layer of the R4 yard splat and meadow.'],
  sparse_grass: ['ground', 'RETAINED in library', 'Poly Haven CC0 1k. Dry lawn accents.'],
  leafy_grass: ['ground', 'RETAINED in library', 'Poly Haven CC0 1k.'],
  gravel_road: ['ground', 'REPLACED in yard path layer', 'Poly Haven CC0 1k. Red-brown packed earth (not clean gravel); first splat attempt read as a terracotta path, so replaced by gravel_ground_01.'],
  worn_corrugated_iron: ['metal', 'RETAINED', 'Poly Haven CC0 2k. Shed roofs/walls; reads well.'],
  rusty_painted_metal: ['metal', 'RETAINED', 'Poly Haven CC0 1k.'],
  painted_metal_shutter: ['metal', 'RETAINED', 'Poly Haven CC0 1k. Shop shutters.'],
  rough_linen: ['fabric', 'RETAINED', 'Poly Haven CC0 1k. Curtains/laundry.'],
  brown_mud_leaves_01: ['ground (new)', 'ADOPTED (yard soil layer)', 'Poly Haven CC0 2k, 1.3 m. Red-brown soil with tiny green sprouts; tuned via shader tint to warm earth; used in R4 yard splat.'],
  leaf_scattered_gravel: ['ground (new)', 'INSPECTED, NOT USED in final layer', 'Poly Haven CC0 2k, 1.8 m. Dark pebble/mulch appearance read as asphalt/mulch on paths; rejected from path layer (kept in library).'],
  forest_leaves_04: ['ground (new)', 'ADOPTED (leaf-litter layer)', 'Poly Haven CC0 2k, 1.5 m. Brown fallen leaves; used under trees/bamboo in yard splat.'],
  concrete_moss: ['wall/concrete (new)', 'ADDED to library, NOT YET USED', 'Poly Haven CC0 2k, 3 m. Dense green moss; inspected as moss reference, not applied this pass.'],
  roof_tiles_14: ['roof (new)', 'ADOPTED (main roofTile)', 'Poly Haven CC0 2k, 1.5 m. Irregular dark grey kawara-like tiles with strong relief and per-tile tone variation; replaces grey_roof_tiles on House A/B/C and filler roofs.'],
  roof_tiles: ['roof (new)', 'INSPECTED, NOT USED', 'Poly Haven CC0 2k, 2 m. Beige clay tiles; wrong colour for Japanese kawara, rejected.'],
  japanese_camphor_bark: ['bark (new)', 'ADDED to library, NOT USED in final', 'Poly Haven CC0 1k, 1.8 m. Good grey-brown camphor bark; kept for future camphor tree, keyaki uses japanese_zelkova_bark.'],
  japanese_cedar_bark: ['bark (new)', 'ADOPTED into tree_sugi', 'Poly Haven CC0 1k, 1x2 m. Red-brown fibrous cedar bark used in R4 sugi GLB.'],
  pine_bark: ['bark (new)', 'ADOPTED into tree_akamatsu', 'Poly Haven CC0 1k, 2 m. Flaking red-brown pine bark used in R4 akamatsu GLB.'],
  grass_path_3: ['ground (new)', 'ADOPTED (dry/worn grass layer)', 'Poly Haven CC0 1k. Dry sparse grass/trodden earth layer in yard splat.'],
  gravel_ground_01: ['ground (new)', 'ADOPTED (yard gravel layer)', 'Poly Haven CC0 2k, 3 m. Fine pale sandy gravel; replaced gravel_road in splat paths and eave aprons.'],
};
const audit = {
  generated: new Date().toISOString(),
  notes: 'Asset quality register for R4. Every model and texture set has been inspected in the actual scene and/or isolated Cycles studies; decisions state what was actually done (kept, modified, replaced, rejected).',
  models: models.map(e => {
    const [category, decision, notes] = M[e.slot] || ['unreviewed', 'UNKNOWN', 'No audit record'];
    return { slot: e.slot, name: e.name, category, source: e.source, license: e.license, authors: e.authors, decision, notes,
      lods: (e.lods || []).map(l => ({ file: l.file, triangles: l.triangles, bytes: l.bytes })), bounds: e.bounds || null };
  }),
  textures: textures.map(e => {
    const [category, decision, notes] = T[e.id] || ['unreviewed', 'UNKNOWN', 'No audit record'];
    return { id: e.id, name: e.name, category, source: e.source, license: e.license, resolution: e.resolution, dimensions_mm: e.dimensions_mm, decision, notes,
      maps: Object.keys(e.maps || {}) };
  }),
};
fs.mkdirSync('docs/r4', { recursive: true });
fs.writeFileSync('docs/r4/asset_audit.json', JSON.stringify(audit, null, 2));
const missing = [...models.map(e => 'model:' + e.slot).filter(x => !M[x.split(':')[1]]), ...textures.map(e => 'texture:' + e.id).filter(x => !T[x.split(':')[1]])];
console.log('audit entries', audit.models.length, audit.textures.length, 'missing', missing);
