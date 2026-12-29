import { chromium } from 'playwright-core';
import fs from 'node:fs';
const rows = [['Wide facade', 'docs/r5/roof-pass/baseline/houseC_facade.png', 'docs/r5/roof-pass/houseC_facade.png'], ['Roof close-up', 'docs/r5/roof-pass/baseline-close/houseC_roof_close.png', 'docs/r5/roof-pass/final-close/houseC_roof_close.png']];
const browser = await chromium.launch({executablePath:'C:/Users/ADMIN/AppData/Local/ms-playwright/chromium-1260/chrome-win64/chrome.exe',headless:true});
const page=await browser.newPage({viewport:{width:1600,height:950},deviceScaleFactor:1});
const cells=rows.map(([label,a,b])=>`<section><header>${label} — BEFORE (5e9e20e)</header><img src="data:image/png;base64,${fs.readFileSync(a).toString('base64')}"><header>${label} — AFTER (roof geometry)</header><img src="data:image/png;base64,${fs.readFileSync(b).toString('base64')}"></section>`).join('');
await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;background:#17191b;color:#fff;font:18px sans-serif}section{padding:12px;border-bottom:1px solid #666}header{padding:7px;background:#292c30}img{display:block;width:100%;height:auto}</style>${cells}`);
await page.screenshot({path:'docs/r5/roof-pass/before-after-proof.png',fullPage:true});
await browser.close();