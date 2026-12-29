// Registers R4 Blender-built Japanese tree GLBs into public/assets/models and appends them to the model manifest.
import fs from 'node:fs';
import path from 'node:path';
const ROOT = process.cwd();
const SRC = path.join(ROOT, 'tools', 'r4', 'assets', 'models');
const OUT = path.join(ROOT, 'public', 'assets', 'models');
const SPECIES = [
  ['tree_keyaki', 'keyaki', 'Japanese Zelkova (Keyaki) — Blender-built R4', 'japanese_zelkova_bark'],
  ['tree_sakura', 'sakura', 'Sakura (Somei Yoshino) — Blender-built R4', 'sakura_bark'],
  ['tree_sugi', 'sugi', 'Japanese Cedar (Sugi) — Blender-built R4', 'japanese_cedar_bark'],
  ['tree_akamatsu', 'akamatsu', 'Japanese Red Pine (Akamatsu) — Blender-built R4', 'pine_bark'],
];
function readGlb(p) {
  const b = fs.readFileSync(p);
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.toString('utf8', 20, 20 + jsonLen));
  return { json, bytes: b.length };
}
function stats(json) {
  let tris = 0; const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const m of json.meshes || []) for (const pr of m.primitives || []) {
    const pos = json.accessors[pr.attributes.POSITION];
    const idx = pr.indices != null ? json.accessors[pr.indices] : null;
    tris += Math.floor((idx ? idx.count : pos.count) / 3);
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], pos.min[i]); max[i] = Math.max(max[i], pos.max[i]); }
  }
  return { tris, min, max };
}
const manifestPath = path.join(OUT, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const entries = new Map(manifest.models.map(e => [e.slot, e]));
for (const [slot, sp, name, bark] of SPECIES) {
  const dir = path.join(OUT, slot); fs.mkdirSync(dir, { recursive: true });
  const lods = [];
  let srcTris = 0, bounds = null; const mats = new Set(); const nodes = [];
  for (let lod = 0; lod < 3; lod++) {
    const srcFile = path.join(SRC, sp + '_lod' + lod + '.glb');
    const dstFile = path.join(dir, slot + '_lod' + lod + '.glb');
    fs.copyFileSync(srcFile, dstFile);
    const { json } = readGlb(srcFile);
    const st = stats(json);
    if (lod === 0) { srcTris = st.tris; bounds = { min: st.min, max: st.max }; }
    for (const m of json.materials || []) mats.add(m.name);
    for (const n of json.nodes || []) if (n.mesh != null) nodes.push(n.name);
    lods.push({ file: slot + '_lod' + lod + '.glb', triangles: st.tris, bytes: fs.statSync(dstFile).size, ratio: +(st.tris / Math.max(1, srcTris)).toFixed(4) });
  }
  const entry = {
    slot, name, license: 'CC0-1.0',
    source: 'project-generated: tools/r4/blender/build_japanese_trees.py (Blender 5.3) + Blender Cycles studies',
    authors: ['TSHDWORLD R4 (Blender procedural/geometry build)', 'Poly Haven bark texture (' + bark + ')'],
    attribution: 'Bark: Poly Haven CC0; all tree geometry, branching, leaf/needle meshes generated in Blender for this project (no AI-generated images).',
    source_polycount: srcTris, source_triangles: srcTris, bounds, lods, envIntensity: 0.38,
    materials: [...mats], nodes,
  };
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(entry, null, 2));
  entries.set(slot, entry);
  console.log(slot, 'tris', lods.map(l => l.triangles).join('/'), 'bounds', JSON.stringify(bounds), 'mats', [...mats].join(','), 'nodes', nodes.join(','));
}
fs.writeFileSync(manifestPath, JSON.stringify({ generated: new Date().toISOString(), models: [...entries.values()] }, null, 2));
console.log('models in manifest:', entries.size);
