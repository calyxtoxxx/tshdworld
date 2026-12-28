// TSHDWORLD Model Library
// Loads optimised GLB assets (Meshopt + WebP, optional Draco) from /assets/models with LOD select,
// GPU instancing helpers, safe per-use material variants and disposal management.
//
// Public API used by Scene 01 and future environments:
//   await Models.load()                                  -> reads manifest.json
//   Models.info(slot) / Models.lods(slot)                -> metadata / LOD list
//   await Models.loadModel(slot, lod = 0)                -> cached source THREE.Group (shared, do not mutate)
//   await Models.instantiate(slot, { lod, castShadow, receiveShadow, materialVariant })
//   await Models.createInstanced(slot, { lod, transforms, castShadow, receiveShadow, materialVariant, name })
//   Models.materialVariant(slot, lod, key, setupFn)      -> cached cloned materials for safe patching
//   Models.safeMaterials(root)                           -> Map(origMat -> cloned) without touching cache
//   Models.dispose(slot, lod?) / Models.disposeAll() / Models.clearVariants()
//
// materialVariant: { key: string, setup(materialClone, originalMaterial, meshName) }
//  - clones the GLB materials once per (slot, lod, key), shared by every instance using that variant,
//    while geometry & textures stay shared. The cached GLB materials are never mutated.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const BASE = () => (import.meta.env && import.meta.env.BASE_URL) || './';

class ModelLibrary {
  constructor() {
    this.manifest = new Map();
    this.entries = [];
    this.cache = new Map();          // file -> { root, gltf, slot, lod, file }
    this.variants = new Map();       // slot:lod:key -> { materials: Map(orig->clone), list: [] }
    this.failed = new Set();
    this.loader = null;
    this.dracoLoader = null;
    this.loaded = false;
    this.stats = { loadedModels: 0, cachedTriangles: 0, variants: 0, instances: 0 };
  }

  async load() {
    if (this.loaded) return this;
    const base = BASE();
    const res = await fetch(base + 'assets/models/manifest.json');
    if (!res.ok) throw new Error('Model library manifest not found');
    const data = await res.json();
    this.entries = data.models || data;
    this.manifest.clear();
    for (const e of this.entries) this.manifest.set(e.slot, e);
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    const draco = new DRACOLoader();
    draco.setDecoderPath(base + 'libs/draco/');
    this.loader.setDRACOLoader(draco);
    this.dracoLoader = draco;
    this.loaded = true;
    return this;
  }

  has(slot) { return this.manifest.has(slot); }
  info(slot) { return this.manifest.get(slot) || null; }
  lods(slot) { const e = this.manifest.get(slot); return e ? e.lods : []; }

  // Loads and caches a GLTF scene for a slot + lod index (0 = highest detail).
  async loadModel(slot, lod = 0) {
    const e = this.manifest.get(slot);
    if (!e) throw new Error('Unknown model slot: ' + slot);
    const l = e.lods[Math.min(Math.max(0, lod), e.lods.length - 1)];
    const key = l.file;
    if (this.cache.has(key)) return this.cache.get(key).root;
    const url = BASE() + 'assets/models/' + slot + '/' + l.file;
    const gltf = await this.loader.loadAsync(url);
    const root = gltf.scene || gltf.scenes[0];
    root.userData.librarySlot = slot;
    root.userData.lod = lod;
    root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        if (o.material) {
          o.material.envMapIntensity = e.envIntensity ?? 0.5;
          o.material.userData = o.material.userData || {};
          o.material.userData.librarySlot = slot;
          o.material.userData.sharedAsset = true; // marker: do not mutate cached GLB materials
        }
      }
    });
    this.cache.set(key, { root, gltf, slot, lod, file: l.file });
    this.stats.loadedModels = this.cache.size;
    this._countTris();
    return root;
  }

  _countTris() {
    let tris = 0;
    for (const c of this.cache.values()) {
      c.root.traverse((o) => {
        if (o.isMesh && o.geometry) {
          const g = o.geometry;
          tris += Math.round((g.index ? g.index.count : g.attributes.position.count) / 3);
        }
      });
    }
    this.stats.cachedTriangles = tris;
  }

  // Returns cached cloned materials for a variant key; setupFn runs once per cloned material.
  materialVariant(slot, lod, key, setupFn) {
    const vKey = slot + ':' + lod + ':' + key;
    if (this.variants.has(vKey)) return this.variants.get(vKey);
    const rec = { materials: new Map(), list: [], pending: [] };
    this.variants.set(vKey, rec); // placeholder so concurrent callers share it
    const src = this.cache.get(this._fileFor(slot, lod)) || [...this.cache.values()].find((c) => c.slot === slot && c.lod === lod);
    if (!src) { this.variants.delete(vKey); throw new Error('materialVariant: model not loaded: ' + slot + ' lod ' + lod); }
    src.root.updateMatrixWorld(true);
    src.root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const orig = o.material;
      if (rec.materials.has(orig)) return;
      const clone = orig.clone();
      clone.userData = { ...(orig.userData || {}), sharedAsset: false, variantOf: orig.name || orig.uuid, variantKey: vKey };
      if (setupFn) setupFn(clone, orig, o.name || '');
      rec.materials.set(orig, clone);
      rec.list.push(clone);
    });
    rec.pending = rec.list;
    this.stats.variants = this.variants.size;
    return rec;
  }

  _fileFor(slot, lod) {
    const e = this.manifest.get(slot);
    if (!e) return null;
    const l = e.lods[Math.min(Math.max(0, lod), e.lods.length - 1)];
    return l ? l.file : null;
  }

  // Clones the materials found under `root` without mutating the cached GLB materials.
  safeMaterials(root) {
    const map = new Map();
    root.traverse((o) => {
      if (o.isMesh && o.material && !map.has(o.material)) map.set(o.material, o.material.clone());
    });
    return map;
  }

  // Returns a cloned instance (shared geometry + materials unless a materialVariant is supplied).
  async instantiate(slot, { lod = 0, castShadow = true, receiveShadow = true, materialVariant = null, name = null } = {}) {
    const src = await this.loadModel(slot, lod);
    const obj = src.clone(true);
    let rec = null;
    if (materialVariant) rec = this.materialVariant(slot, lod, materialVariant.key, materialVariant.setup);
    obj.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = castShadow; o.receiveShadow = receiveShadow;
        if (rec && rec.materials.has(o.material)) o.material = rec.materials.get(o.material);
      }
    });
    if (name) obj.name = name;
    this.stats.instances++;
    return obj;
  }

  // Builds GPU-instanced meshes for many copies of a slot+LOD. `transforms` is an array of
  // THREE.Matrix4 or plain { x, y, z, yaw?, pitch?, roll?, sx?, sy?, sz?, s? } objects.
  // Returns { group, meshes, count, triangles } — add `group` to the scene.
  async createInstanced(slot, { lod = 0, transforms = [], castShadow = true, receiveShadow = true, materialVariant = null, name = null } = {}) {
    const src = await this.loadModel(slot, lod);
    const count = transforms.length;
    let rec = null;
    if (materialVariant) rec = this.materialVariant(slot, lod, materialVariant.key, materialVariant.setup);
    src.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
    const parts = [];
    src.traverse((o) => { if (o.isMesh && o.geometry) parts.push(o); });
    const group = new THREE.Group();
    group.name = name || (slot + '_instanced_lod' + lod);
    const meshes = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const mats = [];
    for (const it of transforms) {
      if (it && it.isMatrix4) { mats.push(it); continue; }
      if (it && it.matrix) { mats.push(it.matrix); continue; }
      if (it && it.matrixWorld && it.isObject3D) { mats.push(it.matrixWorld); continue; }
      const o = it || {};
      e.set(o.pitch || o.rx || 0, o.yaw || o.ry || 0, o.roll || o.rz || 0, 'YXZ');
      q.setFromEuler(e);
      p.set(o.x || 0, o.y || 0, o.z || 0);
      const sc = o.s ?? 1; s.set((o.sx ?? 1) * sc, (o.sy ?? 1) * sc, (o.sz ?? 1) * sc);
      mats.push(new THREE.Matrix4().compose(p, q, s));
    }
    let tris = 0;
    for (const o of parts) {
      const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      let mat = o.material;
      if (rec && rec.materials.has(mat)) mat = rec.materials.get(mat);
      const geo = o.geometry;
      const partTris = Math.round((geo.index ? geo.index.count : geo.attributes.position.count) / 3);
      tris += partTris * count;
      const im = new THREE.InstancedMesh(geo, mat, count);
      im.name = (name || slot) + '_' + (o.name || 'part') + '_inst';
      im.castShadow = castShadow; im.receiveShadow = receiveShadow;
      im.matrixAutoUpdate = false;
      im.matrix.copy(rel);
      for (let i = 0; i < count; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
      meshes.push(im);
    }
    this.stats.instances += count;
    return { group, meshes, count, triangles: tris };
  }

  // ---- disposal management -----------------------------------------------------
  dispose(slot, lod = null) {
    for (const [file, rec] of [...this.cache]) {
      if (rec.slot !== slot) continue;
      if (lod != null && rec.lod !== lod) continue;
      rec.root.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
            if (m[k] && m[k].dispose) m[k].dispose();
          }
          m.dispose();
        }
      });
      this.cache.delete(file);
    }
    for (const [k, rec] of [...this.variants]) {
      if (!k.startsWith(slot + ':')) continue;
      for (const m of rec.list) m.dispose();
      this.variants.delete(k);
    }
    this.stats.loadedModels = this.cache.size;
    this.stats.variants = this.variants.size;
    this._countTris();
  }

  clearVariants() {
    for (const rec of this.variants.values()) for (const m of rec.list) m.dispose();
    this.variants.clear();
    this.stats.variants = 0;
  }

  disposeAll() {
    for (const slot of new Set([...this.cache.values()].map((c) => c.slot))) this.dispose(slot);
    this.cache.clear(); this.variants.clear();
    this.stats.loadedModels = 0; this.stats.variants = 0; this.stats.cachedTriangles = 0;
  }

  // Loads every slot referenced by a scene description list: [{slot, lod}]
  async preload(list) {
    const seen = new Set();
    for (const it of list) { const k = it.slot + ':' + (it.lod ?? 0); if (seen.has(k)) continue; seen.add(k); try { await this.loadModel(it.slot, it.lod ?? 0); } catch (e) { console.warn('[models] preload failed', k, e && e.message); } }
    return this;
  }

  summary() {
    return this.entries.map((e) => ({ slot: e.slot, name: e.name, license: e.license, source: e.source, lods: e.lods.map((l) => ({ file: l.file, tris: l.triangles, kb: Math.round((l.bytes || 0) / 1024) })) }));
  }
}

export const Models = new ModelLibrary();