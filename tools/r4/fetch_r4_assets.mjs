// R4 asset acquisition: downloads additional CC0 Poly Haven textures/models, publishes texture sets,
// optimises new models to multi-LOD GLB (Meshopt + WebP) and appends to the manifests without touching existing entries.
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
const SRC = path.join(os.tmpdir(), 'tshd-r4-assets');
const OUT_MODELS = path.join(ROOT, 'public', 'assets', 'models');
const OUT_TEX = path.join(ROOT, 'public', 'assets', 'textures');
const UA = { 'User-Agent': 'tshdworld-r4-asset-pipeline/1.0' };
const only = process.argv[2] || 'all';

export const NEW_TEXTURES = [
  ['brown_mud_leaves_01', '2k'],
  ['leaf_scattered_gravel', '2k'],
  ['forest_leaves_04', '2k'],
  ['concrete_moss', '2k'],
  ['roof_tiles_14', '2k'],
  ['roof_tiles', '2k'],
  ['japanese_camphor_bark', '1k'],
  ['japanese_cedar_bark', '1k'],
  ['pine_bark', '1k'],
  ['grass_path_3', '1k'],
  ['gravel_ground_01', '2k'],
];
export const NEW_MODELS = [
  ['moss_01', 'moss_01', '1k', [{ t: 60000, e: 0.004 }, { t: 14000, e: 0.018 }], 1024],
  ['rock_moss_set_01', 'rock_moss_set_01', '1k', [{ t: 36000, e: 0.004 }, { t: 9000, e: 0.018 }], 1024],
  ['rock_07', 'rock_07', '1k', [{ t: 28000, e: 0.003 }, { t: 6500, e: 0.018 }], 1024],
  ['rock_09', 'rock_09', '1k', [{ t: 23000, e: 0.003 }, { t: 5500, e: 0.018 }], 1024],
  ['weed_plant_02', 'weed_plant_02', '1k', [{ t: 17000, e: 0.003 }, { t: 4200, e: 0.018 }], 1024],
  ['planter_pot_clay', 'planter_pot_clay', '1k', [{ t: 0, e: 0 }], 1024],
  ['shrub_02', 'shrub_02', '1k', [{ t: 52000, e: 0.003 }, { t: 12000, e: 0.018 }], 1024],
];

async function getJSON(url) { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url); return r.json(); }
async function download(url, dest, minBytes = 100) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest) && fs.statSync(dest).size >= minBytes) return fs.statSync(dest).size;
  const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
  const buf = Buffer.from(await r.arrayBuffer()); fs.writeFileSync(dest, buf); return buf.length;
}

async function fetchTextures() {
  const index = await getJSON('https://api.polyhaven.com/assets?t=textures');
  const metaPath = path.join(SRC, 'textures.json');
  const metas = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
  for (const [id, res] of NEW_TEXTURES) {
    const out = path.join(SRC, 'textures', id);
    const files = await getJSON('https://api.polyhaven.com/files/' + id);
    const info = index[id] || {};
    const entry = {
      id, name: info.name || id, resolution: res, license: 'CC0-1.0',
      source: 'https://polyhaven.com/a/' + id, authors: Object.keys(info.authors || {}),
      dimensions_mm: info.dimensions || null, maps: {},
    };
    for (const [map, short] of Object.entries({ Diffuse: 'diff', nor_gl: 'nor_gl', arm: 'arm', Displacement: 'disp' })) {
      const node = files[map] && files[map][res] && files[map][res].jpg;
      if (!node) continue;
      const size = await download(node.url, path.join(out, short + '.jpg'));
      entry.maps[short] = { file: short + '.jpg', bytes: size };
    }
    metas[id] = entry;
    console.log('texture', id, res, Object.keys(entry.maps).join(','), 'dims', entry.dimensions_mm && entry.dimensions_mm.join('x'));
  }
  fs.writeFileSync(metaPath, JSON.stringify(metas, null, 2));
  // publish
  const manifestPath = path.join(OUT_TEX, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const byId = new Map(manifest.map((e) => [e.id, e]));
  for (const [id] of NEW_TEXTURES) {
    const e = JSON.parse(JSON.stringify(metas[id]));
    delete e.maps.disp;
    const dst = path.join(OUT_TEX, id);
    fs.mkdirSync(dst, { recursive: true });
    for (const [map, info] of Object.entries(e.maps)) fs.copyFileSync(path.join(SRC, 'textures', id, info.file), path.join(dst, info.file));
    fs.writeFileSync(path.join(dst, 'meta.json'), JSON.stringify(e, null, 2));
    byId.set(id, e);
  }
  fs.writeFileSync(manifestPath, JSON.stringify([...byId.values()], null, 2));
  console.log('textures in manifest:', byId.size);
}

async function fetchModels() {
  const index = await getJSON('https://api.polyhaven.com/assets?t=models');
  const metaPath = path.join(SRC, 'models.json');
  const metas = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
  for (const [slot, id, res] of NEW_MODELS) {
    const out = path.join(SRC, 'models_src', slot);
    const files = await getJSON('https://api.polyhaven.com/files/' + id);
    const info = index[id] || {};
    const g = files.gltf[res].gltf;
    await download(g.url, path.join(out, slot + '.gltf'));
    let bytes = 0;
    for (const [rel, node] of Object.entries(g.include || {})) bytes += await download(node.url, path.join(out, rel));
    const entry = {
      slot, polyhaven_id: id, name: info.name || id, texture_res: res, license: 'CC0-1.0',
      source: 'https://polyhaven.com/a/' + id, authors: Object.keys(info.authors || {}),
      source_polycount: info.polycount || null, dimensions_mm: info.dimensions || null,
      gltf: slot + '.gltf', downloaded_bytes: bytes,
    };
    fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(entry, null, 2));
    metas[slot] = entry;
    console.log('model', slot, 'bytes', (bytes / 1048576).toFixed(1) + 'MB');
  }
  fs.writeFileSync(metaPath, JSON.stringify(metas, null, 2));
}

async function optimize() {
  await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptEncoder,
    'draco3d.decoder': await draco3d.createDecoderModule({}), 'draco3d.encoder': await draco3d.createEncoderModule({}),
  });
  const countTris = (doc) => { let t = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const idx = p.getIndices(), pos = p.getAttribute('POSITION'); t += Math.floor((idx ? idx.getCount() : (pos ? pos.getCount() : 0)) / 3); } return t; };
  const bounds = (doc) => { const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const pos = p.getAttribute('POSITION'); if (!pos) continue; const a = pos.getMin([]), b = pos.getMax([]); for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], a[i]); max[i] = Math.max(max[i], b[i]); } } return { min, max }; };
  const metas = JSON.parse(fs.readFileSync(path.join(SRC, 'models.json'), 'utf8'));
  const manifestPath = path.join(OUT_MODELS, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const entries = new Map(manifest.models.map((e) => [e.slot, e]));
  for (const [slot, , , lods, tex] of NEW_MODELS) {
    const srcPath = path.join(SRC, 'models_src', slot, slot + '.gltf');
    const outDir = path.join(OUT_MODELS, slot); fs.mkdirSync(outDir, { recursive: true });
    const lodsOut = []; let srcTris = 0, srcBounds = null;
    for (let i = 0; i < lods.length; i++) {
      const L = lods[i]; const doc = await io.read(srcPath);
      if (i === 0) { srcTris = countTris(doc); srcBounds = bounds(doc); }
      await doc.transform(weld(), prune());
      if (L.t > 0) { const cur = countTris(doc); const ratio = Math.min(1, L.t / cur); if (ratio < 0.995) { try { await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: L.e })); } catch (e) { console.warn('simplify failed', slot, e.message); } } }
      await doc.transform(prune(), dedup());
      if (tex) await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 80, resize: [tex, tex] }));
      await doc.transform(quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
      const file = slot + '_lod' + i + '.glb'; const dst = path.join(outDir, file);
      await io.write(dst, doc);
      const tris = countTris(doc);
      lodsOut.push({ file, triangles: tris, bytes: fs.statSync(dst).size, ratio: +(tris / Math.max(1, srcTris)).toFixed(4) });
    }
    const metaSrc = metas[slot] || {};
    const entry = { slot, name: metaSrc.name || slot, license: metaSrc.license || 'CC0-1.0', source: metaSrc.source || null, authors: metaSrc.authors || [], attribution: metaSrc.attribution || null, source_polycount: metaSrc.source_polycount || srcTris, source_triangles: srcTris, bounds: srcBounds, lods: lodsOut, envIntensity: 0.45 };
    fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify({ ...metaSrc, ...entry }, null, 2));
    entries.set(slot, entry);
    console.log(slot, 'srcTris', srcTris, '->', lodsOut.map((l) => l.triangles + ' tris/' + (l.bytes / 1048576).toFixed(2) + 'MB').join(' | '));
  }
  fs.writeFileSync(manifestPath, JSON.stringify({ generated: new Date().toISOString(), models: [...entries.values()] }, null, 2));
  console.log('models in manifest:', entries.size);
}

if (only === 'all' || only === 'textures') { await fetchTextures(); }
if (only === 'all' || only === 'models') { await fetchModels(); }
if (only === 'all' || only === 'optimize') { await optimize(); }
console.log('DONE');
