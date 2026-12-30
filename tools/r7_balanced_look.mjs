import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
const out='docs/r7/experiments/look2';fs.mkdirSync(out,{recursive:true});
const chrome=process.env.PLAYWRIGHT_CHROMIUM||'C:/Users/ADMIN/AppData/Local/ms-playwright/chromium-1260/chrome-win64/chrome.exe';
const server=await preview({root:process.cwd(),preview:{host:'127.0.0.1',port:5212,strictPort:true}});
const browser=await chromium.launch({executablePath:chrome,headless:true,args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=d3d11','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({viewport:{width:1600,height:900},deviceScaleFactor:1});const issues=[];
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')issues.push('['+m.type()+'] '+m.text().slice(0,400))});page.on('pageerror',e=>issues.push('[pageerror] '+e.message));
const roadX=z=>1.4*Math.sin((z+6)*.022)+.4*Math.sin(z*.05+.7);
const shots={yardC_wide:[roadX(-31.5)-2.6,2.3,-31,roadX(-38)-12,1.1,-38],houseC_facade:[roadX(-34)+1,1.6,-31,roadX(-38)-8,2.2,-38],yardC_from_wall:[roadX(-41.5)-2.8,2.1,-41,roadX(-39)-11.5,1.0,-39.5]};
const variants={
 baseline:{tm:4,sun:2.45,hemi:1.14,env:1.18,exp:1.01,fog:.00265,radius:5.0,heat:.7,vig:.23,grain:.016,bloom:.07},
 balanced_a:{tm:4,sun:2.85,hemi:.86,env:1.02,exp:1.00,fog:.00225,radius:4.0,heat:.40,vig:.16,grain:.010,bloom:.05},
 balanced_b:{tm:4,sun:3.00,hemi:.78,env:.96,exp:1.02,fog:.00215,radius:3.5,heat:.35,vig:.14,grain:.008,bloom:.04},
 balanced_b_leaves:{tm:4,sun:3.00,hemi:.78,env:.96,exp:1.02,fog:.00215,radius:3.5,heat:.35,vig:.14,grain:.008,bloom:.04,leaves:true},
};
try{
 await page.goto(server.resolvedUrls.local[0],{waitUntil:'load'});await page.waitForFunction(()=>window.__TSHD__?.ready===true,null,{timeout:240000});
 await page.evaluate(()=>{window.__TSHD__.enter();window.__TSHD__.hideUI();window.__TSHD__.setFade(0,'#000');window.__TSHD__.setPresentPreset('present')});await page.waitForTimeout(1200);
 const leafMats=await page.evaluate(()=>{const g=window.__TSHD__,set=new Map();g.modules.vegetation.group.traverse(o=>{if(!o.isMesh||!o.material)return;for(const m of (Array.isArray(o.material)?o.material:[o.material])){const n=(m.name||'').toLowerCase();if(n.includes('leaf')||n.includes('leaves')||n.includes('twig')||n.includes('needle')||n.includes('fern')||n.includes('shrub')||n.includes('grass')){if(!set.has(m))set.set(m,{name:m.name,color:m.color?.getHexString(),type:m.type});}}});return [...set.values()].slice(0,60);});
 const stats={};
 for(const [name,v] of Object.entries(variants)){
  await page.evaluate((v)=>{const g=window.__TSHD__,r=g.modules.postfx.composer.renderer,s=g.modules.sky.mesh.parent,sky=g.modules.sky;r.toneMapping=v.tm;r.toneMappingExposure=v.exp;sky.sun.intensity=v.sun;sky.hemi.intensity=v.hemi;s.environmentIntensity=v.env;sky.fog.density=v.fog;sky.sun.shadow.radius=v.radius;sky.sun.shadow.needsUpdate=true;if(sky.post){sky.post.heat=v.heat;sky.post.vignette=v.vig;sky.post.grain=v.grain;sky.post.bloom=v.bloom;}},v);
  if(v.leaves){await page.evaluate(()=>{const g=window.__TSHD__,seen=new Set();g.modules.vegetation.group.traverse(o=>{if(!o.isMesh||!o.material)return;for(const m of (Array.isArray(o.material)?o.material:[o.material])){if(!m||seen.has(m))continue;const n=(m.name||'').toLowerCase();if(n.includes('leaf')||n.includes('leaves')||n.includes('twig')||n.includes('needle')||n.includes('fern')||n.includes('shrub')||n.includes('grass')){seen.add(m);if(m.color)m.color.multiply({r:0.80,g:0.88,b:0.78});if(m.emissiveIntensity>0.12)m.emissiveIntensity*=0.72;m.needsUpdate=true;}}});});}
  await page.waitForTimeout(700);stats[name]={};
  for(const [shot,cam] of Object.entries(shots)){await page.evaluate(c=>window.__TSHD__.freeCam(...c),cam);await page.waitForTimeout(450);await page.screenshot({path:path.join(out,name+'_'+shot+'.png')});}
  stats[name]=await page.evaluate(()=>{const g=window.__TSHD__,r=g.modules.postfx.composer.renderer,s=g.modules.sky.mesh.parent;return {tm:r.toneMapping,exp:r.toneMappingExposure,sun:g.modules.sky.sun.intensity,hemi:g.modules.sky.hemi.intensity,env:s.environmentIntensity,fog:g.modules.sky.fog.density,post:g.modules.sky.post}});
 }
 console.log(JSON.stringify({leafMats,stats,issues}));if(issues.length)process.exitCode=1;
}finally{await browser.close();await server.close()}