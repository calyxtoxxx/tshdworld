// Records an uninterrupted walkthrough of Scene 01 (title -> walk -> examine bicycle -> memory -> return).
// Output: docs/walkthrough.webm (video only; audio is live in the browser).
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const bikeX = roadX(13.6) - 2.36, bikeZ = 13.6;
const outFile = path.resolve('docs/walkthrough.webm');
fs.mkdirSync(path.dirname(outFile), { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tshd-video-'));

const server = await preview({ root: process.cwd(), preview: { port: 4178, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, recordVideo: { dir: tmp, size: { width: 1280, height: 720 } } });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const wait = (ms) => page.waitForTimeout(ms);
const look = (x, y, z) => page.evaluate(([x, y, z]) => window.__TSHD__.lookAt(x, y, z), [x, y, z]);
const hold = async (key, ms) => { await page.keyboard.down(key); await wait(ms); await page.keyboard.up(key); };

try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 180000 });
  await wait(3500);                          // title screen + attract drift
  await page.click('#btn-start');
  await wait(4200);                          // fade out of black, place label
  console.log('state', await page.evaluate(() => window.__TSHD__.state), 'locked', await page.evaluate(() => !!document.pointerLockElement));

  // walk down the road from the entrance
  await hold('w', 3800);
  await look(roadX(-10), 1.5, -10);
  await wait(300);
  await hold('w', 2200);
  // glance right at the vending machine & shop
  await look(roadX(10.4) + 3.62, 1.15, 10.4); await wait(1500);
  await look(roadX(-2.2) + 6.0, 1.7, -2.2); await wait(1600);
  // continue to the bicycle
  await look(roadX(0), 1.4, 0); await wait(200);
  await hold('w', 3300);
  // step toward the wall to look at the bicycle
  await hold('a', 800);
  await look(bikeX + 0.2, 0.7, bikeZ); await wait(1700);
  let promptOn = await page.evaluate(() => !document.getElementById('prompt').classList.contains('hidden'));
  if (!promptOn) { await hold('w', 420); await look(bikeX + 0.2, 0.7, bikeZ); await wait(900); promptOn = await page.evaluate(() => !document.getElementById('prompt').classList.contains('hidden')); }
  console.log('prompt:', promptOn);
  await wait(900);
  await page.keyboard.press('e');
  await page.waitForFunction(() => window.__TSHD__.state === 'pausedReturn', null, { timeout: 45000 });
  await wait(2600);                          // return reveal + toast
  await look(bikeX + 0.2, 0.72, bikeZ); await wait(1300);
  await page.click('#resume-hint');
  await wait(900);
  await look(roadX(-20), 1.5, -20); await wait(400);
  await hold('w', 1400);
  await wait(1200);
  console.log('final state', await page.evaluate(() => window.__TSHD__.state));
} finally {
  const video = page.video();
  await context.close();
  try {
    const src = await video.path();
    fs.copyFileSync(src, outFile);
    console.log('saved', outFile, fs.statSync(outFile).size, 'bytes');
  } catch (e) { console.log('video save failed', e.message); }
  await browser.close();
  await server.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}
