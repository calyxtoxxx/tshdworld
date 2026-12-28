// Headed-browser audio verification & capture for Scene 01.
// Opens a normal (visible) Chromium window with the default audio output, starts the experience with a real
// button click, confirms the recorded layers decoded and the AudioContext is running on the real device,
// measures RMS/peak of the live output in each phase and records the post-compressor output to WebM/Opus.
// Usage: node tools/audio_capture.mjs
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const roadX = (z) => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const bikeX = roadX(13.6) - 2.36, bikeZ = 13.6;
const outDir = path.resolve('docs/audio');
fs.mkdirSync(outDir, { recursive: true });

const server = await preview({ root: process.cwd(), preview: { port: 4186, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: CHROME, headless: false,
  args: ['--window-size=1440,900', '--window-position=40,40', '--autoplay-policy=document-user-activation-required'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const issues = [];
page.on('console', (m) => { if (m.type() === 'error') issues.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => issues.push('PAGEERR ' + e.message));
const wait = (ms) => page.waitForTimeout(ms);
const report = { generated: new Date().toISOString(), mode: 'headed (visible Chromium window, real audio output)', phases: {}, issues: [] };

try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 240000 });
  await wait(800);
  await page.click('#btn-start');                       // real user gesture -> audio.start()
  await page.waitForFunction(() => window.__TSHD__.state === 'playing', null, { timeout: 15000 });
  // wait for the recorded layers to decode & load
  await page.waitForFunction(() => { const a = window.__TSHD__.modules.audio; const r = a && a.recordedState; return r && (r.state === 'ready' || r.state === 'failed'); }, null, { timeout: 30000 }).catch(() => {});
  await wait(2500);
  report.boot = await page.evaluate(() => { const a = window.__TSHD__.modules.audio; const c = a && a.ctx; return { state: window.__TSHD__.state, isRunning: a ? a.isRunning : false, ctxState: c ? c.state : null, sampleRate: c ? c.sampleRate : null, baseLatency: c ? c.baseLatency : null, outputLatency: c && c.outputLatency != null ? c.outputLatency : null, recorded: a ? a.recordedState : null, sinkId: c && c.sinkId ? c.sinkId : null }; });

  // analysis tap (post-compressor) + MediaRecorder capture of the real output stream
  await page.evaluate(() => {
    const a = window.__TSHD__.modules.audio;
    const an = a.ctx.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0.2;
    a.comp.connect(an);
    window.__AUD = { an, buf: new Float32Array(an.fftSize), samples: [], timer: null };
    window.__START_MEASURE__ = () => { const s = window.__AUD; s.samples = []; if (s.timer) clearInterval(s.timer); s.timer = setInterval(() => { s.an.getFloatTimeDomainData(s.buf); let sum = 0, pk = 0; for (let i = 0; i < s.buf.length; i++) { const v = s.buf[i]; sum += v * v; const av = Math.abs(v); if (av > pk) pk = av; } s.samples.push({ rms: Math.sqrt(sum / s.buf.length), peak: pk }); }, 100); };
    window.__STOP_MEASURE__ = () => { const s = window.__AUD; if (s.timer) clearInterval(s.timer); s.timer = null; const n = s.samples.length || 1; const rms = Math.sqrt(s.samples.reduce((q, x) => q + x.rms * x.rms, 0) / n); const peak = Math.max(...s.samples.map((x) => x.peak)); const db = (v) => +(20 * Math.log10(Math.max(1e-7, v))).toFixed(2); return { blocks: s.samples.length, rmsDb: db(rms), peakDb: db(peak) }; };
    const stream = a.getOutputTap();
    const mr = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 });
    window.__REC__ = { mr, chunks: [] };
    mr.ondataavailable = (e) => { if (e.data && e.data.size) window.__REC__.chunks.push(e.data); };
    mr.start(1000);
  });

  // ---- Phase 1: ambient gameplay + a short walk (footsteps) ----
  await page.evaluate(() => window.__START_MEASURE__());
  await wait(3000);
  await page.keyboard.down('w'); await wait(3600); await page.keyboard.up('w');
  await wait(4000);
  await page.keyboard.down('w'); await wait(1500); await page.keyboard.up('w');
  await wait(2500);
  report.phases.ambient = await page.evaluate(() => window.__STOP_MEASURE__());

  // ---- Phase 2: bicycle memory ----
  await page.evaluate(([x, y, z, zz, lat]) => { const g = window.__TSHD__; g.teleport(zz, lat, 0, 0); g.lookAt(x, y, z); }, [bikeX + 0.2, 0.72, bikeZ, 15.35, -0.55]);
  await wait(900);
  report.promptVisible = await page.evaluate(() => !document.getElementById('prompt').classList.contains('hidden'));
  await page.keyboard.press('e');
  await wait(3200);
  report.phases.memoryState = await page.evaluate(() => window.__TSHD__.state);
  await page.evaluate(() => window.__START_MEASURE__());
  await wait(13000);
  report.phases.memory = await page.evaluate(() => window.__STOP_MEASURE__());
  await page.keyboard.press(' ');
  await page.waitForFunction(() => window.__TSHD__.state === 'pausedReturn', null, { timeout: 20000 });
  await wait(1200);

  // stop recorder & save WebM
  const b64 = await page.evaluate(async () => {
    const r = window.__REC__;
    const stopped = new Promise((res) => { r.mr.onstop = res; });
    r.mr.stop(); await stopped;
    const blob = new Blob(r.chunks, { type: 'audio/webm' });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; const CH = 0x8000;
    for (let i = 0; i < buf.length; i += CH) s += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
    return { b64: btoa(s), bytes: buf.length, type: blob.type };
  });
  const outFile = path.join(outDir, 'scene01_soundscape.webm');
  fs.writeFileSync(outFile, Buffer.from(b64.b64, 'base64'));
  report.recording = { file: 'docs/audio/scene01_soundscape.webm', bytes: b64.bytes, mime: b64.type };
  report.final = await page.evaluate(() => { const a = window.__TSHD__.modules.audio; return { isRunning: a.isRunning, recorded: a.recordedState, state: window.__TSHD__.state }; });
  report.issues = issues;
  fs.writeFileSync(path.join(outDir, 'audio_capture.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 1));
} catch (e) {
  console.error('AUDIO CAPTURE FAILED', e.message);
  report.error = e.message; report.issues = issues;
  try { fs.writeFileSync(path.join(outDir, 'audio_capture.json'), JSON.stringify(report, null, 2)); } catch {}
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}