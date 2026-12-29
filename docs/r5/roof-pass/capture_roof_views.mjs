import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const oi = args.indexOf('--out');
const outDir = path.resolve(oi >= 0 ? args[oi + 1] : 'docs/r5/roof-pass/closeup');
fs.mkdirSync(outDir, { recursive: true });
const root = process.cwd();
const roadX = z => 1.4 * Math.sin((z + 6) * 0.022) + 0.4 * Math.sin(z * 0.05 + 0.7);
const hx = roadX(-38) - 12.5;
const shots = {
  houseC_roof_close: [hx + 6.4, 4.35, -32.8, hx + 0.6, 3.3, -35.8],
};
const server = await preview({root, preview:{port:4195,host:'127.0.0.1',strictPort:true}});
const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM || 'C:/Users/ADMIN/AppData/Local/ms-playwright/chromium-1260/chrome-win64/chrome.exe',headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
const page = await browser.newPage({viewport:{width:1600,height:900},deviceScaleFactor:1});
const issues=[];page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')issues.push('['+m.type()+'] '+m.text().slice(0,400))});page.on('pageerror',e=>issues.push('[pageerror] '+e.message));
try{
 await page.goto(server.resolvedUrls.local[0],{waitUntil:'load',timeout:60000});
 await page.waitForFunction(()=>window.__TSHD__?.ready===true,null,{timeout:240000});
 await page.evaluate(()=>{window.__TSHD__.enter();window.__TSHD__.hideUI();window.__TSHD__.setFade(0,'#000');window.__TSHD__.setPresentPreset('present')});
 await page.waitForTimeout(1000);
 for(const [name,cam] of Object.entries(shots)){await page.evaluate(c=>window.__TSHD__.freeCam(...c),cam);await page.waitForTimeout(700);await page.screenshot({path:path.join(outDir,name+'.png')})}
 console.log(JSON.stringify({shots:Object.keys(shots),info:await page.evaluate(()=>window.__TSHD__.info()),issues}));
 if(issues.length)process.exitCode=1;
}finally{await browser.close();await server.close()}
