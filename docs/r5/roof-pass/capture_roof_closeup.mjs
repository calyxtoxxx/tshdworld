// Local roof-pass close-up capture (temporary; does not alter shared tools).
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
const outDir = path.resolve('docs/r5/roof-pass');
fs.mkdirSync(outDir, { recursive: true });
const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const hx = roadX(-38) - 12, hz = -38;
const SHOTS = {
  roofC_closeup_eave: [hx + 6.4, 4.35, hz + 5.2, hx + 0.6, 3.3, hz + 2.2],
  roofC_closeup_slope: [hx + 4.7, 5.55, hz + 5.9, hx - 0.8, 4.35, hz - 0.2],
  roofC_closeup_back: [hx - 4.9, 5.3, hz - 5.5, hx - 0.9, 4.2, hz - 0.5],
};
const server = await preview({ root: process.cwd(), preview: { port: 4192, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const issues = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push('[' + m.type() + '] ' + m.text().slice(0, 500)); });
page.on('pageerror', (e) => issues.push('[pageerror] ' + e.message));
try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 240000 });
  await page.evaluate(() => { window.__TSHD__.enter(); window.__TSHD__.hideUI(); window.__TSHD__.setFade(0, '#000'); });
  await page.evaluate(() => window.__TSHD__.setPresentPreset('present'));
  await page.waitForTimeout(1000);
  for (const [name, cam] of Object.entries(SHOTS)) {
    await page.evaluate((c) => window.__TSHD__.freeCam(...c), cam);
    await page.waitForTimeout(520);
    await page.screenshot({ path: path.join(outDir, name + '.png') });
    console.log('shot', name);
  }
  const info = await page.evaluate(() => window.__TSHD__.info());
  console.log('info', JSON.stringify(info));
  console.log('ISSUES', issues.length); for (const l of [...new Set(issues)].slice(0, 20)) console.log('  ', l);
} catch (e) { console.error('FAILED', e.message); for (const l of [...new Set(issues)].slice(0, 20)) console.log('  ', l); process.exitCode = 1; }
finally { await browser.close(); if (server) await server.close(); }
