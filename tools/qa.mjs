// Focused QA checks: audio context state, pointer-lock mouse look, WASD movement, memory skip.
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const bikeX = roadX(13.6) - 2.36, bikeZ = 13.6;
const server = await preview({ root: process.cwd(), preview: { port: 4180, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const issues = [];
page.on('console', (m) => { if (m.type() === 'error') issues.push(m.text()); });
page.on('pageerror', (e) => issues.push(e.message));
const wait = (ms) => page.waitForTimeout(ms);
const results = {};
try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 120000 });
  const t0 = Date.now();
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__TSHD__.state === 'playing', null, { timeout: 15000 });
  results.startMs = Date.now() - t0;
  await wait(2500);
  results.state = await page.evaluate(() => window.__TSHD__.state);
  results.locked = await page.evaluate(() => document.pointerLockElement === document.getElementById('scene'));
  results.audio = await page.evaluate(() => { const a = window.__TSHD__.modules.audio; const c = a && a.ctx; return a ? { running: a.isRunning, state: c ? c.state : null, sampleRate: c ? c.sampleRate : null, muted: !!a.muted } : null; });

  // W A S D movement test
  const p0 = await page.evaluate(() => window.__TSHD__.info().pose);
  await page.keyboard.down('w'); await wait(1600); await page.keyboard.up('w'); await wait(250);
  const p1 = await page.evaluate(() => window.__TSHD__.info().pose);
  results.walkMeters = +Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2);
  await page.keyboard.down('a'); await wait(700); await page.keyboard.up('a'); await wait(250);
  const p2 = await page.evaluate(() => window.__TSHD__.info().pose);
  results.strafeMeters = +Math.hypot(p2.x - p1.x, p2.z - p1.z).toFixed(2);

  // mouse look via synthetic movement under pointer lock (real mouse movement)
  const yaw0 = (await page.evaluate(() => window.__TSHD__.info().pose)).yaw;
  for (let i = 0; i < 12; i++) { await page.mouse.move(800 + i * 12, 450); await wait(16); }
  const yaw1 = (await page.evaluate(() => window.__TSHD__.info().pose)).yaw;
  results.mouseLookYawDelta = +(yaw1 - yaw0).toFixed(3);

  // teleport to bike, press E, then Space to skip memory early
  // R10: use the live bicycle position (R9 moved it to z 12.3); stand on the road just in front of it.
  await page.evaluate(() => { const g = window.__TSHD__; const b = g.modules.bike.group.position; g.teleport(b.z + 2.0, -1.05, 0, 0); g.lookAt(b.x + 0.18, 0.78, b.z + 0.1); });
  await wait(600);
  results.promptVisible = await page.evaluate(() => !document.getElementById('prompt').classList.contains('hidden'));
  await page.keyboard.press('e');
  await wait(3200);
  results.afterE = await page.evaluate(() => window.__TSHD__.state);
  await wait(1500);
  await page.keyboard.press(' ');
  const tSkip = Date.now();
  await page.waitForFunction(() => window.__TSHD__.state === 'pausedReturn', null, { timeout: 12000 });
  results.skipReturnMs = Date.now() - tSkip;
  results.poseAfterSkip = await page.evaluate(() => window.__TSHD__.info().pose);
  results.bikeVisible = await page.evaluate(() => window.__TSHD__.modules.bike.group.visible);
  results.blend = await page.evaluate(() => window.__TSHD__.info().memoryBlend);
  results.issues = issues;
  console.log(JSON.stringify(results, null, 2));
} catch (e) {
  console.error('QA FAILED', e.message, JSON.stringify(results), issues);
  process.exitCode = 1;
} finally {
  await browser.close(); await server.close();
}
