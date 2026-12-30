// TSHDWORLD asset optimisation pipeline: source glTF/GLB -> optimised multi-LOD GLB (Meshopt + WebP)
// + public/assets/models/manifest.json. Also publishes the downloaded texture sets.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, prune, textureCompress, meshopt, quantize, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import draco3d from 'draco3dgltf';

const ROOT = process.cwd();
const SRC = path.join(os.tmpdir(), 'tshd-assets-src');
const OUT_MODELS = path.join(ROOT, 'public', 'assets', 'models');
const OUT_TEX = path.join(ROOT, 'public', 'assets', 'textures');
const only = process.argv[2] ? process.argv[2].split(',') : null;

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptEncoder,
  'draco3d.decoder': await draco3d.createDecoderModule({}),
  'draco3d.encoder': await draco3d.createEncoderModule({}),
});

// ratio = fraction of ORIGINAL triangles to keep for each LOD. error = meshoptimizer relative error tolerance.
const CONFIG = [
  { slot: 'tree_island_01', src: 'models_src/tree_island_01/tree_island_01.gltf', lods: [{ t: 220000, e: 0.003 }, { t: 70000, e: 0.008 }, { t: 18000, e: 0.025 }], tex: 1024 },
  { slot: 'tree_island_02', src: 'models_src/tree_island_02/tree_island_02.gltf', lods: [{ t: 160000, e: 0.003 }, { t: 50000, e: 0.008 }, { t: 12000, e: 0.025 }], tex: 1024 },
  { slot: 'tree_jacaranda', src: 'models_src/tree_jacaranda/tree_jacaranda.gltf', lods: [{ t: 220000, e: 0.003 }, { t: 70000, e: 0.008 }, { t: 18000, e: 0.025 }], tex: 2048 },
  { slot: 'tree_small_02', src: 'models_src/tree_small_02/tree_small_02.gltf', lods: [{ t: 180000, e: 0.003 }, { t: 55000, e: 0.008 }, { t: 14000, e: 0.025 }], tex: 1024 },
  { slot: 'grass_clump_set', src: 'models_src/grass_clump_set/grass_clump_set.gltf', lods: [{ t: 40000, e: 0.003 }, { t: 12000, e: 0.008 }, { t: 3000, e: 0.025 }], tex: 1024 },
  { slot: 'fern_set', src: 'models_src/fern_set/fern_set.gltf', lods: [{ t: 0, e: 0 }], tex: 1024 },
  { slot: 'potted_plant_01', src: 'models_src/potted_plant_01/potted_plant_01.gltf', lods: [{ t: 40000, e: 0.002 }, { t: 10000, e: 0.008 }], tex: 1024 },
  { slot: 'potted_plant_02', src: 'models_src/potted_plant_02/potted_plant_02.gltf', lods: [{ t: 30000, e: 0.002 }, { t: 8000, e: 0.008 }], tex: 1024 },
  { slot: 'shrub_03', src: 'models_src/shrub_03/shrub_03.gltf', lods: [{ t: 12000, e: 0.002 }], tex: 1024 },
  { slot: 'shrub_04', src: 'models_src/shrub_04/shrub_04.gltf', lods: [{ t: 25000, e: 0.002 }], tex: 1024 },
  { slot: 'nettle_plant', src: 'models_src/nettle_plant/nettle_plant.gltf', lods: [{ t: 20000, e: 0.002 }], tex: 1024 },
  { slot: 'grass_bermuda', src: 'models_src/grass_bermuda/grass_bermuda.gltf', lods: [{ t: 25000, e: 0.003 }, { t: 6000, e: 0.01 }], tex: 1024 },
  { slot: 'tree_fir_01', src: 'models_src/tree_fir_01/tree_fir_01.gltf', lods: [{ t: 260000, e: 0.003 }, { t: 90000, e: 0.008 }, { t: 24000, e: 0.02 }], tex: 2048 },
  { slot: 'tree_pine_sapling', src: 'models_src/tree_pine_sapling/tree_pine_sapling.gltf', lods: [{ t: 130000, e: 0.003 }, { t: 42000, e: 0.008 }, { t: 11000, e: 0.02 }], tex: 1024 },
  // Asia 3D Assets (CC BY 4.0) hero "web" GLBs
  { slot: 'rice_growing', src: 'models_src/rice_growing/rice_growing.glb', lods: [{ t: 0, e: 0 }, { t: 14000, e: 0.004 }, { t: 4000, e: 0.02 }], tex: null },
  { slot: 'rice_plants', src: 'models_src/rice_plants/rice_plants.glb', lods: [{ t: 200000, e: 0.004 }, { t: 50000, e: 0.012 }], tex: null },
  { slot: 'bamboo_clump', src: 'models_src/bamboo_clump/bamboo_clump.glb', lods: [{ t: 150000, e: 0.004 }, { t: 40000, e: 0.012 }], tex: null },
  { slot: 'plastic_stool', src: 'models_src/plastic_stool/plastic_stool.glb', lods: [{ t: 0, e: 0 }], tex: null, passthrough: true },
  // open3dmodel.org CC BY 4.0 mature-scale trees (R9 asset experiment): flat baseColor materials,
  // real leaf geometry; no textures to publish, so tex:null (weld/simplify/quantize/meshopt still run).
  { slot: 'tree_eoak', src: 'models_src/tree_eoak/tree_eoak.glb', lods: [{ t: 0, e: 0 }, { t: 60000, e: 0.02 }, { t: 18000, e: 0.05 }], tex: null },
  { slot: 'tree_spine', src: 'models_src/tree_spine/tree_spine.glb', lods: [{ t: 0, e: 0 }, { t: 45000, e: 0.02 }, { t: 14000, e: 0.05 }], tex: null },
];

function countTris(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    const idx = prim.getIndices(); const pos = prim.getAttribute('POSITION');
    tris += Math.floor((idx ? idx.getCount() : (pos ? pos.getCount() : 0)) / 3);
  }
  return tris;
}
function bounds(doc) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION'); if (!pos) continue;
    const bmin = pos.getMin([]), bmax = pos.getMax([]);
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], bmin[i]); max[i] = Math.max(max[i], bmax[i]); }
  }
  return { min, max };
}

async function publishTextures() {
  const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'textures', 'manifest.json'), 'utf8'));
  fs.mkdirSync(OUT_TEX, { recursive: true });
  let bytes = 0, files = 0;
  for (const e of manifest) {
    delete e.maps.disp;
    const dst = path.join(OUT_TEX, e.id);
    fs.mkdirSync(dst, { recursive: true });
    for (const [map, info] of Object.entries(e.maps)) {
      if (map === 'disp') continue; // displacement maps stay in the source archive, not shipped
      fs.copyFileSync(path.join(SRC, 'textures', e.id, info.file), path.join(dst, info.file));
      bytes += fs.statSync(path.join(dst, info.file)).size; files++;
    }
    fs.writeFileSync(path.join(dst, 'meta.json'), JSON.stringify(e, null, 2));
  }
  fs.writeFileSync(path.join(OUT_TEX, 'manifest.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(OUT_TEX, 'ATTRIBUTION.md'), '# Texture sources\n\nAll textures in this folder are from [Poly Haven](https://polyhaven.com) and are licensed **CC0 1.0 Universal** (public domain dedication). Source URLs are in manifest.json (`source`). No AI-generated images are used.\n');
  console.log('published textures:', manifest.length, 'sets,', files, 'files,', (bytes / 1048576).toFixed(1) + ' MB');
}

async function optimizeModel(cfg) {
  const srcPath = path.join(SRC, cfg.src);
  const outDir = path.join(OUT_MODELS, cfg.slot);
  fs.mkdirSync(outDir, { recursive: true });
  const metaSrcPath = path.join(path.dirname(srcPath), 'meta.json');
  const metaSrc = fs.existsSync(metaSrcPath) ? JSON.parse(fs.readFileSync(metaSrcPath, 'utf8')) : {};
  const lodsOut = [];
  let srcTris = 0, srcBounds = null;

  for (let i = 0; i < cfg.lods.length; i++) {
    const L = cfg.lods[i];
    const doc = await io.read(srcPath);
    if (i === 0) { srcTris = countTris(doc); srcBounds = bounds(doc); }
    await doc.transform(weld(), prune());
    if (L.t > 0) {
      const cur = countTris(doc);
      const ratio = Math.min(1, L.t / cur);
      if (ratio < 0.995) {
        try {
          await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: L.e }));
        } catch (e) { console.warn('  simplify failed', cfg.slot, 'lod', i, e.message); }
      }
    }
    await doc.transform(prune(), dedup());
    if (cfg.tex) {
      await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 80, resize: [cfg.tex, cfg.tex] }));
    }
    await doc.transform(quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const file = cfg.slot + '_lod' + i + '.glb';
    const dst = path.join(outDir, file);
    await io.write(dst, doc);
    const tris = countTris(doc);
    lodsOut.push({ file, triangles: tris, bytes: fs.statSync(dst).size, ratio: +(tris / Math.max(1, srcTris)).toFixed(4) });
  }
  const entry = {
    slot: cfg.slot, name: metaSrc.name || cfg.slot, license: metaSrc.license || 'CC0-1.0', source: metaSrc.source || null,
    authors: metaSrc.authors || [], attribution: metaSrc.attribution || null,
    source_polycount: metaSrc.source_polycount || srcTris, source_triangles: srcTris,
    bounds: srcBounds, lods: lodsOut, envIntensity: cfg.envIntensity ?? 0.45,
  };
  const outMeta = { ...(metaSrc || {}), ...entry };
  fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(outMeta, null, 2));
  console.log(cfg.slot, 'srcTris', srcTris, '->', lodsOut.map((l) => l.triangles + ' tris/' + (l.bytes / 1048576).toFixed(2) + 'MB').join(' | '));
  return entry;
}

const manifestPath = path.join(OUT_MODELS, 'manifest.json');
let existing = [];
if (fs.existsSync(manifestPath)) { try { existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8')).models || []; } catch { existing = []; } }

if (!only || only.includes('textures')) await publishTextures();
const entries = new Map(existing.map((e) => [e.slot, e]));
for (const cfg of CONFIG) {
  if (only && !only.includes(cfg.slot) && !only.includes('models')) continue;
  try { entries.set(cfg.slot, await optimizeModel(cfg)); } catch (e) { console.error('FAILED', cfg.slot, e); }
}
const models = [...entries.values()];
fs.writeFileSync(manifestPath, JSON.stringify({ generated: new Date().toISOString(), models }, null, 2));
console.log('models in manifest:', models.length);