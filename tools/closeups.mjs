// Scene 01 close-up quality review capture tool.
// Usage: node tools/closeups.mjs [all|wide|road|wall|houses|shop|vending|bike|veg|infra|water|memory] [--out docs/closeups] [--raw]
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const groupArg = args.find((a) => !a.startsWith('--')) || 'all';
const outIdx = args.indexOf('--out');
const outDir = path.resolve(outIdx >= 0 ? args[outIdx + 1] : 'docs/closeups');
const rawOnly = args.includes('--raw');
const rawAlso = args.includes('--raw-also');
fs.mkdirSync(outDir, { recursive: true });
const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const bikeX = roadX(13.6) - 2.36, bikeZ = 13.6;

const SHOTS = [
  // --- wide establishing views
  ['wide', '01_entrance_start', [roadX(33) + 0.6, 1.62, 33, roadX(8), 1.4, 8]],
  ['wide', '02_road_center', [roadX(24) + 0.1, 1.55, 24, roadX(-30), 1.5, -30]],
  ['wide', '03_three_quarter_road', [roadX(27) + 1.6, 2.0, 27, roadX(12) - 1.5, 1.2, 12]],
  ['wide', '04_mountains_paddy', [roadX(-26) + 1.0, 1.65, -26, roadX(-42) + 30, 3.0, -45]],
  ['wide', '04b_looking_south', [roadX(5) + 0.4, 1.6, 5, roadX(38), 1.6, 38]],
  // --- road / concrete close-ups
  ['road', '05_asphalt_down', [roadX(21) + 0.3, 1.35, 22.5, roadX(19.5) + 0.1, 0.0, 19.5]],
  ['road', '06_asphalt_macro', [roadX(9) - 0.4, 0.55, 9.6, roadX(8.4) - 0.5, 0.02, 8.5]],
  ['road', '07_gutter_grate', [roadX(17.9) - 1.5, 1.05, 17.9, roadX(17) - 2.38, -0.12, 17]],
  ['road', '08_gutter_concrete', [roadX(24) - 1.2, 1.1, 24.6, roadX(22.8) - 2.5, -0.1, 22.8]],
  ['road', '09_road_patch', [roadX(12) + 0.6, 1.25, 13.6, roadX(10.6) - 0.2, 0.03, 10.6]],
  // --- walls
  ['wall', '10_block_wall', [roadX(24) - 0.9, 1.35, 25.0, roadX(23) - 2.9, 0.8, 23]],
  ['wall', '11_wall_moss_foot', [roadX(30) - 1.3, 0.75, 30.8, roadX(29) - 2.85, 0.25, 29]],
  // --- houses
  ['houses', '12_houseA_facade', [roadX(19.5) + 1.2, 1.6, 24.5, roadX(19.5) - 6.2, 2.4, 19.5]],
  ['houses', '13_houseA_window', [roadX(18.5) - 2.2, 2.2, 18.2, roadX(18.9) - 6.3, 2.0, 18.8]],
  ['houses', '14_houseA_eave_tiles', [roadX(19.5) - 1.6, 4.5, 25.0, roadX(19.5) - 5.2, 3.3, 21.0]],
  ['houses', '15_houseA_balcony', [roadX(19.5) - 1.8, 4.0, 15.5, roadX(19.5) - 6.3, 3.9, 19.5]],
  ['houses', '16_houseB_facade', [roadX(-8) + 1.2, 1.6, -2.0, roadX(-10.5) - 7.0, 2.0, -10.5]],
  ['houses', '17_houseB_veranda', [roadX(-7) - 1.8, 1.4, -5.5, roadX(-9) - 7.0, 1.2, -9]],
  ['houses', '18_houseC_facade', [roadX(-34) + 1.0, 1.6, -31, roadX(-38) - 8.0, 2.2, -38]],
  // --- shop
  ['shop', '19_shop_front', [roadX(-1) + 1.5, 1.6, 2.5, roadX(-2.2) + 6.3, 2.0, -2.2]],
  ['shop', '20_shop_sign', [roadX(-2.2) + 2.0, 2.7, 1.0, roadX(-2.2) + 6.0, 3.0, -4.2]],
  ['shop', '21_shop_bench_glass', [roadX(-3) + 2.6, 1.5, -0.3, roadX(-4) + 5.9, 1.3, -4.2]],
  ['shop', '22_shop_stools', [roadX(-0.4) + 2.4, 1.3, 0.6, roadX(-1.2) + 4.9, 0.5, -1.2]],
  // --- vending
  ['vending', '23_vending_front', [roadX(10.4) + 1.8, 1.35, 10.6, roadX(10.4) + 3.6, 1.15, 10.4]],
  ['vending', '24_vending_display', [roadX(10.4) + 2.45, 1.45, 10.45, roadX(10.4) + 3.62, 1.3, 10.42]],
  ['vending', '25_vending_nook', [roadX(13) + 0.8, 1.6, 13.4, roadX(9.5) + 3.9, 0.9, 9.5]],
  // --- bicycle
  ['bike', '26_bike_prompt', [bikeX + 1.5, 1.45, bikeZ + 1.9, bikeX + 0.2, 0.72, bikeZ]],
  ['bike', '27_bike_side', [bikeX + 2.0, 0.9, bikeZ + 0.2, bikeX + 0.1, 0.6, bikeZ]],
  ['bike', '28_bike_drivetrain', [bikeX + 0.9, 0.55, bikeZ + 0.6, bikeX + 0.15, 0.38, bikeZ + 0.25]],
  ['bike', '29_bike_basket', [bikeX + 0.8, 1.15, bikeZ - 1.2, bikeX + 0.2, 0.95, bikeZ - 0.35]],
  // --- vegetation
  ['veg', '30_canopy_leaves', [roadX(10.2) + 0.6, 1.62, 10.8, roadX(8.6) - 4.6, 5.6, 8.4]],
  ['veg', '31_trunk_base', [roadX(28.2) - 2.1, 2.2, 28.6, roadX(30.25) - 5.5, 2.0, 30.25]],
  ['veg', '32_roadside_grass', [roadX(26) + 1.3, 0.8, 26.5, roadX(25) + 2.85, 0.25, 25]],
  ['veg', '33_rice_edge', [roadX(-20) + 1.6, 1.2, -19, roadX(-22) + 5.6, 0.3, -22]],
  // --- infrastructure
  ['infra', '34_pole_base', [roadX(15.4) + 1.2, 1.1, 16.4, roadX(15.4) + 2.94, 0.6, 15.4]],
  ['infra', '35_insulators', [roadX(15.4) + 1.5, 7.2, 16.6, roadX(15.4) + 2.94, 8.9, 15.4]],
  ['infra', '36_sign_30', [roadX(24.5) + 1.4, 2.1, 26.3, roadX(24.5) + 2.92, 2.0, 24.5]],
  ['infra', '37_curve_mirror', [roadX(-12) + 1.0, 1.6, -11.5, roadX(-13.5) + 2.95, 1.5, -13.5]],
  ['infra', '38_guardrail', [roadX(-24) + 1.4, 0.9, -23.0, roadX(-25) + 3.0, 0.45, -25.5]],
  // --- water
  ['water', '39_paddy_water', [roadX(-44) + 2.2, 1.15, -43.5, roadX(-45) + 7.0, -0.05, -45.5]],
  ['water', '40_irrigation_channel', [roadX(-29) + 2.2, 0.9, -28.2, roadX(-30.5) + 3.8, -0.25, -30.5]],
  // --- actual first-person eye-height comparisons (1.62 m eye level, natural walking distances) ---
  ['fp', '51_fp_bicycle', [bikeX + 1.75, 1.62, bikeZ + 1.75, bikeX + 0.2, 0.78, bikeZ]],
  ['fp', '52_fp_block_wall', [roadX(22) - 1.1, 1.62, 22.6, roadX(21.4) - 2.9, 1.05, 21.4]],
  ['fp', '53_fp_shop', [roadX(-1.5) + 1.0, 1.62, 1.4, roadX(-2.2) + 6.0, 1.85, -2.2]],
  ['fp', '54_fp_vending', [roadX(10.4) + 1.35, 1.62, 10.7, roadX(10.4) + 3.62, 1.15, 10.4]],
  ['fp', '55_fp_canopy', [roadX(9.0) + 0.5, 1.62, 11.2, roadX(8.6) - 4.2, 5.4, 8.6]],
  ['fp', '56_fp_houseC', [roadX(-34) + 0.8, 1.62, -32.0, roadX(-38) - 8.2, 2.0, -38]],
  ['fp', '57_fp_gutter', [roadX(16) + 1.2, 1.62, 16.9, roadX(15) - 1.9, 0.0, 15.2]],
  ['fp', '58_fp_garden', [roadX(-20) - 2.1, 1.62, -18.6, roadX(-22) - 14.5, 2.6, -22.5]],
  ['fp', '59_fp_houseA', [roadX(16.5) + 1.2, 1.62, 16.2, roadX(19.5) - 6.2, 2.5, 19.5]],
  // --- landscape / yards / ground transitions / distant tree line (revision 3 visual pass) ---
  ['landscape', '60_yardC_wide', [roadX(-31.5) - 2.6, 2.3, -31.0, roadX(-38) - 12.0, 1.1, -38.0]],
  ['landscape', '61_yardC_ground', [roadX(-34.5) - 7.0, 1.15, -33.0, roadX(-37.5) - 10.5, 0.15, -36.5]],
  ['landscape', '62_yardC_garden', [roadX(-41) - 5.2, 1.5, -41.5, roadX(-43) - 12.5, 0.6, -43.5]],
  ['landscape', '63_yardB_wide', [roadX(-12) - 2.4, 2.2, -12.0, roadX(-13) - 11.5, 1.0, -14.0]],
  ['landscape', '64_yardA_wide', [roadX(18) - 2.4, 2.3, 15.5, roadX(19.5) - 9.0, 1.2, 20.0]],
  ['landscape', '65_ground_transition', [roadX(-36) - 5.8, 1.05, -35.4, roadX(-37) - 8.6, 0.02, -37.4]],
  ['landscape', '66_distant_treeline', [roadX(-14) + 0.8, 2.6, -14, roadX(-38) - 28, 5.0, -44]],
  ['landscape', '67_vista_lod', [roadX(-30) + 0.4, 2.2, -30, roadX(-72) + 0.5, 4.5, -72]],
  ['landscape', '68_yardC_from_wall', [roadX(-41.5) - 2.8, 2.1, -41.0, roadX(-39) - 11.5, 1.0, -39.5]],
  ['landscape', '69_road_edge', [roadX(28) + 1.1, 1.0, 28.5, roadX(26) + 2.9, 0.15, 26.2]],
];

let server = null;
server = await preview({ root: process.cwd(), preview: { port: 4181, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const issues = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push('[' + m.type() + '] ' + m.text().slice(0, 300)); });
page.on('pageerror', (e) => issues.push('[pageerror] ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);

try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 240000 });
  console.log('READY', JSON.stringify(await page.evaluate(() => window.__TSHD__.info())));
  await page.evaluate(() => { window.__TSHD__.enter(); window.__TSHD__.hideUI(); window.__TSHD__.setFade(0, '#000'); });
  await wait(1600);
  await page.screenshot({ path: path.join(outDir, '00_hud_hidden_check.png') });

  for (const [group, name, cam] of SHOTS) {
    if (groupArg !== 'all' && groupArg !== group) continue;
    if (rawOnly) {
      await page.evaluate((c) => { window.__TSHD__.setPost(false); window.__TSHD__.freeCam(...c); }, cam);
      await wait(420);
      await page.screenshot({ path: path.join(outDir, name + '_raw.png') });
    } else {
      await page.evaluate((c) => { window.__TSHD__.setPost(true); window.__TSHD__.freeCam(...c); }, cam);
      await wait(420);
      await page.screenshot({ path: path.join(outDir, name + '.png') });
      if (rawAlso) {
        await page.evaluate(() => window.__TSHD__.setPost(false));
        await wait(250);
        await page.screenshot({ path: path.join(outDir, name + '_raw.png') });
      }
    }
    console.log('shot', group, name);
  }
  await page.evaluate(() => window.__TSHD__.setPost(true));

  if (groupArg === 'all' || groupArg === 'memory') {
    await page.evaluate(() => { window.__TSHD__.releaseCam(); });
    await page.evaluate(() => window.__TSHD__.hideTransient());
    await page.evaluate(([x, y, z, zz, lat]) => { window.__TSHD__.teleport(zz, lat, 0, 0); window.__TSHD__.lookAt(x, y, z); }, [bikeX + 0.2, 0.72, bikeZ, 15.35, -0.55]);
    await wait(500);
    await page.keyboard.press('e');
    await wait(4200); await page.screenshot({ path: path.join(outDir, '41_memory_early.png') });
    await wait(4500); await page.screenshot({ path: path.join(outDir, '42_memory_mid.png') });
    if (groupArg === 'all' || groupArg === 'memory') {
      await page.evaluate(() => window.__TSHD__.setPost(false)); await wait(350);
      await page.screenshot({ path: path.join(outDir, '42_memory_mid_raw.png') });
      await page.evaluate(() => window.__TSHD__.setPost(true)); await wait(250);
    }
    await wait(4200); await page.screenshot({ path: path.join(outDir, '43_memory_late.png') });
    await page.waitForFunction(() => window.__TSHD__.state === 'pausedReturn', null, { timeout: 45000 });
    await wait(900); await page.screenshot({ path: path.join(outDir, '44_return_empty_road.png') });
  }
  console.log('info', JSON.stringify(await page.evaluate(() => window.__TSHD__.info())));
  console.log('ISSUES', issues.length);
  const uniq = [...new Set(issues)];
  for (const l of uniq.slice(0, 20)) console.log('  ', l);
} catch (e) {
  console.error('CLOSEUPS FAILED', e.message);
  for (const l of [...new Set(issues)].slice(0, 20)) console.log('  ', l);
  process.exitCode = 1;
} finally {
  await browser.close();
  if (server) await server.close();
}
