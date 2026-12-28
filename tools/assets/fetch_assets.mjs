// Downloads the curated CC0 (Poly Haven) and CC-BY (Asia 3D Assets) source assets.
// Sources go into <temp>/tshd-assets-src ; nothing is published yet.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const SRC = path.join(os.tmpdir(), 'tshd-assets-src');
fs.mkdirSync(SRC, { recursive: true });
const UA = { 'User-Agent': 'tshdworld-asset-pipeline/1.0' };

export const TEXTURES = [
  // id, resolution, maps
  ['asphalt_02', '2k'],
  ['asphalt_06', '1k'],
  ['worn_asphalt', '1k'],
  ['brushed_concrete', '2k'],
  ['concrete_floor_worn_001', '1k'],
  ['concrete_block_wall_03', '2k'],
  ['white_plaster_rough_01', '2k'],
  ['worn_plaster_wall', '2k'],
  ['grey_roof_tiles', '2k'],
  ['grey_roof_tiles_02', '1k'],
  ['weathered_plank_siding', '2k'],
  ['dark_wooden_planks', '2k'],
  ['japanese_cedar_planks', '1k'],
  ['japanese_wooden_wall', '1k'],
  ['japanese_zelkova_bark', '1k'],
  ['sakura_bark', '1k'],
  ['farm_soil', '2k'],
  ['grass_ground', '2k'],
  ['sparse_grass', '1k'],
  ['leafy_grass', '1k'],
  ['gravel_road', '1k'],
  ['worn_corrugated_iron', '2k'],
  ['rusty_painted_metal', '1k'],
  ['painted_metal_shutter', '1k'],
  ['rough_linen', '1k'],
];

export const MODELS = [
  // slot, polyhaven id, gltf resolution
  ['tree_island_01', 'island_tree_01', '1k'],
  ['tree_island_02', 'island_tree_02', '1k'],
  ['tree_jacaranda', 'jacaranda_tree', '1k'],
  ['tree_small_02', 'tree_small_02', '1k'],
  ['grass_clump_set', 'grass_medium_02', '1k'],
  ['fern_set', 'fern_02', '1k'],
  ['potted_plant_01', 'potted_plant_01', '1k'],
  ['potted_plant_02', 'potted_plant_02', '1k'],
  ['shrub_03', 'shrub_03', '1k'],
  ['shrub_04', 'shrub_04', '1k'],
  ['nettle_plant', 'nettle_plant', '1k'],
  ['grass_bermuda', 'grass_bermuda_01', '1k'],
  ['tree_fir_01', 'fir_tree_01', '1k'],
  ['tree_pine_sapling', 'pine_sapling_small', '1k'],
];

export const ASIA_MODELS = [
  // slot, repo folder, hero file
  ['rice_growing', 'nature/rice_growing', 'rice_growing_hero_web.glb'],
  ['rice_plants', 'nature/rice_plants', 'rice_plants_hero_web.glb'],
  ['bamboo_clump', 'nature/bamboo_clump', 'bamboo_clump_hero_web.glb'],
  ['plastic_stool', 'furniture/plastic_stool', 'plastic_stool_hero_web.glb'],
];

async function getJSON(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
  return r.json();
}
async function download(url, dest, minBytes = 100) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest) && fs.statSync(dest).size >= minBytes) return fs.statSync(dest).size;
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
  const buf = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return buf.length;
}

const only = process.argv[2] || 'all';

async function fetchTextures() {
  const index = await getJSON('https://api.polyhaven.com/assets?t=textures');
  const manifest = [];
  for (const [id, res] of TEXTURES) {
    const out = path.join(SRC, 'textures', id);
    const files = await getJSON('https://api.polyhaven.com/files/' + id);
    const info = index[id] || {};
    const entry = {
      id, name: info.name || id, resolution: res, license: 'CC0-1.0',
      source: 'https://polyhaven.com/a/' + id,
      authors: Object.keys(info.authors || {}),
      dimensions_mm: info.dimensions || null,
      maps: {},
    };
    const wanted = { Diffuse: 'diff', nor_gl: 'nor_gl', arm: 'arm', Displacement: 'disp' };
    for (const [map, short] of Object.entries(wanted)) {
      const node = files[map] && files[map][res] && files[map][res].jpg;
      if (!node) continue;
      const dest = path.join(out, short + '.jpg');
      const size = await download(node.url, dest);
      entry.maps[short] = { file: short + '.jpg', bytes: size };
    }
    fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(entry, null, 2));
    manifest.push(entry);
    console.log('texture', id, res, Object.keys(entry.maps).join(','), 'dims', entry.dimensions_mm && entry.dimensions_mm.join('x'));
  }
  fs.writeFileSync(path.join(SRC, 'textures', 'manifest.json'), JSON.stringify(manifest, null, 2));
}

async function fetchModels() {
  const index = await getJSON('https://api.polyhaven.com/assets?t=models');
  const manifest = [];
  for (const [slot, id, res] of MODELS) {
    const out = path.join(SRC, 'models_src', slot);
    const files = await getJSON('https://api.polyhaven.com/files/' + id);
    const info = index[id] || {};
    const g = files.gltf[res].gltf;
    await download(g.url, path.join(out, slot + '.gltf'));
    let bytes = 0;
    for (const [rel, node] of Object.entries(g.include || {})) {
      bytes += await download(node.url, path.join(out, rel));
    }
    const entry = {
      slot, polyhaven_id: id, name: info.name || id, texture_res: res, license: 'CC0-1.0',
      source: 'https://polyhaven.com/a/' + id, authors: Object.keys(info.authors || {}),
      source_polycount: info.polycount || null, dimensions_mm: info.dimensions || null,
      gltf: slot + '.gltf', downloaded_bytes: bytes,
    };
    fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(entry, null, 2));
    manifest.push(entry);
    console.log('model', slot, 'bytes', (bytes / 1048576).toFixed(1) + 'MB');
  }
  for (const [slot, folder, file] of ASIA_MODELS) {
    const out = path.join(SRC, 'models_src', slot);
    const url = 'https://github.com/PandhuWibowo/asia-3d-assets/releases/download/hero/' + file;
    const bytes = await download(url, path.join(out, slot + '.glb'), 50000);
    const entry = {
      slot, polyhaven_id: null, name: slot, license: 'CC-BY-4.0',
      source: 'https://github.com/PandhuWibowo/asia-3d-assets/tree/main/assets/' + folder,
      attribution: '"Asia 3D Assets" by PandhuWibowo, https://github.com/PandhuWibowo/asia-3d-assets, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); converted to optimized GLB (no visual changes).',
      gltf: slot + '.glb', downloaded_bytes: bytes,
    };
    fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(entry, null, 2));
    manifest.push(entry);
    console.log('asia', slot, 'bytes', bytes);
  }
  fs.writeFileSync(path.join(SRC, 'models_src', 'manifest.json'), JSON.stringify(manifest, null, 2));
}

if (only === 'all' || only === 'textures') await fetchTextures();
if (only === 'all' || only === 'models') await fetchModels();
console.log('DONE ->', SRC);
