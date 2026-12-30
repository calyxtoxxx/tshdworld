import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
const out='docs/r7/experiments/look';fs.mkdirSync(out,{recursive:true});
const chrome=process.env.PLAYWRIGHT_CHROMIUM||'C:/Users/ADMIN/AppData/Local/ms-playwright/chromium-1260/chrome-win64/chrome.exe';
const server=await preview({root:process.cwd(),preview:{host:'127.0.0.1',port:5210,strictPort:true}});
const browser=await chromium.launch({executablePath:chrome,headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1600,height:900},deviceScaleFactor:1});const issues=[];
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')issues.push('['+m.type()+'] '+m.text().slice(0,400))});page.on('pageerror',e=>issues.push('[pageerror] '+e.message));
const roadX=z=>1.4*Math.sin((z+6)*.022)+.4*Math.sin(z*.05+.7);
const shots={yardC_wide:[roadX(-31.5)-2.6,2.3,-31,roadX(-38)-12,1.1,-38],houseC_facade:[roadX(-34)+1,1.6,-31,roadX(-38)-8,2.2,-38],yardC_ground:[roadX(-34.5)-7,1.15,-33,roadX(-37.5)-10.5,.15,-36.5]};
const variants={
 baseline:{tm:4,sun:2.45,hemi:1.14,env:1.18,exp:1.01,fog:.00265,radius:5.0},
 directional:{tm:4,sun:3.25,hemi:0.62,env:0.86,exp:1.02,fog:.0019,radius:3.0},
 neutral:{tm:7,sun:3.25,hemi:0.62,env:0.86,exp:1.02,fog:.0019,radius:3.0},
 agx:{tm:6,sun:3.25,hemi:0.62,env:0.86,exp:1.03,fog:.0019,radius:3.0},
};
try{
 await page.goto(server.resolvedUrls.local[0],{waitUntil:'load'});await page.waitForFunction(()=>window.__TSHD__?.ready===true,null,{timeout:240000});
 await page.evaluate(()=>{window.__TSHD__.enter();window.__TSHD__.hideUI();window.__TSHD__.setFade(0,'#000');window.__TSHD__.setPresentPreset('present')});await page.waitForTimeout(1200);
 const info=await page.evaluate(()=>{const g=window.__TSHD__,r=g.modules.postfx?.composer?.renderer,s=g.modules.sky.mesh.parent;return {tm:r?.toneMapping,exp:r?.toneMappingExposure,sun:g.modules.sky.sun.intensity,hemi:g.modules.sky.hemi.intensity,env:s.environmentIntensity,fog:g.modules.sky.fog.density,radius:g.modules.sky.sun.shadow.radius}});
 const stats={};
 for(const [name,v] of Object.entries(variants)){
  await page.evaluate((v)=>{const g=window.__TSHD__,r=g.modules.postfx.composer.renderer,s=g.modules.sky.mesh.parent,sky=g.modules.sky;r.toneMapping=v.tm;r.toneMappingExposure=v.exp;sky.sun.intensity=v.sun;sky.hemi.intensity=v.hemi;s.environmentIntensity=v.env;sky.fog.density=v.fog;sky.sun.shadow.radius=v.radius;sky.sun.shadow.needsUpdate=true;},v);
  await page.waitForTimeout(500);stats[name]={};
  for(const [shot,cam] of Object.entries(shots)){
   await page.evaluate(c=>window.__TSHD__.freeCam(...c),cam);await page.waitForTimeout(400);await page.screenshot({path:path.join(out,name+'_'+shot+'.png')});
  }
  stats[name]=await page.evaluate(()=>{const g=window.__TSHD__,r=g.modules.postfx.composer.renderer,s=g.modules.sky.mesh.parent;return {tm:r.toneMapping,exp:r.toneMappingExposure,sun:g.modules.sky.sun.intensity,hemi:g.modules.sky.hemi.intensity,env:s.environmentIntensity,fog:g.modules.sky.fog.density}});
 }
 console.log(JSON.stringify({info,stats,issues}));if(issues.length)process.exitCode=1;
}finally{await browser.close();await server.close()}