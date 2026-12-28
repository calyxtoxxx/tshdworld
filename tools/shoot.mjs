// Automated browser walkthrough + screenshot tool.
// Usage: node tools/shoot.mjs [all|quick|memory] [--url http://...] [--headed]
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const mode = args.find((a) => !a.startsWith('--')) || 'all';
const urlIdx = args.indexOf('--url');
const customUrl = urlIdx >= 0 ? args[urlIdx + 1] : null;
const headed = args.includes('--headed');

const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const outDir = path.resolve('docs/screenshots');
fs.mkdirSync(outDir, { recursive: true });

const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const bikeX = roadX(13.6) - 2.36, bikeZ = 13.6;

let server = null;
let url = customUrl;
if (!url) {
  server = await preview({ root: process.cwd(), preview: { port: 4173, host: '127.0.0.1', strictPort: false } });
  url = server.resolvedUrls.local[0] || 'http://127.0.0.1:4173/';
}
console.log('URL:', url);

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: !headed,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push('[' + m.type() + '] ' + m.text()); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message + '\n' + (e.stack || '')));

const wait = (ms) => page.waitForTimeout(ms);
async function shot(name) {
  await page.screenshot({ path: path.join(outDir, name + '.png') });
  console.log('saved', name + '.png');
}
async function tp(z, lat, tx, ty, tz) {
  await page.evaluate(([z, lat, tx, ty, tz]) => {
    const g = window.__TSHD__;
    g.teleport(z, lat, 0, 0);
    if (tx !== null) g.lookAt(tx, ty, tz);
  }, [z, lat, tx, ty, tz]);
  await wait(450);
}
async function fps(ms = 2500) {
  return await page.evaluate((ms) => new Promise((res) => {
    let n = 0; const t0 = performance.now();
    function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); }
    requestAnimationFrame(f);
  }), ms);
}

try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 180000 });
  console.log('READY', JSON.stringify(await page.evaluate(() => window.__TSHD__.info())));
  await wait(1200);

  if (mode !== 'quick' && mode !== 'memory') await shot('01-title');

  if (mode === 'click') {
    await page.click('#btn-start');
    await wait(3500);
    console.log('after click state:', await page.evaluate(() => window.__TSHD__.state), 'locked:', await page.evaluate(() => !!document.pointerLockElement));
    await shot('02-after-click');
  } else {
    await page.evaluate(() => window.__TSHD__.enter());
    await wait(1800);
  }

  if (mode === 'all' || mode === 'click') {
    await page.evaluate(() => window.__TSHD__.hideTransient());
    // 02 — start view down the road
    await tp(31, 0.55, roadX(5), 1.5, 5);
    await shot('02-road-start');
    console.log('fps(start view):', await fps());
    console.log('info:', JSON.stringify(await page.evaluate(() => window.__TSHD__.info())));

    // 03 — approaching the bicycle
    await tp(16.6, 0.75, bikeX + 0.25, 0.72, bikeZ);
    await shot('03-bicycle-approach');

    // 04 — close-up of bicycle by the wall
    await tp(14.9, -1.15, bikeX + 0.12, 0.62, bikeZ);
    await shot('04-bicycle-close');

    // 05 — vending machine
    await tp(11.5, 0.9, roadX(10.4) + 3.62, 1.2, 10.4);
    await shot('05-vending-machine');

    // 06 — shop
    await tp(1.7, 1.0, roadX(-2.2) + 6.0, 1.8, -2.2);
    await shot('06-local-shop');

    // 07 — house A from the road
    await tp(19.2, 1.4, roadX(19.5) - 6.4, 2.8, 19.5);
    await shot('07-house-a');

    // 08 — paddies toward the mountains
    await tp(-27, 1.1, roadX(-38) + 28, 0.6, -40);
    await shot('08-rice-paddies');

    // 09 — looking back toward the village entrance
    await tp(2.5, 0.4, roadX(24), 1.6, 24);
    await shot('09-looking-back');

    // 10 — further down the road, trees / vista
    await tp(-40, -0.3, roadX(-70), 2.2, -70);
    await shot('10-road-vista');
  }

  if (mode === 'all' || mode === 'memory' || mode === 'quick') {
    // interaction: stand near the bicycle, look at it, press E
    await page.evaluate(() => window.__TSHD__.hideTransient());
    await tp(15.35, -0.55, bikeX + 0.2, 0.72, bikeZ);
    await wait(400);
    const promptVisible = await page.evaluate(() => !document.getElementById('prompt').classList.contains('hidden'));
    const promptText = await page.evaluate(() => document.getElementById('prompt-text').textContent);
    console.log('prompt visible:', promptVisible, 'text:', promptText);
    await shot('11-interaction-prompt');
    if (mode !== 'quick') {
      await page.keyboard.press('e');
      await wait(3300);
      console.log('state after E:', await page.evaluate(() => window.__TSHD__.state));
      await shot('12-memory-01');
      await wait(4200); await shot('12-memory-02');
      await wait(4500); await shot('12-memory-03');
      await wait(5000); await shot('12-memory-04');
      await page.waitForFunction(() => window.__TSHD__.state === 'pausedReturn', null, { timeout: 40000 });
      await wait(900);
      await shot('13-return-empty-road');
      console.log('return info:', JSON.stringify(await page.evaluate(() => window.__TSHD__.info())));
      await page.evaluate(() => window.__TSHD__.continue());
      await wait(600);
      await shot('14-after-continue');
    }
  }

  const info = await page.evaluate(() => window.__TSHD__.info());
  console.log('FINAL INFO', JSON.stringify(info));
  console.log('CONSOLE ISSUES:', logs.length);
  for (const l of logs.slice(0, 40)) console.log('  ', l.slice(0, 500));
} catch (e) {
  console.error('SHOOT FAILED:', e);
  for (const l of logs.slice(0, 40)) console.log('  ', l.slice(0, 600));
  try { await shot('error-state'); } catch {}
  process.exitCode = 1;
} finally {
  await browser.close();
  if (server) await server.close();
}
