// TSHDWORLD Model Library
// Loads optimised GLB assets (Meshopt + WebP) from /assets/models with LOD selection.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const BASE = () => (import.meta.env && import.meta.env.BASE_URL) || './';

class ModelLibrary {
  constructor() {
    this.manifest = new Map();
    this.entries = [];
    this.cache = new Map();
    this.failed = new Set();
    this.loader = null;
    this.loaded = false;
  }

  async load() {
    if (this.loaded) return this;
    const base = BASE();
    const res = await fetch(base + 'assets/models/manifest.json');
    if (!res.ok) throw new Error('Model library manifest not found');
    const data = await res.json();
    this.entries = data.models || data;
    for (const e of this.entries) this.manifest.set(e.slot, e);
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    // Some converted source assets still declare KHR_draco_mesh_compression; register a local decoder
    // (files copied from three/examples/jsm/libs/draco/gltf into public/libs/draco).
    const draco = new DRACOLoader();
    draco.setDecoderPath(BASE() + 'libs/draco/');
    this.loader.setDRACOLoader(draco);
    this.dracoLoader = draco;
    this.loaded = true;
    return this;
  }

  has(slot) { return this.manifest.has(slot); }
  info(slot) { return this.manifest.get(slot) || null; }

  // Lists available lods for a slot: [{ file, triangles, bytes, ... }]
  lods(slot) {
    const e = this.manifest.get(slot);
    return e ? e.lods : [];
  }

  // Loads and caches a GLTF scene for a slot + lod index (0 = highest detail).
  async loadModel(slot, lod = 0) {
    const e = this.manifest.get(slot);
    if (!e) throw new Error('Unknown model slot: ' + slot);
    const l = e.lods[Math.min(lod, e.lods.length - 1)];
    const key = l.file;
    if (this.cache.has(key)) return this.cache.get(key);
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
        }
      }
    });
    this.cache.set(key, root);
    return root;
  }

  // Returns a cloned instance (shares geometry + materials) ready to add to a scene.
  async instantiate(slot, { lod = 0, castShadow = true, receiveShadow = true } = {}) {
    const src = await this.loadModel(slot, lod);
    const obj = src.clone(true);
    obj.traverse((o) => {
      if (o.isMesh) { o.castShadow = castShadow; o.receiveShadow = receiveShadow; }
    });
    return obj;
  }

  summary() {
    return this.entries.map((e) => ({ slot: e.slot, name: e.name, license: e.license, source: e.source, lods: e.lods.map((l) => ({ file: l.file, tris: l.triangles, kb: Math.round((l.bytes || 0) / 1024) })) }));
  }
}

export const Models = new ModelLibrary();