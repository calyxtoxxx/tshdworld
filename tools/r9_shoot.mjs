// R9 capture + photometric QA tool.
// Usage: node tools/r9_shoot.mjs [tag] [--out docs/r9/<tag>] [--preset NAME] [--raw] [--only a,b,c]
// Captures the 10 acceptance viewpoints at fixed cameras (same coords as R6-R8 landscape/houses passes)
// and decodes each PNG in Node to report luminance statistics (mean/median, clip %, dark %, band means).
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
const tag = args.find((a) => !a.startsWith('--')) || 'shot';
const outIdx = args.indexOf('--out');
const outDir = path.resolve(outIdx >= 0 ? args[outIdx + 1] : 'docs/r9/' + tag);
const presetIdx = args.indexOf('--preset');
const preset = presetIdx >= 0 ? args[presetIdx + 1] : null;
const raw = args.includes('--raw');
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? args[onlyIdx + 1].split(',') : null;
fs.mkdirSync(outDir, { recursive: true });
const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);

// [id, eye(x,y,z), target(x,y,z)] — ids match the brief's acceptance viewpoints.
const SHOTS = [
  ['01_houseC_wide',      [roadX(-31.5) - 2.6, 2.3, -31.0, roadX(-38) - 12.0, 1.1, -38.0]],
  ['02_houseC_facade',    [roadX(-34) + 1.0, 1.6, -31.0, roadX(-38) - 8.0, 2.2, -38.0]],
  ['03_ground_foundation',[roadX(-34.5) - 7.0, 1.15, -33.0, roadX(-37.5) - 10.5, 0.15, -36.5]],
  ['04_yard_garden',      [roadX(-41) - 5.2, 1.5, -41.5, roadX(-43) - 12.5, 0.6, -43.5]],
  ['05_canopy_trunk',     [roadX(10.2) + 0.6, 1.62, 10.8, roadX(8.6) - 4.6, 5.6, 8.4]],
  ['06_trunk_base',       [roadX(28.2) - 2.1, 2.2, 28.6, roadX(30.25) - 5.5, 2.0, 30.25]],
  ['07_treeline',         [roadX(-14) + 0.8, 2.6, -14.0, roadX(-38) - 28.0, 5.0, -44.0]],
  ['08_vista',            [roadX(-30) + 0.4, 2.2, -30.0, roadX(-72) + 0.5, 4.5, -72.0]],
  ['09_road_edge',        [roadX(28) + 1.1, 1.0, 28.5, roadX(26) + 2.9, 0.15, 26.2]],
  ['10_fp_approach',      [roadX(-34) + 0.8, 1.62, -32.0, roadX(-38) - 8.2, 2.0, -38.0]],
  ['11_fp_explore',       [roadX(24) + 0.1, 1.55, 24.0, roadX(-30), 1.5, -30.0]],
];

// ---- minimal PNG decoder (8-bit RGB/RGBA, non-interlaced) for luminance stats ----
function pngStats(buf) {
  let off = 8, w = 0, h = 0, ct = 6, idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off); const type = buf.toString('ascii', off + 4, off + 8);
    if (type === 'IHDR') { w = buf.readUInt32BE(off + 8); h = buf.readUInt32BE(off + 12); ct = buf[off + 17]; }
    else if (type === 'IDAT') idat.push(buf.subarray(off + 8, off + 8 + len));
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const ch = ct === 6 ? 4 : ct === 2 ? 3 : 1;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch;
  const out = Buffer.alloc(h * stride);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0, b = prev[x], c = x >= ch ? prev[x - ch] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      cur[x] = v & 255;
    }
    prev = cur;
  }
  const lums = [];
  let sky = 0, skyN = 0, gnd = 0, gndN = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * stride + x * ch;
    const l = (0.2126 * out[i] + 0.7152 * out[i + 1] + 0.0722 * out[i + 2]) / 255;
    lums.push(l);
    if (y < h * 0.35) { sky += l; skyN++; } else if (y > h * 0.65) { gnd += l; gndN++; }
  }
  lums.sort((a, b) => a - b);
  const q = (p) => lums[Math.min(lums.length - 1, Math.floor(p * lums.length))];
  const mean = lums.reduce((s, v) => s + v, 0) / lums.length;
  return {
    mean: +mean.toFixed(3), median: +q(0.5).toFixed(3), p05: +q(0.05).toFixed(3), p95: +q(0.95).toFixed(3),
    clipHi: +(lums.filter((v) => v > 0.98).length / lums.length).toFixed(4),
    dark: +(lums.filter((v) => v < 0.03).length / lums.length).toFixed(4),
    skyMean: +(sky / Math.max(1, skyN)).toFixed(3), groundMean: +(gnd / Math.max(1, gndN)).toFixed(3),
  };
}

let server = null, url = null;
server = await preview({ root: process.cwd(), preview: { port: 4173, host: '127.0.0.1', strictPort: false } });
url = server.resolvedUrls.local[0] || 'http://127.0.0.1:4173/';
console.log('URL:', url, '| tag:', tag, preset ? '| preset: ' + preset : '', raw ? '| raw' : '');

const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push('[error] ' + m.text()); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);

try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 180000 });
  await page.evaluate(() => window.__TSHD__.enter());
  await page.evaluate(() => window.__TSHD__.hideUI());
  if (raw) await page.evaluate(() => window.__TSHD__.setPost(false));
  if (preset) { const ok = await page.evaluate((p) => window.__TSHD__.setPresentPreset(p), preset); console.log('preset', preset, '->', ok); }
  const jsIdx = args.indexOf('--js');
  if (jsIdx >= 0) { const r = await page.evaluate(new Function(args[jsIdx + 1])); console.log('js-eval ->', JSON.stringify(r)); }
  await wait(1500);
  console.log('INFO', JSON.stringify(await page.evaluate(() => window.__TSHD__.info())));
  const stats = {};
  for (const [id, [ex, ey, ez, tx, ty, tz]] of SHOTS) {
    if (only && !only.some((o) => id.includes(o))) continue;
    await page.evaluate(([ex, ey, ez, tx, ty, tz]) => {
      const g = window.__TSHD__;
      g.freeCam(ex, ey, ez, tx, ty, tz);
    }, [ex, ey, ez, tx, ty, tz]);
    await wait(600);
    const file = path.join(outDir, id + '.png');
    await page.screenshot({ path: file });
    stats[id] = pngStats(fs.readFileSync(file));
    console.log(id, JSON.stringify(stats[id]));
  }
  fs.writeFileSync(path.join(outDir, 'stats.json'), JSON.stringify({ tag, preset, raw, stats, info: await page.evaluate(() => window.__TSHD__.info()) }, null, 2));
  console.log('LOGS', logs.length ? logs.join('\n') : 'none');
} finally {
  await browser.close();
  if (server) await server.close();
}