import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
const args=process.argv.slice(2);const oi=args.indexOf('--out');const out=path.resolve(oi>=0?args[oi+1]:'docs/r7/final');const raw=args.includes('--raw');fs.mkdirSync(out,{recursive:true});
const chrome=process.env.PLAYWRIGHT_CHROMIUM||'C:/Users/ADMIN/AppData/Local/ms-playwright/chromium-1260/chrome-win64/chrome.exe';
const server=await preview({root:process.cwd(),preview:{host:'127.0.0.1',port:5213,strictPort:true}});
const browser=await chromium.launch({executablePath:chrome,headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1600,height:900},deviceScaleFactor:1});const issues=[];
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')issues.push('['+m.type()+'] '+m.text().slice(0,400))});page.on('pageerror',e=>issues.push('[pageerror] '+e.message));
const roadX=z=>1.4*Math.sin((z+6)*.022)+.4*Math.sin(z*.05+.7);const hx=roadX(-38)-12.5, hz=-38;
const shots={
  roof_close:[hx+6.4,4.35,hz+5.2,hx+0.6,3.3,hz+2.2],
  wall_window_close:[hx+5.8,1.65,hz+2.4,hx+3.75,1.75,hz-0.9],
  foundation_contact:[hx+5.8,1.5,hz+4.3,hx+3.75,0.45,hz+2.6],
  houseC_from_woodland:[hx-8.6,2.5,hz-4.3,hx+2.2,2.0,hz+0.2],
};
try{
 await page.goto(server.resolvedUrls.local[0],{waitUntil:'load'});await page.waitForFunction(()=>window.__TSHD__?.ready===true,null,{timeout:240000});
 await page.evaluate(()=>{window.__TSHD__.enter();window.__TSHD__.hideUI();window.__TSHD__.setFade(0,'#000');window.__TSHD__.setPresentPreset('present')});await page.waitForTimeout(1000);
 if(raw)await page.evaluate(()=>window.__TSHD__.setPost(false));
 for(const [name,cam] of Object.entries(shots)){await page.evaluate(c=>window.__TSHD__.freeCam(...c),cam);await page.waitForTimeout(520);await page.screenshot({path:path.join(out,name+(raw?'_raw':'')+'.png')});}
 console.log(JSON.stringify({shots:Object.keys(shots),raw,info:await page.evaluate(()=>window.__TSHD__.info()),issues}));if(issues.length)process.exitCode=1;
}finally{await browser.close();await server.close()}