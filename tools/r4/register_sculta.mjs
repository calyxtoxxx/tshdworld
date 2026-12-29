import fs from 'node:fs';
import path from 'node:path';
const SRC = 'tools/r4/sculta/stone_lantern.glb';
const dir = 'public/assets/models/stone_lantern'; fs.mkdirSync(dir, { recursive: true });
const dst = path.join(dir, 'stone_lantern_lod0.glb'); fs.copyFileSync(SRC, dst);
const b = fs.readFileSync(dst); const len = b.readUInt32LE(12); const j = JSON.parse(b.toString('utf8', 20, 20 + len));
let tris = 0; const min = [1e9,1e9,1e9], max = [-1e9,-1e9,-1e9];
for (const m of j.meshes) for (const p of m.primitives) { const pos = j.accessors[p.attributes.POSITION]; const idx = j.accessors[p.indices]; tris += Math.floor((idx ? idx.count : pos.count)/3); for (let i=0;i<3;i++){min[i]=Math.min(min[i],pos.min[i]);max[i]=Math.max(max[i],pos.max[i]);} }
const manifestPath = 'public/assets/models/manifest.json';
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const entry = {
  slot: 'stone_lantern', name: 'Japanese stone lantern (toro) — Sculta-built R4', license: 'CC0-1.0',
  source: 'project-generated: tools/r4/sculta/stone_lantern.sc (Sculta 0.6.0 Sculta-Pipe CSG)',
  authors: ['TSHDWORLD R4 (Sculta-Pipe hard-surface build)'], attribution: 'Generated for this project; geometry built with Sculta-Pipe.',
  source_polycount: tris, source_triangles: tris, bounds: { min, max },
  lods: [{ file: 'stone_lantern_lod0.glb', triangles: tris, bytes: fs.statSync(dst).size, ratio: 1 }], envIntensity: 0.45,
};
const models = manifest.models.filter(e => e.slot !== 'stone_lantern'); models.push(entry);
fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, models }, null, 2));
fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(entry, null, 2));
console.log('registered stone_lantern', tris, JSON.stringify({min,max}), 'models', models.length);
