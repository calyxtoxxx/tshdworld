// Side-by-side R3-before / R4-after comparison sheets for identical close-up viewpoints.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
const pairs = [
  ['01_entrance_start', 'village entrance'],
  ['02_road_center', 'main road'],
  ['05_asphalt_down', 'asphalt / gutter'],
  ['12_houseA_facade', 'House A facade'],
  ['14_houseA_eave_tiles', 'House A eave & roof tiles'],
  ['16_houseB_facade', 'House B facade'],
  ['17_houseB_veranda', 'House B veranda'],
  ['18_houseC_facade', 'House C facade'],
  ['30_canopy_leaves', 'canopy leaves'],
  ['51_fp_bicycle', 'first-person bicycle (preserved)'],
  ['55_fp_canopy', 'canopy from underneath'],
  ['56_fp_houseC', 'House C from road'],
  ['58_fp_garden', 'garden / understory'],
  ['60_yardC_wide', 'House C yard'],
  ['61_yardC_ground', 'House C ground detail'],
  ['62_yardC_garden', 'House C kitchen garden'],
  ['65_ground_transition', 'ground transition close-up'],
  ['66_distant_treeline', 'distant tree line'],
  ['67_vista_lod', 'landscape vista'],
  ['69_road_edge', 'road edge / verge'],
];
const out = 'docs/r4/compare'; fs.mkdirSync(out, { recursive: true });
const W = 800, H = 450, BAR = 34;
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const labelSvg = (left, right) => Buffer.from(`<svg width="${W*2}" height="${BAR}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#111"/><text x="14" y="23" fill="#ff9b6a" font-family="Segoe UI, Arial" font-size="17" font-weight="700">R3 BEFORE — ${xml(left)}</text><text x="${W+14}" y="23" fill="#8fe3a4" font-family="Segoe UI, Arial" font-size="17" font-weight="700">R4 AFTER — ${xml(right)}</text></svg>`);
let n = 0;
for (let i = 0; i < pairs.length; i++) {
  const [name, desc] = pairs[i];
  const a = path.join('docs/r4/before', name + '.png'), b = path.join('docs/r4/after', name + '.png');
  if (!fs.existsSync(a) || !fs.existsSync(b)) { console.log('skip', name); continue; }
  const la = await sharp(a).resize(W, H, { fit: 'cover' }).toBuffer();
  const lb = await sharp(b).resize(W, H, { fit: 'cover' }).toBuffer();
  const label = await sharp(labelSvg(desc, desc)).resize(W * 2, BAR).png().toBuffer();
  const file = path.join(out, String(i + 1).padStart(2, '0') + '_' + name + '.png');
  await sharp({ create: { width: W * 2, height: H + BAR, channels: 3, background: '#111' } })
    .composite([{ input: label, left: 0, top: 0 }, { input: la, left: 0, top: BAR }, { input: lb, left: W, top: BAR }])
    .png({ compressionLevel: 8 }).toFile(file);
  n++; console.log('wrote', file);
}
console.log('sheets', n);
