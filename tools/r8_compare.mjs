import { chromium } from 'playwright-core';
import fs from 'node:fs';import path from 'node:path';
const dir='docs/r8/compare';fs.mkdirSync(dir,{recursive:true});
const chrome='C:/Users/ADMIN/AppData/Local/ms-playwright/chromium-1260/chrome-win64/chrome.exe';
const browser=await chromium.launch({executablePath:chrome,headless:true});
const page=await browser.newPage({viewport:{width:1600,height:800},deviceScaleFactor:1});
const b64=p=>'data:image/png;base64,'+fs.readFileSync(p).toString('base64');
async function sheet(name,rows){const html=`<style>*{box-sizing:border-box}body{margin:0;background:#101214;color:#fff;font:15px Arial}table{width:100%;border-collapse:collapse}td,th{border:1px solid #444;padding:5px;vertical-align:top}th{background:#292b2f}img{display:block;width:100%;height:auto}td{width:50%}h3{margin:0 0 6px;padding:8px;background:#24272b;font-size:17px}</style><table><tr><th>${name} — R7 baseline</th><th>R8 graphics pipeline</th></tr>${rows.map(([label,a,b])=>`<tr><td colspan="2"><h3>${label}</h3></td></tr><tr><td><img src="${b64(a)}"></td><td><img src="${b64(b)}"></td></tr>`).join('')}</table>`;await page.setContent(html);await page.screenshot({path:path.join(dir,name+'.png'),fullPage:true});}
await sheet('houseC_r7_vs_r8',[
 ['House C wide yard','docs/r7/final/yardC_wide.png','docs/r8/final/yardC_wide.png'],
 ['House C facade','docs/r7/final/houseC_facade.png','docs/r8/final/houseC_facade.png'],
 ['Entrance, wall and window close-up','docs/r7/final/yardC_ground.png','docs/r8/final/yardC_ground.png'],
 ['House C from wall side','docs/r7/final/yardC_from_wall.png','docs/r8/final/yardC_from_wall.png'],
 ['Roof close-up','docs/r7/final/roof_close.png','docs/r8/final/roof_close.png'],
]);
await sheet('keyaki_woodland_r7_vs_r8',[
 ['Keyaki canopy','docs/r7/final/canopy_leaves.png','docs/r8/final/canopy_leaves.png'],
 ['Keyaki trunk and roots','docs/r7/final/trunk_base.png','docs/r8/final/trunk_base.png'],
 ['Woodland / treeline','docs/r7/final/treeline.png','docs/r8/final/treeline.png'],
]);
await browser.close();