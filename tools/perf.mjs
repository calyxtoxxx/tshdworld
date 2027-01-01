// Measured performance harness for Scene 01: vsync FPS + GPU frame time (EXT_disjoint_timer_query_webgl2)
// + renderer memory stats. Writes docs/performance.json.
// Usage: node tools/perf.mjs [--out docs/performance.json]
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outFile = path.resolve(outIdx >= 0 ? args[outIdx + 1] : 'docs/performance.json');
const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const bikeX = roadX(13.6) - 2.36, bikeZ = 13.6;

const server = await preview({ root: process.cwd(), preview: { port: 4185, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});

const CONFIGS = [
  { name: '1600x900 @1.0', w: 1600, h: 900, dpr: 1 },
  { name: '1920x1080 @1.0', w: 1920, h: 1080, dpr: 1 },
  { name: '1600x900 @1.5 (2400x1350)', w: 1600, h: 900, dpr: 1.5 },
];
const results = { generated: new Date().toISOString(), browser: 'Chromium 1260 headless, ANGLE D3D11', gpu: 'NVIDIA GeForce RTX 5060 Ti 16 GB', configs: [] };

const fpsOf = (page, ms) => page.evaluate((ms) => new Promise((res) => {
  let n = 0; const t0 = performance.now();
  function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(+(n / ((performance.now() - t0) / 1000)).toFixed(2)); }
  requestAnimationFrame(f);
}), ms);

for (const cfg of CONFIGS) {
  const ctx = await browser.newContext({ viewport: { width: cfg.w, height: cfg.h }, deviceScaleFactor: cfg.dpr });
  const page = await ctx.newPage();
  const issues = [];
  page.on('console', (m) => { if (m.type() === 'error') issues.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => issues.push('PAGEERR ' + e.message));
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 240000 });
  await page.evaluate(() => { const g = window.__TSHD__; g.enter(); g.hideTransient(); g.setFade(0, '#000'); });
  await page.waitForTimeout(1800);

  const rec = { name: cfg.name, viewport: [cfg.w, cfg.h], dpr: cfg.dpr, views: {} };

  // --- wide view (present afternoon), post ON
  await page.evaluate(() => { window.__TSHD__.teleport(31, 0.55, 0, -0.03); window.__TSHD__.gpuProfile(true); });
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__TSHD__.gpuProfile(true));
  const fpsWide = await fpsOf(page, 5000);
  const gpuWide = await page.evaluate(() => window.__TSHD__.gpuStats());
  const infoWide = await page.evaluate(() => window.__TSHD__.info());
  rec.views.wide = { fps: fpsWide, gpu: gpuWide, calls: infoWide.calls, tris: infoWide.tris, textures: infoWide.textures, geometries: infoWide.geometries, programs: infoWide.programs, library: infoWide.library };

  // --- wide view, post OFF (raw renderer)
  await page.evaluate(() => window.__TSHD__.setPost(false));
  await page.waitForTimeout(1600); // let the raw-render shader variants compile first
  await page.evaluate(() => window.__TSHD__.gpuProfile(true));
  await page.waitForTimeout(4000);
  const gpuRaw = await page.evaluate(() => window.__TSHD__.gpuStats());
  const infoRaw = await page.evaluate(() => window.__TSHD__.info());
  rec.views.wideRaw = { gpu: gpuRaw, calls: infoRaw.calls, tris: infoRaw.tris };
  await page.evaluate(() => window.__TSHD__.setPost(true));

  // --- close view (bicycle), post ON (R12: use the live bicycle position; R9 moved it to z 12.3)
  await page.evaluate(() => { const g = window.__TSHD__; const b = g.modules.bike.group.position; g.teleport(b.z + 2.0, -1.05, 0, 0); g.lookAt(b.x + 0.18, 0.78, b.z + 0.1); g.gpuProfile(true); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.__TSHD__.gpuProfile(true));
  const fpsClose = await fpsOf(page, 4000);
  const gpuClose = await page.evaluate(() => window.__TSHD__.gpuStats());
  const infoClose = await page.evaluate(() => window.__TSHD__.info());
  rec.views.bike = { fps: fpsClose, gpu: gpuClose, calls: infoClose.calls, tris: infoClose.tris };

  // --- memory
  await page.keyboard.press('e');
  await page.waitForTimeout(4500);
  await page.evaluate(() => window.__TSHD__.gpuProfile(true));
  const fpsMem = await fpsOf(page, 4000);
  const gpuMem = await page.evaluate(() => window.__TSHD__.gpuStats());
  const infoMem = await page.evaluate(() => window.__TSHD__.info());
  rec.views.memory = { fps: fpsMem, gpu: gpuMem, calls: infoMem.calls, tris: infoMem.tris, state: infoMem.state };
  await page.evaluate(() => window.__TSHD__.skipMemory());
  await page.waitForFunction(() => window.__TSHD__.state === 'pausedReturn', null, { timeout: 20000 });
  rec.issues = issues.length;
  results.configs.push(rec);
  await ctx.close();
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
for (const c of results.configs) {
  const v = c.views;
  console.log(c.name, '| wide', v.wide.fps + 'fps', JSON.stringify(v.wide.gpu), '| raw', JSON.stringify(v.wideRaw.gpu), '| bike', v.bike.fps + 'fps', JSON.stringify(v.bike.gpu), '| memory', v.memory.fps + 'fps', JSON.stringify(v.memory.gpu), '| issues', c.issues);
}
await browser.close();
await server.close();