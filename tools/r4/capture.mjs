// R4 capture helper: node tools/r4/capture.mjs --out DIR [--preset NAME] [--shots a,b,c|all] [--raw]
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const opt = (k, d = null) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes(k);
const outDir = path.resolve(opt('--out', 'docs/r4/captures'));
const preset = opt('--preset', 'present');
const raw = flag('--raw');
fs.mkdirSync(outDir, { recursive: true });
const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const bikeX = roadX(13.6) - 2.36, bikeZ = 13.6;
export const SHOTS = {
  entrance: [roadX(33) + 0.6, 1.62, 33, roadX(8), 1.4, 8],
  road_start: [roadX(30) + 0.35, 1.58, 30, roadX(-30), 1.5, -30],
  road_center: [roadX(24) + 0.1, 1.55, 24, roadX(-30), 1.5, -30],
  road_north: [roadX(-4) + 0.3, 1.6, -4, roadX(-50), 1.7, -50],
  road_south: [roadX(5) + 0.4, 1.6, 5, roadX(38), 1.6, 38],
  houseA: [roadX(19.5) + 1.2, 1.6, 24.5, roadX(19.5) - 6.2, 2.4, 19.5],
  houseA_eave: [roadX(19.5) - 1.6, 4.5, 25.0, roadX(19.5) - 5.2, 3.3, 21.0],
  houseB: [roadX(-8) + 1.2, 1.6, -2.0, roadX(-10.5) - 7.0, 2.0, -10.5],
  houseB_veranda: [roadX(-7) - 1.8, 1.4, -5.5, roadX(-9) - 7.0, 1.2, -9],
  houseC_facade: [roadX(-34) + 1.0, 1.6, -31, roadX(-38) - 8.0, 2.2, -38],
  fp_houseC: [roadX(-34) + 0.8, 1.62, -32.0, roadX(-38) - 8.2, 2.0, -38],
  yardC_wide: [roadX(-31.5) - 2.6, 2.3, -31.0, roadX(-38) - 12.0, 1.1, -38.0],
  yardC_ground: [roadX(-34.5) - 7.0, 1.15, -33.0, roadX(-37.5) - 10.5, 0.15, -36.5],
  yardC_garden: [roadX(-41) - 5.2, 1.5, -41.5, roadX(-43) - 12.5, 0.6, -43.5],
  yardC_from_wall: [roadX(-41.5) - 2.8, 2.1, -41.0, roadX(-39) - 11.5, 1.0, -39.5],
  yardB_wide: [roadX(-12) - 2.4, 2.2, -12.0, roadX(-13) - 11.5, 1.0, -14.0],
  yardA_wide: [roadX(18) - 2.4, 2.3, 15.5, roadX(19.5) - 9.0, 1.2, 20.0],
  ground_transition: [roadX(-36) - 5.8, 1.05, -35.4, roadX(-37) - 8.6, 0.02, -37.4],
  road_edge: [roadX(28) + 1.1, 1.0, 28.5, roadX(26) + 2.9, 0.15, 26.2],
  gutter: [roadX(16) + 1.2, 1.62, 16.9, roadX(15) - 1.9, 0.0, 15.2],
  asphalt_macro: [roadX(9) - 0.4, 0.55, 9.6, roadX(8.4) - 0.5, 0.02, 8.5],
  canopy_leaves: [roadX(10.2) + 0.6, 1.62, 10.8, roadX(8.6) - 4.6, 5.6, 8.4],
  fp_canopy: [roadX(9.0) + 0.5, 1.62, 11.2, roadX(8.6) - 4.2, 5.4, 8.6],
  trunk_base: [roadX(28.2) - 2.1, 2.2, 28.6, roadX(30.25) - 5.5, 2.0, 30.25],
  trunk_base2: [roadX(10.5) - 2.0, 1.7, 10.8, roadX(8.6) - 5.5, 2.4, 8.6],
  garden: [roadX(-20) - 2.1, 1.62, -18.6, roadX(-22) - 14.5, 2.6, -22.5],
  roadside_grass: [roadX(26) + 1.3, 0.8, 26.5, roadX(25) + 2.85, 0.25, 25],
  rice_edge: [roadX(-20) + 1.6, 1.2, -19, roadX(-22) + 5.6, 0.3, -22],
  treeline: [roadX(-14) + 0.8, 2.6, -14, roadX(-38) - 28, 5.0, -44],
  vista: [roadX(-30) + 0.4, 2.2, -30, roadX(-72) + 0.5, 4.5, -72],
  mountains: [roadX(-26) + 1.0, 1.65, -26, roadX(-42) + 30, 3.0, -45],
  bicycle: [bikeX + 1.75, 1.62, bikeZ + 1.75, bikeX + 0.2, 0.78, bikeZ],
  shop: [roadX(-1.5) + 1.0, 1.62, 1.4, roadX(-2.2) + 6.0, 1.85, -2.2],
  vending: [roadX(10.4) + 1.35, 1.62, 10.7, roadX(10.4) + 3.62, 1.15, 10.4],
  leaf_closeup: [roadX(8.2) - 3.6, 1.5, 10.0, roadX(8.6) - 4.8, 3.4, 8.9],
  needle_closeup: [roadX(-27) - 4.5, 1.5, -28.5, roadX(-24) - 8.0, 4.2, -24.0],
};
const shotArg = opt('--shots', 'all');
const names = shotArg === 'all' ? Object.keys(SHOTS) : shotArg.split(',').map(s => s.trim()).filter(Boolean);
const server = await preview({ root: process.cwd(), preview: { port: 4191, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const issues = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push('[' + m.type() + '] ' + m.text().slice(0, 500)); });
page.on('pageerror', (e) => issues.push('[pageerror] ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);
try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 240000 });
  await page.evaluate(() => { window.__TSHD__.enter(); window.__TSHD__.hideUI(); window.__TSHD__.setFade(0, '#000'); });
  await page.evaluate((p) => window.__TSHD__.setPresentPreset(p), preset);
  await wait(1000);
  for (const name of names) {
    const cam = SHOTS[name]; if (!cam) { console.log('unknown shot', name); continue; }
    await page.evaluate((c) => window.__TSHD__.freeCam(...c), cam);
    if (raw) await page.evaluate(() => window.__TSHD__.setPost(false));
    await wait(520);
    await page.screenshot({ path: path.join(outDir, name + (raw ? '_raw' : '') + '.png') });
    console.log('shot', name);
  }
  const info = await page.evaluate(() => window.__TSHD__.info());
  console.log('info', JSON.stringify(info));
  console.log('ISSUES', issues.length); for (const l of [...new Set(issues)].slice(0, 20)) console.log('  ', l);
} catch (e) { console.error('FAILED', e.message); for (const l of [...new Set(issues)].slice(0, 20)) console.log('  ', l); process.exitCode = 1; }
finally { await browser.close(); if (server) await server.close(); }
