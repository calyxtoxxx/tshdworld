// TSHDWORLD Master Material Library
// Loads scanned CC0 PBR texture sets (Poly Haven) from /assets/textures lazily and exposes
// world-scaled, cached MeshStandardMaterials. Geometry UVs are expected in METRES; the library
// converts to repeat = 1 / scanned tile size using each texture's real-world size.
//
// Efficiency model (2026-12 revision):
//  - `load()` reads manifest.json ONLY (no image/GPU uploads) and preloads the texture sets the
//    calling scene actually needs (`preload: 'scene01'` default, 'all', 'none' or id array).
//  - Any other set is loaded on demand: `get(id)` works synchronously immediately (material is
//    returned untextured) and upgrades itself in place when `loadSet(id)` resolves; `getAsync(id)`
//    awaits the set first.
//  - Base maps are shared texture objects. Per-material UV transforms reuse the base texture when
//    they equal the scanned tile size, otherwise a transform variant is created once and shared by
//    every material with the same transform (cache key id:map:repeat/offset/rotation).
//  - `disposeSet(id)`, `disposeMaterial(mat)`, `disposeAll()`, `releaseUnused(usedIds)` free GPU
//    resources; stats report loaded sets, texture objects and estimated GPU bytes.
import * as THREE from 'three';

const BASE = () => (import.meta.env && import.meta.env.BASE_URL) || './';

// Texture sets used by Scene 01 + the architecture kit. Everything else stays lazy/offline.
export const SCENE01_PRELOAD = [
  'asphalt_02', 'asphalt_06', 'brushed_concrete', 'concrete_floor_worn_001', 'concrete_block_wall_03',
  'white_plaster_rough_01', 'worn_plaster_wall', 'grey_roof_tiles', 'grey_roof_tiles_02',
  'weathered_plank_siding', 'dark_wooden_planks', 'japanese_cedar_planks', 'japanese_wooden_wall',
  'farm_soil', 'grass_ground', 'gravel_road', 'worn_corrugated_iron', 'rusty_painted_metal',
  'painted_metal_shutter', 'rough_linen',
  // R4 additions
  'roof_tiles_14', 'brown_mud_leaves_01', 'leaf_scattered_gravel', 'forest_leaves_04', 'grass_path_3', 'gravel_ground_01',
];

class MaterialLibrary {
  constructor() {
    this.baseUrl = null;
    this.manifest = new Map();
    this.entries = [];
    this.sets = new Map();          // id -> { entry, textures:{}, promise, state }
    this.materials = new Map();     // cache key -> material
    this.materialsById = new Map(); // id -> Set<material>
    this.pending = new Map();       // id -> [{ mat, opts }]
    this.variantTextures = new Map(); // transform key -> Texture
    this.variantsById = new Map();  // id -> Set<Texture>
    this.loaded = false;
    this.loader = null;
    this.anisotropy = 8;
    this.stats = { setsLoaded: 0, setsTotal: 0, textures: 0, baseMaps: 0, variantTextures: 0, bytes: 0, variants: 0 };
  }

  // Fetch the manifest. `preload` controls which sets get their images loaded now.
  async load({ anisotropy = 8, preload = 'scene01' } = {}) {
    this.anisotropy = anisotropy;
    this.baseUrl = BASE();
    this.loader = new THREE.TextureLoader();
    if (!this.loaded) {
      const res = await fetch(this.baseUrl + 'assets/textures/manifest.json');
      if (!res.ok) throw new Error('Material library manifest not found');
      this.entries = await res.json();
      this.manifest.clear(); this.sets.clear();
      for (const e of this.entries) {
        this.manifest.set(e.id, e);
        this.sets.set(e.id, { entry: e, textures: {}, promise: null, state: 'idle' });
      }
      for (const e of this.entries) e.textures = this.sets.get(e.id).textures;
      this.stats.setsTotal = this.entries.length;
      this.loaded = true;
    }
    let ids = [];
    if (preload === 'all') ids = this.entries.map((e) => e.id);
    else if (Array.isArray(preload)) ids = preload.filter((id) => this.manifest.has(id));
    else if (preload === 'scene01') ids = SCENE01_PRELOAD.filter((id) => this.manifest.has(id));
    await Promise.allSettled(ids.map((id) => this.loadSet(id)));
    return this;
  }

  // Loads (once) the base maps of one texture set. Safe to call repeatedly / concurrently.
  loadSet(id) {
    const s = this.sets.get(id);
    if (!s) return Promise.reject(new Error('Unknown texture set: ' + id));
    if (s.state === 'ready') return Promise.resolve(s);
    if (s.promise) return s.promise;
    s.state = 'loading';
    const e = s.entry;
    const jobs = [];
    for (const [map, info] of Object.entries(e.maps)) {
      if (map === 'disp') continue; // displacement maps stay in the source archive (not shipped)
      const url = this.baseUrl + 'assets/textures/' + id + '/' + info.file;
      jobs.push(new Promise((resolve, reject) => {
        this.loader.load(url, (tex) => {
          tex.colorSpace = map === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = this.anisotropy;
          tex.name = id + '_' + map;
          tex.userData.libraryId = id;
          tex.userData.mapKind = map;
          const tile = this.tileSize(id);
          tex.repeat.set(1 / tile[0], 1 / tile[1]);
          tex.needsUpdate = true;
          s.textures[map] = tex;
          resolve(tex);
        }, undefined, (err) => reject(err));
      }));
    }
    s.promise = Promise.all(jobs).then(() => {
      s.state = 'ready';
      this._countStats();
      this._resolvePending(id);
      return s;
    }).catch((err) => {
      s.state = 'error'; s.promise = null;
      console.warn('[materials] failed to load set', id, err && err.message);
      this._resolvePending(id);
      throw err;
    });
    return s.promise;
  }

  async ensure(ids) {
    await Promise.allSettled((ids || []).map((id) => this.loadSet(id)));
    return this;
  }

  _countStats() {
    let setsLoaded = 0, base = 0, bytes = 0, gpuBytes = 0;
    for (const s of this.sets.values()) {
      if (s.state === 'ready') {
        setsLoaded++;
        for (const [map, t] of Object.entries(s.textures)) {
          base++;
          const info = s.entry.maps[map];
          bytes += (info && info.bytes) || 0;
          const img = t.image;
          if (img && img.width) gpuBytes += Math.ceil(img.width * img.height * 4 * 1.333); // RGBA + mip chain
        }
      }
    }
    this.stats.setsLoaded = setsLoaded;
    this.stats.baseMaps = base;
    this.stats.textures = base + this.variantTextures.size;
    this.stats.variantTextures = this.variantTextures.size;
    this.stats.bytes = bytes;
    this.stats.variants = this.variantTextures.size;
    this.stats.gpuEstimateMB = +(gpuBytes / 1048576).toFixed(1); // unique sources; clones share GPU memory in r188
    this.stats.cpuTextureObjects = base + this.variantTextures.size;
  }

  _resolvePending(id) {
    const list = this.pending.get(id);
    if (!list || !list.length) return;
    this.pending.delete(id);
    for (const item of list) {
      try { this._applyMaps(item.mat, id, item.opts); } catch (err) { console.warn('[materials] deferred map apply failed', id, err); }
    }
  }

  has(id) { return this.manifest.has(id); }
  info(id) { return this.manifest.get(id) || null; }
  isLoaded(id) { const s = this.sets.get(id); return !!(s && s.state === 'ready'); }

  // Physical tile size in metres for a texture (from scanned dimensions, fallback 2 m).
  tileSize(id, override) {
    if (override) return override;
    const e = this.manifest.get(id);
    if (e && e.dimensions_mm && e.dimensions_mm[0] > 0) return [e.dimensions_mm[0] / 1000, e.dimensions_mm[1] / 1000];
    return [2, 2];
  }

  // Returns a cached MeshStandardMaterial. Options:
  //  tile: number|[x,y] override tile size in metres (default: scanned physical size)
  //  tint: hex colour multiplier (default white)
  //  roughness / metalness: multipliers on the ARM texture channels (default 1)
  //  normalScale, aoIntensity, env, vertexColors, roughnessClampMin/Max, repeatX/Y, offsetX/Y, rotation,
  //  side, transparent, opacity, alphaTest, polygonOffset, emissive, emissiveIntensity, clearcoat
  get(id, opts = {}) {
    if (!this.manifest.has(id)) {
      console.warn('[materials] unknown texture id', id);
      return new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.9 });
    }
    const key = id + '|' + JSON.stringify(opts);
    if (this.materials.has(key)) return this.materials.get(key);
    const mat = this._build(id, opts);
    mat.name = id + (opts.tint ? '_' + opts.tint.toString(16) : '');
    mat.userData.libraryId = id;
    this.materials.set(key, mat);
    if (!this.materialsById.has(id)) this.materialsById.set(id, new Set());
    this.materialsById.get(id).add(mat);
    return mat;
  }

  // Async convenience: waits for the texture set, then returns the cached material.
  async getAsync(id, opts = {}) {
    if (!this.manifest.has(id)) return this.get(id, opts);
    await this.loadSet(id);
    return this.get(id, opts);
  }

  // Fresh (uncached) instance for materials that need per-object animation.
  clone(id, opts = {}) {
    const mat = this._build(id, opts);
    mat.userData.libraryId = id;
    if (!this.materialsById.has(id)) this.materialsById.set(id, new Set());
    this.materialsById.get(id).add(mat);
    return mat;
  }

  // Returns a shared Texture for (id, map) with the requested UV transform. Variants are cached.
  _texFor(id, map, opts) {
    const s = this.sets.get(id);
    const base = s && s.textures[map];
    if (!base) return null;
    const tile = this.tileSize(id, opts.tile);
    const tileX = Array.isArray(tile) ? tile[0] : tile;
    const tileY = Array.isArray(tile) ? tile[1] : tile;
    const rx = (1 / tileX) * (opts.repeatX || 1), ry = (1 / tileY) * (opts.repeatY || 1);
    const ox = opts.offsetX || 0, oy = opts.offsetY || 0, rot = opts.rotation || 0;
    const def = this.tileSize(id);
    const isDefault = Math.abs(rx - 1 / def[0]) < 1e-6 && Math.abs(ry - 1 / def[1]) < 1e-6 && ox === 0 && oy === 0 && rot === 0;
    if (isDefault) return base;
    const key = id + ':' + map + ':' + rx.toFixed(4) + ':' + ry.toFixed(4) + ':' + ox.toFixed(3) + ':' + oy.toFixed(3) + ':' + rot.toFixed(3);
    let t = this.variantTextures.get(key);
    if (!t) {
      t = base.clone();
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry); t.offset.set(ox, oy); t.rotation = rot;
      t.anisotropy = this.anisotropy;
      t.userData.libraryId = id; t.userData.mapKind = map + '_variant';
      t.needsUpdate = true;
      this.variantTextures.set(key, t);
      if (!this.variantsById.has(id)) this.variantsById.set(id, new Set());
      this.variantsById.get(id).add(t);
      this.stats.variantTextures = this.variantTextures.size;
      this.stats.variants = this.variantTextures.size;
      this.stats.textures = this.stats.baseMaps + this.variantTextures.size;
      this.stats.cpuTextureObjects = this.stats.textures;
    }
    return t;
  }

  _applyMaps(mat, id, opts) {
    const map = this._texFor(id, 'diff', opts);
    const normalMap = this._texFor(id, 'nor_gl', opts);
    const arm = this._texFor(id, 'arm', opts);
    mat.map = map;
    mat.normalMap = normalMap;
    mat.roughnessMap = arm; mat.metalnessMap = arm; mat.aoMap = arm;
    if (opts.roughnessClampMax != null || opts.roughnessClampMin != null) {
      const clamped = clampArmGreen(arm, opts.roughnessClampMin ?? 0, opts.roughnessClampMax ?? 1, id + ':' + (opts.roughnessClampMin ?? 0) + ':' + (opts.roughnessClampMax ?? 1));
      if (clamped) { mat.roughnessMap = clamped; mat.metalnessMap = arm; }
    }
    mat.needsUpdate = true;
  }

  _build(id, opts) {
    const s = this.sets.get(id);
    const ready = !!(s && s.state === 'ready');
    const ns = opts.normalScale ?? 1.0;
    const params = {
      roughness: typeof opts.roughness === 'number' ? opts.roughness : 1.0,
      metalness: typeof opts.metalness === 'number' ? opts.metalness : 1.0,
      aoMapIntensity: opts.aoIntensity ?? 1.0,
      envMapIntensity: opts.env ?? 0.7,
      color: opts.tint ?? 0xffffff,
      vertexColors: !!opts.vertexColors,
      side: opts.side ?? THREE.FrontSide,
      normalScale: new THREE.Vector2(ns, ns),
    };
    if (opts.transparent) { params.transparent = true; params.opacity = opts.opacity ?? 1; }
    if (opts.alphaTest != null) params.alphaTest = opts.alphaTest;
    if (opts.polygonOffset) { params.polygonOffset = true; params.polygonOffsetFactor = -1; params.polygonOffsetUnits = -1; }
    if (opts.emissive != null) { params.emissive = new THREE.Color(opts.emissive); params.emissiveIntensity = opts.emissiveIntensity ?? 1; }
    const Ctor = opts.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    if (opts.clearcoat) { params.clearcoat = opts.clearcoat; params.clearcoatRoughness = opts.clearcoatRoughness ?? 0.2; }
    const mat = new Ctor(params);
    if (opts.macro) applyMacroVariation(mat, opts.macro);
    if (ready) {
      this._applyMaps(mat, id, opts);
    } else if (s) {
      // Lazy path: return now, upgrade when the set arrives.
      if (!this.pending.has(id)) this.pending.set(id, []);
      this.pending.get(id).push({ mat, opts: { ...opts } });
      this.loadSet(id).catch(() => {});
    }
    return mat;
  }

  // ---- disposal management -----------------------------------------------------
  disposeMaterial(mat) {
    if (!mat) return;
    const id = mat.userData && mat.userData.libraryId;
    if (id && this.materialsById.has(id)) this.materialsById.get(id).delete(mat);
    mat.dispose();
  }

  // Disposes base maps + transform variants + cached materials of one texture set.
  disposeSet(id) {
    const s = this.sets.get(id);
    if (!s) return;
    for (const t of Object.values(s.textures)) { try { t.dispose(); } catch (e) { /* ignore */ } }
    const vars = this.variantsById.get(id);
    if (vars) { for (const t of vars) { try { t.dispose(); } catch (e) { /* ignore */ } } this.variantsById.delete(id); }
    for (const [k, t] of this.variantTextures) if (t.userData && t.userData.libraryId === id) this.variantTextures.delete(k);
    const mats = this.materialsById.get(id);
    if (mats) { for (const m of mats) { try { m.dispose(); } catch (e) { /* ignore */ } } this.materialsById.delete(id); }
    for (const [k, m] of this.materials) if (m.userData && m.userData.libraryId === id) this.materials.delete(k);
    s.textures = {}; s.entry.textures = s.textures; s.state = 'idle'; s.promise = null;
    this.pending.delete(id);
    this._countStats();
  }

  // Frees every set that is not in `usedIds` (e.g. switching from Scene 01 to another environment).
  releaseUnused(usedIds) {
    const keep = new Set(usedIds);
    for (const id of this.sets.keys()) if (!keep.has(id)) this.disposeSet(id);
    return [...keep].filter((id) => this.manifest.has(id));
  }

  disposeAll() {
    for (const id of [...this.sets.keys()]) this.disposeSet(id);
    this.materials.clear();
    this.stats.gpuEstimateMB = 0;
  }

  summary() {
    return this.entries.map((e) => ({ id: e.id, name: e.name, tileM: this.tileSize(e.id), maps: Object.keys(e.maps), license: e.license, source: e.source, loaded: this.isLoaded(e.id) }));
  }
}

// Low-cost world-space macro variation injected into a material (breaks visible texture tiling on
// roofs, plaster, block walls, asphalt, etc. without extra textures). opts:
//  { scale = 0.32 (cycles per metre), contrast = 0.12, rough = 0.10, moss = 0.0 (0..1), streak = 0.0, warm = 0.0 }
function applyMacroVariation(mat, opts) {
  const o = Object.assign({ scale: 0.32, contrast: 0.12, rough: 0.10, moss: 0.0, streak: 0.0, warm: 0.0 }, typeof opts === 'object' ? opts : {});
  const key = 'tshd-macro-v1:' + [o.scale, o.contrast, o.rough, o.moss, o.streak, o.warm].join(',');
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prev === 'function' && prev !== THREE.Material.prototype.onBeforeCompile) prev(shader, renderer);
    shader.uniforms.uMacro = { value: new THREE.Vector4(o.scale, o.contrast, o.rough, o.moss) };
    shader.uniforms.uMacro2 = { value: new THREE.Vector4(o.streak, o.warm, 0, 0) };
    const noiseGLSL = `
      varying vec3 vMacroW;
      float mHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float mNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(mHash(i), mHash(i + vec2(1.0, 0.0)), u.x), mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), u.x), u.y); }
      float mFbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * mNoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.875; }
    `;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMacroW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vMacroW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uMacro;\nuniform vec4 uMacro2;\n' + noiseGLSL)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float mS = uMacro.x;
          float mA = mFbm(vMacroW.xz * mS + vec2(3.1, 7.7));
          float mB = mFbm(vMacroW.xy * mS * 1.7 + vec2(11.3, 1.9));
          float mC = (mNoise(vMacroW.xz * 0.9) * 0.6 + mNoise(vMacroW.xz * 3.1 + 5.0) * 0.4) * smoothstep(0.0, 0.6, uMacro2.x);
          float mf = (mA * 0.55 + mB * 0.30 + mC * 0.25) - 0.5;
          diffuseColor.rgb *= 1.0 + mf * 2.0 * uMacro.y;
          // vertical rain streaks / weathering bands
          float mStreak = mFbm(vec2(vMacroW.x * 2.3 + vMacroW.z * 1.7, vMacroW.y * 0.35)) - 0.5;
          diffuseColor.rgb *= 1.0 - mStreak * uMacro2.x * 0.22;
          // optional moss/algae/weather tint collected in low-frequency damp zones
          float mMoss = smoothstep(0.52, 0.86, mFbm(vMacroW.xz * mS * 0.7 + vec2(41.0, 13.0))) * uMacro.w;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.80, 0.88, 0.72), mMoss * 0.55);
          // optional warm sun-bleaching drift
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.05, 1.0, 0.93), clamp(mf * 1.2 + 0.5, 0.0, 1.0) * uMacro2.y);
        }`);
  };
  mat.customProgramCacheKey = () => key;
}

// ARM roughness (green channel) clamp. Variants are cached per (texture, lo, hi) so shared.
const clampCache = new Map();
function clampArmGreen(tex, lo, hi, cacheKey) {
  if (!tex) return null;
  if (!clampCache.has(cacheKey)) {
    try {
      const img = tex.image;
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height);
      const a = d.data;
      const loB = Math.round(lo * 255), hiB = Math.round(hi * 255);
      for (let i = 0; i < a.length; i += 4) { const g = a[i + 1]; a[i + 1] = g < loB ? loB : g > hiB ? hiB : g; }
      ctx.putImageData(d, 0, 0);
      const out = new THREE.CanvasTexture(c);
      out.colorSpace = THREE.NoColorSpace;
      out.wrapS = out.wrapT = THREE.RepeatWrapping;
      out.anisotropy = tex.anisotropy;
      out.userData.libraryId = tex.userData.libraryId; out.userData.mapKind = 'arm_clamped';
      clampCache.set(cacheKey, out);
    } catch (e) { console.warn('[materials] clamp failed', e); clampCache.set(cacheKey, null); }
  }
  const t = clampCache.get(cacheKey);
  if (!t) return null;
  t.repeat.copy(tex.repeat); t.offset.copy(tex.offset); t.rotation = tex.rotation;
  t.needsUpdate = true;
  return t;
}

export const Materials = new MaterialLibrary();