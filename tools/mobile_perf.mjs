// R13 mobile performance + detail profiler.
// Emulates a coarse-pointer phone (portrait 390x844 @DPR2, touch), enters the walk, then measures
// frame pacing (rAF intervals: fps, p50/p95/p99, jitter, long frames) and renderer detail stats
// (draw calls, triangles, programs, shadow map, pixel ratio, AO/motes, render scale) for every
// quality preset. Writes docs/mobile/mobile_perf.json. Usage: node tools/mobile_perf.mjs
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('docs/mobile');
fs.mkdirSync(outDir, { recursive: true });
const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const server = await preview({ root: process.cwd(), preview: { port: 4222, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
});
const page = await ctx.newPage();
const issues = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
const report = { generated: new Date().toISOString(), viewport: [390, 844], dpr: 2, presets: {}, issues };
const measure = (frames) => page.evaluate((frames) => new Promise((res) => {
  const ts = [];
  function f(now) { ts.push(now); if (ts.length < frames) requestAnimationFrame(f); else finish(); }
  function finish() {
    const iv = [];
    for (let i = 1; i < ts.length; i++) iv.push(ts[i] - ts[i - 1]);
    const s = iv.slice().sort((a, b) => a - b);
    const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    const mean = iv.reduce((a, b) => a + b, 0) / iv.length;
    let jit = 0;
    for (let i = 1; i < iv.length; i++) jit += Math.abs(iv[i] - iv[i - 1]);
    jit /= Math.max(1, iv.length - 1);
    const g = window.__TSHD__;
    const info = g.info();
    res({
      fps: +(1000 / mean).toFixed(1),
      p50Ms: +q(0.5).toFixed(2), p95Ms: +q(0.95).toFixed(2), p99Ms: +q(0.99).toFixed(2),
      jitterMs: +jit.toFixed(2),
      longFrames: iv.filter((v) => v > 33.4).length,
      frames: iv.length,
      calls: info.calls, tris: info.tris, programs: info.programs, textures: info.textures,
      shadowSize: info.shadowSize, pixelRatio: +info.pixelRatio.toFixed(2), renderScale: +g.mobilePacing.renderScale.toFixed(2),
      ao: info.ao, motes: info.motes,
    });
  }
  requestAnimationFrame(f);
}), frames);

try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 180000 });
  // title-screen cadence detection needs ~30 frames; let it settle before entering
  await page.waitForTimeout(900);
  await page.locator('#btn-start').tap();
  await page.waitForFunction(() => window.__TSHD__.state === 'playing', null, { timeout: 30000 });
  await page.evaluate(() => window.__TSHD__.teleport(29, 0.1, 0, -0.02));
  await page.waitForTimeout(1200);
  report.pacing = await page.evaluate(() => window.__TSHD__.mobilePacing);
  for (const mode of ['auto', 'high', 'medium', 'low']) {
    await page.evaluate((m) => window.__TSHD__.setQuality(m), mode);
    await page.evaluate(() => window.__TSHD__.teleport(29, 0.1, 0, -0.02));
    await page.waitForTimeout(1400);
    const r = await measure(240);
    // second sample at House C for spatial variety
    await page.evaluate(() => window.__TSHD__.teleport(-31, 0.5, 0.15, -0.02));
    await page.waitForTimeout(900);
    const r2 = await measure(180);
    report.presets[mode] = { walk: r, houseC: r2 };
  }
  report.issues = issues;
} catch (e) {
  console.error('MOBILE PERF FAILED', e.message, issues);
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(outDir, 'mobile_perf.json'), JSON.stringify(report, null, 2));
  await browser.close(); await server.close();
}
for (const [m, v] of Object.entries(report.presets)) {
  console.log(m.padEnd(6), 'walk', v.walk.fps + 'fps', 'p95', v.walk.p95Ms + 'ms', 'jitter', v.walk.jitterMs + 'ms', 'calls', v.walk.calls, 'tris', v.walk.tris, 'prog', v.walk.programs, 'shadow', v.walk.shadowSize, '| houseC', v.houseC.fps + 'fps', 'calls', v.houseC.calls, 'tris', v.houseC.tris);
}
console.log('issues:', issues.length, issues.slice(0, 4));