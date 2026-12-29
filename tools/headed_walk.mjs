// Headed (visible Chromium window) walking inspection: real Start click, keyboard movement, mouse look,
// interaction + memory, GPU timer sampling and screenshots while moving through the upgraded Scene 01.
// Usage: node tools/headed_walk.mjs   -> docs/headed_walk.json + docs/refinement/walk_*.png
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const bikeX = roadX(13.6) - 2.36, bikeZ = 13.6;
const outDir = path.resolve('docs/refinement');
fs.mkdirSync(outDir, { recursive: true });
const server = await preview({ root: process.cwd(), preview: { port: 4193, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: CHROME, headless: false, args: ['--window-size=1460,930', '--window-position=30,30'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const issues = [];
page.on('console', (m) => { if (m.type() === 'error') issues.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => issues.push('PAGEERR ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);
const hold = async (key, ms) => { await page.keyboard.down(key); await wait(ms); await page.keyboard.up(key); };
const look = (x, y, z) => page.evaluate(([x, y, z]) => window.__TSHD__.lookAt(x, y, z), [x, y, z]);
const shot = async (name) => { await page.screenshot({ path: path.join(outDir, name + '.png') }); console.log('shot', name); };
const report = { generated: new Date().toISOString(), mode: 'headed Chromium window, real pointer lock + keyboard walking', steps: {}, issues: [] };
const gpuStats = () => page.evaluate(() => window.__TSHD__.gpuStats());
const gpuReset = () => page.evaluate(() => window.__TSHD__.gpuProfile(true));

try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 240000 });
  await wait(900);
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__TSHD__.state === 'playing', null, { timeout: 15000 });
  await wait(3200);
  report.steps.start = await page.evaluate(() => ({ state: window.__TSHD__.state, locked: !!document.pointerLockElement, audio: window.__TSHD__.modules.audio.isRunning, info: window.__TSHD__.info() }));

  // 1) walking down the road from the entrance, slight mouse look
  await gpuReset(); await wait(500);
  await page.keyboard.down('w'); await wait(1800);
  // gentle real mouse look to the right, then back
  for (let i = 0; i < 16; i++) { await page.mouse.move(720 + i * 8, 430); await wait(25); }
  await wait(1600); await page.keyboard.up('w'); await wait(350);
  report.steps.walkFromEntrance = { pose: (await page.evaluate(() => window.__TSHD__.info().pose)), gpu: await gpuStats() };
  await shot('walk_01_road_walk');

  // 2) continue past the vending machine & shop area, look around
  await look(roadX(-4), 1.55, -4); await wait(250);
  await hold('w', 2600);
  await look(roadX(-2.2) + 6.0, 1.7, -2.2); await wait(900); await shot('walk_02_shop_approach');
  await look(roadX(-14), 1.5, -14); await wait(200);

  // 3) approach the bicycle from the road with keyboard strafing; prompt should appear
  await page.evaluate(([zz, lat]) => { const g = window.__TSHD__; g.teleport(zz, lat, 0, 0); }, [15.35, -0.55]);
  await look(bikeX + 0.2, 0.72, bikeZ); await wait(1000);
  // If the headed browser dropped pointer lock during automation (window focus loss), resume the walk.
  const preState = await page.evaluate(() => ({ state: window.__TSHD__.state, locked: !!document.pointerLockElement }));
  if (preState.state === 'paused') { await page.evaluate(() => window.__TSHD__.resume()); await wait(350); }
  console.log('state before prompt:', JSON.stringify(preState));
  await wait(250);
  const prompt = await page.evaluate(() => !document.getElementById('prompt').classList.contains('hidden'));
  console.log('prompt visible:', prompt);
  await shot('walk_03_bicycle_prompt');

  // 4) trigger memory and skip back, then continue
  await page.keyboard.press('e');
  await wait(4600); await shot('walk_04_memory');
  await page.keyboard.press(' ');
  await page.waitForFunction(() => window.__TSHD__.state === 'pausedReturn', null, { timeout: 20000 });
  await wait(1600); await shot('walk_05_return');
  report.steps.memory = { prompt, stateAfterSkip: await page.evaluate(() => window.__TSHD__.state) };
  await page.evaluate(() => window.__TSHD__.continue());
  await wait(700);

  // 5) walk the House C stretch (yard / ground transition inspection while moving) with GPU sampling
  await page.evaluate(() => window.__TSHD__.teleport(-27.5, 1.0, 0, 0));
  await gpuReset(); await wait(300);
  await look(roadX(-34) - 10.5, 1.0, -37); await wait(300);
  await hold('w', 2200);
  await shot('walk_06_houseC_approach');
  await look(roadX(-40) - 12, 0.8, -40); await wait(500);
  await hold('w', 1800);
  await shot('walk_07_houseC_yard');
  await look(roadX(-47) - 9, 1.0, -46); await wait(500);
  await hold('w', 1400); await look(roadX(-52), 1.5, -52); await wait(400);
  await shot('walk_08_road_north');
  report.steps.houseCWalk = { pose: (await page.evaluate(() => window.__TSHD__.info().pose)), gpu: await gpuStats(), info: (await page.evaluate(() => { const i = window.__TSHD__.info(); return { calls: i.calls, tris: i.tris }; })) };

  // 6) walk back south past House B / A with camera pans to check transitions (no teleport, just look + strafe/walk)
  await page.evaluate(() => window.__TSHD__.teleport(-16, -0.4, Math.PI, 0)); await wait(400);
  await gpuReset(); await wait(300);
  await hold('w', 2200);
  await look(roadX(-11) - 8.5, 1.3, -11.5); await wait(500); await shot('walk_09_houseB_from_road');
  await look(roadX(18.5) - 7.0, 2.2, 19.5); await wait(400);
  await hold('w', 2500);
  await shot('walk_10_houseA_garden');
  await look(roadX(30), 1.5, 30); await wait(400);
  await hold('w', 1500);
  await shot('walk_11_looking_back');
  report.steps.southWalk = { pose: (await page.evaluate(() => window.__TSHD__.info().pose)), gpu: await gpuStats(), info: (await page.evaluate(() => { const i = window.__TSHD__.info(); return { calls: i.calls, tris: i.tris, library: i.library }; })) };
  report.issues = issues;
  fs.writeFileSync(path.join(outDir, '..', 'headed_walk.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.steps, null, 1).slice(0, 1800));
  console.log('issues', issues.length, issues.slice(0, 5));
} catch (e) {
  console.error('HEADED WALK FAILED', e.message);
  report.issues = issues; report.error = e.message;
  try { fs.writeFileSync(path.join(outDir, '..', 'headed_walk.json'), JSON.stringify(report, null, 2)); } catch {}
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}