// R4 lighting A/B/C comparison capture. Usage: node tools/r4/lighting_compare.mjs [--out docs/r4/lighting]
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outDir = path.resolve(outIdx >= 0 ? args[outIdx + 1] : 'docs/r4/lighting');
fs.mkdirSync(outDir, { recursive: true });
const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const PRESETS = ['present', 'r4_soft_morning', 'r4_clouded', 'r4_haze'];
const SHOTS = [
  ['entrance', [roadX(33) + 0.6, 1.62, 33, roadX(8), 1.4, 8]],
  ['roadcenter', [roadX(24) + 0.1, 1.55, 24, roadX(-30), 1.5, -30]],
  ['yardC', [roadX(-31.5) - 2.6, 2.3, -31.0, roadX(-38) - 12.0, 1.1, -38.0]],
  ['fp_houseC', [roadX(-34) + 0.8, 1.62, -32.0, roadX(-38) - 8.2, 2.0, -38]],
  ['canopy', [roadX(9.0) + 0.5, 1.62, 11.2, roadX(8.6) - 4.2, 5.4, 8.6]],
];
const server = await preview({ root: process.cwd(), preview: { port: 4190, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const issues = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push('[' + m.type() + '] ' + m.text().slice(0, 400)); });
page.on('pageerror', (e) => issues.push('[pageerror] ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);
try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 240000 });
  await page.evaluate(() => { window.__TSHD__.enter(); window.__TSHD__.hideUI(); window.__TSHD__.setFade(0, '#000'); });
  await wait(1200);
  for (const preset of PRESETS) {
    const ok = await page.evaluate((p) => window.__TSHD__.setPresentPreset(p), preset);
    if (!ok) { console.log('preset missing', preset); continue; }
    await wait(700);
    for (const [name, cam] of SHOTS) {
      await page.evaluate((c) => window.__TSHD__.freeCam(...c), cam);
      await wait(450);
      await page.screenshot({ path: path.join(outDir, preset + '_' + name + '.png') });
      console.log('shot', preset, name);
    }
  }
  console.log('info', JSON.stringify(await page.evaluate(() => window.__TSHD__.info())));
  console.log('ISSUES', issues.length); for (const l of [...new Set(issues)].slice(0, 20)) console.log('  ', l);
} catch (e) {
  console.error('FAILED', e.message); for (const l of [...new Set(issues)].slice(0, 20)) console.log('  ', l); process.exitCode = 1;
} finally { await browser.close(); if (server) await server.close(); }
