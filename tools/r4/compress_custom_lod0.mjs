// Compress R4 Blender-built tree LOD0 GLBs (quantize + Meshopt) so every published asset
// stays under the Cloudflare Workers 25 MiB per-file static-asset limit.
// Usage: node tools/r4/compress_custom_lod0.mjs [slot ...]   (default: tree_keyaki)
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, prune, dedup, quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptEncoder });

const OUT = path.join(process.cwd(), 'public', 'assets', 'models');
const slots = process.argv.slice(2).length ? process.argv.slice(2) : ['tree_keyaki'];
const manifestPath = path.join(OUT, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

for (const slot of slots) {
  const file = path.join(OUT, slot, slot + '_lod0.glb');
  const metaPath = path.join(OUT, slot, 'meta.json');
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  const before = fs.statSync(file).size;
  const doc = await io.read(file);
  await doc.transform(weld(), prune());
  await doc.transform(prune(), dedup());
  await doc.transform(quantize());
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const tmp = path.join(OUT, slot, slot + '_lod0.tmp.glb');
  await io.write(tmp, doc);
  fs.renameSync(tmp, file);
  const after = fs.statSync(file).size;
  const lod0 = meta.lods.find(l => l.file === slot + '_lod0.glb');
  if (lod0) lod0.bytes = after;
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  const me = manifest.models.find(e => e.slot === slot);
  const mlod0 = me && me.lods.find(l => l.file === slot + '_lod0.glb');
  if (mlod0) mlod0.bytes = after;
  console.log(slot, 'lod0', (before / 1048576).toFixed(2), '->', (after / 1048576).toFixed(2), 'MB', (after / 1048576 <= 25 ? '(under 25 MiB limit)' : '(STILL OVER LIMIT!)'));
  if (after / 1048576 > 25) process.exitCode = 1;
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
