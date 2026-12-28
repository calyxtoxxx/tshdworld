// TSHDWORLD Master Material Library
// Loads scanned CC0 PBR texture sets (Poly Haven) from /assets/textures and exposes
// world-scaled, cached MeshStandardMaterials. Geometry UVs are expected in METRES;
// the library converts to repeat = 1 / tile size using each texture's real-world size.
import * as THREE from 'three';

const BASE = () => (import.meta.env && import.meta.env.BASE_URL) || './';

class MaterialLibrary {
  constructor() {
    this.manifest = new Map();
    this.entries = [];
    this.pending = new Map();
    this.materials = new Map();
    this.loaded = false;
    this.loader = null;
    this.anisotropy = 8;
    this.stats = { textures: 0, bytes: 0 };
  }

  async load({ anisotropy = 8 } = {}) {
    if (this.loaded) return this;
    this.anisotropy = anisotropy;
    this.loader = new THREE.TextureLoader();
    const base = BASE();
    const res = await fetch(base + 'assets/textures/manifest.json');
    if (!res.ok) throw new Error('Material library manifest not found');
    this.entries = await res.json();
    for (const e of this.entries) this.manifest.set(e.id, e);

    const jobs = [];
    for (const e of this.entries) {
      for (const [map, info] of Object.entries(e.maps)) {
        if (map === 'disp') continue; // displacement maps are kept in the source archive only (not needed for real-time rendering)
        const url = base + 'assets/textures/' + e.id + '/' + info.file;
        jobs.push(this._loadMap(e, map, url).then(() => { this.stats.textures++; this.stats.bytes += info.bytes || 0; }));
      }
    }
    const settled = await Promise.allSettled(jobs);
    const failed = settled.filter((s) => s.status === 'rejected');
    if (failed.length) console.warn('[materials] failed to load', failed.length, 'maps', failed[0].reason && failed[0].reason.message);
    this.loaded = true;
    return this;
  }

  _loadMap(entry, map, url) {
    return new Promise((resolve, reject) => {
      this.loader.load(url, (tex) => {
        const isColor = map === 'diff';
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = this.anisotropy;
        tex.name = entry.id + '_' + map;
        if (!entry.textures) entry.textures = {};
        entry.textures[map] = tex;
        resolve(tex);
      }, undefined, (err) => reject(err));
    });
  }

  has(id) { return this.manifest.has(id); }
  info(id) { return this.manifest.get(id) || null; }

  // Physical tile size in metres for a texture (from scanned dimensions, fallback 2 m).
  tileSize(id, override) {
    if (override) return override;
    const e = this.manifest.get(id);
    if (e && e.dimensions_mm && e.dimensions_mm[0] > 0) {
      return [e.dimensions_mm[0] / 1000, e.dimensions_mm[1] / 1000];
    }
    return [2, 2];
  }

  // Returns a cached MeshStandardMaterial. Options:
  //  tile: number|[x,y] override tile size in metres (default: scanned physical size)
  //  tint: hex colour multiplier (default white)
  //  roughness / metalness: multipliers on the ARM texture channels (default 1)
  //  normalScale, aoIntensity, env, vertexColors, roughnessClamp, key (extra cache key)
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
    return mat;
  }

  // Fresh (uncached) instance for materials that need per-object animation.
  clone(id, opts = {}) {
    const mat = this._build(id, opts);
    mat.userData.libraryId = id;
    return mat;
  }

  _build(id, opts) {
    const e = this.manifest.get(id);
    const tex = e.textures || {};
    const tile = this.tileSize(id, opts.tile);
    const tileX = Array.isArray(tile) ? tile[0] : tile;
    const tileY = Array.isArray(tile) ? tile[1] : tile;
    const rx = 1 / tileX, ry = 1 / tileY;
    const clone = (t) => {
      if (!t) return null;
      const c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx * (opts.repeatX || 1), ry * (opts.repeatY || 1));
      c.offset.set(opts.offsetX || 0, opts.offsetY || 0);
      c.rotation = opts.rotation || 0;
      c.anisotropy = this.anisotropy;
      c.needsUpdate = true;
      return c;
    };
    const map = clone(tex.diff);
    const normalMap = clone(tex.nor_gl);
    const arm = clone(tex.arm);
    const params = {
      map,
      normalMap,
      roughnessMap: arm,
      metalnessMap: arm,
      aoMap: arm,
      aoMapIntensity: opts.aoIntensity ?? 1.0,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: opts.env ?? 0.7,
      color: opts.tint ?? 0xffffff,
      vertexColors: !!opts.vertexColors,
      side: opts.side ?? THREE.FrontSide,
    };
    if (typeof opts.roughness === 'number') params.roughness = opts.roughness;
    if (typeof opts.metalness === 'number') params.metalness = opts.metalness;
    if (opts.roughnessClampMax != null || opts.roughnessClampMin != null) {
      // optional in-place clamp of the roughness channel copy (ARM green)
      params.roughnessMap = clampArmGreen(arm, opts.roughnessClampMin ?? 0, opts.roughnessClampMax ?? 1);
    }
    const ns = opts.normalScale ?? 1.0;
    params.normalScale = new THREE.Vector2(ns, ns);
    if (opts.transparent) { params.transparent = true; params.opacity = opts.opacity ?? 1; }
    if (opts.alphaTest != null) params.alphaTest = opts.alphaTest;
    if (opts.polygonOffset) { params.polygonOffset = true; params.polygonOffsetFactor = -1; params.polygonOffsetUnits = -1; }
    if (opts.emissive != null) { params.emissive = new THREE.Color(opts.emissive); params.emissiveIntensity = opts.emissiveIntensity ?? 1; }
    const mat = new THREE.MeshStandardMaterial(params);
    if (opts.clearcoat) {
      const phys = new THREE.MeshPhysicalMaterial({ ...params, clearcoat: opts.clearcoat, clearcoatRoughness: opts.clearcoatRoughness ?? 0.2 });
      return phys;
    }
    return mat;
  }

  summary() {
    return this.entries.map((e) => ({ id: e.id, name: e.name, tileM: this.tileSize(e.id), maps: Object.keys(e.maps), license: e.license, source: e.source }));
  }
}

function clampArmGreen(tex, lo, hi) {
  // Returns a copy whose green (roughness) channel is clamped. Image data must be readable (same-origin).
  if (!tex) return null;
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
    out.repeat.copy(tex.repeat); out.offset.copy(tex.offset); out.rotation = tex.rotation;
    out.anisotropy = tex.anisotropy;
    out.needsUpdate = true;
    return out;
  } catch (e) { console.warn('[materials] clamp failed', e); return tex; }
}

export const Materials = new MaterialLibrary();