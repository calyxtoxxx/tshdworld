// Builds side-by-side before/after comparison sheets from docs/refinement/before + after.
// Usage: node tools/compare_refinement.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('docs/refinement');
const before = path.join(root, 'before'), after = path.join(root, 'after');
const CORE = ['01_entrance_start', '02_road_center', '03_three_quarter_road', '04_mountains_paddy', '04b_looking_south', '30_canopy_leaves', '55_fp_canopy', '56_fp_houseC', '58_fp_garden', '59_fp_houseA', '51_fp_bicycle', '52_fp_block_wall', '53_fp_shop', '54_fp_vending', '57_fp_gutter', '12_houseA_facade', '14_houseA_eave_tiles', '16_houseB_facade', '17_houseB_veranda', '18_houseC_facade'];
const LAND = ['60_yardC_wide', '61_yardC_ground', '62_yardC_garden', '63_yardB_wide', '64_yardA_wide', '65_ground_transition', '66_distant_treeline', '67_vista_lod', '68_yardC_from_wall', '69_road_edge'];
function esc(s) { return s; }
function sheetHtml(pairs, title) {
  return `<html><body style="margin:0;background:#0d0d0d;color:#f0eadf;font:14px 'Segoe UI',sans-serif"><div style="padding:10px 14px;font-size:18px;letter-spacing:.06em">${title} — <span style="color:#f3c98b">BEFORE (abd489b)</span> &nbsp;vs&nbsp; <span style="color:#9fe0a0">AFTER (rev3)</span></div>` +
    pairs.map((p) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px 6px 8px"><div style="position:relative"><img src="file:///${before.replace(/\\/g, '/')}/${p}.png" style="width:100%;display:block"><span style="position:absolute;left:6px;top:6px;background:rgba(0,0,0,.7);padding:2px 7px;border-radius:3px;color:#f3c98b">BEFORE · ${p}</span></div><div style="position:relative"><img src="file:///${after.replace(/\\/g, '/')}/${p}.png" style="width:100%;display:block"><span style="position:absolute;left:6px;top:6px;background:rgba(0,0,0,.7);padding:2px 7px;border-radius:3px;color:#9fe0a0">AFTER · ${p}</span></div></div>`).join('') + '</body></html>';
}
const browser = await chromium.launch({ executablePath: 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
async function shoot(pairs, name, title) {
  const html = sheetHtml(pairs, title);
  const tmp = `C:/Users/ADMIN/AppData/Local/Temp/opencode/_cmp_${name}.html`;
  fs.writeFileSync(tmp, html);
  await page.goto('file:///' + tmp);
  await page.waitForTimeout(900);
  const out = path.join(root, `compare_${name}.png`);
  await page.screenshot({ path: out, fullPage: true });
  console.log('saved', out);
}
const chunks = (arr, n) => { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; };
let i = 1;
for (const c of chunks(CORE, 3)) await shoot(c, `core_${i++}`, 'Scene 01 visual refinement · core viewpoints');
i = 1;
for (const c of chunks(LAND, 3)) await shoot(c, `landscape_${i++}`, 'Scene 01 visual refinement · yards, ground & distant landscape');
await browser.close();