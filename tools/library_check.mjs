// Runtime verification of the reusable asset libraries (lazy loading, shared textures, safe variants, instancing, disposal).
// Usage: node tools/library_check.mjs   -> prints JSON report and writes docs/library_check.json
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = process.env.PLAYWRIGHT_CHROMIUM || 'C:\\Users\\ADMIN\\AppData\\Local\\ms-playwright\\chromium-1260\\chrome-win64\\chrome.exe';
const server = await preview({ root: process.cwd(), preview: { port: 4189, host: '127.0.0.1', strictPort: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const issues = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push('[' + m.type() + '] ' + m.text().slice(0, 200)); });
page.on('pageerror', (e) => issues.push('PAGEERR ' + e.message));
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction(() => window.__TSHD__ && window.__TSHD__.ready === true, null, { timeout: 240000 });

const report = await page.evaluate(async () => {
  const { materials: M, models: Mo } = window.__TSHD__.library;
  const out = {};
  out.catalogue = { textureSets: M.entries.length, modelSlots: Mo.entries.length, textureSetsLoadedAtBoot: M.stats.setsLoaded, gpuEstimateMB: M.stats.gpuEstimateMB, sourceMB: +(M.stats.bytes / 1048576).toFixed(1), lazySets: M.entries.filter((e) => !M.isLoaded(e.id)).map((e) => e.id) };
  // 1) lazy load + disposal of a set that Scene 01 does not use
  const before = { loaded: M.stats.setsLoaded, base: M.stats.baseMaps };
  const mat = await M.getAsync('worn_asphalt', { tile: 2.0, tint: 0xdddddd });
  const afterLoad = { loaded: M.stats.setsLoaded, base: M.stats.baseMaps, hasMap: !!mat.map };
  M.disposeSet('worn_asphalt');
  const afterDispose = { loaded: M.stats.setsLoaded, base: M.stats.baseMaps, isLoaded: M.isLoaded('worn_asphalt') };
  out.lazyLoadAndDispose = { before, afterLoad, afterDispose };
  // 2) shared texture resources: base maps are reused, transform variants are cached
  const a = M.get('asphalt_02', { vertexColors: true });
  const aRef = M.get('asphalt_02', { vertexColors: true });
  out.textureSharing = { cachedMaterialSameObject: a === aRef, baseTextureSharedByDefaultTransform: a.map === M.sets.get('asphalt_02').textures.diff };
  const vBefore = M.stats.variants;
  const v1 = M.get('asphalt_02', { tile: 2.1, offsetX: 0.37, roughness: 0.9 });
  const v2 = M.get('asphalt_02', { tile: 2.1, offsetX: 0.37, roughness: 0.9 });
  out.variantCache = { variantsBefore: vBefore, variantsAfter: M.stats.variants, delta: M.stats.variants - vBefore, variantMaterialCached: v1 === v2, variantTextureShared: v1.map === v2.map, variantTextureIsClone: v1.map !== a.map, cpuTextureObjects: M.stats.cpuTextureObjects };
  // 3) releaseUnused: dispose a non-scene set after forcing it loaded
  await M.loadSet('sakura_bark');
  const used = M.summary().filter((s) => s.id !== 'sakura_bark' && M.isLoaded(s.id)).map((s) => s.id);
  const released = M.releaseUnused(used);
  out.releaseUnused = { kept: released.length, sakuraBarkLoadedAfter: M.isLoaded('sakura_bark') };
  // 4) safe material variants + instancing + disposal
  await Mo.loadModel('tree_small_02', 2);
  const srcMat = [...Mo.cache.values()].find((c) => c.slot === 'tree_small_02' && c.lod === 2).root.getObjectByProperty('isMesh', true).material;
  const origColor = srcMat.color.getHex();
  const rec = Mo.materialVariant('tree_small_02', 2, 'check-green', (m) => { m.color.setHex(0x22ff44); m.userData.touched = true; });
  const variantMat = rec.list[0];
  out.safeVariants = { variants: Mo.stats.variants, variantIsClone: variantMat !== srcMat, originalUntouched: srcMat.color.getHex() === origColor && !srcMat.userData.touched, variantTouched: variantMat.color.getHex() === 0x22ff44 };
  const transforms = [{ x: 0, y: 0, z: 0, yaw: 0.3, s: 2 }, { x: 2, y: 0, z: 0, yaw: 1.2, s: 1.5 }, { x: -2, y: 0, z: 1, yaw: 2.1, s: 1.8 }];
  const inst = await Mo.createInstanced('tree_small_02', { lod: 2, transforms, castShadow: false, materialVariant: { key: 'check-green', setup: (m) => { m.color.setHex(0x22ff44); } } });
  out.instancing = { count: inst.count, meshes: inst.meshes.length, triangles: inst.triangles, allInstancedMesh: inst.meshes.every((m) => m.isInstancedMesh), usesVariantMaterial: inst.meshes.some((m) => m.material === variantMat) };
  const loadedBefore = Mo.stats.loadedModels;
  Mo.dispose('tree_small_02', 2);
  out.disposal = { loadedModelsBefore: loadedBefore, loadedModelsAfter: Mo.stats.loadedModels, variantsAfter: Mo.stats.variants, cacheStillHasSlotLod2: [...Mo.cache.values()].some((c) => c.slot === 'tree_small_02' && c.lod === 2) };
  Mo.clearVariants();
  out.finalStats = { materials: M.stats, models: Mo.stats };
  return out;
});
report.issues = issues;
fs.writeFileSync(path.resolve('docs/library_check.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 1));
await browser.close();
await server.close();