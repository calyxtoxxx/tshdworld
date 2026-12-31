// R11 asset-physics audit: ground sampler values, player eye height on road / ditch / apron / forecourt,
// localized prop grounding (bbox bottom vs visible surface) and collider blocking.
// Usage: node tools/physics_check.mjs [--out docs/physics]
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outDir = path.resolve(outIdx >= 0 ? args[outIdx + 1] : 'docs/physics');
fs.mkdirSync(outDir, { recursive: true });
const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await preview({ root: process.cwd(), preview: { port: 4184, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0] || 'http://127.0.0.1:4184/';
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const issues = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
const report = { checks: {}, issues };
let failed = false;
try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 180000 });
  await page.evaluate(() => window.__TSHD__.enter());
  await sleep(800);

  // 1) Surface sampler + player eye height at representative spots.
  const spots = [
    ['road_center', 31.0, 0.0, 0.035, 0.03],
    ['road_edge', 31.0, 2.05, 0.0015, 0.03],
    ['gutter_ditch', 31.0, 2.35, -0.38, 0.04],
    ['gutter_grate', 36.0, 2.345, -0.322, 0.04],
    ['left_verge', 31.0, -2.69, 0.001, 0.03],
    ['vending_apron', 10.4, 3.6, 0.01, 0.02],
    ['shop_forecourt', -2.0, 4.2, 0.013, 0.02],
  ];
  report.checks.surface = [];
  for (const [name, z, lat, expected, tol] of spots) {
    const v = await page.evaluate(([z, lat]) => {
      const g = window.__TSHD__;
      const rx = 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
      const x = rx + lat;
      g.teleport(z, lat, 0, 0);
      g.modules.controller.applyCamera(0);
      return { surface: g.surfaceY(x, z), walk: g.playerGroundY(x, z), camEye: g.camera.position.y - 1.62 };
    }, [z, lat]);
    const ok = Math.abs(v.surface - expected) <= tol && Math.abs(v.walk - expected) <= tol && Math.abs(v.camEye - expected) <= tol + 0.01;
    if (!ok) failed = true;
    report.checks.surface.push({ name, expected, ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, +x.toFixed(3)])), ok });
  }

  // 2) Yard overlay must sit above the base meadow and be used for asset placement.
  report.checks.yard = await page.evaluate(() => {
    const g = window.__TSHD__;
    const rx = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
    const z = -38.0, lat = -12.0, x = rx(z) + lat;
    const yard = g.surfaceY(x, z);
    const base = -0.09; // flat base outside overlay, offset included in yard sampler
    return { x, z, yard: +yard.toFixed(3), liftedAboveBase: +(yard - base).toFixed(3), ok: yard > base + 0.005 };
  });
  if (!report.checks.yard.ok) failed = true;

  // 3) Localized prop grounding: world bbox bottom vs surface at bbox centre.
  report.checks.grounding = await page.evaluate(() => {
    const g = window.__TSHD__;
    const scene = g.modules.sky.mesh.parent;
    const out = [];
    const names = ['parkedBicycle', 'vending', 'recycleBin', 'trafficCone', 'speedSign30', 'schoolRouteSign', 'curveMirror', 'houseA', 'houseB', 'houseC', 'shop', 'firewood_stack', 'garden_fence_posts'];
    const collect = (name) => {
      const found = [];
      scene.traverse((o) => { if (o.name === name) found.push(o); });
      return found;
    };
    const bboxOf = (root) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      root.updateWorldMatrix(true, true);
      root.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        let bb;
        if (o.isInstancedMesh) { o.computeBoundingBox(); bb = o.boundingBox; } else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb = o.geometry.boundingBox; }
        if (!bb) return;
        const e = o.matrixWorld.elements;
        for (let i = 0; i < 8; i++) {
          const x = i & 1 ? bb.max.x : bb.min.x, y = i & 2 ? bb.max.y : bb.min.y, z = i & 4 ? bb.max.z : bb.min.z;
          const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
          const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
          const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
          if (wx < minX) minX = wx; if (wx > maxX) maxX = wx; if (wy < minY) minY = wy; if (wy > maxY) maxY = wy; if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
        }
      });
      return { minX, maxX, minY, maxY, minZ, maxZ };
    };
    for (const name of names) {
      const list = collect(name);
      list.forEach((obj, idx) => {
        const b = bboxOf(obj);
        const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        const sy = g.surfaceY(cx, cz);
        const gap = b.minY - sy; // >0 = floating, <0 = sunk/embedded
        const ok = gap <= 0.025 && gap >= -0.5; // deep plinths/foundations may sink, nothing may float
        out.push({ name: list.length > 1 ? name + '#' + (idx + 1) : name, surface: +sy.toFixed(3), bottom: +b.minY.toFixed(3), gap: +gap.toFixed(3), ok });
      });
    }
    return out;
  });
  if (report.checks.grounding.some((x) => !x.ok)) failed = true;

  // 4b) Per-instance grounding for scattered ground assets (pots, stones, fence posts, crops, firewood, litter).
  report.checks.instances = await page.evaluate(() => {
    const g = window.__TSHD__;
    const scene = g.modules.sky.mesh.parent;
    // firewood_stack is deliberately stacked (upper logs sit on lower logs), so it is checked as a group above.
    const wanted = new Set(['stone_lanterns', 'clay_pots', 'mossy_rock_clusters', 'loose_garden_stones', 'stepping_stones_flat', 'stepping_stones_chunky', 'garden_fence_posts', 'garden_crops', 'pebbles', 'fallen_leaves', 'twigs']);
    const m = new (g.camera.matrix.constructor)();
    const summary = [];
    scene.traverse((o) => {
      if (!o.isInstancedMesh || !wanted.has(o.name)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      let n = 0, floats = 0, deep = 0, worstFloat = -Infinity, worstSink = Infinity, sumGap = 0;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        const e = m.elements;
        const tx = e[12], ty = e[13], tz = e[14];
        const sy = Math.hypot(e[4], e[5], e[6]);
        const bottom = ty + bb.min.y * sy;
        const gap = bottom - g.surfaceY(tx, tz);
        n++; sumGap += gap;
        if (gap > 0.03) floats++;
        if (gap < -0.25) deep++;
        if (gap > worstFloat) worstFloat = gap;
        if (gap < worstSink) worstSink = gap;
      }
      summary.push({ name: o.name, count: n, floats, deep, meanGap: +(sumGap / Math.max(1, n)).toFixed(3), worstFloat: +worstFloat.toFixed(3), worstSink: +worstSink.toFixed(3) });
    });
    return summary;
  });

  // 4) Collider blocking: walk into the vending machine from the apron and confirm the player is stopped.
  const block = await page.evaluate(async () => {
    const g = window.__TSHD__;
    const v = g.modules.props.vending.worldPos;
    const before = g.info().colliders;
    g.teleport(10.4, 2.9, 0, 0);
    g.modules.controller.setLook(-Math.PI / 2, 0); // face +X toward the machine (world x grows)
    const p0 = g.modules.controller.getPose();
    // vending.worldPos is the display face (0.3985 m in front of the cabinet along local +Z -> world -X).
    const cabinetX = v.x + 0.3985;
    return { before, cabinetX, p0: { x: p0.x, z: p0.z } };
  });
  await page.keyboard.down('w'); await sleep(1400); await page.keyboard.up('w'); await sleep(200);
  const blocked = await page.evaluate(() => {
    const g = window.__TSHD__;
    const p = g.modules.controller.getPose();
    const cabinetX = g.modules.props.vending.worldPos.x + 0.3985;
    return { x: p.x, z: p.z, cabinetX, gapToCabinet: +(cabinetX - p.x).toFixed(3) };
  });
  report.checks.collision = {
    colliders: block.before, startX: +block.p0.x.toFixed(2), endX: +blocked.x.toFixed(2), gapToCabinet: blocked.gapToCabinet,
    ok: block.before >= 50 && blocked.gapToCabinet >= 0.55 && blocked.gapToCabinet <= 0.95,
  };
  if (!report.checks.collision.ok) failed = true;

  // 5) Screenshots of the physics-critical spots.
  await page.evaluate(() => window.__TSHD__.hideUI());
  for (const [name, z, lat, yaw, pitch] of [
    ['vending_nook', 11.8, 3.2, 1.35, -0.22],
    ['gutter_ditch', 31.0, 2.35, 0.0, -0.55],
    ['houseC_yard', -33.0, -4.2, 0.85, -0.16],
    ['houseB_path', -4.9, -3.5, 1.15, -0.28],
  ]) {
    await page.evaluate(([z, lat, yaw, pitch]) => { const g = window.__TSHD__; g.teleport(z, lat, yaw, pitch); }, [z, lat, yaw, pitch]);
    await sleep(500);
    await page.screenshot({ path: path.join(outDir, name + '.png') });
  }
} finally {
  report.pass = !failed && issues.length === 0;
  fs.writeFileSync(path.join(outDir, 'physics_check.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server.close();
}
console.log(JSON.stringify(report, null, 2));
if (!report.pass) process.exitCode = 1;
