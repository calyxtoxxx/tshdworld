// R10 mobile UX / touch-control smoke test + screenshots.
// Usage: node tools/mobile_check.mjs [--out docs/mobile]
// Emulates a coarse-pointer phone in portrait and landscape, drives the real touch handlers
// (pointer events on the joystick / look surface / buttons / prompt / memory skip), and writes
// screenshots + a JSON report.
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outDir = path.resolve(outIdx >= 0 ? args[outIdx + 1] : 'docs/mobile');
fs.mkdirSync(outDir, { recursive: true });
const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = await preview({ root: process.cwd(), preview: { port: 4182, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0] || 'http://127.0.0.1:4182/';
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const report = { url, runs: {} };
let failed = false;

async function run(name, viewport) {
  const context = await browser.newContext({
    viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  });
  const page = await context.newPage();
  const issues = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => issues.push('requestfailed: ' + r.url()));
  const shot = async (tag) => page.screenshot({ path: path.join(outDir, name + '_' + tag + '.png') });
  const info = async () => page.evaluate(() => window.__TSHD__.info());
  const r = { viewport, steps: {}, issues };

  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 180000 });
  await sleep(1200);
  await shot('01_start');
  r.steps.start = await page.evaluate(() => {
    const q = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), display: cs.display, visible: b.width > 0 && b.height > 0 && cs.display !== 'none' }; };
    return { coarse: matchMedia('(pointer: coarse)').matches, btn: q('#btn-start'), title: q('#start-screen h1'), credit: q('.credit'), touchOnlyHint: q('#start-screen .touch-only'), desktopHint: q('#start-screen .desktop-only') };
  });

  // Start with a real tap (also unlocks audio on devices).
  await page.locator('#btn-start').tap();
  await page.waitForFunction(() => window.__TSHD__.state === 'playing', null, { timeout: 30000 });
  await sleep(1800);
  await shot('02_playing');
  r.steps.playing = await page.evaluate(() => {
    const q = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) }; };
    return {
      info: window.__TSHD__.info(), quality: window.__TSHD__.quality,
      touchUI: q('#touch-ui'), joystick: q('#touch-joystick'), look: q('#touch-look'), buttons: q('#touch-buttons'),
      btnQuality: q('#touch-quality'), btnSound: q('#touch-sound'), btnPause: q('#touch-pause'), place: q('#place-label'), prompt: q('#prompt'),
      fov: window.__TSHD__.camera.fov,
      overlap: (() => {
        const b = q('#touch-buttons'), p = q('#place-label');
        if (!b || !p) return false;
        return !(b.x >= p.x + p.w || b.right <= p.x || b.y >= p.y + p.h || b.bottom <= p.y);
      })(),
    };
  });

  // Look drag on the open right half.
  const beforeYaw = await page.evaluate(() => window.__TSHD__.modules.controller.getPose().yaw);
  await page.mouse.move(viewport.width * 0.72, viewport.height * 0.45);
  await page.mouse.down();
  await page.mouse.move(viewport.width * 0.72 - 90, viewport.height * 0.45 + 10, { steps: 8 });
  await page.mouse.up();
  await sleep(150);
  const afterYaw = await page.evaluate(() => window.__TSHD__.modules.controller.getPose().yaw);
  r.steps.look = { beforeYaw: +beforeYaw.toFixed(3), afterYaw: +afterYaw.toFixed(3), delta: +(afterYaw - beforeYaw).toFixed(3) };

  // Joystick push forward (drag knob upward).
  const joy = await page.locator('#touch-joystick').boundingBox();
  const z0 = await page.evaluate(() => window.__TSHD__.modules.controller.getPose().z);
  await page.mouse.move(joy.x + joy.width / 2, joy.y + joy.height / 2);
  await page.mouse.down();
  await page.mouse.move(joy.x + joy.width / 2, joy.y + joy.height * 0.08, { steps: 5 });
  await sleep(900);
  await shot('03_walking');
  const z1 = await page.evaluate(() => window.__TSHD__.modules.controller.getPose().z);
  await page.mouse.up();
  await sleep(120);
  const z2 = await page.evaluate(() => window.__TSHD__.modules.controller.getPose().z);
  r.steps.joystick = { z0: +z0.toFixed(2), z1: +z1.toFixed(2), z2: +z2.toFixed(2), moved: +(z0 - z1).toFixed(2) };

  // Quality button cycles and saves.
  const q0 = await page.evaluate(() => window.__TSHD__.quality.mode);
  await page.locator('#touch-quality').tap();
  await sleep(250);
  const q1 = await page.evaluate(() => ({ mode: window.__TSHD__.quality.mode, label: window.__TSHD__.quality.label, saved: localStorage.getItem('tshd-quality'), text: document.getElementById('touch-quality').textContent }));
  await shot('04_quality');
  await page.evaluate(() => window.__TSHD__.setQuality('auto'));
  r.steps.quality = { before: q0, after: q1 };

  // Sound toggle label.
  await page.locator('#touch-sound').tap();
  await sleep(200);
  const sound = await page.evaluate(() => ({ label: document.getElementById('touch-sound').textContent, pressed: document.getElementById('touch-sound').getAttribute('aria-pressed') }));
  await page.locator('#touch-sound').tap();
  r.steps.sound = sound;

  // Pause / resume via touch.
  await page.locator('#touch-pause').tap();
  await sleep(400);
  const paused = await page.evaluate(() => ({ state: window.__TSHD__.state, text: document.getElementById('pause-text').textContent, touchHidden: document.getElementById('touch-ui').classList.contains('hidden') }));
  await shot('05_paused');
  await page.locator('#pause-screen').tap({ position: { x: 20, y: 20 } });
  await sleep(400);
  const resumed = await page.evaluate(() => ({ state: window.__TSHD__.state, touchHidden: document.getElementById('touch-ui').classList.contains('hidden') }));
  r.steps.pause = { paused, resumed };

  // Bicycle prompt -> memory -> tap skip -> tap continue.
  await page.evaluate(() => {
    const g = window.__TSHD__;
    g.teleport(13.7, -1.35, 0.0, 0.0);
    g.lookAt(g.modules.bike.group.position.x, 0.8, g.modules.bike.group.position.z);
  });
  await sleep(700);
  const promptShown = await page.evaluate(() => !document.getElementById('prompt').classList.contains('hidden'));
  if (promptShown) {
    await shot('06_prompt');
    await page.locator('#prompt').tap();
    await page.waitForFunction(() => window.__TSHD__.state === 'memory', null, { timeout: 30000 });
    await sleep(2200);
    await shot('07_memory');
    r.steps.memory = await page.evaluate(() => ({ state: window.__TSHD__.state, touchHidden: document.getElementById('touch-ui').classList.contains('hidden'), skip: (() => { const b = document.getElementById('skip-hint').getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; })() }));
    await page.locator('#skip-hint').tap();
    await page.waitForFunction(() => window.__TSHD__.state === 'pausedReturn', null, { timeout: 30000 });
    await sleep(300);
    await shot('08_return');
    r.steps.return = await page.evaluate(() => ({ state: window.__TSHD__.state, hint: document.getElementById('resume-hint').textContent }));
    await page.locator('#resume-hint').tap();
    await sleep(500);
    r.steps.continued = await page.evaluate(() => ({ state: window.__TSHD__.state, touchHidden: document.getElementById('touch-ui').classList.contains('hidden') }));
  } else r.steps.memory = { skipped: 'prompt not shown' };

  r.finalInfo = await info();
  r.issues = issues;
  report.runs[name] = r;
  if (issues.length) failed = true;
  await context.close();
}

try {
  await run('portrait', { width: 390, height: 844 });
  await run('landscape', { width: 844, height: 390 });
} finally {
  fs.writeFileSync(path.join(outDir, 'mobile_check.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
console.log(JSON.stringify(report, null, 2));
if (failed) process.exitCode = 1;
