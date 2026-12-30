import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
const out='docs/r8/final';fs.mkdirSync(out,{recursive:true});
const chrome='C:/Users/ADMIN/AppData/Local/ms-playwright/chromium-1260/chrome-win64/chrome.exe';
const server=await preview({root:process.cwd(),preview:{host:'127.0.0.1',port:5217,strictPort:true}});
const browser=await chromium.launch({executablePath:chrome,headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1600,height:900},deviceScaleFactor:1});const issues=[];
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')issues.push('['+m.type()+'] '+m.text().slice(0,400))});page.on('pageerror',e=>issues.push('[pageerror] '+e.message));
try{
 await page.goto(server.resolvedUrls.local[0],{waitUntil:'load'});await page.waitForFunction(()=>window.__TSHD__?.ready===true,null,{timeout:240000});
 const t0=Date.now();await page.click('#btn-start');await page.waitForFunction(()=>window.__TSHD__.state==='playing',null,{timeout:15000});
 const state0=await page.evaluate(()=>{const g=window.__TSHD__;return {hdri:g.modules.sky.hdriLoaded,uHdriMix:g.modules.sky.uniforms.uHdriMix.value,envInt:g.modules.sky.mesh.parent.environmentIntensity,hemi:g.modules.sky.hemi.intensity,sun:g.modules.sky.sun.intensity,reflections:!!g.modules.reflections,smaa:!!g.modules.postfx.smaa,passes:g.modules.postfx.composer.passes.map(p=>p.constructor.name)}});
 await page.keyboard.press('m'); // mute audio for clean automated check (does not affect graphics)
 const roadX=z=>1.4*Math.sin((z+6)*.022)+.4*Math.sin(z*.05+.7);const bikeX=roadX(13.6)-2.36,bikeZ=13.6;
 await page.evaluate(([x,y,z,zz,lat])=>{const g=window.__TSHD__;g.teleport(zz,lat,0,0);g.lookAt(x,y,z)},[bikeX+.2,.72,bikeZ,15.35,-.55]);await page.waitForTimeout(700);await page.keyboard.press('e');
 await page.waitForFunction(()=>window.__TSHD__.state==='memory',null,{timeout:12000});await page.waitForTimeout(3500);
 const mem=await page.evaluate(()=>{const g=window.__TSHD__;return {state:g.state,blend:g.modules.sky.blend,blendTarget:g.modules.sky.blend,hdriMix:g.modules.sky.uniforms.uHdriMix.value,envInt:g.modules.sky.mesh.parent.environmentIntensity,hemi:g.modules.sky.hemi.intensity}});
 await page.screenshot({path:'docs/r8/final/memory_golden_hour.png'});
 await page.keyboard.press(' ');await page.waitForFunction(()=>window.__TSHD__.state==='pausedReturn',null,{timeout:12000});await page.keyboard.press('e'); // not used; just wait state remains
 await page.waitForTimeout(500);
 const back=await page.evaluate(()=>{const g=window.__TSHD__;return {state:g.state,blend:g.modules.sky.blend,hdriMix:g.modules.sky.uniforms.uHdriMix.value,envInt:g.modules.sky.mesh.parent.environmentIntensity,hemi:g.modules.sky.hemi.intensity}});
 console.log(JSON.stringify({startMs:Date.now()-t0,state0,mem,back,issues}));if(issues.length)process.exitCode=1;
}finally{await browser.close();await server.close()}