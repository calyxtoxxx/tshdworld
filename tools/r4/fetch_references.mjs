import fs from 'node:fs';
import path from 'node:path';
const out = 'docs/r4/references';
fs.mkdirSync(out, { recursive: true });
const queries = [
  ['keyaki', 'Zelkova serrata tree summer'],
  ['keyaki_leaves', 'Zelkova serrata leaves'],
  ['sugi', 'Cryptomeria japonica forest tree'],
  ['akamatsu', 'Pinus densiflora japanese red pine tree'],
  ['village_road', 'japanese rural village road rice fields summer'],
  ['kawara_roof', 'japanese house roof tiles kawara'],
  ['stepping_stones', 'japanese garden stepping stones moss path'],
  ['gutter', 'japan roadside concrete gutter drain'],
  ['satoyama', 'satoyama japan village summer countryside'],
  ['soft_light', 'japanese village summer cloudy light'],
];
const log = [];
const UA = { 'User-Agent': 'tshdworld-r4/1.0 (reference research)' };
for (const [slug, q] of queries) {
  const api = new URL('https://api.openverse.org/v1/images/');
  api.searchParams.set('q', q); api.searchParams.set('license', 'cc0,by,by-sa,pdm');
  api.searchParams.set('page_size', '12');
  try {
    const r = await fetch(api, { headers: UA });
    if (!r.ok) { console.log(slug, 'HTTP', r.status); continue; }
    const j = await r.json();
    const cands = (j.results || []).filter(x => x.url && /jpe?g|png/i.test(x.url));
    if (!cands.length) { console.log(slug, 'none'); continue; }
    // prefer landscape-ish jpeg from flickr or wikimedia
    const c = cands[0];
    const file = path.join(out, slug + '.jpg');
    const img = await fetch(c.url, { headers: UA });
    if (img.ok) {
      fs.writeFileSync(file, Buffer.from(await img.arrayBuffer()));
      log.push({ slug, q, title: c.title, creator: c.creator, license: c.license, licenseUrl: c.license_url, page: c.foreign_landing_url, file: c.url });
      console.log(slug, '|', c.license, '|', c.creator, '|', c.title);
    } else { console.log(slug, 'download', img.status, c.url); }
  } catch (e) { console.log(slug, 'ERR', e.message); }
}
fs.writeFileSync(path.join(out, 'sources.json'), JSON.stringify(log, null, 2));
