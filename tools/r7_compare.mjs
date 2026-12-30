import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
const dir='docs/r7/compare';fs.mkdirSync(dir,{recursive:true});
const chrome='C:/Users/ADMIN/AppData/Local/ms-playwright/chromium-1260/chrome-win64/chrome.exe';
const browser=await chromium.launch({executablePath:chrome,headless:true});
const page=await browser.newPage({viewport:{width:1600,height:800},deviceScaleFactor:1});
const b64=p=>'data:image/png;base64,'+fs.readFileSync(p).toString('base64');
async function sheet(name,rows){
 const html=`<style>*{box-sizing:border-box}body{margin:0;background:#111;color:#fff;font:15px Arial}table{width:100%;border-collapse:collapse}td,th{border:1px solid #444;padding:5px;vertical-align:top}th{background:#292b2f}img{display:block;width:100%;height:auto}td{width:50%}h3{margin:0 0 6px;padding:8px;background:#24272b;font-size:17px}</style><table><tr><th>${name} — R6 / prior baseline</th><th>R7 candidate</th></tr>${rows.map(([label,a,b])=>`<tr><td colspan="2"><h3>${label}</h3></td></tr><tr><td><img src="${b64(a)}"></td><td><img src="${b64(b)}"></td></tr>`).join('')}</table>`;
 await page.setContent(html);await page.screenshot({path:path.join(dir,name+'.png'),fullPage:true});
}
await sheet('houseC_r6_vs_r7',[
 ['House C wide yard','docs/r6/integrated/yardC_wide.png','docs/r7/final/yardC_wide.png'],
 ['House C facade','docs/r6/integrated/houseC_facade.png','docs/r7/final/houseC_facade.png'],
 ['Entrance, wall and window close-up','docs/r6/integrated/yardC_ground.png','docs/r7/final/yardC_ground.png'],
 ['House C front from wall side','docs/r6/integrated/yardC_from_wall.png','docs/r7/final/yardC_from_wall.png'],
 ['Ground to road transition','docs/r6/integrated/ground_transition.png','docs/r7/final/ground_transition.png'],
]);
await sheet('keyaki_woodland_r6_vs_r7',[
 ['Keyaki canopy close-up','docs/r6/current-baseline/canopy_leaves.png','docs/r7/final/canopy_leaves.png'],
 ['Keyaki trunk and root flare','docs/r6/current-baseline/trunk_base.png','docs/r7/final/trunk_base.png'],
 ['Woodland / treeline','docs/r6/current-baseline/treeline.png','docs/r7/final/treeline.png'],
]);
await sheet('roof_r5base_vs_r7',[
 ['House C roof close-up (R5 pre-roof baseline vs R7 current)','docs/r5/roof-pass/baseline-close/houseC_roof_close.png','docs/r7/final/roof_close.png'],
]);
await browser.close();