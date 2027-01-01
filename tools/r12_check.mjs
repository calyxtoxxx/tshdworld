// R12 photorealism check: GTAO ambient occlusion, dust motes, lens CA/distortion.
// Verifies AO + motes are active on desktop Auto/High, that toggling each changes the rendered
// frame (measured mean pixel delta), and that no console errors appear. Saves comparison stills
// to docs/r9/r12/. Usage: node tools/r12_check.mjs
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const outDir = path.resolve('docs/r9/r12');
fs.mkdirSync(outDir, { recursive: true });
const server = await preview({ root: process.cwd(), preview: { port: 4181, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const issues = [];
page.on('console', (m) => { if (m.type() === 'error') issues.push(m.text()); });
page.on('pageerror', (e) => issues.push(e.message));
const wait = (ms) => page.waitForTimeout(ms);
const results = {};
try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 120000 });
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__TSHD__.state === 'playing', null, { timeout: 15000 });
  await page.evaluate(() => { window.__TSHD__.hideUI(); window.__TSHD__.setQuality('high'); });
  await wait(400);

  // fixed close shot of the House C porch + steps: dense contact-shadow region for AO
  await page.evaluate(() => { window.__TSHD__.freeCam(-20.3, 1.35, -35.4, -18.4, 0.7, -37.6); });
  await wait(1200);

  results.aoDefault = await page.evaluate(() => window.__TSHD__.aoEnabled);
  results.motesDefault = await page.evaluate(() => window.__TSHD__.motes);
  results.quality = await page.evaluate(() => window.__TSHD__.quality);
  await page.screenshot({ path: path.join(outDir, 'r12_ao_on.png') });

  await page.evaluate(() => window.__TSHD__.setAO(false));
  await wait(500);
  await page.screenshot({ path: path.join(outDir, 'r12_ao_off.png') });
  await page.evaluate(() => window.__TSHD__.setAO(true));
  await wait(500);

  // motes: freeze the sim time so only particle presence changes the frame
  await page.evaluate(() => { window.__TSHD__.setTimeScale(0); window.__TSHD__.setMotes(false); });
  await wait(400);
  await page.screenshot({ path: path.join(outDir, 'r12_motes_off.png') });
  await page.evaluate(() => { window.__TSHD__.setMotes(true); });
  await wait(400);
  await page.screenshot({ path: path.join(outDir, 'r12_motes_on.png') });
  await page.evaluate(() => window.__TSHD__.setTimeScale(1));

  results.issues = issues;
} catch (e) {
  console.error('R12 CHECK FAILED', e.message, JSON.stringify(results), issues);
  process.exitCode = 1;
} finally {
  await browser.close(); await server.close();
}

// ---- pixel delta between saved PNGs (minimal decoder, 8-bit RGB/RGBA) ----
function decode(buf) {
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
    const cur = out.subarray(y * stride, (y * stride) + stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0, b = prev[x], c = x >= ch ? prev[x - ch] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      cur[x] = v & 255;
    }
    prev = cur;
  }
  return { w, h, ch, px: out };
}
function meanDelta(fileA, fileB) {
  const a = decode(fs.readFileSync(fileA)), b = decode(fs.readFileSync(fileB));
  if (a.w !== b.w || a.h !== b.h) return -1;
  let sum = 0, n = a.w * a.h;
  for (let i = 0; i < n; i++) {
    const j = i * a.ch;
    sum += (Math.abs(a.px[j] - b.px[j]) + Math.abs(a.px[j + 1] - b.px[j + 1]) + Math.abs(a.px[j + 2] - b.px[j + 2])) / 765;
  }
  return +(sum / n).toFixed(5);
}

const d = (f) => path.join(outDir, f);
results.aoPixelDelta = meanDelta(d('r12_ao_on.png'), d('r12_ao_off.png'));
results.motesPixelDelta = meanDelta(d('r12_motes_on.png'), d('r12_motes_off.png'));
results.pass = results.aoDefault === true
  && results.motesDefault === true
  && results.aoPixelDelta > 0.002
  && results.motesPixelDelta > 0.00005
  && issues.length === 0;
fs.writeFileSync(path.join(outDir, 'r12_check.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
if (!results.pass) process.exitCode = 1;