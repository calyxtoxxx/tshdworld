import { chromium } from 'playwright-core';
import fs from 'node:fs';
const pairs = [['Front facade', 'houseC_facade_procedural.png', 'houseC_facade_R6.png'], ['Wide yard', 'yardC_wide_procedural.png', 'yardC_wide_R6.png'], ['First-person distance', 'fp_houseC_procedural.png', 'fp_houseC_R6.png']];
const rows = pairs.map(([label, a, b]) => `<section><h2>${label} — baseline (procedural)</h2><img src="data:image/png;base64,${fs.readFileSync('docs/r6/runtime-candidates/'+a).toString('base64')}"><h2>${label} — candidate GLB</h2><img src="data:image/png;base64,${fs.readFileSync('docs/r6/runtime-candidates/'+b).toString('base64')}"></section>`).join('');
const browser = await chromium.launch({executablePath:'C:/Users/ADMIN/AppData/Local/ms-playwright/chromium-1260/chrome-win64/chrome.exe',headless:true});
const page = await browser.newPage({viewport:{width:1600,height:1100},deviceScaleFactor:1});
await page.setContent(`<style>body{margin:0;background:#161719;color:white;font:18px Arial}section{padding:12px;border-bottom:2px solid #555}h2{margin:0;padding:8px;background:#30343a}img{display:block;width:100%;height:auto;margin-bottom:8px}</style>${rows}`);
await page.screenshot({path:'docs/r6/runtime-candidates/houseC_before_after.png',fullPage:true});
await browser.close();