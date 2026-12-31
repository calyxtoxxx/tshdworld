// Buildings module: curved block walls, rural houses (A/B/C), local shop + forecourt, distant filler.
// Scanned PBR materials (src/library/materials.js) + library models (src/library/models.js).
// GEOMETRY UVs ARE IN METRES; every scanned material is built with tile sizes in metres.
// Local-space facades face local +Z. Only export: createBuildings(scene) (async).
import * as THREE from 'three';
import { roadX, roadYaw, roadPos, LANDMARKS } from '../core/layout.js';
import { canvasTex, makeCanvas } from '../core/textures.js';
import { RNG, pfbm, clamp, mulberry32 } from '../core/rng.js';
import { Materials } from '../library/materials.js';
import { Models } from '../library/models.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildBlockWall, buildKawaraRoof, buildSlidingWindow, buildSlidingDoor, buildRainGutter, buildPlasterWall, buildGableWall, wallCollider } from '../library/architecture.js';

const PI = Math.PI;
// concrete_block_wall_03 scan = 5 blocks x 7 courses in 1.81 m -> retile to real CB 390x190 mm (0.39 x 0.19 m)
const BLOCK_TX = 1.95, BLOCK_TY = 1.33;
const FW = 0.30;            // exposed kawara column pitch on main roofs (m)
const FW2 = 0.26;           // column pitch on secondary roofs (grey_roof_tiles_02 retiled 2.6 x 2.1 m)
const ASSET_BASE = () => (import.meta.env && import.meta.env.BASE_URL) || './';

// ---------------------------------------------------------------- library model access (graceful)
let _fbLoader = null;
// Primary path: Models.instantiate. Fallback: local GLTF loader with DRACO (some GLBs require it and
// an older models.js may not register the decoder yet). Returns null when the model cannot be loaded.
async function instantiateModel(slot, opts = {}) {
  try { return await Models.instantiate(slot, opts); } catch (e) {
    try {
      if (!_fbLoader) {
        const draco = new DRACOLoader();
        draco.setDecoderPath(ASSET_BASE() + 'node_modules/three/examples/jsm/libs/draco/gltf/');
        _fbLoader = new GLTFLoader();
        _fbLoader.setDRACOLoader(draco);
        _fbLoader.setMeshoptDecoder(MeshoptDecoder);
      }
      const lods = Models.lods ? Models.lods(slot) : [];
      const file = lods && lods.length ? lods[Math.min(opts.lod || 0, lods.length - 1)].file : slot + '_lod' + (opts.lod || 0) + '.glb';
      const gltf = await _fbLoader.loadAsync(ASSET_BASE() + 'assets/models/' + slot + '/' + file);
      const root = gltf.scene || gltf.scenes[0];
      root.traverse((o) => { if (o.isMesh) { o.castShadow = opts.castShadow !== false; o.receiveShadow = opts.receiveShadow !== false; if (o.material) o.material.envMapIntensity = 0.45; } });
      return root;
    } catch (e2) { console.warn('[buildings] model unavailable:', slot, '-', e.message, '/', e2.message); return null; }
  }
}

// ---------------------------------------------------------------- geometry helpers (UVs in metres)
function uvBox(g, w, h, d, tu = 1, tv = tu, opts = {}) {
  // BoxGeometry: 6 faces x 4 verts in order +x,-x,+y,-y,+z,-z. Rescale UVs to real metres / tile size.
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const uv = g.attributes.uv;
  const fit = !!opts.fit;
  for (let f = 0; f < 6; f++) {
    const su = dims[f][0] / tu, sv = dims[f][1] / tv;
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      let u = uv.getX(k), v = uv.getY(k);
      if (!fit) {
        if (opts.swapY && (f === 2 || f === 3)) { u = uv.getY(k) * sv + (opts.uo ? (opts.uo[f] || 0) : 0); v = uv.getX(k) * su + (opts.vo || 0); }
        else { u = u * su + (opts.uo ? (opts.uo[f] || 0) : 0); v = v * sv + (opts.vo || 0); }
      }
      uv.setXY(k, u, v);
    }
  }
  uv.needsUpdate = true;
  return g;
}
function gBox(w, h, d, tu = 1, tv = tu, opts = {}) { return uvBox(new THREE.BoxGeometry(w, h, d), w, h, d, tu, tv, opts); }
function gPlane(w, h, tu = 1, tv = tu) {
  const g = new THREE.PlaneGeometry(w, h);
  if (tu !== 1 || tv !== 1) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tu, uv.getY(i) * h / tv);
  }
  return g;
}
function gCyl(rt, rb, h, seg = 10, tu = 1, tv = 1, open = false) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
  const uv = g.attributes.uv;
  const circ = PI * (rt + rb);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ / tu, uv.getY(i) * h / tv);
  return g;
}
function gTri(pts, uvs) {
  const g = new THREE.BufferGeometry();
  const p3 = []; for (const q of pts) p3.push(q[0], q[1], 0);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p3, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2));
  g.setIndex([0, 1, 2]);
  g.computeVertexNormals();
  return g;
}
function xf(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  m.setPosition(x, y, z);
  return m;
}
// Merge indexed/non-indexed geometries that all carry position + normal + uv (+ optional vertex colour).
function mergeGeoms(geoms) {
  let vCount = 0, iCount = 0, hasCol = false;
  for (const g of geoms) {
    vCount += g.attributes.position.count; iCount += g.index ? g.index.count : g.attributes.position.count;
    if (g.attributes.color) hasCol = true;
  }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const col = hasCol ? new Float32Array(vCount * 3) : null;
  if (col) for (let i = 0; i < col.length; i++) col[i] = 1;
  const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  let vo = 0, io = 0;
  for (const g of geoms) {
    const p = g.attributes.position;
    pos.set(p.array, vo * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, vo * 3);
    if (g.attributes.uv && g.attributes.uv.count === p.count) uv.set(g.attributes.uv.array, vo * 2);
    if (col && g.attributes.color && g.attributes.color.count === p.count) col.set(g.attributes.color.array, vo * 3);
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[io + i] = a[i] + vo; io += a.length; }
    else { for (let i = 0; i < p.count; i++) idx[io + i] = i + vo; io += p.count; }
    vo += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}
// Collects geometry per material and flushes one merged mesh per material (few draw calls).
class Bin {
  constructor(mats) { this.mats = mats; this.buckets = new Map(); }
  add(mat, geom, matrix) {
    const m = typeof mat === 'string' ? this.mats[mat] : mat;
    if (!m) throw new Error('buildings: missing material ' + mat);
    if (matrix) geom.applyMatrix4(matrix);
    let b = this.buckets.get(m);
    if (!b) { b = { mat: m, geoms: [] }; this.buckets.set(m, b); }
    b.geoms.push(geom);
    return this;
  }
  flush(parent, name = 'bin') {
    const grp = new THREE.Group(); grp.name = name;
    for (const { mat, geoms } of this.buckets.values()) {
      const mesh = new THREE.Mesh(mergeGeoms(geoms), mat);
      const ud = mat.userData || {};
      mesh.castShadow = !ud.noCast;
      mesh.receiveShadow = !ud.noReceive;
      if (ud.renderOrder) mesh.renderOrder = ud.renderOrder;
      mesh.name = mat.name || '';
      grp.add(mesh);
      for (const g of geoms) g.dispose();
    }
    this.buckets.clear();
    parent.add(grp);
    return grp;
  }
}
// Merges architecture-kit component groups (all in the same coordinate space) into one mesh
// per material. Geometry still comes from the exported kit builders; this only collapses the
// extra draw calls the per-component groups would otherwise add.
function mergeKitGroups(groups, name = 'kit') {
  const parent = new THREE.Group();
  parent.name = name;
  const buckets = new Map();
  const collect = (o, pM) => {
    o.updateMatrix();
    const M = new THREE.Matrix4().multiplyMatrices(pM, o.matrix);
    if (o.isMesh && o.geometry && o.material) {
      const g = o.geometry.clone();
      g.applyMatrix4(M);
      let b = buckets.get(o.material.uuid);
      if (!b) {
        b = { mat: o.material, geoms: [], castShadow: o.castShadow, receiveShadow: o.receiveShadow, renderOrder: o.renderOrder || 0 };
        buckets.set(o.material.uuid, b);
      }
      b.geoms.push(g);
    }
    for (const c of o.children) collect(c, M);
  };
  for (const grp of groups) { grp.updateMatrix(); collect(grp, new THREE.Matrix4()); }
  for (const grp of groups) grp.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  for (const b of buckets.values()) {
    const mesh = new THREE.Mesh(mergeGeoms(b.geoms), b.mat);
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    if (b.renderOrder) mesh.renderOrder = b.renderOrder;
    mesh.name = b.mat.name || 'kit';
    for (const g of b.geoms) g.dispose();
    parent.add(mesh);
  }
  parent.userData.kitSources = groups.map((g) => g.name);
  return parent;
}
function localAABB(px, pz, ry, x0, x1, z0, z1, pad = 0) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const lx of [x0, x1]) for (const lz of [z0, z1]) {
    const wx = px + lx * c + lz * s, wz = pz - lx * s + lz * c;
    minX = Math.min(minX, wx); maxX = Math.max(maxX, wx); minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
  }
  return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
}
function T4(x = 0, y = 0, z = 0) { return new THREE.Matrix4().makeTranslation(x, y, z); }

// ---------------------------------------------------------------- roof helpers
// A slope is built in a canonical frame: top edge along local X at the origin, descending toward local +Z.
// Top face UVs: u along +X, v toward the ridge -> scanned roof-tile rows (thick bottom edges at low V) face the eave.
function slopeDir(dir) {
  if (dir === '-z') return new THREE.Matrix4().makeRotationY(PI);
  if (dir === '+x') return new THREE.Matrix4().makeRotationY(PI / 2);
  if (dir === '-x') return new THREE.Matrix4().makeRotationY(-PI / 2);
  return new THREE.Matrix4();
}
function addSlope(bin, o) {
  const { len, run, pitch, thick = 0.09, x = 0, y = 0, z = 0, dir = '+z', top = 'roofTile', under = 'soffit',
    uo = 0, vo = 0, rafters = null, fitUV = false } = o;
  const P = T4(x, y, z).multiply(slopeDir(dir));
  const L = run / Math.cos(pitch), drop = run * Math.tan(pitch);
  const ny = Math.cos(pitch), nz = Math.sin(pitch);
  const tg = fitUV ? gBox(len, thick, L, 1, 1, { fit: true }) : gBox(len, thick, L, 1, 1, { uo: [uo, uo, 0, 0, uo, uo], vo });
  tg.rotateX(pitch);
  tg.translate(0, -drop / 2 - ny * thick / 2, run / 2 - nz * thick / 2);
  bin.add(top, tg, P);
  if (under) {
    const ug = gBox(len - 0.08, 0.022, L - 0.03, 1, 1, { uo: [uo, uo, 0, 0, uo, uo], vo });
    ug.rotateX(pitch);
    ug.translate(0, -drop / 2 - ny * (thick + 0.012), run / 2 - nz * (thick + 0.012));
    bin.add(under, ug, P);
  }
  if (rafters) {
    const { mat = 'woodWarm', spacing = 0.46, rw = 0.055, rh = 0.075, pad = 0.12 } = rafters === true ? {} : rafters;
    const n = Math.max(2, Math.floor((len - 2 * pad) / spacing) + 1);
    const Lr = L - 0.07, yr = -drop / 2 - ny * (thick + 0.023 + rh / 2), zr = run / 2 - nz * (thick + 0.023 + rh / 2);
    for (let i = 0; i < n; i++) {
      const rx = -(n - 1) * spacing / 2 + i * spacing;
      const rg = gBox(rw, rh, Lr, 1, 1, { swapY: true });
      rg.rotateX(pitch); rg.translate(rx, yr, zr);
      bin.add(mat, rg, P);
    }
  }
  return { P, L, drop, ny, nz, pitch, len, run, x, y, z, top, eave: new THREE.Vector3(0, -drop, run).applyMatrix4(P) };
}
function addEaveTrim(bin, F, o = {}) {
  const { len = F.len, fascia = 'woodDark', gutter = 'gutter', fh = 0.14, ft = 0.04, gz = 0.07, brackets = true } = o;
  const fg = gBox(len, fh, ft);
  fg.translate(0, -F.drop - 0.025, F.run - 0.005);
  bin.add(fascia, fg, F.P);
  if (gutter) {
    const gy = -F.drop - 0.105;
    const gg = gBox(len, 0.085, 0.125);
    gg.translate(0, gy, F.run + gz);
    bin.add(gutter, gg, F.P);
    const lg = gBox(len, 0.03, 0.032);
    lg.translate(0, gy + 0.056, F.run + gz + 0.066);
    bin.add(gutter, lg, F.P);
    if (brackets) {
      const n = Math.max(2, Math.round(len / 1.25));
      for (let i = 0; i < n; i++) {
        const bx = -len / 2 + 0.3 + (len - 0.6) * (i / (n - 1));
        const bg = gBox(0.032, 0.055, 0.215); bg.translate(bx, gy - 0.068, F.run + gz - 0.012); bin.add(gutter, bg, F.P);
        const st = gBox(0.026, 0.038, 0.085); st.translate(bx, gy + 0.018, F.run + gz - 0.072); bin.add(gutter, st, F.P);
      }
    }
  }
}
// Kawara eave: individual round tile end caps (nokimarugawara) + flat eave-end course + drip lip along the eave edge.
// Built in the slope's eave frame (x along eave, +z down-slope, +y roof normal).
function addKawaraEave(bin, F, o = {}) {
  const { len = F.len, col = FW, capMat = 'roofCap', seg = 6, caps = true, lip = true, course = true, capR = 0.068, capL = 0.12 } = o;
  const E = new THREE.Matrix4().multiplyMatrices(F.P, T4(0, -F.drop, F.run)).multiply(new THREE.Matrix4().makeRotationX(F.pitch));
  const n = Math.max(1, Math.round(len / col)), dx = len / n;
  if (course) { const c = gBox(len + 0.006, 0.042, 0.05); c.translate(0, -0.038, 0.004); bin.add(F.top || 'roofTile', c, E); }
  if (lip) { const l = gBox(len + 0.012, 0.03, 0.045); l.translate(0, -0.004, 0.022); bin.add(capMat, l, E); }
  if (!caps) return;
  for (let i = 0; i < n; i++) {
    const cx = -len / 2 + dx * (i + 0.5);
    const g = new THREE.CylinderGeometry(capR, capR * 0.80, capL, seg, 1, false);
    g.rotateX(PI / 2); g.translate(cx, 0.024, 0.012);
    bin.add(capMat, g, E);
  }
}
// House C only: geometric kawara relief laid over the existing scanned roof deck (the deck stays as underlay).
// Artisan kawara module used here: 34 round cover-tile columns on the existing 0.297 m pitch (aligned with the kit's
// nokimarugawara eave caps), 0.080 m rounded cover ribs (40 mm half-width, 46 mm apex relief) and 16 lapped courses
// at ~0.299 m exposure; flat pan tiles sit between ribs on the same pitch, staggered half a course and lapped 50 mm.
// Roof-local "slope" coordinates: x across the slope, s downslope from the ridge, y along the roof normal.
function addHouseCKawaraTiles(bin, roof, mat, yOffset = 0) {
  const ud = roof.userData;
  const W = ud.width, rise = ud.rise, L = ud.slopeLength, T = ud.thickness;
  const pitch = ud.pitchRad, sp = Math.sin(pitch), cp = Math.cos(pitch);
  const nc = ud.tileColumns, dx = ud.tilePitch;
  const R0 = 0.040, H0 = 0.046, sStart = 0.05;
  const nC = Math.max(2, Math.round((L - sStart) / 0.30));
  const p = (L - sStart) / nC;
  const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453; return v - Math.floor(v); };
  const pos = [], uv = [], idx = [];
  const addSlope = (sz) => {
    const vtx = (x, y, s, uu, vv) => { pos.push(x, yOffset + rise - s * sp + y * cp, sz * (s * cp + y * sp)); uv.push(uu, vv); return pos.length / 3 - 1; };
    const tri = (a, b, c) => idx.push(a, b, c);
    // --- round cover tiles (marugawara): lapped segments with a proud lower lip, aligned to the eave caps
    const arcs = 8, np = arcs + 3;
    for (let k = 0; k < nc; k++) {
      const xk = -W / 2 + (k + 0.5) * dx;
      for (let i = 0; i < nC; i++) {
        const last = i === nC - 1;
        const jx = xk + (hash(k, i) - 0.5) * 0.005;
        const sTop = sStart + i * p - 0.004;
        const sBotBase = sStart + (i + 1) * p;
        const rScale = 0.96 + 0.08 * hash(k + 5, i + 3);
        const R = R0 * rScale, H = H0 * (0.94 + 0.12 * hash(k + 2, i + 9));
        const lipStart = sBotBase - 0.075;
        const shU = (hash(k + 1, i + 7) - 0.5) * 0.22, shV = (hash(k + 7, i + 1) - 0.5) * 0.26;
        const rings = [
          { s: sTop, cy: -0.003, R: R * 0.86, H: H * 0.86 },
          { s: lipStart, cy: 0, R, H },
        ];
        if (last) {
          rings.push({ s: Math.min(L - 0.085, lipStart + 0.018), cy: 0.004, R: R * 1.07, H: H * 1.07 + 0.004 });
          rings.push({ s: L + 0.072, cy: -(T * 0.56) + 0.002, R: 0.057, H: 0.057 });   // flares down onto the eave barrel
        } else {
          const sBot = sBotBase + 0.055 * (0.85 + 0.3 * hash(k + 3, i + 4));
          rings.push({ s: lipStart + 0.016, cy: 0.004, R: R * 1.08, H: H * 1.08 + 0.004 });
          rings.push({ s: sBot, cy: 0.003, R: R * 1.07, H: H * 1.07 + 0.003 });
        }
        const ringIdx = rings.map((r) => {
          const a = [], uu = jx + shU, vv = r.s + shV;
          a.push(vtx(jx - r.R * 1.16, -0.022, r.s, uu - r.R * 1.16, vv));
          for (let j = 0; j <= arcs; j++) {
            const th = PI - (j * PI) / arcs;
            const px = r.R * Math.cos(th);
            a.push(vtx(jx + px, r.cy + r.H * Math.sin(th), r.s, uu + px, vv));
          }
          a.push(vtx(jx + r.R * 1.16, -0.022, r.s, uu + r.R * 1.16, vv));
          return a;
        });
        for (let q = 0; q < ringIdx.length - 1; q++) {
          const A = ringIdx[q], B = ringIdx[q + 1];
          for (let j = 0; j < np - 1; j++) { tri(A[j], B[j], B[j + 1]); tri(A[j], B[j + 1], A[j + 1]); }
        }
        const E = ringIdx[ringIdx.length - 1];
        for (let j = 1; j < np - 2; j++) tri(E[0], E[j + 1], E[j]);   // exposed lower lip face
      }
    }
    // --- concave pan tiles (hiragawara) between cover ribs, lapped and staggered half a course
    const halfW = (dx - 2 * R0) * 0.5 + 0.045;
    const y0 = 0.006, camber = 0.016, thick = 0.020;
    const cols = [-1, -0.55, 0, 0.55, 1], ncol = cols.length;
    for (let k = 0; k < nc - 1; k++) {
      const xk = -W / 2 + (k + 1) * dx;
      for (let j = 0; j < nC + 1; j++) {
        const sTop = sStart + (j - 0.5) * p;
        const sBot = Math.min(sTop + p + 0.05, L + 0.035);
        if (sBot - sTop < 0.08 || sBot <= sStart) continue;
        const jx = xk + (hash(k + 11, j + 4) - 0.5) * 0.006;
        const lip = 0.007 + 0.004 * hash(k + 3, j + 8);
        const cy = y0 + 0.004 * hash(k + 9, j + 2);
        const shU = (hash(k + 4, j + 6) - 0.5) * 0.24, shV = (hash(k + 8, j + 3) - 0.5) * 0.24;
        const mk = (s, extra, yoff) => cols.map((c) => {
          const x = jx + c * halfW;
          return vtx(x, cy + camber * c * c + extra + yoff, s, x + shU, s + shV);
        });
        const iA = mk(sTop, 0, 0), iB = mk(sBot, lip, 0), bA = mk(sTop, 0, -thick), bB = mk(sBot, lip, -thick);
        for (let c = 0; c < ncol - 1; c++) {
          tri(iA[c], iB[c], iB[c + 1]); tri(iA[c], iB[c + 1], iA[c + 1]);          // top
          tri(bA[c], bB[c + 1], bB[c]); tri(bA[c], bA[c + 1], bB[c + 1]);          // underside
          tri(bB[c], bB[c + 1], iB[c + 1]); tri(bB[c], iB[c + 1], iB[c]);          // lower lip face (+s)
          tri(iA[c], iA[c + 1], bA[c + 1]); tri(iA[c], bA[c + 1], bA[c]);          // upper end (-s)
        }
        tri(iA[0], bA[0], bB[0]); tri(iA[0], bB[0], iB[0]);                         // left side
        const r = ncol - 1;
        tri(iA[r], iB[r], bB[r]); tri(iA[r], bB[r], bA[r]);                         // right side
      }
    }
  };
  addSlope(1);
  addSlope(-1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  bin.add(mat, g);
  return g;
}
function addRidge(bin, o) {
  const { x = 0, y, z = 0, len, mat = 'roofCap', r = 0.092, oni = true } = o;
  // round ridge cap (kanmuri) + two lapped courses of flat ridge tiles on both sides
  const c = gCyl(r, r, len + 0.08, 10, 1, 1); c.rotateZ(PI / 2); c.translate(x, y + 0.088, z); bin.add(mat, c);
  for (const s of [-1, 1]) {
    const b = gBox(len + 0.02, 0.105, 0.055); b.rotateX(s * 0.22); b.translate(x, y + 0.04, z + s * 0.132); bin.add(mat, b);
    const b2 = gBox(len + 0.02, 0.065, 0.06); b2.translate(x, y - 0.012, z + s * 0.158); bin.add(mat, b2);
  }
  const n = Math.max(2, Math.round(len / 1.25));
  for (let i = 1; i < n; i++) {
    const j = gCyl(r + 0.02, r + 0.02, 0.065, 8, 1, 1); j.rotateZ(PI / 2); j.translate(x - len / 2 + len * i / n, y + 0.088, z); bin.add(mat, j);
  }
  // onigawara-ish end blocks: stepped block + disc
  if (oni) for (const s of [-1, 1]) {
    const bx = x + s * (len / 2 + 0.05);
    const b = gBox(0.15, 0.32, 0.40); b.translate(bx, y + 0.12, z); bin.add(mat, b);
    const b2 = gBox(0.19, 0.10, 0.30); b2.translate(bx + s * 0.012, y + 0.33, z); bin.add(mat, b2);
    const d = gCyl(0.082, 0.082, 0.21, 8, 1, 1); d.rotateZ(PI / 2); d.translate(bx + s * 0.018, y + 0.06, z); bin.add(mat, d);
  }
}
function addVerge(bin, F, len, mat = 'roofCap') {
  for (const s of [-1, 1]) {
    const g = gBox(0.21, 0.08, F.L + 0.03);
    g.rotateX(F.pitch);
    g.translate(s * (len / 2 - 0.10), -F.drop / 2 + F.ny * 0.026, F.run / 2 + F.nz * 0.026);
    bin.add(mat, g, F.P);
    const g2 = gBox(0.07, 0.065, F.L + 0.02);
    g2.rotateX(F.pitch);
    g2.translate(s * (len / 2 - 0.028), -F.drop / 2 + F.ny * 0.06, F.run / 2 + F.nz * 0.06);
    bin.add(mat, g2, F.P);
  }
}
function addDownpipe(bin, x, y0, y1, z, o = {}) {
  const { mat = 'gutter', r = 0.042, phase = 1 } = o;
  const c = gCyl(r, r, y1 - y0, 8, 1, 1); c.translate(x, (y0 + y1) / 2, z); bin.add(mat, c);
  // top elbow / hopper
  const e = gCyl(r, r, 0.22, 8, 1, 1); e.rotateX(phase * PI / 2.7); e.translate(x, y1 + 0.01, z + phase * 0.08); bin.add(mat, e);
  // shoe at the bottom
  const b = gCyl(r, r, 0.24, 8, 1, 1); b.rotateX(phase * PI / 3.0); b.translate(x, y0 - 0.015, z + phase * 0.09); bin.add(mat, b);
  // joint collars + wall straps
  const n = Math.max(2, Math.round((y1 - y0) / 1.15));
  for (let k = 1; k <= n; k++) {
    const yy = y0 + (y1 - y0) * (k - 0.25) / n;
    const ring = gCyl(r + 0.012, r + 0.012, 0.03, 8, 1, 1); ring.translate(x, yy, z); bin.add(mat, ring);
    if (k % 2 === 1 && k < n) { const st = gBox(0.03, 0.026, 0.11); st.translate(x, yy, z - phase * 0.07); bin.add(mat, st); }
  }
}
// small wall vent hood / exhaust cap
function addVentCap(bin, x, y, z, ry = 0, o = {}) {
  const { r = 0.055, mat = 'meterBox' } = o;
  const P = xf(x, y, z, ry);
  const flange = gCyl(r * 1.5, r * 1.5, 0.018, 10, 1, 1); flange.rotateX(PI / 2); flange.translate(0, 0, 0.009); bin.add(mat, flange, P);
  const hood = gCyl(r, r, 0.07, 10, 1, 1); hood.rotateX(PI / 2); hood.translate(0, 0, 0.048); bin.add(mat, hood, P);
  const cap = gCyl(r * 1.22, r * 1.08, 0.022, 10, 1, 1); cap.rotateX(-0.6); cap.translate(0, 0.004, 0.102); bin.add(mat, cap, P);
}
// wall-mounted garden hose reel + tap
function addHoseReel(bin, x, y, z, ry = 0) {
  const P = xf(x, y, z, ry);
  const arm = gBox(0.045, 0.36, 0.05); arm.translate(0, 0, 0.025); bin.add('darkIron', arm, P);
  for (let k = 0; k < 3; k++) { const t = new THREE.TorusGeometry(0.15 + k * 0.012, 0.016, 5, 18); t.translate((k - 1) * 0.012, 0.04, 0.085 + k * 0.032); bin.add('hoseGreen', t, P); }
  const tap = gCyl(0.016, 0.016, 0.11, 6, 1, 1); tap.rotateX(PI / 2); tap.translate(0.21, 0.14, 0.06); bin.add('steel', tap, P);
  const tap2 = gCyl(0.014, 0.014, 0.08, 6, 1, 1); tap2.rotateZ(PI / 2); tap2.translate(0.245, 0.10, 0.06); bin.add('steel', tap2, P);
  const knob = gCyl(0.03, 0.03, 0.018, 8, 1, 1); knob.translate(0.245, 0.135, 0.06); bin.add('rustMetal', knob, P);
  const lead = gCyl(0.016, 0.016, 0.17, 6, 1, 1); lead.rotateZ(0.55); lead.translate(0.07, -0.10, 0.07); bin.add('hoseGreen', lead, P);
}
// Decal planes over walls: pw = plane width, ph = height, canvas uv 0..1.
function addDecal(bin, mat, x, y, z, w, h, ry = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  bin.add(mat, g, xf(x, y, z, ry));
}

// ---------------------------------------------------------------- window / door assemblies
// Vertical pleated curtain: real wavy fold geometry, UV in metres (linen weave at 0.27 m scan scale).
function pleatedCurtain(w, h, opts = {}) {
  const { folds = 0.10, amp = 0.022, sy = 2, seed = 1 } = opts;
  const sx = clamp(Math.round(w / (folds / 5)), 8, 110);
  const g = new THREE.PlaneGeometry(w, h, sx, sy);
  const p = g.attributes.position, uv = g.attributes.uv;
  const cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i);
    const fx = px + w / 2;                       // 0..w from the left edge
    const fy = (h / 2 - py) / h;                 // 0 at top, 1 at bottom
    const ph = fx / folds * PI * 2 + 0.55 * Math.sin(fx * 2.7 + seed * 1.3);
    const gather = 0.60 + 0.40 * Math.min(1, fy * 2.4);
    const k = Math.sin(ph) + 0.2 * Math.sin(ph * 2.03 + 0.7 + seed);
    p.setZ(i, k * amp * gather + 0.0035 * Math.sin(fx * 13 + fy * 6 + seed));
    // baked fold self-shadowing (vertex colour): fold valleys darker, crests lighter, slightly dirtier/darker toward the hem
    const crest = clamp((k + 1.2) / 2.4, 0, 1);
    const sh = (0.58 + 0.42 * Math.pow(crest, 1.15)) * (1.0 - 0.08 * fy);
    cols[i * 3] = sh; cols[i * 3 + 1] = sh * 0.985; cols[i * 3 + 2] = sh * 0.955;
  }
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}
// Facade-local: origin at bottom-centre of the opening, wall surface at local z = 0, outward = +Z.
function addWindow(bin, o) {
  const { x, y, z, w, h, ry = 0, cols = 2, rows = 1, frame = 'aluBronze', glass = 'glassClear', backing = 'interiorDark',
    curtain = null, curtainFrac = 1, curtainSide = 0, curtain2 = null, curtain2Frac = 0.42, sill = 'concreteCap', drip = true,
    sash = true, frameW = 0.05, protrude = 0.09, kumiko = null, bottomRail = 0.055, topRail = 0.055, th = null, seed = 1 } = o;
  const P = xf(x, y + h / 2, z, ry);
  const bar = (mat, bw, bh, bd, bx, by, bz) => { const g = gBox(bw, bh, bd); g.translate(bx, by, bz); bin.add(mat, g, P); };
  // dark room backing just in front of the wall
  if (backing) { const bk = new THREE.PlaneGeometry(w - 0.02, h - 0.02); bk.translate(0, 0, 0.004); bin.add(backing, bk, P); }
  const innerW = w - 0.08, innerH = h - 0.08;
  // pleated fabric curtains behind the glass
  if (curtain) {
    const cw = innerW * Math.min(1, curtainFrac);
    const cg = pleatedCurtain(cw, innerH, { seed, folds: 0.10, amp: 0.023 });
    cg.translate(curtainSide * (innerW - cw) / 2, 0, 0.033);
    bin.add(curtain, cg, P);
  }
  if (curtain2) {
    const cw = innerW * curtain2Frac;
    const cg = pleatedCurtain(cw, innerH, { seed: seed + 17, folds: 0.095, amp: 0.021 });
    cg.translate(-(innerW - cw) / 2, 0, 0.035);
    bin.add(curtain2, cg, P);
  }
  // glass sheet
  if (glass) { const gl = new THREE.PlaneGeometry(w - 0.035, h - 0.035); gl.translate(0, 0, protrude * 0.64); bin.add(glass, gl, P); }
  const zf = 0.012 + (protrude - 0.012) / 2, fd = protrude - 0.012;
  if (frame) {
    bar(frame, frameW, h, fd, -(w / 2 - frameW / 2), 0, zf);
    bar(frame, frameW, h, fd, (w / 2 - frameW / 2), 0, zf);
    bar(frame, w, topRail, fd, 0, h / 2 - topRail / 2, zf);
    bar(frame, w, bottomRail, fd, 0, -h / 2 + bottomRail / 2, zf);
    for (let c = 1; c < cols; c++) {
      const bx = -w / 2 + (w * c) / cols;
      bar(frame, frameW * 0.82, h - 0.02, fd * 0.8, bx, 0, zf - 0.005);
    }
    for (let r = 1; r < rows; r++) {
      const by = -h / 2 + (h * r) / rows;
      bar(frame, w - 0.02, frameW * 0.7, fd * 0.7, 0, by, zf - 0.006);
    }
  }
  if (sash && frame) {
    // thin inner sash stiles of each sliding panel, slightly proud of the outer frame
    const pw = w / cols, zs = protrude - 0.004, sd = 0.028, sw = 0.024;
    for (let c = 0; c < cols; c++) {
      const cx = -w / 2 + pw * (c + 0.5), off = (c % 2 ? 1 : -1) * 0.008;
      bar(frame, sw, h - 0.09, sd, cx - pw / 2 + 0.036, 0, zs + off);
      bar(frame, sw, h - 0.09, sd, cx + pw / 2 - 0.036, 0, zs + off);
      bar(frame, pw - 0.05, sw, sd, cx, h / 2 - 0.075, zs + off);
      bar(frame, pw - 0.05, sw, sd, cx, -h / 2 + 0.075, zs + off);
    }
  }
  if (kumiko) {
    const { c: kc, r: kr } = kumiko;
    for (let c = 1; c < kc; c++) bar(frame, 0.016, h - 0.07, 0.024, -w / 2 + (w * c) / kc, 0, protrude * 0.72);
    for (let r = 1; r < kr; r++) {
      if (th && r === 0) continue;
      bar(frame, w - 0.07, 0.016, 0.024, 0, -h / 2 + (h * r) / kr, protrude * 0.72);
    }
  }
  if (sill) { const sg = gBox(w + 0.14, 0.055, 0.17); sg.translate(0, -h / 2 - 0.0275, 0.075); bin.add(sill, sg, P); }
  if (drip) { const dg = gBox(w + 0.12, 0.035, 0.10); dg.translate(0, h / 2 + 0.0175, 0.045); bin.add(frame || 'concreteCap', dg, P); }
}
function ctex(w, h, draw, { wrap = false, srgb = true } = {}) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  return canvasTex(c, { srgb, wrap, repeat: [1, 1] });
}
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function signTexture() {
  const rnd = mulberry32(9182);
  return ctex(1024, 112, (ctx, w, h) => {
    ctx.fillStyle = '#e6dabd'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = rnd() < 0.5;
      g.addColorStop(0, dark ? 'rgba(110,86,52,0.10)' : 'rgba(255,248,225,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 130; i++) { ctx.fillStyle = 'rgba(96,74,46,' + (0.03 + rnd() * 0.06) + ')'; ctx.fillRect(rnd() * w, rnd() * h, 30 + rnd() * 160, 1); }
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(28,66,50,0.88)';
    ctx.font = 'bold 66px "Yu Mincho","MS Mincho","Noto Serif JP",serif';
    ctx.fillText('村上商店', 30, 82);
    ctx.fillStyle = 'rgba(150,48,34,0.86)';
    ctx.font = 'bold 28px "Yu Gothic","Meiryo","Noto Sans JP",sans-serif';
    ctx.fillText('たばこ・日用品・駄菓子・アイス', 392, 54);
    ctx.fillStyle = 'rgba(66,48,32,0.80)';
    ctx.font = 'bold 17px Arial,sans-serif';
    ctx.fillText('M U R A K A M I   S H O T E N', 396, 86);
    rr(ctx, 848, 12, 150, 88, 8); ctx.fillStyle = 'rgba(158,44,32,0.86)'; ctx.fill();
    ctx.fillStyle = 'rgba(240,228,206,0.9)'; ctx.font = 'bold 44px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('たばこ', 923, 72); ctx.textAlign = 'left';
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w, len = 10 + rnd() * 60;
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, 'rgba(112,58,26,0.55)'); g.addColorStop(1, 'rgba(112,58,26,0)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, 2 + rnd() * 5, len);
    }
    for (let i = 0; i < 70; i++) { ctx.fillStyle = rnd() < 0.5 ? 'rgba(214,200,172,0.45)' : 'rgba(88,66,42,0.30)'; ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 14, 1 + rnd() * 3); }
  });
}
function posterTexture(kind) {
  return ctex(256, 352, (ctx, w, h) => {
    const rnd = mulberry32(kind === 'matsuri' ? 311 : kind === 'ice' ? 322 : 333);
    ctx.textAlign = 'left';
    if (kind === 'matsuri') {
      ctx.fillStyle = '#1d2c4e'; ctx.fillRect(0, 0, w, h);
      for (let k = 0; k < 5; k++) {
        const cx = rnd() * w, cy = 30 + rnd() * 110, r = 18 + rnd() * 26;
        ctx.strokeStyle = ['#f2c14e', '#e86f5a', '#7fc4d8', '#f0e2b6'][k % 4]; ctx.lineWidth = 2;
        for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r * 0.25, cy + Math.sin(a) * r * 0.25); ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.stroke(); }
      }
      for (let i = 0; i < 5; i++) {
        const x = 24 + i * 52, y = 118; ctx.fillStyle = i % 2 ? '#d94a36' : '#f0d08a'; rr(ctx, x - 14, y - 18, 28, 36, 10); ctx.fill();
        ctx.fillStyle = 'rgba(30,20,10,0.7)'; ctx.fillRect(x - 10, y - 21, 20, 4); ctx.fillRect(x - 10, y + 17, 20, 4);
      }
      ctx.textAlign = 'center'; ctx.fillStyle = '#f6ecd2'; ctx.font = 'bold 64px "Yu Mincho","MS Mincho",serif'; ctx.fillText('夏祭り', w / 2, 232);
      ctx.font = 'bold 22px "Yu Gothic","Meiryo",sans-serif'; ctx.fillStyle = '#f2c14e'; ctx.fillText('八月十五日  宵宮', w / 2, 276);
      ctx.font = '16px "Yu Gothic",sans-serif'; ctx.fillStyle = '#dfe6f0'; ctx.fillText('村上商店 前 特設会場', w / 2, 312);
    } else if (kind === 'ice') {
      const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f4ead2'); g.addColorStop(1, '#e8d8b6'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2f6fa8'; ctx.fillRect(0, 0, w, 58);
      ctx.textAlign = 'center'; ctx.fillStyle = '#f8f1de'; ctx.font = 'bold 42px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('アイス', w / 2, 44);
      ctx.fillStyle = '#c98a46'; ctx.beginPath(); ctx.moveTo(96, 190); ctx.lineTo(160, 190); ctx.lineTo(128, 292); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f6d7c4'; ctx.beginPath(); ctx.arc(128, 166, 44, 0, PI * 2); ctx.fill();
      ctx.fillStyle = '#e88a7a'; ctx.beginPath(); ctx.arc(112, 152, 26, 0, PI * 2); ctx.fill();
      ctx.fillStyle = '#8fc3a0'; ctx.beginPath(); ctx.arc(148, 142, 22, 0, PI * 2); ctx.fill();
      ctx.fillStyle = '#b23a2c'; ctx.font = 'bold 46px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('あります', w / 2, 334);
    } else {
      ctx.fillStyle = '#e9f1ef'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2a7fa6'; ctx.fillRect(0, 0, w, 44);
      ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 30px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('つめた〜い', w / 2, 32);
      ctx.fillStyle = 'rgba(96,168,190,0.85)'; rr(ctx, 100, 96, 56, 150, 16); ctx.fill(); rr(ctx, 114, 62, 28, 42, 6); ctx.fill();
      ctx.fillStyle = '#d8433a'; ctx.fillRect(108, 56, 40, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(128, 142, 13, 0, PI * 2); ctx.fill();
      ctx.fillStyle = '#1f5d7c'; ctx.font = 'bold 74px "Yu Mincho","MS Mincho",serif'; ctx.fillText('ラムネ', w / 2, 306);
      ctx.fillStyle = '#b23a2c'; ctx.font = 'bold 20px "Yu Gothic",sans-serif'; ctx.fillText('冷えてます 100円', w / 2, 338);
    }
    for (let i = 0; i < 26; i++) { ctx.fillStyle = 'rgba(250,240,215,' + (0.05 + rnd() * 0.08) + ')'; ctx.fillRect(rnd() * w, rnd() * h, 20 + rnd() * 60, 8 + rnd() * 30); }
    for (let i = 0; i < 12; i++) { ctx.fillStyle = 'rgba(110,80,40,0.10)'; ctx.beginPath(); ctx.arc(rnd() * w, rnd() * h, 3 + rnd() * 10, 0, PI * 2); ctx.fill(); }
    ctx.strokeStyle = 'rgba(120,100,70,0.5)'; ctx.lineWidth = 5; ctx.strokeRect(2.5, 2.5, w - 5, h - 5);
    ctx.textAlign = 'left';
  });
}
function shelvesTexture() {
  const rnd = mulberry32(4711);
  return ctex(1024, 512, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#3a352c'); bg.addColorStop(0.5, '#27231d'); bg.addColorStop(1, '#1a1713');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const cols = ['#c9483c', '#e0b64a', '#3f7fae', '#5a9a62', '#e8e0cc', '#d9823a', '#8a5aa0', '#c9d6d8', '#a83a50', '#e6d28a', '#4f6e8c', '#b7452f'];
    const rowsY = [40, 142, 244, 346, 448];
    for (let r = 0; r < rowsY.length; r++) {
      const yb = rowsY[r];
      ctx.fillStyle = '#5a4630'; ctx.fillRect(0, yb, w, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, yb + 10, w, 14);
      let x = 8 + rnd() * 10;
      while (x < w - 20) {
        const kind = rnd(), cw = 14 + rnd() * 34, ch = 34 + rnd() * 54, col = cols[Math.floor(rnd() * cols.length)];
        if (kind < 0.55) {
          ctx.fillStyle = col; ctx.fillRect(x, yb - ch, cw, ch - 2);
          ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(x + 2, yb - ch + 6, cw - 4, ch * 0.28);
          ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x, yb - 8, cw, 8);
        } else if (kind < 0.85) {
          const n = 2 + Math.floor(rnd() * 3);
          for (let b = 0; b < n; b++) {
            const bx = x + b * 13; ctx.fillStyle = col; rr(ctx, bx, yb - ch + 14, 10, ch - 16, 3); ctx.fill(); ctx.fillRect(bx + 3, yb - ch, 4, 16);
            ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(bx + 1, yb - ch + 20, 8, 10);
          }
        } else { for (let k = 0; k < 3; k++) { ctx.fillStyle = cols[Math.floor(rnd() * cols.length)]; ctx.fillRect(x, yb - 16 - k * 17, cw, 15); } }
        x += cw + 3 + rnd() * 9;
      }
    }
    const dim = ctx.createLinearGradient(0, 0, 0, h); dim.addColorStop(0, 'rgba(16,14,12,0.42)'); dim.addColorStop(1, 'rgba(8,7,6,0.58)');
    ctx.fillStyle = dim; ctx.fillRect(0, 0, w, h);
    for (const cx of [210, 520, 820]) {
      const g = ctx.createRadialGradient(cx, 8, 2, cx, 8, 130); g.addColorStop(0, 'rgba(255,240,205,0.35)'); g.addColorStop(1, 'rgba(255,240,205,0)');
      ctx.fillStyle = g; ctx.fillRect(cx - 130, 0, 260, 140);
    }
    ctx.fillStyle = 'rgba(12,10,8,0.7)'; ctx.fillRect(336, 0, 10, h); ctx.fillRect(676, 0, 10, h);
  });
}
function fridgeTexture() {
  const rnd = mulberry32(812);
  return ctex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#d9dcd8'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#9c2b24'; ctx.fillRect(0, 0, w, 54);
    ctx.fillStyle = '#f4ead4'; ctx.font = 'bold 30px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('COLD DRINK', w / 2, 38);
    const g = ctx.createLinearGradient(0, 60, 0, 470); g.addColorStop(0, '#dff6fb'); g.addColorStop(1, '#a9dfe8');
    ctx.fillStyle = g; ctx.fillRect(16, 60, w - 32, 408);
    const cols = ['#d6453b', '#2f8f4e', '#e8b23c', '#3c6fb0', '#f0f0e6', '#e2732f', '#7a4d9c'];
    for (let r = 0; r < 5; r++) {
      const yb = 130 + r * 76;
      ctx.fillStyle = 'rgba(40,80,90,0.55)'; ctx.fillRect(18, yb, w - 36, 5);
      for (let i = 0; i < 8; i++) {
        const bx = 26 + i * 26 + (rnd() - 0.5) * 3;
        ctx.fillStyle = cols[Math.floor(rnd() * cols.length)]; rr(ctx, bx, yb - 50, 16, 48, 4); ctx.fill(); ctx.fillRect(bx + 5, yb - 58, 6, 10);
        ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fillRect(bx + 3, yb - 34, 10, 14);
      }
    }
    ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(30, 60); ctx.lineTo(120, 60); ctx.lineTo(60, 468); ctx.lineTo(16, 468); ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#7e8584'; ctx.lineWidth = 10; ctx.strokeRect(10, 56, w - 20, 416);
    ctx.fillStyle = '#59605f'; rr(ctx, w - 36, 120, 12, 150, 5); ctx.fill();
    ctx.fillStyle = '#7d8280'; ctx.fillRect(20, 474, w - 40, 30);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(20,20,20,0.5)'; ctx.fillRect(28, 480 + i * 4, w - 56, 2); }
    ctx.textAlign = 'left';
  });
}
function frostedTexture() {
  const n = 128, c = makeCanvas(n, n), ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n, v = (y + 0.5) / n;
    const rib = 0.5 + 0.5 * Math.cos(u * PI * 2 * 8);
    const nz = pfbm(u, v, 6, 3, 2101);
    const b = 0.80 + rib * 0.09 + (nz - 0.5) * 0.16;
    const i = (y * n + x) * 4;
    img.data[i] = clamp(b * 0.90, 0, 1) * 255; img.data[i + 1] = clamp(b * 0.95, 0, 1) * 255; img.data[i + 2] = clamp(b * 0.97, 0, 1) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvasTex(c, { repeat: [1, 1], wrap: true });
}
function shojiTexture() {
  const n = 128, c = makeCanvas(n, n), ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n, v = (y + 0.5) / n;
    const nz = pfbm(u, v, 5, 3, 2203);
    const fib = Math.abs(pfbm(u * 3, v * 0.5, 10, 2, 2213) - 0.5) < 0.018 ? 0.04 : 0;
    const b = 0.86 + (nz - 0.5) * 0.10 + fib;
    const i = (y * n + x) * 4;
    img.data[i] = clamp(b * 1.00, 0, 1) * 255; img.data[i + 1] = clamp(b * 0.965, 0, 1) * 255; img.data[i + 2] = clamp(b * 0.86, 0, 1) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvasTex(c, { repeat: [1, 1], wrap: true });
}
function mossTexture() {
  const rnd = mulberry32(55);
  return ctex(128, 64, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(44,56,32,0)'); g.addColorStop(0.55, 'rgba(42,54,30,0.26)'); g.addColorStop(1, 'rgba(34,46,26,0.62)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y = h * (0.35 + 0.65 * rnd()), r = 4 + rnd() * 9;
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(40,54,28,' + (0.10 + rnd() * 0.14) + ')'); rg.addColorStop(1, 'rgba(40,54,28,0)');
      ctx.fillStyle = rg; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
}
function stainTexture() {
  const rnd = mulberry32(56);
  return ctex(64, 256, (ctx, w, h) => {
    for (let i = 0; i < 16; i++) {
      const x = rnd() * w, sw = 2 + rnd() * 7, len = h * (0.35 + rnd() * 0.65);
      const g = ctx.createLinearGradient(0, 0, 0, len); g.addColorStop(0, 'rgba(42,38,30,0.55)'); g.addColorStop(0.6, 'rgba(54,50,40,0.25)'); g.addColorStop(1, 'rgba(60,56,46,0)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, sw, len);
    }
  });
}
function fanTexture() {
  return ctex(128, 128, (ctx) => {
    ctx.fillStyle = '#3c3f3d'; ctx.fillRect(0, 0, 128, 128);
    const cx = 64, cy = 64;
    ctx.fillStyle = '#1c1e1e'; ctx.beginPath(); ctx.arc(cx, cy, 55, 0, PI * 2); ctx.fill();
    ctx.strokeStyle = '#6c706e'; ctx.lineWidth = 2.5;
    for (let r = 12; r < 56; r += 9) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, PI * 2); ctx.stroke(); }
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * 56, cy + Math.sin(a) * 56); ctx.stroke(); }
    ctx.fillStyle = '#565a58'; ctx.beginPath(); ctx.arc(cx, cy, 11, 0, PI * 2); ctx.fill();
  });
}
function ventTexture() {
  return ctex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#2b2c2a'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = '#8b8a80'; ctx.fillRect(8, 6 + i * 9.5, w - 16, 5); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(8, 11 + i * 9.5, w - 16, 2.5); }
    ctx.strokeStyle = '#6e6d64'; ctx.lineWidth = 5; ctx.strokeRect(2.5, 2.5, w - 5, h - 5);
  });
}
function meterTexture() {
  return ctex(128, 160, (ctx, w, h) => {
    ctx.fillStyle = '#8b918d'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#5c625f'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#d8d9d0'; rr(ctx, 22, 26, 84, 46, 5); ctx.fill();
    ctx.fillStyle = '#f4f1e2'; rr(ctx, 30, 32, 68, 22, 3); ctx.fill();
    ctx.fillStyle = '#222'; ctx.font = 'bold 16px monospace'; ctx.fillText('04821', 36, 49);
    ctx.fillStyle = '#3b3f3d'; ctx.beginPath(); ctx.arc(64, 104, 22, 0, PI * 2); ctx.fill();
    ctx.fillStyle = '#b8c4c2'; ctx.beginPath(); ctx.arc(64, 104, 16, 0, PI * 2); ctx.fill();
    ctx.strokeStyle = '#222'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(64, 104); ctx.lineTo(76, 92); ctx.stroke();
    ctx.fillStyle = '#b23a2c'; rr(ctx, 26, 134, 76, 14, 3); ctx.fill();
  });
}
function plateTexture(text, dark = true) {
  return ctex(96, 320, (ctx, w, h) => {
    ctx.fillStyle = dark ? '#2e2217' : '#c9b48c'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { ctx.fillStyle = 'rgba(0,0,0,' + (0.05 + (i % 3) * 0.03) + ')'; ctx.fillRect(0, i * 8 + (i % 4), w, 1); }
    ctx.strokeStyle = dark ? 'rgba(214,196,150,0.75)' : 'rgba(60,44,28,0.8)'; ctx.lineWidth = 4; ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = dark ? '#e3d3ab' : '#2a1e14';
    ctx.font = 'bold 56px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const chars = Array.from(text);
    const step = (h - 56) / Math.max(chars.length, 1);
    chars.forEach((ch, i) => ctx.fillText(ch, w / 2, 34 + step * (i + 0.35)));
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  });
}
function aframeTexture() {
  const rnd = mulberry32(919);
  return ctex(256, 384, (ctx, w, h) => {
    ctx.fillStyle = '#ece3ca'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b3362a'; ctx.font = 'bold 72px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('アイス', w / 2, 100);
    ctx.fillStyle = '#2a5f86'; ctx.font = 'bold 46px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('ラムネ', w / 2, 178);
    ctx.fillStyle = '#3a2c1e'; ctx.font = 'bold 34px "Yu Gothic","Meiryo",sans-serif'; ctx.fillText('あります', w / 2, 238);
    // draws ice cream + bottle doodles
    ctx.fillStyle = '#c98a46'; ctx.beginPath(); ctx.moveTo(58, 274); ctx.lineTo(88, 274); ctx.lineTo(73, 324); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2c8b4'; ctx.beginPath(); ctx.arc(73, 262, 22, 0, PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(86,164,190,0.9)'; rr(ctx, 158, 262, 26, 64, 7); ctx.fill(); rr(ctx, 164, 246, 14, 20, 4); ctx.fill();
    ctx.fillStyle = '#b3362a'; ctx.font = 'bold 22px "Yu Gothic",sans-serif'; ctx.fillText('村上商店', w / 2, 358);
    for (let i = 0; i < 18; i++) { ctx.fillStyle = 'rgba(120,96,60,' + (0.04 + rnd() * 0.06) + ')'; ctx.fillRect(rnd() * w, rnd() * h, 30 + rnd() * 60, 2 + rnd() * 8); }
    ctx.textAlign = 'left';
  });
}
function crateTexture() {
  return ctex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2f5c94'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(0, 0, w, 22); ctx.fillRect(0, 0, 22, h);
    ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(0, h - 20, w, 20); ctx.fillRect(w - 20, 0, 20, h);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
      rr(ctx, 34 + c * 66, 42 + r * 84, 48, 58, 8); ctx.fillStyle = 'rgba(12,20,34,0.72)'; ctx.fill();
    }
    ctx.fillStyle = '#2a5286'; ctx.fillRect(0, 112, w, 30);
    ctx.fillStyle = 'rgba(250,246,230,0.85)'; ctx.font = 'bold 22px Arial,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('MURAKAMI', w / 2, 134); ctx.textAlign = 'left';
  });
}
function mailMarkTexture() {
  return ctex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(248,240,226,0.95)'; ctx.font = 'bold 86px "Yu Gothic","Meiryo",sans-serif'; ctx.textAlign = 'center'; ctx.fillText('〒', w / 2, 96);
  });
}
function openSignTexture() {
  return ctex(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#f2ead4'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#a8382b'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#a8382b'; ctx.font = 'bold 54px "Yu Mincho","MS Mincho",serif'; ctx.textAlign = 'center'; ctx.fillText('営業中', w / 2, 68);
    ctx.textAlign = 'left';
  });
}


// ---------------------------------------------------------------- scanned fabric helpers (rough_linen is blue in the library -> recolour the weave)
let _linenRaw = null;
function linenTileCanvas() {
  if (_linenRaw) return _linenRaw;
  const base = Materials.get('rough_linen', {});
  const img = base && base.map && base.map.image;
  if (!img || !img.width) return null;
  const w = img.width, h = img.height, c = makeCanvas(w, h), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h), a = d.data;
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) { const l = 0.30 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]; a[i] = l; a[i + 1] = l; a[i + 2] = l; sum += l; }
  const mean = sum / (w * h) || 1, k = 240 / mean;
  for (let i = 0; i < a.length; i += 4) { const v = Math.min(255, a[i] * k); a[i] = v; a[i + 1] = v; a[i + 2] = v; }
  ctx.putImageData(d, 0, 0);
  _linenRaw = c;
  return c;
}
const _linenTints = new Map();
function linenTileTinted(hex) {
  if (_linenTints.has(hex)) return _linenTints.get(hex);
  const src = linenTileCanvas();
  if (!src) return null;
  const w = src.width, h = src.height, c = makeCanvas(w, h), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0);
  const d = ctx.getImageData(0, 0, w, h), a = d.data;
  const r = ((hex >> 16) & 255) / 240, g = ((hex >> 8) & 255) / 240, b = (hex & 255) / 240;
  for (let i = 0; i < a.length; i += 4) { const l = a[i]; a[i] = Math.min(255, l * r); a[i + 1] = Math.min(255, l * g); a[i + 2] = Math.min(255, l * b); a[i + 3] = 255; }
  ctx.putImageData(d, 0, 0);
  _linenTints.set(hex, c);
  return c;
}
// Soft cloth/curtain material: scanned linen weave + normal map, tinted to any colour, optional backlit emissive.
function fabricMap(hex) {
  const c = linenTileTinted(hex);
  if (!c) return null;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1 / 0.27, 1 / 0.27); map.anisotropy = 8;
  return map;
}
function fabricNormal() {
  const base = Materials.get('rough_linen', {});
  if (!base || !base.normalMap) return null;
  const nm = base.normalMap.clone(); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(1 / 0.27, 1 / 0.27); nm.needsUpdate = true;
  return nm;
}
// Sun-faded green/cream striped awning cloth. Canvas maps 0..1 over the 6.9 m x 1.94 m sheet; weave is baked at 0.27 m scan scale.
function awningTexture() {
  const W = 1536, H = 432;
  const c = makeCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true });
  const tile = linenTileCanvas();
  if (tile) {
    const tpx = Math.round(0.27 * (W / 6.9));
    for (let y = 0; y < H; y += tpx) for (let x = 0; x < W; x += tpx) ctx.drawImage(tile, x, y, tpx, tpx);
  } else { ctx.fillStyle = '#c8c8c8'; ctx.fillRect(0, 0, W, H); }
  const d = ctx.getImageData(0, 0, W, H), a = d.data;
  const rnd = mulberry32(2211);
  const nStripes = 8, sw = W / nStripes;
  const green = [104, 132, 94], cream = [216, 207, 182], fade = [224, 216, 196], dirt = [84, 78, 58];
  const streak = new Float32Array(128); for (let i = 0; i < 128; i++) streak[i] = rnd();
  for (let y = 0; y < H; y++) {
    const v = y / H;
    const fadeK = 0.08 + 0.30 * v * v;
    const hem = v > 0.962 ? 0.84 : 1;
    for (let x = 0; x < W; x++) {
      const si = Math.floor(x / sw), u = (x % sw) / sw;
      const base = si % 2 ? cream : green;
      const seam = Math.min(u, 1 - u) < 0.03 ? 0.88 : 1.0;
      let r = base[0], g = base[1], b = base[2];
      r += (fade[0] - r) * fadeK; g += (fade[1] - g) * fadeK; b += (fade[2] - b) * fadeK;
      const st = streak[Math.floor(x / 12) % 128];
      if (st > 0.52) { const s = (st - 0.52) / 0.48 * Math.max(0, (v - 0.52) / 0.48) * 0.55; r += (dirt[0] - r) * s; g += (dirt[1] - g) * s; b += (dirt[2] - b) * s; }
      const i = (y * W + x) * 4, lum = a[i] / 240;
      a[i] = clamp(r * seam * hem * lum, 0, 255); a[i + 1] = clamp(g * seam * hem * lum, 0, 255); a[i + 2] = clamp(b * seam * hem * lum, 0, 255);
    }
  }
  ctx.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
// Sagging fabric awning sheet (top edge at local origin, descending toward +Z). UV 0..1 over the sheet.
function awningSheet(len, run, pitch, o = {}) {
  const { sag = 0.05, bays = 8, sx = 56, sy = 8 } = o;
  const cols = sx + 1, rows = sy + 1;
  const pos = [], uv = [], idx = [];
  const tanP = Math.tan(pitch);
  for (let iy = 0; iy < rows; iy++) for (let ix = 0; ix < cols; ix++) {
    const u = ix / sx, v = iy / sy, x = (u - 0.5) * len, d = v * run;
    const bay = Math.abs(Math.sin(PI * (x + len / 2) / (len / bays)));
    const dy = -sag * Math.pow(bay, 1.25) * (0.18 + 0.82 * v * v) - 0.010 * Math.sin(x * 7.3 + v * 4.0) * (0.3 + 0.7 * v) * bay;
    pos.push(x, -d * tanP + dy, d); uv.push(u, 1 - v);
  }
  for (let iy = 0; iy < sy; iy++) for (let ix = 0; ix < sx; ix++) {
    const a0 = iy * cols + ix, b0 = a0 + 1, c0 = a0 + cols, d0 = c0 + 1;
    idx.push(a0, c0, b0, b0, c0, d0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// Hanging valance with soft wave; v range 0..VAL_V samples the hem band of the awning canvas.
const AW_VAL_V = 0.22 / 1.942;
function awningValance(len, h, o = {}) {
  const { sx = 48, sy = 2, wave = 0.02, sag = 0.05, bays = 8 } = o;
  const cols = sx + 1, rows = sy + 1, pos = [], uv = [], idx = [];
  for (let iy = 0; iy < rows; iy++) for (let ix = 0; ix < cols; ix++) {
    const u = ix / sx, t = iy / sy, x = (u - 0.5) * len;
    const bay = Math.abs(Math.sin(PI * (x + len / 2) / (len / bays)));
    const ys = -sag * Math.pow(bay, 1.25);
    const z = wave * Math.sin(x * 2.7 + 0.4) * (0.35 + 0.65 * t) + 0.004 * Math.sin(x * 9.0) * t;
    pos.push(x, ys * (1 - 0.55 * t) - t * h, z); uv.push(u, AW_VAL_V * (1 - t));
  }
  for (let iy = 0; iy < sy; iy++) for (let ix = 0; ix < sx; ix++) {
    const a0 = iy * cols + ix, b0 = a0 + 1, c0 = a0 + cols, d0 = c0 + 1;
    idx.push(a0, b0, c0, b0, d0, c0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- materials (scanned PBR library + bespoke canvas graphics)
function makeMaterials() {
  const M = {};
  const add = (name, mat, ud = {}) => { mat.name = name; Object.assign(mat.userData, ud); M[name] = mat; return mat; };
  const lib = (name, id, opts = {}, ud = {}) => add(name, Materials.get(id, opts), ud);
  // uncached clone with an exposure/frequency gain (linear multipliers > 1 lift dark scans without touching the shared cache)
  const libc = (name, id, opts = {}, gain = null, ud = {}) => {
    const m = Materials.clone(id, opts);
    if (gain) m.color.multiply(new THREE.Color().setRGB(gain[0], gain[1], gain[2]));
    return add(name, m, ud);
  };
  const flat = (name, opts, ud = {}) => add(name, new THREE.MeshStandardMaterial(opts), ud);
  const phys = (name, opts, ud = {}) => add(name, new THREE.MeshPhysicalMaterial(opts), ud);

  // masonry / walls (scans are dark/olive -> lifted + neutralised with per-material gain so they read as real plaster/concrete)
  libc('plasterCream', 'white_plaster_rough_01', { tile: 1.7, tint: 0xf5efe6, env: 0.42, macro: { scale: 0.36, contrast: 0.10, rough: 0.08, moss: 0.35, streak: 0.55 } }, [3.05, 3.25, 4.0]);
  libc('plasterWhite', 'white_plaster_rough_01', { tile: 1.5, tint: 0xfff8ee, env: 0.42, macro: { scale: 0.36, contrast: 0.10, rough: 0.08, moss: 0.30, streak: 0.55 } }, [3.1, 3.5, 5.0]);
  libc('plasterSand', 'white_plaster_rough_01', { tile: 2.1, tint: 0xecd8b2, env: 0.38, offsetX: 0.37, offsetY: 0.21, macro: { scale: 0.34, contrast: 0.12, rough: 0.10, moss: 0.45, streak: 0.60 } }, [2.55, 2.65, 3.2]);
  libc('plasterOld', 'worn_plaster_wall', { tile: 2.4, tint: 0xd6cdbc, env: 0.34, offsetX: 0.2, offsetY: 0.4 }, [1.42, 1.42, 1.42]);
  libc('farWall2', 'worn_plaster_wall', { tile: 2.1, tint: 0xc0b6a4, env: 0.32, offsetX: 0.55, offsetY: 0.15 }, [1.32, 1.31, 1.3]);
  libc('concrete', 'brushed_concrete', { tint: 0xd8d3c7, env: 0.35, macro: { scale: 0.5, contrast: 0.10, rough: 0.08, moss: 0.30, streak: 0.3 } }, [1.5, 1.6, 2.05]);
  libc('concreteCap', 'brushed_concrete', { tile: 1.7, tint: 0xf4f0e6, env: 0.38 }, [2.05, 2.15, 2.7]);
  libc('concreteDark', 'brushed_concrete', { tile: 2.2, tint: 0xb0ada4, env: 0.3, offsetX: 0.3, offsetY: 0.17 }, [1.35, 1.5, 1.9]);
  libc('concreteFloor', 'concrete_floor_worn_001', { tint: 0xdcd9d0, env: 0.35, roughness: 1.15 }, [1.5, 1.5, 1.45]);
  libc('concreteFloorB', 'concrete_floor_worn_001', { tint: 0xe9e5db, env: 0.35, roughness: 1.15, offsetX: 0.3, offsetY: 0.17 }, [1.62, 1.6, 1.52]);
  libc('mortarPatch', 'brushed_concrete', { tile: 1.2, tint: 0xf0ebdf, env: 0.34, offsetX: 0.2, offsetY: 0.6 }, [1.8, 1.85, 2.2]);
  lib('gravel', 'gravel_road', { tint: 0xd0c9b8, env: 0.28, roughnessClampMin: 0.88 });
  libc('stone', 'brushed_concrete', { tile: 0.55, tint: 0x9a9892, env: 0.3, normalScale: 1.3 }, [1.2, 1.25, 1.4]);
  // block walls: concrete_block_wall_03 retiled to real CB 390x190 mm; gain lifts the dark weathered scan to aged grey block
  libc('blockA', 'concrete_block_wall_03', { tile: [BLOCK_TX, BLOCK_TY], env: 0.38, roughness: 0.98, macro: { scale: 0.42, contrast: 0.11, rough: 0.10, moss: 0.55, streak: 0.35 } }, [2.45, 3.15, 4.30]);
  libc('blockB', 'concrete_block_wall_03', { tile: [BLOCK_TX, BLOCK_TY], tint: 0xd2d6dc, env: 0.38, roughness: 0.98, offsetX: 0.37, macro: { scale: 0.42, contrast: 0.11, rough: 0.10, moss: 0.55, streak: 0.35 } }, [2.45, 3.15, 4.30]);
  libc('blockC', 'concrete_block_wall_03', { tile: [BLOCK_TX, BLOCK_TY], tint: 0xbcc2c8, env: 0.38, roughness: 0.98, offsetX: 0.11, macro: { scale: 0.42, contrast: 0.11, rough: 0.10, moss: 0.55, streak: 0.35 } }, [2.45, 3.15, 4.30]);
  libc('woodSiding', 'weathered_plank_siding', { tint: 0xf4ece2, env: 0.34, macro: { scale: 0.5, contrast: 0.10, rough: 0.06, moss: 0.35, streak: 0.25 } }, [1.55, 1.5, 1.45]);

  // roofs / metal
  // R4: roof_tiles_14 (Poly Haven CC0, 1.5 m scan) — irregular dark-grey kawara with per-tile tonal variation and deep relief
  lib('roofTile', 'roof_tiles_14', { tile: [1.5, 1.5], tint: 0xdfe2e4, env: 0.46, normalScale: 1.35, roughnessClampMin: 0.66, macro: { scale: 0.28, contrast: 0.16, rough: 0.12, moss: 0.52, streak: 0.22 } });
  lib('roofTile2', 'grey_roof_tiles_02', { tile: [2.6, 2.1], tint: 0xd2d6d8, env: 0.44, normalScale: 1.0, roughnessClampMin: 0.74, macro: { scale: 0.28, contrast: 0.14, rough: 0.12, moss: 0.60, streak: 0.22 } });
  lib('roofCap', 'grey_roof_tiles_02', { tile: 0.75, tint: 0xacb2b7, env: 0.55, normalScale: 0.5, roughnessClampMin: 0.72 });
  lib('corrugated', 'worn_corrugated_iron', { tint: 0xd2d6d3, env: 0.45, normalScale: 1.2, roughnessClampMin: 0.68 });
  lib('gutter', 'painted_metal_shutter', { tile: 0.45, tint: 0x6d5a4b, env: 0.55, roughnessClampMin: 0.6, metalness: 0.3 });
  lib('acBody', 'painted_metal_shutter', { tile: 0.55, tint: 0xe8e4d8, env: 0.5, roughnessClampMin: 0.62, metalness: 0.15 });
  lib('meterBox', 'painted_metal_shutter', { tile: 0.55, tint: 0x9aa19c, env: 0.5, roughnessClampMin: 0.62, metalness: 0.2 });
  lib('mailRed', 'rusty_painted_metal', { tile: 1.15, tint: 0xf0d2c8, env: 0.5, roughnessClampMin: 0.55, normalScale: 0.9 });
  lib('steelPainted', 'painted_metal_shutter', { tile: 0.45, tint: 0x5f6b66, env: 0.5, roughnessClampMin: 0.62, metalness: 0.3 });
  lib('rustMetal', 'rusty_painted_metal', { tile: 1.2, tint: 0xd8b8a6, env: 0.45, roughnessClampMin: 0.6 });
  lib('rustMetalDark', 'rusty_painted_metal', { tile: 1.0, tint: 0x8a7770, env: 0.42, roughnessClampMin: 0.6 });

  // timber: weathered_plank_siding (1.57 m, ~0.13 m boards) is the workhorse - horizontal grain for beams/rafters/decks (swapY / default),
  // texture rotated 90 deg for vertical-grain posts & boards. (japanese_cedar_planks is bright orange - blue channel ~0 - and reads wrong for aged timber.)
  libc('woodDark', 'dark_wooden_planks', { tint: 0xd6c3ac, env: 0.3 }, [1.15, 1.1, 1.05]);
  libc('soffit', 'dark_wooden_planks', { tint: 0xe0d0bc, env: 0.28, offsetX: 0.17, offsetY: 0.09 }, [1.25, 1.2, 1.15]);
  libc('woodPost', 'weathered_plank_siding', { rotation: Math.PI / 2, env: 0.3 }, [1.15, 1.1, 1.02]);
  libc('woodWarm', 'weathered_plank_siding', { env: 0.33, offsetY: 0.31 }, [1.75, 1.55, 1.3]);
  libc('woodCedar', 'weathered_plank_siding', { env: 0.32, offsetY: 0.62 }, [1.65, 1.5, 1.35]);
  libc('woodGrey', 'weathered_plank_siding', { tint: 0xcfccc6, env: 0.3, offsetY: 0.43 }, [1.35, 1.35, 1.35]);
  libc('woodGreyPost', 'weathered_plank_siding', { rotation: Math.PI / 2, tint: 0xc9c6bf, env: 0.3, offsetX: 0.31 }, [1.2, 1.2, 1.2]);
  libc('woodWainscot', 'weathered_plank_siding', { rotation: Math.PI / 2, tint: 0xa89886, env: 0.3 }, [1.0, 0.95, 0.9]);
  libc('woodWallDark', 'japanese_wooden_wall', { env: 0.24 }, [1.6, 1.55, 1.5]);

  // plain metals (small trims / frames)
  flat('alu', { color: 0xb4b8b6, metalness: 0.8, roughness: 0.3, envMapIntensity: 1.0 });
  flat('aluBronze', { color: 0x3b3129, metalness: 0.65, roughness: 0.42, envMapIntensity: 0.9 });
  flat('steel', { color: 0x999fa2, metalness: 0.85, roughness: 0.38, envMapIntensity: 1.0 });
  flat('copper', { color: 0x8f5a3e, metalness: 0.7, roughness: 0.48, envMapIntensity: 0.7 });
  flat('darkIron', { color: 0x232527, metalness: 0.55, roughness: 0.62, envMapIntensity: 0.5 });
  flat('hoseGreen', { color: 0x39573f, roughness: 0.55, envMapIntensity: 0.4 });

  // glazing: realistic reflective glass with interior depth
  const glassBase = { roughness: 0.04, metalness: 0, transparent: true, envMapIntensity: 2.1, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false, side: THREE.DoubleSide, specularIntensity: 1.0 };
  phys('glassClear', { ...glassBase, color: 0x4a5b64, opacity: 0.44 }, { noCast: true, noReceive: true, renderOrder: 3 });
  phys('glassDim', { ...glassBase, color: 0x3b4950, opacity: 0.56, envMapIntensity: 2.0 }, { noCast: true, noReceive: true, renderOrder: 3 });
  phys('glassShop', { ...glassBase, color: 0x6b818a, opacity: 0.32, envMapIntensity: 2.2, roughness: 0.035 }, { noCast: true, noReceive: true, renderOrder: 3 });
  phys('glassDusty', { ...glassBase, color: 0x58686f, opacity: 0.5, envMapIntensity: 1.9, roughness: 0.12, clearcoatRoughness: 0.1 }, { noCast: true, noReceive: true, renderOrder: 3 });
  const frost = frostedTexture();
  add('glassFrosted', new THREE.MeshPhysicalMaterial({ map: frost, color: 0xb7c6c4, roughness: 0.24, metalness: 0, transparent: true, opacity: 0.86, envMapIntensity: 2.0, ior: 1.5, clearcoat: 1.0, clearcoatRoughness: 0.08, depthWrite: false, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: frost, emissiveIntensity: 0.055 }), { noCast: true, noReceive: true, renderOrder: 3 });
  const shoji = shojiTexture();
  add('shojiPaper', new THREE.MeshStandardMaterial({ map: shoji, color: 0xffffff, roughness: 0.95, envMapIntensity: 0.25, emissive: 0xffffff, emissiveMap: shoji, emissiveIntensity: 0.30 }), { noCast: true });
  flat('interiorDark', { color: 0x0b0d0d, roughness: 0.95, envMapIntensity: 0.08 }, { noCast: true });

  // curtains & cloth (soft plain cream / beige linen, real weave, subtle backlit translucency)
  const fab = (name, hex, { emissive = 0, env = 0.24, noCast = true } = {}) => {
    const map = fabricMap(hex), nm = fabricNormal();
    const m = new THREE.MeshStandardMaterial({ map, normalMap: nm, roughness: 0.95, metalness: 0, color: 0xffffff, side: THREE.DoubleSide, envMapIntensity: env, vertexColors: true });
    if (emissive > 0 && map) { m.emissive = new THREE.Color(0xffe7c2); m.emissiveMap = map; m.emissiveIntensity = emissive; }
    return add(name, m, { noCast });
  };
  fab('curtainCream', 0xefe6d2, { emissive: 0.14, env: 0.46 });
  fab('curtainBeige', 0xd9c9aa, { emissive: 0.11, env: 0.46 });
  fab('clothWhite', 0xd9d2c1, { emissive: 0.0, noCast: false });
  fab('clothPink', 0xd4b3aa, { emissive: 0.0, noCast: false });
  add('clothBlue', Materials.clone('rough_linen', { tint: 0xbdd0e4, env: 0.26, roughness: 0.96, side: THREE.DoubleSide, vertexColors: true }), { noCast: false });

  // shop interior (bespoke canvas mural + goods)
  const sh = shelvesTexture();
  add('shopShelves', new THREE.MeshStandardMaterial({ map: sh, roughness: 0.92, emissive: 0xffffff, emissiveMap: sh, emissiveIntensity: 0.55, envMapIntensity: 0.15 }), { noCast: true });
  const fr = fridgeTexture();
  add('shopFridge', new THREE.MeshStandardMaterial({ map: fr, roughness: 0.28, metalness: 0.1, emissive: 0xffffff, emissiveMap: fr, emissiveIntensity: 1.05, envMapIntensity: 0.5 }), { noCast: true });
  flat('shopFloor', { color: 0x3a342c, roughness: 0.85, envMapIntensity: 0.1 }, { noCast: true });
  flat('shopGoodsA', { color: 0xb6402f, roughness: 0.7, envMapIntensity: 0.2 }, { noCast: true });
  flat('shopGoodsB', { color: 0xd9b24a, roughness: 0.7, envMapIntensity: 0.2 }, { noCast: true });
  flat('shopGoodsC', { color: 0x3f74a0, roughness: 0.7, envMapIntensity: 0.2 }, { noCast: true });
  flat('shopGoodsD', { color: 0xdcd6c0, roughness: 0.7, envMapIntensity: 0.2 }, { noCast: true });

  // signage & paper (bespoke graphics stay canvas textures)
  const sign = signTexture();
  add('signBoard', new THREE.MeshStandardMaterial({ map: sign, roughness: 0.86, envMapIntensity: 0.32 }));
  const pm = (name, kind) => add(name, new THREE.MeshStandardMaterial({ map: posterTexture(kind), roughness: 0.88, envMapIntensity: 0.28, side: THREE.DoubleSide }));
  pm('posterMatsuri', 'matsuri'); pm('posterIce', 'ice'); pm('posterRamune', 'ramune');
  // striped linen awning (scanned weave recoloured into sun-faded green / cream stripes)
  const awnMap = awningTexture();
  const awnNor = fabricNormal();
  if (awnNor) { awnNor.repeat.set(6.9 / 0.27, 1.942 / 0.27); awnNor.needsUpdate = true; }
  add('awning', new THREE.MeshStandardMaterial({ map: awnMap, normalMap: awnNor, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.3 }), { noCast: false });
  add('aframe', new THREE.MeshStandardMaterial({ map: aframeTexture(), roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.3 }));
  add('openSign', new THREE.MeshStandardMaterial({ map: openSignTexture(), roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.3 }));
  add('crate', new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.55, envMapIntensity: 0.45 }));
  add('fanGrille', new THREE.MeshStandardMaterial({ map: fanTexture(), roughness: 0.5, metalness: 0.35, envMapIntensity: 0.6 }));
  add('vent', new THREE.MeshStandardMaterial({ map: ventTexture(), roughness: 0.6, metalness: 0.3, envMapIntensity: 0.5 }));
  add('meterFace', new THREE.MeshStandardMaterial({ map: meterTexture(), roughness: 0.5, metalness: 0.2, envMapIntensity: 0.5 }));
  add('mailMark', new THREE.MeshStandardMaterial({ map: mailMarkTexture(), transparent: true, roughness: 0.6, depthWrite: false }), { noCast: true, renderOrder: 4 });
  for (const [nm, txt] of [['plateSato', '佐藤'], ['plateSuzuki', '鈴木'], ['plateTanaka', '田中']]) {
    add(nm, new THREE.MeshStandardMaterial({ map: plateTexture(txt, true), roughness: 0.8, envMapIntensity: 0.3 }));
  }
  // translucent grime decals
  add('moss', new THREE.MeshStandardMaterial({ map: mossTexture(), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { noCast: true, renderOrder: 4 });
  add('stain', new THREE.MeshStandardMaterial({ map: stainTexture(), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { noCast: true, renderOrder: 4 });
  // fallback plants & plastics (used only when library models are unavailable)
  flat('leafDark', { color: 0x35522a, roughness: 0.9, envMapIntensity: 0.3 });
  flat('leafMid', { color: 0x557a38, roughness: 0.9, envMapIntensity: 0.3 });
  flat('leafLight', { color: 0x7d9a4c, roughness: 0.88, envMapIntensity: 0.3 });
  flat('terracotta', { color: 0x9a5a3c, roughness: 0.92, envMapIntensity: 0.25 });
  flat('potPlastic', { color: 0x5a5048, roughness: 0.7, envMapIntensity: 0.3 });
  flat('soilPot', { color: 0x2c2218, roughness: 1, envMapIntensity: 0.15 });
  flat('plasticRed', { color: 0xb63a2e, roughness: 0.48, envMapIntensity: 0.5 });
  flat('plasticBlue', { color: 0x3568a0, roughness: 0.48, envMapIntensity: 0.5 });
  flat('bristles', { color: 0x8a7448, roughness: 0.95, envMapIntensity: 0.2 });
  flat('darkGreenPaint', { color: 0x2d4a3c, roughness: 0.6, envMapIntensity: 0.4 });
  flat('jointDark', { color: 0x4b4740, roughness: 0.95, envMapIntensity: 0.2 });
  flat('lightGlow', { color: 0xfff1cf, roughness: 0.6, emissive: 0xffe6b0, emissiveIntensity: 0.9, envMapIntensity: 0.2 }, { noCast: true });
  return M;
}

// ---------------------------------------------------------------- reusable props
function addACUnit(bin, x, y, z, ry = 0, o = {}) {
  const { pipe = true, pipeH = 1.25 } = o;
  const P = xf(x, y, z, ry);
  const add = (mat, g, lx = 0, ly = 0, lz = 0) => { g.translate(lx, ly, lz); bin.add(mat, g, P); };
  add('acBody', gBox(0.78, 0.56, 0.28), 0, 0.36, 0);
  add('acBody', gBox(0.80, 0.03, 0.30), 0, 0.655, 0);
  add('steel', gBox(0.08, 0.07, 0.30), -0.27, 0.035, 0);
  add('steel', gBox(0.08, 0.07, 0.30), 0.27, 0.035, 0);
  // shallow recessed panel + fan grille disc
  const panel = gBox(0.50, 0.5, 0.012); panel.translate(-0.10, 0.37, 0.142); bin.add('darkIron', panel, P);
  const rim = new THREE.TorusGeometry(0.228, 0.014, 5, 22); rim.translate(-0.10, 0.37, 0.154); bin.add('acBody', rim, P);
  const fan = new THREE.CircleGeometry(0.222, 20); fan.translate(-0.10, 0.37, 0.153); bin.add('fanGrille', fan, P);
  for (let i = 0; i < 5; i++) add('gutter', gBox(0.20, 0.013, 0.014), 0.245, 0.23 + i * 0.07, 0.143);
  add('roofCap', gBox(0.075, 0.024, 0.014), -0.10, 0.63, 0.148);
  if (pipe) {
    for (const dx of [0, -0.055]) {
      const c = gCyl(0.016, 0.016, pipeH, 6, 1, 1); c.translate(0.44 + dx, 0.46 + pipeH / 2, -0.125); bin.add('copper', c, P);
    }
    const h = gCyl(0.016, 0.016, 0.18, 6, 1, 1); h.rotateX(PI / 2); h.translate(0.415, 0.46 + pipeH, -0.20); bin.add('copper', h, P);
    for (let i = 0; i < 3; i++) { const cl = gBox(0.09, 0.025, 0.18); cl.translate(0.412, 0.75 + i * 0.42, -0.20); bin.add('acBody', cl, P); }
    const d = gCyl(0.012, 0.012, 0.46, 6, 1, 1); d.rotateZ(0.5); d.translate(0.34, -0.14, -0.03); bin.add('gutter', d, P);
  }
}
// procedural pot (fallback only; primary path = potted_plant_01 / potted_plant_02 library models)
function addPotProc(bin, x, y, z, s = 1, kind = 0, potMat = 'terracotta') {
  const P = xf(x, y, z);
  const pot = gCyl(0.145 * s, 0.10 * s, 0.24 * s, 10, 1, 1); pot.translate(0, 0.12 * s, 0); bin.add(potMat, pot, P);
  const rim = gCyl(0.162 * s, 0.156 * s, 0.036 * s, 10, 1, 1); rim.translate(0, 0.236 * s, 0); bin.add(potMat, rim, P);
  const soil = gCyl(0.13 * s, 0.13 * s, 0.02 * s, 10, 1, 1); soil.translate(0, 0.252 * s, 0); bin.add('soilPot', soil, P);
  if (kind === 0) {
    const b = new THREE.IcosahedronGeometry(0.19 * s, 1); b.scale(1.05, 0.9, 1.05); b.translate(0, 0.42 * s, 0); bin.add('leafMid', b, P);
    const c = new THREE.IcosahedronGeometry(0.13 * s, 1); c.translate(0.08 * s, 0.55 * s, 0.05 * s); bin.add('leafLight', c, P);
    const d = new THREE.IcosahedronGeometry(0.12 * s, 1); d.translate(-0.10 * s, 0.46 * s, -0.06 * s); bin.add('leafDark', d, P);
  } else {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * PI * 2, hgt = (0.36 + (i % 2) * 0.14) * s;
      const lf = gCyl(0.012 * s, 0.055 * s, hgt, 5, 1, 1);
      lf.rotateZ(Math.cos(a) * 0.42); lf.rotateX(Math.sin(a) * 0.42);
      lf.translate(Math.cos(a) * 0.08 * s, (0.26 + hgt * 0.42) * s, Math.sin(a) * 0.08 * s); bin.add(i % 2 ? 'leafMid' : 'leafDark', lf, P);
    }
  }
}
// Potted plants: real library models (potted_plant_01 tall = kind 1, potted_plant_02 low = kind 2) queued per building group.
// Procedural fallback is generated later only if the library model cannot be loaded.
function addPlant(bin, req, x, y, z, s = 1, kind = 1, ry = 0) {
  const slot = kind === 2 ? 'potted_plant_02' : 'potted_plant_01';
  if (req) req.push({ key: slot + ':1', x, y, z, ry, s, fb: kind === 2 ? 'pot2' : 'pot1' });
  else addPotProc(bin, x, y, z, s * 1.15, kind === 2 ? 0 : 1, 'terracotta');
}
// Plastic stool: library model (lod 0) queued; procedural fallback only if the library is unavailable.
function addStoolProc(bin, x, y, z, ry = 0) {
  const h = 0.42, r = 0.165, P = xf(x, y, z, ry);
  const seat = gCyl(r, r * 0.88, 0.05, 14, 1, 1); seat.translate(0, h, 0); bin.add('plasticRed', seat, P);
  const rim = new THREE.TorusGeometry(r * 0.97, 0.018, 5, 14); rim.rotateX(PI / 2); rim.translate(0, h + 0.026, 0); bin.add('plasticRed', rim, P);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = gCyl(0.018, 0.023, h, 6, 1, 1); leg.rotateX(sz * 0.10); leg.rotateZ(-sx * 0.12); leg.translate(sx * (r * 0.62), h / 2, sz * (r * 0.62)); bin.add('plasticBlue', leg, P);
  }
  const ring = new THREE.TorusGeometry(r * 0.58, 0.012, 5, 12); ring.rotateX(PI / 2); ring.translate(0, h * 0.36, 0); bin.add('plasticBlue', ring, P);
}
function addStool(bin, req, x, y, z, ry = 0) {
  if (req) req.push({ key: 'plastic_stool:0', x, y, z, ry, s: 1, fb: 'stool' });
  else addStoolProc(bin, x, y, z, ry);
}
function addBroom(bin, x, y, z, ry = 0, o = {}) {
  const { len = 1.32, base = 0.26, ang = 0.17 } = o;
  const P = xf(x, y, z, ry);
  const h = gCyl(0.016, 0.019, len, 6, 1, 1); h.rotateX(-ang); h.translate(0, len / 2 * Math.cos(ang) + 0.06, base - len / 2 * Math.sin(ang)); bin.add('woodGreyPost', h, P);
  const head = gBox(0.27, 0.12, 0.075); head.rotateX(-ang); head.rotateZ(0.07); head.translate(0, 0.085, base + 0.075); bin.add('bristles', head, P);
  const band = gBox(0.25, 0.032, 0.082); band.rotateX(-ang); band.translate(0.005, 0.155, base + 0.058); bin.add('gutter', band, P);
}
function addBench(bin, x, y, z, ry = 0, w = 1.5) {
  const P = xf(x, y, z, ry);
  for (let i = 0; i < 4; i++) { const g = gBox(w, 0.032, 0.105); g.translate(0, 0.445, -0.175 + i * 0.117); bin.add('woodWarm', g, P); }
  const tilt = -0.15;
  for (let i = 0; i < 2; i++) { const g = gBox(w, 0.10, 0.032); g.rotateX(tilt); g.translate(0, 0.63 + i * 0.145, -0.275 - i * 0.022); bin.add('woodWarm', g, P); }
  for (const s of [-1, 1]) {
    const lx = s * (w / 2 - 0.17);
    const lg = gBox(0.045, 0.43, 0.42); lg.translate(lx, 0.215, -0.045); bin.add('darkIron', lg, P);
    const bg = gBox(0.045, 0.56, 0.04); bg.rotateX(tilt); bg.translate(lx, 0.66, -0.30); bin.add('darkIron', bg, P);
    const fg = gBox(0.045, 0.04, 0.42); fg.translate(lx, 0.415, -0.045); bin.add('darkIron', fg, P);
  }
  const cross = gBox(w - 0.34, 0.035, 0.035); cross.translate(0, 0.17, -0.13); bin.add('darkIron', cross, P);
}
function addLowTable(bin, x, y, z, ry = 0) {
  const P = xf(x, y, z, ry);
  const top = gCyl(0.33, 0.33, 0.035, 18, 1, 1); top.translate(0, 0.62, 0); bin.add('woodWarm', top, P);
  const rim = gCyl(0.342, 0.342, 0.022, 18, 1, 1); rim.translate(0, 0.598, 0); bin.add('woodDark', rim, P);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = gCyl(0.022, 0.026, 0.60, 6, 1, 1); leg.translate(sx * 0.21, 0.30, sz * 0.21); bin.add('darkIron', leg, P);
  }
  const ash = gCyl(0.055, 0.05, 0.045, 10, 1, 1); ash.translate(0.12, 0.66, 0.08); bin.add('alu', ash, P);
  const tbox = gBox(0.22, 0.085, 0.12); tbox.rotateY(0.3); tbox.translate(-0.10, 0.68, -0.03); bin.add('acBody', tbox, P);
  const bot = gCyl(0.032, 0.028, 0.19, 8, 1, 1); bot.translate(0.17, 0.74, -0.15); bin.add('darkGreenPaint', bot, P);
  const cap = gCyl(0.016, 0.018, 0.04, 8, 1, 1); cap.translate(0.17, 0.855, -0.15); bin.add('plasticRed', cap, P);
}
function addCrate(bin, x, y, z, ry = 0, o = {}) {
  const { w = 0.46, h = 0.31, d = 0.34 } = o;
  const P = xf(x, y, z, ry);
  const body = gBox(w, h, d, 1, 1, { fit: true }); body.translate(0, h / 2, 0); bin.add('crate', body, P);
  const inner = gBox(w - 0.07, 0.02, d - 0.07); inner.translate(0, h - 0.005, 0); bin.add('interiorDark', inner, P);
  for (const s of [-1, 1]) { const rib = gBox(0.03, h - 0.03, 0.03); rib.translate(s * (w / 2 - 0.015), h / 2, d / 2 - 0.015); bin.add('plasticBlue', rib, P); }
}
function addAFrame(bin, x, y, z, ry = 0) {
  const w = 0.54, h = 0.72, a = 0.30, P = xf(x, y, z, ry);
  const fg = new THREE.PlaneGeometry(w, h); fg.rotateX(-a); fg.translate(0, h / 2 * Math.cos(a), h / 2 * Math.sin(a)); bin.add('aframe', fg, P);
  const bg = new THREE.PlaneGeometry(w, h); bg.rotateY(PI); bg.rotateX(a); bg.translate(0, h / 2 * Math.cos(a), -h / 2 * Math.sin(a)); bin.add('aframe', bg, P);
  const top = gBox(w + 0.05, 0.035, 0.045); top.translate(0, h * Math.cos(a) + 0.005, 0); bin.add('woodDark', top, P);
  for (const s of [-1, 1]) {
    const base = gBox(w + 0.04, 0.045, 0.035); base.translate(0, 0.025, s * (h * Math.sin(a) - 0.01)); bin.add('woodDark', base, P);
    const side = gBox(0.03, 0.03, 2 * h * Math.sin(a)); side.translate(s * (w / 2 - 0.012), 0.025, 0); bin.add('woodDark', side, P);
  }
}
function addMailbox(bin, x, y, z, ry = 0) {
  const P = xf(x, y, z, ry);
  const base = gBox(0.36, 0.12, 0.36); base.translate(0, 0.06, 0); bin.add('concrete', base, P);
  const post = gBox(0.11, 0.74, 0.11); post.translate(0, 0.49, 0); bin.add('woodPost', post, P);
  const body = gCyl(0.16, 0.16, 0.52, 14, 1, 1); body.translate(0, 1.12, 0); bin.add('mailRed', body, P);
  const dome = new THREE.SphereGeometry(0.16, 14, 6, 0, PI * 2, 0, PI / 2); dome.translate(0, 1.38, 0); bin.add('mailRed', dome, P);
  const bottom = gCyl(0.17, 0.17, 0.05, 14, 1, 1); bottom.translate(0, 0.86, 0); bin.add('mailRed', bottom, P);
  const neck = gCyl(0.085, 0.11, 0.08, 10, 1, 1); neck.translate(0, 0.82, 0); bin.add('mailRed', neck, P);
  const hood = gBox(0.25, 0.03, 0.11); hood.translate(0, 1.245, 0.15); bin.add('mailRed', hood, P);
  const slot = gBox(0.2, 0.03, 0.02); slot.translate(0, 1.21, 0.168); bin.add('interiorDark', slot, P);
  const mk = new THREE.PlaneGeometry(0.17, 0.17); mk.translate(0, 1.07, 0.164); bin.add('mailMark', mk, P);
  const pl = gBox(0.15, 0.06, 0.012); pl.translate(0, 0.965, 0.162); bin.add('acBody', pl, P);
}

// ---------------------------------------------------------------- curved block walls (kit components, world space)
function buildWalls(bin, colliders, mats, parent) {
  const L = LANDMARKS;
  const kitGroups = [];
  const addTo = (grp, name) => { grp.name = name; kitGroups.push(grp); return grp; };
  const common = {
    capMaterial: mats.concreteCap, footingMaterial: mats.concrete, pilasterMaterial: mats.concrete,
    capThickness: 0.06, capProud: 0.03, footingHeight: 0.10, footingProud: 0.045,
    moss: false, mossMaterial: mats.moss,
  };
  // A) left tall block wall along the road curve, z 1.0..34.5, lateral -3.35 (R9: moved out 0.4 m; height raised 1.35 -> 1.75)
  const leftCurve = { zMin: L.blockWall.zMin, zMax: L.blockWall.zMax, lateral: L.blockWall.lateral, roadX, segLen: 1.5 };
  const left = buildBlockWall({ ...common, curve: leftCurve, height: 1.75, thickness: 0.15,
    pilasterEvery: 3.2, pilasterSize: 0.19, pilasterDepth: 0.19, seed: 71, mossSide: -1, mossBandHeight: 0.44, mossBandY: 0.30 });
  addTo(left, 'blockWallLeft');
  colliders.push(...wallCollider({ curve: leftCurve, thickness: 0.15, pad: 0.04, chunk: 3.6, label: 'block wall' }));
  // B) right low wall z 15.2..36.0 at lateral 3.05
  const rightCurve = { zMin: 15.2, zMax: L.rightWall.zMax, lateral: L.rightWall.lateral, roadX, segLen: 1.6 };
  const right = buildBlockWall({ ...common, curve: rightCurve, height: 0.85, thickness: 0.15,
    pilasterEvery: 3.0, pilasterSize: 0.19, pilasterDepth: 0.19, pilasterAtStart: false, seed: 91, mossSide: 1, mossBandHeight: 0.44, mossBandY: 0.30 });
  addTo(right, 'blockWallRight');
  colliders.push(...wallCollider({ curve: rightCurve, thickness: 0.15, pad: 0.04, chunk: 3.6, label: 'right wall' }));
  // return wall at z = 15.2 from lateral 3.05 to 5.2 (height 1.1) + gate pillar
  {
    const z = 15.2, yaw = roadYaw(z);
    const xc = roadX(z) + 4.24;
    const tf = [{ x: xc, z, ry: yaw, length: 2.0 }];
    const rw = buildBlockWall({ ...common, transforms: tf, height: 1.1, thickness: 0.15,
      pilasterEvery: 0, endPilaster: true, pilasterSize: 0.19, pilasterDepth: 0.22, seed: 55,
      mossSide: -1, tints: [0xd2d6dc], mossBandHeight: 0.40, mossBandY: 0.28 });
    addTo(rw, 'returnWall');
    const pillar = buildBlockWall({
      pillar: { width: 0.36, depth: 0.36, height: 1.2, bottom: 0.02,
        base: { width: 0.44, depth: 0.44, height: 0.14, y: 0 },
        cap: { width: 0.46, depth: 0.46, height: 0.075, y: 1.26 } },
      pillarMaterial: mats.concrete, pillarBaseMaterial: mats.concreteDark, pillarCapMaterial: mats.concreteCap,
      position: [roadX(z) + 3.05, 0, z], ry: yaw,
    });
    addTo(pillar, 'gatePillar');
    // address plate on the pillar face toward the vending nook (-Z side)
    const P = xf(roadX(z) + 3.05, 0, z, yaw);
    const num = new THREE.PlaneGeometry(0.11, 0.30); num.rotateY(PI); num.translate(0, 0.95, -0.187); bin.add('plateTanaka', num, P);
    colliders.push({ minX: roadX(z) + 3.05 - 0.27, maxX: roadX(z) + 3.05 + 0.27, minZ: z - 0.27, maxZ: z + 0.27, label: 'gate pillar' });
    colliders.push({ minX: roadX(z) + 3.22, maxX: roadX(z) + 5.28, minZ: z - 0.14, maxZ: z + 0.14, label: 'return wall' });
  }
  parent.add(mergeKitGroups(kitGroups, 'blockWallsKit'));
}
// ---------------------------------------------------------------- shop forecourt slab (world space)
function buildForecourt(bin) {
  const lat0 = 2.70, lat1 = 6.0, zA = -7.2, zB = 4.2;
  const n = 8, dz = (zB - zA) / n, rngF = new RNG(4242), rnd = () => rngF.next();
  const latC = (lat0 + lat1) / 2, width = lat1 - lat0, thick = 0.14;
  for (let i = 0; i < n; i++) {
    const za = zA + i * dz, zb = za + dz, zc = (za + zb) / 2;
    const xc = roadX(zc) + latC, ry = roadYaw(zc);
    const topY = 0.013 + (rnd() - 0.5) * 0.004;
    const ox = rnd() * 1.7, oz = rnd() * 1.7;
    const g = gBox(width + 0.012, thick, dz + 0.008, 1, 1, { uo: [ox, ox, ox, ox, ox, ox], vo: oz });
    bin.add(i % 3 === 1 ? 'concreteFloorB' : 'concreteFloor', g, xf(xc, topY - thick / 2, zc, ry));
    // bevelled edge of each slab segment (subtle shadow gap at the joints)
    const ej = gBox(width - 0.03, 0.012, 0.03); ej.translate(0, 0.0, dz / 2 + 0.0015); bin.add('jointDark', ej, xf(xc, topY - 0.006, zc, ry));
  }
  // dark expansion joints across each segment boundary
  for (let i = 1; i < n; i++) {
    const z = zA + i * dz, xc = roadX(z) + latC, ry = roadYaw(z);
    const j = gBox(width - 0.06, 0.006, 0.024); j.translate(0, 0.0148, 0);
    bin.add('jointDark', j, xf(xc, 0.0, z, ry));
  }
  // outer edge kerb lip along the field side (lat 5.95..6.05)
  for (let i = 0; i < n; i++) {
    const za = zA + i * dz, zb = za + dz, zc = (za + zb) / 2;
    const k = gBox(0.10, 0.10, dz + 0.01);
    bin.add('concrete', k, xf(roadX(zc) + lat1 + 0.02, 0.0, zc, roadYaw(zc)));
  }
  return { lat0, lat1, zA, zB, y: 0.015 };
}

// ---------------------------------------------------------------- HOUSE A (two-storey plaster + timber, irimoya-like roof)
function buildHouseA(bin) {
  const W = 10.5, D = 8.5, hx = W / 2, hz = D / 2;
  const PL = 0.55;                 // plinth top / ground floor level
  const upperTop = 5.6;            // top of upper wall
  const pitch = 25.5 * PI / 180;   // main roof pitch
  const tanP = Math.tan(pitch);
  const eaveOver = 0.65, run = hz + eaveOver;
  const ridgeY = upperTop + hz * tanP;     // ~7.63
  const roofLen = W + 1.1;
  // --- plinth, walls, timber bands
  { const g = gBox(W + 0.16, PL + 0.15, D + 0.16); g.translate(0, (PL - 0.15) / 2, 0); bin.add('concreteDark', g); }
  { const g = gBox(W, 2.45, D); g.translate(0, PL + 1.225, 0); bin.add('plasterCream', g); }
  { const g = gBox(W, 2.65, D); g.translate(0, 4.275, 0); bin.add('plasterCream', g); }
  // belt beam between storeys
  { const a = gBox(W + 0.16, 0.15, 0.10); a.translate(0, 3.02, hz + 0.03); bin.add('woodDark', a);
    const b = gBox(W + 0.16, 0.15, 0.10); b.translate(0, 3.02, -hz - 0.03); bin.add('woodDark', b);
    for (const s of [-1, 1]) { const c = gBox(0.10, 0.15, D + 0.16); c.translate(s * (hx + 0.03), 3.02, 0); bin.add('woodDark', c); } }
  // corner posts (ground + upper, slightly proud) - vertical grain
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p = gBox(0.14, 2.5, 0.14); p.translate(sx * (hx - 0.02), PL + 1.23, sz * (hz - 0.02)); bin.add('woodPost', p);
    const q = gBox(0.13, 2.62, 0.13); q.translate(sx * (hx + 0.035), 4.28, sz * (hz + 0.035)); bin.add('woodPost', q);
  }
  // wainscot (dark vertical cedar boards) around ground floor
  const wains = [[-5.25, -4.32], [-1.36, 0.43], [1.47, 5.25]];
  for (const [x0, x1] of wains) {
    const w = x1 - x0, cx = (x0 + x1) / 2;
    const g = gBox(w, 0.60, 0.032); g.translate(cx, PL + 0.30, hz + 0.016); bin.add('woodWainscot', g);
    const cap = gBox(w + 0.02, 0.04, 0.055); cap.translate(cx, PL + 0.62, hz + 0.022); bin.add('woodDark', cap);
    const bb = gBox(w + 0.02, 0.045, 0.045); bb.translate(cx, PL + 0.0225, hz + 0.02); bin.add('woodDark', bb);
  }
  for (const sx of [-1, 1]) {
    const g = gBox(0.032, 0.60, D); g.translate(sx * (hx + 0.016), PL + 0.30, 0); bin.add('woodWainscot', g);
    const cap = gBox(0.055, 0.04, D + 0.02); cap.translate(sx * (hx + 0.022), PL + 0.62, 0); bin.add('woodDark', cap);
    const bb = gBox(0.045, 0.045, D + 0.02); bb.translate(sx * (hx + 0.02), PL + 0.0225, 0); bin.add('woodDark', bb);
  }
  { const g = gBox(W, 0.60, 0.032); g.translate(0, PL + 0.30, -hz - 0.016); bin.add('woodWainscot', g); }
  // --- main gable roof (scanned kawara + individual eave tile ends)
  const rMatOpts = { mat: 'woodWarm', spacing: 0.455, rw: 0.058, rh: 0.082 };
  const F = addSlope(bin, { len: roofLen, run, pitch, thick: 0.095, x: 0, y: ridgeY, z: 0, dir: '+z', top: 'roofTile', under: 'soffit', rafters: rMatOpts, uo: 0.3 });
  const B = addSlope(bin, { len: roofLen, run, pitch, thick: 0.095, x: 0, y: ridgeY, z: 0, dir: '-z', top: 'roofTile', under: 'soffit', rafters: rMatOpts, uo: 0.6 });
  addEaveTrim(bin, F, { len: roofLen, fascia: 'woodDark' });
  addEaveTrim(bin, B, { len: roofLen, fascia: 'woodDark' });
  addKawaraEave(bin, F, { len: roofLen, col: FW });
  addKawaraEave(bin, B, { len: roofLen, col: FW });
  addVerge(bin, F, roofLen); addVerge(bin, B, roofLen);
  addRidge(bin, { x: 0, y: ridgeY, z: 0, len: roofLen, mat: 'roofCap' });
  // --- white plaster gable ends + timber trim + vent louvres
  {
    const yb = 5.5;
    const tuv = [[-4.25, yb], [4.25, yb], [0, ridgeY - 0.03]];
    const gR = gTri([[-4.25, yb], [4.25, yb], [0, ridgeY - 0.03]], tuv);
    gR.rotateY(PI / 2); gR.translate(hx - 0.004, 0, 0); bin.add('plasterWhite', gR);
    const gL = gTri([[-4.25, yb], [4.25, yb], [0, ridgeY - 0.03]], tuv);
    gL.rotateY(-PI / 2); gL.translate(-hx + 0.004, 0, 0); bin.add('plasterWhite', gL);
    for (const sx of [-1, 1]) {
      const xp = sx * (hx + 0.022);
      // tie beam, king post, collar
      const tie = gBox(0.09, 0.13, 8.6); tie.translate(xp, 5.63, 0); bin.add('woodDark', tie);
      const king = gBox(0.085, ridgeY - 5.72 - 0.25, 0.11); king.translate(xp, (5.7 + ridgeY - 0.25) / 2, 0); bin.add('woodPost', king);
      const collar = gBox(0.075, 0.09, 3.4); collar.translate(xp, 6.25, 0); bin.add('woodDark', collar);
      // louvre vent
      const v = new THREE.PlaneGeometry(0.62, 0.30); v.rotateY(sx * PI / 2); v.translate(sx * (hx + 0.012), 6.62, 0); bin.add('vent', v);
      const vf = gBox(0.05, 0.38, 0.70); vf.translate(sx * (hx + 0.005), 6.62, 0); bin.add('woodDark', vf);
    }
  }
  // --- lower skirt roof (hisashi) on four sides with smaller scanned tiles + kawara eave ends
  {
    const yTop = 2.92, rp = 20 * PI / 180, sRun = 0.95, sLenFB = W + 2 * sRun, sLenS = D;
    const rm = { mat: 'woodWarm', spacing: 0.5, rw: 0.048, rh: 0.065 };
    const sF = addSlope(bin, { len: sLenFB, run: sRun, pitch: rp, thick: 0.08, x: 0, y: yTop, z: hz, dir: '+z', top: 'roofTile2', under: 'soffit', rafters: rm, uo: 0.0 });
    const sB = addSlope(bin, { len: sLenFB, run: sRun, pitch: rp, thick: 0.08, x: 0, y: yTop, z: -hz, dir: '-z', top: 'roofTile2', under: 'soffit', rafters: rm, uo: 0.26 });
    const sR = addSlope(bin, { len: sLenS, run: sRun, pitch: rp, thick: 0.08, x: hx, y: yTop, z: 0, dir: '+x', top: 'roofTile2', under: 'soffit', rafters: rm, uo: 0.0 });
    const sL = addSlope(bin, { len: sLenS, run: sRun, pitch: rp, thick: 0.08, x: -hx, y: yTop, z: 0, dir: '-x', top: 'roofTile2', under: 'soffit', rafters: rm, uo: 0.52 });
    addEaveTrim(bin, sF, { len: sLenFB, fascia: 'woodDark', fh: 0.11 });
    addEaveTrim(bin, sB, { len: sLenFB, fascia: 'woodDark', fh: 0.11 });
    addEaveTrim(bin, sR, { len: sLenS, fascia: 'woodDark', fh: 0.11 });
    addEaveTrim(bin, sL, { len: sLenS, fascia: 'woodDark', fh: 0.11 });
    addKawaraEave(bin, sF, { len: sLenFB, col: FW2, seg: 6 });
    addKawaraEave(bin, sB, { len: sLenFB, col: FW2, seg: 6 });
    addKawaraEave(bin, sR, { len: sLenS, col: FW2, seg: 6 });
    addKawaraEave(bin, sL, { len: sLenS, col: FW2, seg: 6 });
    // closing board along wall under the skirt roof
    for (const [w, d, x, z] of [[W + 0.1, 0.06, 0, hz + 0.03], [W + 0.1, 0.06, 0, -hz - 0.03], [0.06, D + 0.1, hx + 0.03, 0], [0.06, D + 0.1, -hx - 0.03, 0]]) {
      const cb = gBox(w, 0.10, d); cb.translate(x, yTop - 0.03, z); bin.add('woodDark', cb);
    }
  }
  // --- downpipes, stains, moss, foundation vents
  const eaveY = ridgeY - run * tanP;
  addDownpipe(bin, 4.9, 2.73, eaveY - 0.20, run + 0.065, { phase: 1 });
  addDownpipe(bin, 5.65, 2.45, 0.02, hz + 0.95 + 0.065, { phase: -1 });
  addDownpipe(bin, -5.65, 2.45, 0.02, -hz - 0.95 - 0.065, { phase: 1 });
  addDecal(bin, 'stain', hx + 0.012, 4.15, 3.55, 0.5, 2.1, PI / 2);
  addDecal(bin, 'stain', 5.05, 1.88, hz + 0.014, 0.5, 1.25, 0);
  addDecal(bin, 'stain', 2.3, 0.28, hz + 0.092, 0.9, 0.42, 0);
  addDecal(bin, 'moss', 0.0, 0.30, hz + 0.092, 10.4, 0.44, 0);
  addDecal(bin, 'moss', hx + 0.092, 0.30, 0, 8.4, 0.44, PI / 2);
  addDecal(bin, 'moss', -hx - 0.092, 0.30, 0, 8.4, 0.44, -PI / 2);
  addDecal(bin, 'moss', 0.0, 0.30, -hz - 0.092, 10.4, 0.44, PI);
  for (const vx of [-4.55, -0.42, 2.6]) addVentCap(bin, vx, 0.27, hz + 0.08, 0, { r: 0.052 });
  for (const vz of [-2.2, 1.9]) { addVentCap(bin, hx + 0.08, 0.27, vz, PI / 2, { r: 0.052 }); addVentCap(bin, -hx - 0.08, 0.27, vz, -PI / 2, { r: 0.052 }); }
  return { hx, hz, PL, upperTop, ridgeY };
}

function buildHouseADetails(bin) {
  const W = 10.5, D = 8.5, hx = W / 2, hz = D / 2, PL = 0.55;
  // ---------- upper front balcony with thin vertical bars
  {
    const x0 = -1.5, x1 = 3.7, xc = (x0 + x1) / 2, bw = x1 - x0, z1 = hz + 0.86, bY = 3.22;
    const fl = gBox(bw, 0.085, 0.86); fl.translate(xc, bY - 0.0425, hz + 0.43); bin.add('woodCedar', fl);
    const ff = gBox(bw + 0.04, 0.14, 0.055); ff.translate(xc, bY - 0.085, z1 - 0.015); bin.add('woodDark', ff);
    for (const sx of [-1, 1]) { const sf = gBox(0.055, 0.14, 0.86); sf.translate(sx < 0 ? x0 + 0.015 : x1 - 0.015, bY - 0.085, hz + 0.43); bin.add('woodDark', sf); }
    const zr = z1 - 0.04, topY = bY + 1.02;
    // posts
    for (const px of [x0 + 0.035, xc, x1 - 0.035]) { const p = gBox(0.05, 1.04, 0.05); p.translate(px, bY + 0.52, zr); bin.add('aluBronze', p); }
    // rails front
    for (const ry of [bY + 0.15, topY]) { const r = gBox(bw, ry === topY ? 0.055 : 0.04, 0.05); r.translate(xc, ry, zr); bin.add('aluBronze', r); }
    // bars front (thin vertical pickets)
    for (let x = x0 + 0.085; x < x1 - 0.05; x += 0.102) { const b = gBox(0.018, 0.83, 0.018); b.translate(x, bY + 0.585, zr); bin.add('aluBronze', b); }
    // side rails + bars
    for (const sx of [x0 + 0.035, x1 - 0.035]) {
      for (const ry of [bY + 0.15, topY]) { const r = gBox(0.045, ry === topY ? 0.055 : 0.04, 0.80); r.translate(sx, ry, hz + 0.43); bin.add('aluBronze', r); }
      for (let z = hz + 0.10; z < z1 - 0.10; z += 0.11) { const b = gBox(0.018, 0.83, 0.018); b.translate(sx, bY + 0.585, z); bin.add('aluBronze', b); }
    }
    // diagonal timber brackets under the balcony
    for (const bx of [-1.05, 1.1, 3.25]) {
      const br = gBox(0.07, 0.085, 0.86, 1, 1, { swapY: true }); br.rotateX(-0.50); br.translate(bx, 2.955, hz + 0.36); bin.add('woodPost', br);
      const foot = gBox(0.085, 0.24, 0.075); foot.translate(bx, 2.78, hz + 0.05); bin.add('woodPost', foot);
    }
    // laundry pole + linen clothes
    const poleY = 4.50, pz = zr;
    for (const ax of [-0.35, 2.35]) {
      const arm = gBox(0.035, 0.31, 0.035); arm.translate(ax, 4.385, pz); bin.add('alu', arm);
      const yoke = gBox(0.06, 0.035, 0.075); yoke.translate(ax, poleY - 0.035, pz); bin.add('alu', yoke);
    }
    const pole = gCyl(0.026, 0.026, 3.25, 8, 1, 1); pole.rotateZ(PI / 2); pole.translate(1.0, poleY, pz); bin.add('alu', pole);
    const laundry = [[-0.05, 0.42, 0.60, 'clothWhite'], [0.92, 0.48, 0.68, 'clothBlue'], [1.68, 0.32, 0.46, 'clothPink']];
    for (const [cx, w, h, mat] of laundry) {
      const g = new THREE.PlaneGeometry(w, h, 16, 6);
      const p = g.attributes.position, uv = g.attributes.uv, cols = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i), py = p.getY(i), fx = px + w / 2, fy = (h / 2 - py) / h;
        const wave = Math.sin(fx / 0.14 * PI * 2 + cx * 2.0);
        const fold = wave * 0.028 + Math.sin(fx / 0.06 + 1.3) * 0.007;
        const billow = Math.sin(fy * PI) * 0.035 + fy * 0.045;
        p.setZ(i, fold * (0.3 + fy) + billow + 0.012 * Math.sin(fy * 5.2 + fx * 4.0));
        const sh = 0.74 + 0.26 * clamp(wave * 0.8 + 0.45, 0, 1);
        cols[i * 3] = sh; cols[i * 3 + 1] = sh; cols[i * 3 + 2] = sh;
      }
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      g.computeVertexNormals();
      g.rotateX(0.05);
      g.translate(cx, poleY - h / 2 - 0.005, pz);
      bin.add(mat, g);
      // two wooden clothespins at the top corners
      for (const s of [-1, 1]) { const pin = gBox(0.016, 0.055, 0.024); pin.translate(cx + s * (w / 2 - 0.045), poleY + 0.004, pz + 0.006); bin.add('woodWarm', pin); }
    }
  }
  // ---------- upper floor vertical timber battens (front, sides, back)
  {
    const skipF = [[-0.28, 2.48], [-4.25, -2.45]];
    for (let k = 0; k < 24; k++) {
      const x = -5.06 + k * 0.44;
      if (skipF.some(([a, b]) => x > a && x < b)) continue;
      const g = gBox(0.034, 2.5, 0.042); g.translate(x, 4.31, hz + 0.019); bin.add('woodPost', g);
    }
    for (const sx of [-1, 1]) {
      const skip = sx > 0 ? [[-2.45, -0.75]] : [[0.05, 1.75]];
      for (let z = -4.02; z <= 4.03; z += 0.457) {
        if (skip.some(([a, b]) => z > a && z < b)) continue;
        const g = gBox(0.042, 2.5, 0.034); g.translate(sx * (hx + 0.019), 4.31, z); bin.add('woodPost', g);
      }
    }
    for (let x = -5.06; x <= 5.07; x += 0.46) {
      if (x > 1.15 && x < 2.85) continue;
      const g = gBox(0.034, 2.5, 0.042); g.translate(x, 4.31, -hz - 0.019); bin.add('woodPost', g);
    }
    // horizontal rail on upper storey front, below the windows
    const rail = gBox(W + 0.04, 0.055, 0.05); rail.translate(0, 3.42, hz + 0.03); bin.add('woodDark', rail);
  }
  // ---------- ground floor engawa deck, posts, steps
  {
    const dx = -2.8, dw = 3.75, dz0 = hz, dz1 = hz + 0.92;
    const deck = gBox(dw, 0.075, 0.92); deck.translate(dx, 0.5825, (dz0 + dz1) / 2); bin.add('woodCedar', deck);
    const edge = gBox(dw + 0.02, 0.11, 0.06); edge.translate(dx, 0.53, dz1 + 0.01); bin.add('woodDark', edge);
    // joists visible from front
    for (let i = 0; i < 4; i++) { const j = gBox(0.07, 0.10, 0.10); j.translate(-4.5 + i * 1.2, 0.50, dz1 - 0.09); bin.add('woodDark', j); }
    // posts holding the skirt eave over the veranda
    for (const px of [-4.58, -1.0]) {
      const p = gBox(0.10, 2.46, 0.10); p.translate(px, 1.23, dz1 - 0.07); bin.add('woodPost', p);
      const st = gBox(0.18, 0.26, 0.18); st.translate(px, -0.01, dz1 - 0.07); bin.add('concreteDark', st);
      const br = gBox(0.07, 0.07, 0.42, 1, 1, { swapY: true }); br.rotateX(0.7); br.translate(px, 2.34, dz1 - 0.18); bin.add('woodDark', br);
    }
    const beam = gBox(dw + 0.1, 0.11, 0.11); beam.translate(dx, 2.44, dz1 - 0.07); bin.add('woodDark', beam);
    // step and stepping stone
    const s1 = gBox(0.95, 0.44, 0.34); s1.translate(-3.75, 0.07, dz1 + 0.22); bin.add('woodGrey', s1);
    const st = gBox(0.62, 0.22, 0.4); st.translate(-3.75, -0.02, dz1 + 0.62); bin.add('concreteDark', st);
  }
  // ---------- wall-mounted garden hose reel + tap on the +X side wall
  addHoseReel(bin, hx + 0.036, 0.95, 2.35, PI / 2);
}

function buildHouseAOpenings(bin, req) {
  const W = 10.5, D = 8.5, hx = W / 2, hz = D / 2, PL = 0.55;
  // upper
  addWindow(bin, { x: 1.1, y: 3.30, z: hz, w: 2.5, h: 1.8, cols: 4, rows: 1, frame: 'aluBronze', curtain: 'curtainCream', curtainFrac: 0.62, curtainSide: 1, curtain2: 'curtainBeige', curtain2Frac: 0.34, sill: null, protrude: 0.10, bottomRail: 0.075, seed: 3 });
  addWindow(bin, { x: -3.35, y: 3.85, z: hz, w: 1.5, h: 1.15, cols: 2, frame: 'aluBronze', curtain: 'curtainBeige', curtainFrac: 0.78, curtainSide: 1, protrude: 0.09, seed: 5 });
  // ground floor
  addWindow(bin, { x: -2.8, y: 0.63, z: hz, w: 2.8, h: 2.05, cols: 4, frame: 'aluBronze', curtain: 'curtainCream', curtainFrac: 0.50, curtainSide: 1, curtain2: 'curtainBeige', curtain2Frac: 0.36, sill: null, protrude: 0.10, bottomRail: 0.08, seed: 7 });
  addWindow(bin, { x: 0.95, y: PL, z: hz, w: 1.02, h: 2.02, cols: 2, frame: 'aluBronze', glass: 'glassFrosted', sill: null, protrude: 0.10, bottomRail: 0.12, topRail: 0.06 });
  addWindow(bin, { x: 3.15, y: 1.30, z: hz, w: 1.9, h: 1.15, cols: 2, frame: 'aluBronze', curtain: 'curtainCream', curtainFrac: 0.55, curtainSide: 1, protrude: 0.09, seed: 9 });
  addWindow(bin, { x: -4.78, y: 1.72, z: hz, w: 0.62, h: 0.62, cols: 2, frame: 'aluBronze', glass: 'glassFrosted', protrude: 0.09 });
  // +X side (ry = +PI/2: local x maps to -Z)
  addWindow(bin, { x: hx, y: 4.10, z: -1.6, w: 1.3, h: 1.05, cols: 2, frame: 'aluBronze', glass: 'glassDim', curtain: 'curtainCream', curtainFrac: 0.9, ry: PI / 2, seed: 11 });
  addWindow(bin, { x: hx, y: 1.45, z: 1.2, w: 1.25, h: 1.0, cols: 2, frame: 'aluBronze', glass: 'glassFrosted', ry: PI / 2 });
  // -X side (faces -X)
  addWindow(bin, { x: -hx, y: 4.15, z: 0.9, w: 1.25, h: 1.05, cols: 2, frame: 'aluBronze', glass: 'glassDusty', curtain: 'curtainBeige', curtainFrac: 0.68, ry: -PI / 2, seed: 13 });
  addWindow(bin, { x: -hx, y: 1.4, z: -1.3, w: 1.2, h: 1.0, cols: 2, frame: 'aluBronze', glass: 'glassDim', curtain: 'curtainCream', curtainFrac: 0.68, ry: -PI / 2, seed: 15 });
  // back (faces -Z)
  addWindow(bin, { x: 2.0, y: 4.0, z: -hz, w: 1.25, h: 1.05, cols: 2, frame: 'aluBronze', glass: 'glassDusty', curtain: 'curtainBeige', curtainFrac: 0.7, ry: PI, seed: 17 });
  addWindow(bin, { x: -2.2, y: 1.45, z: -hz, w: 1.3, h: 1.05, cols: 2, frame: 'aluBronze', glass: 'glassFrosted', ry: PI });
  // ---------- entrance canopy (tiled lean-to emerging under the skirt eave) + posts
  {
    const px = 0.95, pitchC = 12.3 * PI / 180, run = 1.30, len = 2.06;
    const FC = addSlope(bin, { len, run, pitch: pitchC, thick: 0.075, x: px, y: 2.66, z: hz + 0.02, dir: '+z', top: 'roofTile2', under: 'soffit', rafters: { mat: 'woodWarm', spacing: 0.34, rw: 0.048, rh: 0.058 }, uo: 0.0 });
    addEaveTrim(bin, FC, { len, fascia: 'woodDark', gutter: null, fh: 0.10, brackets: false });
    addKawaraEave(bin, FC, { len, col: FW2, seg: 5, capR: 0.056, capL: 0.10 });
    for (const s of [-1, 1]) { const g = gBox(0.15, 0.06, FC.L + 0.02); g.rotateX(pitchC); g.translate(s * (len / 2 - 0.07), -FC.drop / 2 + FC.ny * 0.032, run / 2 + FC.nz * 0.032); bin.add('roofCap', g, FC.P); }
    for (const sx of [-1, 1]) {
      const p = gBox(0.08, 2.32, 0.08); p.translate(px + sx * 0.86, 1.16, hz + 1.18); bin.add('woodPost', p);
      const pb = gBox(0.17, 0.28, 0.17); pb.translate(px + sx * 0.86, -0.01, hz + 1.18); bin.add('concreteDark', pb);
      const br = gBox(0.055, 0.06, 0.48, 1, 1, { swapY: true }); br.rotateX(-0.7); br.translate(px + sx * 0.86, 2.24, hz + 1.0); bin.add('woodDark', br);
    }
    const beam = gBox(2.0, 0.09, 0.085); beam.translate(px, 2.33, hz + 1.18); bin.add('woodDark', beam);
  }
  // ---------- entrance steps, nameplate, intercom, handle
  { const s = gBox(1.2, 0.16, 0.26); s.translate(0.95, 0.32, hz + 0.21); bin.add('concreteCap', s);
    const s2 = gBox(1.42, 0.22, 0.40); s2.translate(0.95, 0.11, hz + 0.40); bin.add('concreteCap', s2);
    const nm = new THREE.PlaneGeometry(0.125, 0.42); nm.translate(1.70, 1.56, hz + 0.014); bin.add('plateSato', nm);
    const ic = gBox(0.11, 0.17, 0.035); ic.translate(1.70, 1.30, hz + 0.018); bin.add('acBody', ic);
    const btn = gBox(0.035, 0.045, 0.012); btn.translate(1.70, 1.30, hz + 0.04); bin.add('darkIron', btn);
    const hd = gBox(0.032, 0.17, 0.05); hd.translate(1.37, 1.55, hz + 0.105); bin.add('steel', hd);
    const hd2 = gBox(0.032, 0.17, 0.05); hd2.translate(0.53, 1.55, hz + 0.105); bin.add('steel', hd2);
  }
  // ---------- electric meter box + conduit, vents
  { const mb = gBox(0.28, 0.38, 0.11); mb.translate(2.32, 2.72, hz + 0.055); bin.add('meterBox', mb);
    const mf = new THREE.PlaneGeometry(0.25, 0.35); mf.translate(2.32, 2.72, hz + 0.112); bin.add('meterFace', mf);
    const pipe = gCyl(0.02, 0.02, 2.5, 6, 1, 1); pipe.translate(2.50, 4.16, hz + 0.03); bin.add('gutter', pipe);
    const v1 = new THREE.PlaneGeometry(0.30, 0.17); v1.translate(-4.40, 3.30, hz + 0.012); bin.add('vent', v1);
    const v2 = new THREE.PlaneGeometry(0.30, 0.17); v2.translate(4.40, 3.30, hz + 0.012); bin.add('vent', v2);
  }
  // ---------- AC unit, broom, potted plants (library models; queued)
  addACUnit(bin, 4.52, -0.075, hz + 0.27, 0, { pipeH: 1.3 });
  addBroom(bin, 2.66, -0.08, hz + 0.05, 0, { len: 1.3, base: 0.25 });
  addPlant(bin, req, -4.32, 0.62, hz + 0.36, 0.62, 2, 0.4);
  addPlant(bin, req, 1.88, -0.085, hz + 0.50, 0.72, 1, 0.2);
}

// ---------------------------------------------------------------- HOUSE B (older dark timber house + corrugated veranda + shed)
function buildHouseB(bin) {
  const W = 12, D = 8.5, hx = W / 2, hz = D / 2, BASE = 0.42, topY = 3.3;
  const pitch = 24 * PI / 180, tanP = Math.tan(pitch);
  const over = 0.75, run = hz + over, ridgeY = topY + hz * tanP, roofLen = W + 1.2;
  // stone / concrete base and weathered timber siding body (scanned horizontal planks)
  { const g = gBox(W + 0.12, BASE + 0.15, D + 0.12); g.translate(0, (BASE - 0.15) / 2, 0); bin.add('concreteDark', g); }
  { const g = gBox(W, topY - BASE, D); g.translate(0, (topY + BASE) / 2, 0); bin.add('woodSiding', g); }
  // dark timber posts (vertical grain), sills, mid rails, wall plates
  const postX = [-5.93, -3.75, -1.55, 0.65, 2.85, 5.93];
  for (const px of postX) {
    const p = gBox(0.115, topY - BASE + 0.04, 0.115); p.translate(px, (topY + BASE) / 2, hz + 0.025); bin.add('woodPost', p);
    const q = gBox(0.115, topY - BASE + 0.04, 0.115); q.translate(px, (topY + BASE) / 2, -hz - 0.025); bin.add('woodPost', q);
  }
  for (const sx of [-1, 1]) {
    for (const pz of [-3.1, -1.05, 1.05, 3.1]) { const p = gBox(0.115, topY - BASE + 0.04, 0.115); p.translate(sx * (hx + 0.025), (topY + BASE) / 2, pz); bin.add('woodPost', p); }
  }
  for (const y of [BASE + 0.05, 2.42, topY - 0.05]) {
    const th = y > 3 ? 0.14 : 0.115;
    for (const sz of [-1, 1]) { const b = gBox(W + 0.16, th, 0.09); b.translate(0, y, sz * (hz + 0.03)); bin.add('woodDark', b); }
    for (const sx of [-1, 1]) { const b = gBox(0.09, th, D + 0.16); b.translate(sx * (hx + 0.03), y, 0); bin.add('woodDark', b); }
  }
  // main tiled roof
  const rm = { mat: 'woodWarm', spacing: 0.46, rw: 0.058, rh: 0.082 };
  const F = addSlope(bin, { len: roofLen, run, pitch, thick: 0.095, x: 0, y: ridgeY, z: 0, dir: '+z', top: 'roofTile', under: 'soffit', rafters: rm, uo: 0.0 });
  const B = addSlope(bin, { len: roofLen, run, pitch, thick: 0.095, x: 0, y: ridgeY, z: 0, dir: '-z', top: 'roofTile', under: 'soffit', rafters: rm, uo: 0.3 });
  addEaveTrim(bin, F, { len: roofLen, fascia: 'woodDark' });
  addEaveTrim(bin, B, { len: roofLen, fascia: 'woodDark' });
  addKawaraEave(bin, F, { len: roofLen, col: FW });
  addKawaraEave(bin, B, { len: roofLen, col: FW });
  addVerge(bin, F, roofLen); addVerge(bin, B, roofLen);
  addRidge(bin, { x: 0, y: ridgeY, z: 0, len: roofLen, mat: 'roofCap' });
  const eaveY = ridgeY - run * tanP;
  // gable ends (weathered sand plaster + timber king post + louvre)
  for (const sx of [-1, 1]) {
    const yb = 3.15;
    const g = gTri([[-hz, yb], [hz, yb], [0, ridgeY - 0.03]], [[-hz, yb], [hz, yb], [0, ridgeY - 0.03]]);
    g.rotateY(sx * PI / 2); g.translate(sx * (hx + 0.007), 0, 0); bin.add('plasterSand', g);
    const xp = sx * (hx + 0.03);
    const tie = gBox(0.09, 0.13, D + 0.12); tie.translate(xp, 3.28, 0); bin.add('woodDark', tie);
    const king = gBox(0.09, 1.25, 0.11); king.translate(xp, 4.05, 0); bin.add('woodPost', king);
    const v = new THREE.PlaneGeometry(0.5, 0.26); v.rotateY(sx * PI / 2); v.translate(sx * (hx + 0.008), 4.35, 0); bin.add('vent', v);
  }
  // ---------- attached storage shed at +X end (corrugated lean-to)
  {
    const sx0 = hx, sx1 = hx + 2.4, sc = (sx0 + sx1) / 2, sz0 = -0.8, sz1 = 3.0, sd = sz1 - sz0, szc = (sz0 + sz1) / 2;
    const base = gBox(2.46, 0.27, sd + 0.06); base.translate(sc, -0.015, szc); bin.add('concreteDark', base);
    const wallF = gBox(2.4, 1.80, 0.045); wallF.translate(sc, 0.12 + 0.90, sz1); bin.add('corrugated', wallF);
    const wallB = gBox(2.4, 2.45, 0.045); wallB.translate(sc, 0.12 + 1.225, sz0); bin.add('corrugated', wallB);
    const sR1 = gBox(0.045, 2.15, 2.0); sR1.translate(sx1, 0.12 + 1.075, 0.2); bin.add('corrugated', sR1);
    const sR2 = gBox(0.045, 1.72, 1.8); sR2.translate(sx1, 0.12 + 0.86, 2.1); bin.add('corrugated', sR2);
    // frame timbers (vertical posts)
    for (const cz of [sz0, 1.15, sz1]) {
      const p = gBox(0.10, cz === sz1 ? 1.86 : 2.42, 0.10); p.translate(sx1 + 0.02, 0.12 + (cz === sz1 ? 0.93 : 1.21), cz); bin.add('woodGreyPost', p);
    }
    const topRail = gBox(0.11, 0.10, sd + 0.06); topRail.translate(sx1 + 0.02, 1.97, szc); bin.add('woodGrey', topRail);
    // door (boarded) on the front, facing +Z
    const door = gBox(0.98, 1.60, 0.05); door.translate(sc, 0.92, sz1 + 0.035); bin.add('woodGrey', door);
    for (const dx of [-0.52, 0.52]) { const j = gBox(0.09, 1.7, 0.09); j.translate(sc + dx, 0.97, sz1 + 0.04); bin.add('woodGreyPost', j); }
    const lintel = gBox(1.16, 0.09, 0.09); lintel.translate(sc, 1.81, sz1 + 0.04); bin.add('woodGrey', lintel);
    const handle = gBox(0.04, 0.14, 0.05); handle.translate(sc + 0.34, 0.95, sz1 + 0.075); bin.add('rustMetal', handle);
    // corrugated lean-to roof
    const rp = 11 * PI / 180;
    const FS = addSlope(bin, { len: 2.74, run: 4.12, pitch: rp, thick: 0.045, x: sc, y: 2.62, z: sz0 - 0.16, dir: '+z', top: 'corrugated', under: null, uo: 0.13, rafters: { mat: 'woodGrey', spacing: 0.82, rw: 0.055, rh: 0.065, pad: 0.22 } });
    addEaveTrim(bin, FS, { len: 2.74, fascia: 'woodGrey', gutter: null, fh: 0.09, brackets: false });
    // kink at back against house wall flashing
    const flash = gBox(2.74, 0.05, 0.16); flash.translate(sc, 2.65, sz0 - 0.12); bin.add('gutter', flash);
  }
  // main roof downpipe at front right (behind veranda roof)
  addDownpipe(bin, 5.6, 0.02, eaveY - 0.20, run + 0.065, { phase: 1 });
  // stains on gable / wall, foundation vents on the concrete base
  addDecal(bin, 'stain', -hx - 0.012, 3.05, 2.8, 0.55, 1.5, -PI / 2);
  addDecal(bin, 'stain', 3.55, 1.9, hz + 0.012, 0.5, 1.7, 0);
  addDecal(bin, 'moss', 0.0, 0.22, hz + 0.064, W - 0.4, 0.36, 0);
  for (const vx of [-5.1, -0.4, 2.4]) addVentCap(bin, vx, 0.24, hz + 0.06, 0, { r: 0.05 });
  return { hx, hz, BASE, topY, ridgeY, eaveY, run };
}

function buildHouseBVeranda(bin, req) {
  const W = 12, D = 8.5, hx = W / 2, hz = D / 2;
  // ---------- engawa deck, posts, beam, corrugated lean-to roof
  {
    const dx0 = -5.5, dx1 = 3.9, dc = (dx0 + dx1) / 2, dw = dx1 - dx0, dz1 = hz + 1.13;
    const deck = gBox(dw, 0.075, 1.13); deck.translate(dc, 0.4125, hz + 0.565); bin.add('woodCedar', deck);
    const edge = gBox(dw + 0.02, 0.12, 0.06); edge.translate(dc, 0.36, dz1 + 0.01); bin.add('woodDark', edge);
    for (let i = 0; i < 6; i++) { const j = gBox(0.075, 0.11, 0.11); j.translate(-4.7 + i * 1.56, 0.31, dz1 - 0.10); bin.add('woodDark', j); }
    // posts with concrete footings
    for (const px of [-5.42, -3.1, -0.8, 1.5, 3.82]) {
      const p = gBox(0.105, 2.10, 0.105); p.translate(px, 1.05, dz1 - 0.08); bin.add('woodGreyPost', p);
      const st = gBox(0.20, 0.30, 0.20); st.translate(px, 0.0, dz1 - 0.08); bin.add('concreteDark', st);
      const br = gBox(0.065, 0.065, 0.44, 1, 1, { swapY: true }); br.rotateX(0.68); br.translate(px, 1.97, dz1 - 0.22); bin.add('woodDark', br);
    }
    const beam = gBox(dw + 0.12, 0.11, 0.10); beam.translate(dc, 2.095, dz1 - 0.08); bin.add('woodGrey', beam);
    // roof (scanned corrugated iron)
    const rp = 16 * PI / 180, rlen = 9.8, rrun = 1.42;
    const FR = addSlope(bin, { len: rlen, run: rrun, pitch: rp, thick: 0.045, x: dc, y: 2.66, z: hz, dir: '+z', top: 'corrugated', under: null, uo: 0.37, rafters: { mat: 'woodGreyPost', spacing: 0.44, rw: 0.05, rh: 0.065, pad: 0.12 } });
    addEaveTrim(bin, FR, { len: rlen, fascia: 'woodGrey', gutter: 'gutter', fh: 0.085 });
    const wallFlash = gBox(rlen + 0.04, 0.10, 0.035); wallFlash.translate(dc, 2.665, hz + 0.035); bin.add('gutter', wallFlash);
    // steps
    const st1 = gBox(1.05, 0.34, 0.32); st1.translate(1.0, 0.02, dz1 + 0.19); bin.add('woodGrey', st1);
    const st2 = gBox(0.85, 0.21, 0.36); st2.translate(1.0, -0.025, dz1 + 0.52); bin.add('concreteDark', st2);
    // downpipe at the veranda corner
    addDownpipe(bin, 4.02, -0.10, 2.02, dz1 - 0.22, { phase: -1 });
    addDecal(bin, 'stain', 3.45, 1.75, hz + 0.012, 0.45, 1.4, 0);
    addDecal(bin, 'stain', -4.9, 1.6, hz + 0.012, 0.4, 1.5, 0);
    addDecal(bin, 'moss', -4.6, 0.24, hz + 0.062, 2.0, 0.38, 0);
  }
  // ---------- sliding shoji / glass doors & windows behind the veranda
  addWindow(bin, { x: -4.35, y: 0.46, z: hz, w: 1.75, h: 1.88, cols: 2, frame: 'woodDark', glass: 'shojiPaper', kumiko: { c: 4, r: 7 }, sash: false, sill: null, drip: false, protrude: 0.085 });
  addWindow(bin, { x: -2.35, y: 0.46, z: hz, w: 1.75, h: 1.88, cols: 2, frame: 'woodDark', glass: 'shojiPaper', kumiko: { c: 4, r: 7 }, sash: false, sill: null, drip: false, protrude: 0.085 });
  addWindow(bin, { x: -0.25, y: 0.46, z: hz, w: 1.65, h: 1.88, cols: 2, frame: 'aluBronze', curtain: 'curtainCream', curtainFrac: 0.56, curtainSide: 1, sill: null, protrude: 0.09, bottomRail: 0.08, seed: 21 });
  addWindow(bin, { x: 1.85, y: 1.20, z: hz, w: 1.55, h: 1.10, cols: 2, frame: 'aluBronze', glass: 'glassDusty', curtain: 'curtainBeige', curtainFrac: 0.64, curtainSide: 1, protrude: 0.09, seed: 23 });
  // rain-shutter boxes (tobukuro) in dark timber wall panels
  for (const bx of [-5.36, 2.86]) {
    const sb = gBox(0.19, 1.93, 0.15); sb.translate(bx, 1.42, hz + 0.075); bin.add('woodWallDark', sb);
    for (let i = 0; i < 4; i++) { const sl = gBox(0.15, 0.022, 0.012); sl.translate(bx, 0.72 + i * 0.46, hz + 0.154); bin.add('interiorDark', sl); }
    const cap = gBox(0.24, 0.045, 0.20); cap.translate(bx, 2.41, hz + 0.08); bin.add('woodDark', cap);
  }
  // side & back windows
  addWindow(bin, { x: hx, y: 1.25, z: -1.8, w: 1.3, h: 1.1, cols: 2, frame: 'aluBronze', glass: 'glassDusty', curtain: 'curtainBeige', curtainFrac: 0.62, ry: PI / 2, seed: 25 });
  addWindow(bin, { x: -hx, y: 1.30, z: -1.2, w: 1.2, h: 1.05, cols: 2, frame: 'aluBronze', glass: 'glassFrosted', ry: -PI / 2 });
  addWindow(bin, { x: 3.0, y: 1.50, z: -hz, w: 1.2, h: 1.0, cols: 2, frame: 'aluBronze', glass: 'glassFrosted', ry: PI });
  addWindow(bin, { x: -2.2, y: 1.50, z: -hz, w: 1.2, h: 1.0, cols: 2, frame: 'aluBronze', glass: 'glassDim', curtain: 'curtainCream', curtainFrac: 0.7, ry: PI, seed: 27 });
  // ---------- AC unit, broom, potted plants (library models; queued)
  addACUnit(bin, 4.65, -0.075, hz + 0.27, 0, { pipeH: 1.15 });
  addBroom(bin, 0.66, 0.45, hz + 0.05, 0, { len: 1.15, base: 0.24, ang: 0.2 });
  addPlant(bin, req, -5.02, 0.45, hz + 0.34, 0.66, 2, 0.3);
  addPlant(bin, req, 4.25, -0.085, hz + 0.72, 0.68, 1, 0.1);
  // ---------- garden stepping stones + gravel strip between veranda and block wall
  {
    const gx = 1.05, gz0 = 5.95, gz1 = 8.55, gzc = (gz0 + gz1) / 2;
    const gp = gPlane(1.55, gz1 - gz0); gp.rotateX(-PI / 2); gp.translate(gx, -0.035, gzc); bin.add('gravel', gp);
    const stones = [[0.62, 6.12, 0.25], [1.12, 6.56, 0.23], [0.86, 7.02, 0.24], [1.28, 7.46, 0.22], [0.9, 7.92, 0.24], [1.22, 8.34, 0.23]];
    for (const [sx, sz, sr] of stones) {
      const st = gCyl(sr * 0.94, sr, 0.07, 9, 1, 1); st.scale(1, 1, 0.82); st.rotateY(sx * 7.3); st.translate(sx, -0.005, sz); bin.add('stone', st);
    }
  }
}

// ---------------------------------------------------------------- HOUSE C (smaller sand-plaster house)
// Built with the architecture kit: buildPlasterWall shell + plinth, buildGableWall gable ends,
// buildKawaraRoof (gabled, 25 deg, 0.62 m eave overhang), buildSlidingDoor front entrance,
// buildSlidingWindow windows, buildRainGutter along the road-side eave with downpipe.
function buildHouseC(bin, req, mats, kits) {
  const W = 9, D = 7.5, hx = W / 2, hz = D / 2, PL = 0.4, topY = 3.05;
  const T = 0.18, WH = topY - PL;   // plaster shell wall thickness + storey height
  const push = (g) => { kits.push(g); return g; };
  // brushed-concrete plinth (solid, top at PL) + sand/ochre plaster shell (same recipes as plasterSand / concrete)
  push(buildPlasterWall({ width: W + 0.14, height: PL + 0.15, thickness: D + 0.14, material: mats.concrete, position: [0, -0.15, 0] }));
  // Four 0.18 m wall panels in place of the old solid plaster block. Outer faces stay at x = +/-hx, z = +/-hz;
  // front/back panels run the full width, side panels fit between them. Openings are given in each panel's
  // local space (x from panel centre, y from wall bottom); bottoms are world heights minus PL.
  const frontOps = [
    { x: -1.9, y: 0.00, w: 2.40, h: 2.00 },   // entrance door: world x -1.9, bottom 0.40 (plinth top) .. 2.40
    { x: 1.35, y: 0.85, w: 1.50, h: 1.15 },   // front window A: world x 1.35, 1.25 .. 2.40
    { x: 3.42, y: 0.85, w: 0.85, h: 1.15 },   // front window B (frosted/koshi): world x 3.42, 1.25 .. 2.40
  ];
  const backOps = [{ x: -1.5, y: 1.10, w: 1.2, h: 1.0 }];    // ry = PI: local x = -world x; bottom 1.50 .. 2.50
  const eastOps = [{ x: 1.0, y: 0.90, w: 1.3, h: 1.05 }];    // ry = +PI/2: local x = -world z; bottom 1.30 .. 2.35
  const westOps = [{ x: 0.5, y: 0.90, w: 1.2, h: 1.0 }];     // ry = -PI/2: local x = +world z; bottom 1.30 .. 2.30
  push(buildPlasterWall({ width: W, height: WH, thickness: T, material: mats.plasterSand, openings: frontOps, position: [0, PL, hz - T / 2] }));
  push(buildPlasterWall({ width: W, height: WH, thickness: T, material: mats.plasterSand, openings: backOps, position: [0, PL, -hz + T / 2], ry: PI }));
  push(buildPlasterWall({ width: D - 2 * T, height: WH, thickness: T, material: mats.plasterSand, openings: eastOps, position: [hx - T / 2, PL, 0], ry: PI / 2 }));
  push(buildPlasterWall({ width: D - 2 * T, height: WH, thickness: T, material: mats.plasterSand, openings: westOps, position: [-hx + T / 2, PL, 0], ry: -PI / 2 }));
  // dark unlit interior room lining just inside the shell so glazing sees room depth (no props/glyphs)
  {
    const ix = hx - T - 0.006, iz = hz - T - 0.006, ih = WH - 0.012;
    const bg = new THREE.BoxGeometry(ix * 2, ih, iz * 2);
    const pos = bg.attributes.position, nor = bg.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const cFloor = new THREE.Color(0x15130f), cWall = new THREE.Color(0x0d0e0e), cCeil = new THREE.Color(0x070808), tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const ny = nor.getY(i);
      tmp.copy(ny < -0.5 ? cFloor : ny > 0.5 ? cCeil : cWall);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    bg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const im = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false });
    im.name = 'houseCInterior';
    const room = new THREE.Group(); room.name = 'houseCInterior';
    const mesh = new THREE.Mesh(bg, im); mesh.name = 'houseCInterior'; mesh.castShadow = false; mesh.receiveShadow = false;
    room.add(mesh); room.position.set(0, (PL + topY) / 2, 0);
    push(room);
  }
  // timber corner posts + horizontal bands
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p = gBox(0.12, topY - PL + 0.02, 0.12); p.translate(sx * (hx - 0.015), (topY + PL) / 2, sz * (hz - 0.015)); bin.add('woodPost', p);
  }
  for (const sz of [-1, 1]) {
    const b = gBox(W + 0.14, 0.11, 0.08); b.translate(0, topY - 0.10, sz * (hz + 0.025)); bin.add('woodDark', b);
    if (sz < 0) { const c = gBox(W + 0.1, 0.09, 0.06); c.translate(0, PL + 0.62, sz * (hz + 0.02)); bin.add('woodDark', c); }
  }
  // front waist band: two segments stopping clear of the door opening (-3.14 / -0.66) instead of crossing the reveal
  { const wy = PL + 0.62, wz = hz + 0.02;
    const cl = gBox(1.41, 0.09, 0.06); cl.translate(-3.845, wy, wz); bin.add('woodDark', cl);
    const cr = gBox(5.21, 0.09, 0.06); cr.translate(1.945, wy, wz); bin.add('woodDark', cr); }
  for (const sx of [-1, 1]) { const b = gBox(0.08, 0.11, D + 0.14); b.translate(sx * (hx + 0.025), topY - 0.10, 0); bin.add('woodDark', b); }
  // ---------- roof (kit kawara roof; materials from the Scene 01 library recipes)
  const roof = buildKawaraRoof({
    width: W + 1.1, depth: D, pitchDeg: 25, overhang: 0.62, type: 'gable', thickness: 0.09,
    rafters: true, rafterSpacing: 0.46,
    tileMaterial: mats.roofTile, trimMaterial: mats.roofCap,
    fasciaMaterial: mats.woodDark, soffitMaterial: mats.soffit, rafterMaterial: mats.woodWarm,
  });
  const roofY = topY - roof.userData.rafterUnderAtWallY;
  roof.position.set(0, roofY, 0);
  addHouseCKawaraTiles(bin, roof, mats.roofTile, roofY);
  push(roof);
  // ---------- gable ends (kit gable walls + timber bargeboard / king post / vent)
  const gableBaseY = 2.92, apexY = roofY + roof.userData.ridgeY - 0.03;
  for (const sx of [-1, 1]) {
    push(buildGableWall({
      width: D, height: apexY - gableBaseY, thickness: 0.10, material: mats.plasterSand,
      position: [sx * (hx + 0.01), gableBaseY, 0], ry: PI / 2,
    }));
    const xp = sx * (hx + 0.03);
    const tie = gBox(0.085, 0.12, D + 0.1); tie.translate(xp, 3.03, 0); bin.add('woodDark', tie);
    const king = gBox(0.08, 1.35, 0.1); king.translate(xp, 3.80, 0); bin.add('woodPost', king);
    const v = new THREE.PlaneGeometry(0.46, 0.24); v.rotateY(sx * PI / 2); v.translate(sx * (hx + 0.0625), 4.0, 0); bin.add('vent', v);
  }
  // ---------- rain gutter along the road-side eave with downpipe
  const gutY = roofY - 0.185;
  push(buildRainGutter({
    length: W + 1.14, radius: 0.055, bracketEvery: 0.95, material: mats.gutter,
    downpipe: true, downpipeX: 4.2, downpipeRun: 0.40, downpipeHeight: Math.max(0.5, gutY - 0.07),
    position: [0, gutY, hz + 0.655], // R9: inboard from 0.695 so the eave drip (tip at 0.62) lands inside the gutter
  }));
  // ---------- openings (kit sliding door + windows recessed into the real wall apertures; no backing plane)
  // Frame depth is 0.064 m in the kit; placing the group centre 0.047 m inside the outer face puts the frame
  // nose 15 mm behind the plaster face and the sashes/curtains inside the 0.18 m reveal.
  const FRZ = hz - 0.047, BRZ = -hz + 0.047, ERX = hx - 0.047, WLX = -hx + 0.047;
  const C_CREAM = 0xcbc3b2, C_BEIGE = 0xb8ab91;   // slightly darker House C-only curtain tints
  push(buildSlidingDoor({
    width: 2.4, height: 2.0, panels: 3, frosted: false, frame: 'aluBronze', kickPanel: true,
    curtain: true, curtainColor: C_CREAM, curtainWidth: 0.34,
    curtain2: true, curtain2Color: C_BEIGE, curtain2Width: 0.24,
    backingMaterial: null, threshold: true, position: [-1.9, 0.40, FRZ],
  }));
  push(buildSlidingWindow({
    width: 1.5, height: 1.15, panes: 2, frame: 'aluBronze', curtain: true, curtainColor: C_BEIGE, curtainWidth: 0.62,
    sill: true, backingMaterial: null, position: [1.35, 1.25, FRZ],
  }));
  push(buildSlidingWindow({
    width: 0.85, height: 1.15, panes: 2, frame: 'aluBronze', frosted: true, curtain: false,
    sill: true, backingMaterial: null, position: [3.42, 1.25, FRZ],
  }));
  // timber lattice (koshi) over the frosted window: mounted on the wall face just proud of the recessed frame
  for (let i = 0; i < 6; i++) { const sl = gBox(0.032, 1.15, 0.035); sl.translate(3.05 + i * 0.15, 1.825, hz + 0.021); bin.add('woodPost', sl); }
  for (const yy of [1.23, 2.42]) { const r = gBox(0.95, 0.05, 0.05); r.translate(3.42, yy, hz + 0.025); bin.add('woodDark', r); }
  // side & back windows
  push(buildSlidingWindow({
    width: 1.3, height: 1.05, panes: 2, frame: 'aluBronze', curtain: true, curtainColor: C_CREAM, curtainWidth: 0.8,
    sill: true, backingMaterial: null, position: [ERX, 1.30, -1.0], ry: PI / 2,
  }));
  push(buildSlidingWindow({
    width: 1.2, height: 1.0, panes: 2, frame: 'aluBronze', frosted: true, curtain: false,
    sill: true, backingMaterial: null, position: [WLX, 1.30, 0.5], ry: -PI / 2,
  }));
  push(buildSlidingWindow({
    width: 1.2, height: 1.0, panes: 2, frame: 'aluBronze', curtain: true, curtainColor: C_BEIGE, curtainWidth: 0.75,
    sill: true, backingMaterial: null, position: [1.5, 1.50, BRZ], ry: PI,
  }));
  // ---------- entrance steps (two concrete treads), AC, broom, pots, nameplate, meter box
  { const low = gBox(3.0, 0.28, 0.62); low.translate(-1.9, 0.0, hz + 0.38); bin.add('concreteCap', low);
    const up = gBox(2.52, 0.30, 0.40); up.translate(-1.9, 0.25, hz + 0.27); bin.add('concreteCap', up); }
  addACUnit(bin, 3.95, -0.075, hz + 0.27, 0, { pipeH: 1.1 });
  addBroom(bin, 0.72, -0.08, hz + 0.05, 0, { len: 1.25, base: 0.24 });
  addPlant(bin, req, -3.72, 0.275, hz + 0.36, 0.64, 2, 0.2);
  addPlant(bin, req, 2.52, -0.085, hz + 0.44, 0.66, 1, 0.4);
  // nameplate on a small timber board between the entrance and the middle window
  { const nb = gBox(0.17, 0.47, 0.03); nb.translate(-0.08, 1.66, hz + 0.012); bin.add('woodDark', nb);
    const nm = new THREE.PlaneGeometry(0.125, 0.42); nm.translate(-0.08, 1.66, hz + 0.031); bin.add('plateSuzuki', nm); }
  // electric meter box + conduit
  { const mb = gBox(0.28, 0.38, 0.11); mb.translate(-4.02, 2.38, hz + 0.055); bin.add('meterBox', mb);
    const mf = new THREE.PlaneGeometry(0.25, 0.35); mf.translate(-4.02, 2.38, hz + 0.112); bin.add('meterFace', mf);
    const mp = gCyl(0.02, 0.02, 0.42, 6, 1, 1); mp.translate(-3.86, 2.72, hz + 0.03); bin.add('gutter', mp); }
  // stains, moss along the plinth base, vent caps
  addDecal(bin, 'stain', 4.165, 1.7, hz + 0.012, 0.40, 1.9, 0);
  addDecal(bin, 'stain', hx + 0.012, 1.5, 3.1, 0.45, 1.6, PI / 2);
  addDecal(bin, 'moss', -4.10, 0.20, hz + 0.076, 0.75, 0.32, 0);
  addDecal(bin, 'moss', 1.35, 0.21, hz + 0.076, 1.8, 0.34, 0);
  for (const vx of [-4.05, 0.2]) addVentCap(bin, vx, 0.2, hz + 0.07, 0, { r: 0.05 });
}

// ---------------------------------------------------------------- LOCAL SHOP (Murakami Shoten) + forecourt props (local space)
function buildShop(bin) {
  const W = 7.5, D = 6.5, hx = W / 2, hz = D / 2, floorY = 0.16, wallTop = 3.4;
  const pitch = 10 * PI / 180, tanP = Math.tan(pitch), ridgeY = wallTop + hz * tanP;
  // slab / floor (worn scanned concrete)
  { const s = gBox(W + 0.12, 0.30, D + 0.12); s.translate(0, 0.01, 0); bin.add('concreteFloor', s); }
  // main body rear of the shop cavity (z -3.25 .. 2.0), scanned white plaster
  { const g = gBox(W, 3.24, 5.25); g.translate(0, floorY + 1.62, -0.625); bin.add('plasterWhite', g); }
  // storefront piers + lintel
  { const l = gBox(0.92, 3.24, 1.25); l.translate(-3.29, floorY + 1.62, 2.625); bin.add('plasterWhite', l);
    const r = gBox(1.18, 3.24, 1.25); r.translate(3.16, floorY + 1.62, 2.625); bin.add('plasterWhite', r);
    const lin = gBox(5.46, 0.86, 1.25); lin.translate(-0.145, wallTop - 0.43, 2.625); bin.add('plasterWhite', lin); }
  // concrete base band around the outer walls
  { const b = gBox(W + 0.06, 0.38, 0.05); b.translate(0, floorY + 0.19, -hz - 0.02); bin.add('concrete', b);
    for (const sx of [-1, 1]) { const sb = gBox(0.05, 0.38, D + 0.06); sb.translate(sx * (hx + 0.02), floorY + 0.19, 0); bin.add('concrete', sb); }
    for (const sx of [-1, 1]) { const pb = gBox(0.94, 0.38, 0.05); pb.translate(sx * 3.29, floorY + 0.19, hz + 0.02); bin.add('concrete', pb); }
    const pr = gBox(1.2, 0.38, 0.05); pr.translate(3.16, floorY + 0.19, hz + 0.02); bin.add('concrete', pr); }
  // corner trims / corner boards
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = gBox(0.10, 3.1, 0.10); c.translate(sx * (hx - 0.03), floorY + 1.56, sz * (hz - 0.03)); bin.add('gutter', c);
  }
  // ---------- roof (shallow corrugated gable; front eave short so the parapet sign clears it)
  const rLen = W + 0.9, runF = hz + 0.12, runB = hz + 0.42;
  const FR = addSlope(bin, { len: rLen, run: runF, pitch, thick: 0.045, x: 0, y: ridgeY, z: 0, dir: '+z', top: 'corrugated', under: null, uo: 0.21, rafters: { mat: 'steelPainted', spacing: 0.68, rw: 0.05, rh: 0.06, pad: 0.22 } });
  const BR = addSlope(bin, { len: rLen, run: runB, pitch, thick: 0.045, x: 0, y: ridgeY, z: 0, dir: '-z', top: 'corrugated', under: null, uo: 0.57, rafters: { mat: 'steelPainted', spacing: 0.68, rw: 0.05, rh: 0.06, pad: 0.22 } });
  addEaveTrim(bin, BR, { len: rLen, fascia: 'gutter', gutter: 'gutter', fh: 0.09 });
  addEaveTrim(bin, FR, { len: rLen, fascia: 'gutter', gutter: null, fh: 0.07, brackets: false });
  { const rg = gBox(rLen + 0.04, 0.055, 0.34); rg.translate(0, ridgeY + 0.055, 0); bin.add('gutter', rg); }
  // gable ends
  for (const sx of [-1, 1]) {
    const g = gTri([[-hz, 3.28], [hz, 3.28], [0, ridgeY - 0.025]], [[-hz, 3.28], [hz, 3.28], [0, ridgeY - 0.025]]);
    g.rotateY(sx * PI / 2); g.translate(sx * (hx + 0.006), 0, 0); bin.add('plasterWhite', g);
    const v = new THREE.PlaneGeometry(0.42, 0.22); v.rotateY(sx * PI / 2); v.translate(sx * (hx + 0.01), 3.52, 0); bin.add('vent', v);
  }
  addDownpipe(bin, -3.3, 0.02, wallTop - 0.42, -runB - 0.065, { phase: -1 });
  addDownpipe(bin, 3.42, 0.02, 3.32, hz + 0.085, { phase: 1 });
  // ---------- shop interior cavity behind the glass
  {
    const zBack = 2.0, y0 = floorY + 0.02;
    // floor, ceiling, side walls
    const fl = new THREE.PlaneGeometry(5.42, 1.2); fl.rotateX(-PI / 2); fl.translate(-0.15, y0, 2.6); bin.add('shopFloor', fl);
    const ce = new THREE.PlaneGeometry(5.42, 1.2); ce.rotateX(PI / 2); ce.translate(-0.15, 2.53, 2.6); bin.add('interiorDark', ce);
    for (const sx of [-2.82, 2.56]) { const sw = new THREE.PlaneGeometry(1.2, 2.4); sw.rotateY(sx < 0 ? PI / 2 : -PI / 2); sw.translate(sx, 1.35, 2.6); bin.add('interiorDark', sw); }
    // back wall shelf mural (bespoke canvas)
    const bk = new THREE.PlaneGeometry(5.4, 2.38); bk.translate(-0.15, y0 + 1.19, zBack + 0.015); bin.add('shopShelves', bk);
    // fluorescent battens
    for (const lx of [-1.35, 0.7]) { const lb = gBox(0.95, 0.035, 0.09); lb.translate(lx, 2.50, 2.62); bin.add('lightGlow', lb); }
    // old drink refrigerator (glowing) on the left
    const fx = -2.06, fz = 2.42;
    const fb = gBox(0.82, 1.80, 0.66); fb.translate(fx, y0 + 0.90, fz); bin.add('acBody', fb);
    const ff = new THREE.PlaneGeometry(0.74, 1.72); ff.translate(fx, y0 + 0.90, fz + 0.334); bin.add('shopFridge', ff);
    const fcap = gBox(0.84, 0.05, 0.68); fcap.translate(fx, y0 + 1.82, fz); bin.add('gutter', fcap);
    // 3-D shelves with rows of goods silhouettes
    const rngS = new RNG(5150);
    const goodsMats = ['shopGoodsA', 'shopGoodsB', 'shopGoodsC', 'shopGoodsD'];
    const addRack = (rx, rw, rows, yStart, yStep, zF) => {
      const rk = gBox(rw, 0.06 + rows * yStep + 0.15, 0.34); rk.translate(rx, y0 + (0.06 + rows * yStep + 0.15) / 2, zF - 0.17); bin.add('woodDark', rk);
      for (let r = 0; r < rows; r++) {
        const y = yStart + r * yStep;
        const count = Math.floor(rw / 0.145);
        for (let c = 0; c < count; c++) {
          if (rngS.chance(0.14)) continue;
          const bw = 0.075 + rngS.range(0, 0.055), bh = 0.11 + rngS.range(0, 0.09);
          const gb = gBox(bw, bh, 0.05);
          gb.translate(rx - rw / 2 + 0.09 + c * (rw - 0.14) / Math.max(1, count - 1) * (count > 1 ? 1 : 0), y0 + y + bh / 2, zF + 0.01);
          bin.add(goodsMats[Math.floor(rngS.next() * 4)], gb);
        }
      }
    };
    addRack(0.05, 1.9, 4, 0.22, 0.36, zBack + 0.42);
    addRack(1.85, 1.1, 3, 0.22, 0.36, zBack + 0.40);
    // old wooden counter with goods and a glass jar
    const ctr = gBox(1.15, 0.86, 0.46); ctr.translate(1.72, y0 + 0.43, 2.72); bin.add('woodWallDark', ctr);
    const ctop = gBox(1.22, 0.045, 0.52); ctop.translate(1.72, y0 + 0.88, 2.72); bin.add('woodWarm', ctop);
    for (let i = 0; i < 5; i++) { const gb = gBox(0.10 + rngS.range(0, 0.05), 0.10 + rngS.range(0, 0.07), 0.08); gb.translate(1.28 + i * 0.2, y0 + 1.0, 2.8 + rngS.range(-0.08, 0.05)); bin.add(goodsMats[i % 4], gb); }
    const jar = gCyl(0.085, 0.085, 0.24, 10, 1, 1); jar.translate(1.46, y0 + 1.02, 2.58); bin.add('glassFrosted', jar);
  }
  // ---------- storefront: 4-panel aluminium sliding glass doors (reflective glass, interior visible through it)
  addWindow(bin, { x: -0.15, y: 0.18, z: 3.04, w: 5.38, h: 2.36, cols: 4, rows: 1, frame: 'alu', glass: 'glassShop', backing: null, sill: null, drip: false, protrude: 0.105, bottomRail: 0.08, topRail: 0.07 });
  // threshold track
  { const tr = gBox(5.42, 0.035, 0.14); tr.translate(-0.15, 0.175, 3.06); bin.add('alu', tr); }
  // posters stuck inside the glass (behind the glass sheet, in front of the interior)
  { const pm = [['posterMatsuri', 0.2, 1.72, 0.46, 0.63], ['posterIce', 1.38, 1.62, 0.42, 0.58], ['posterRamune', -1.82, 1.66, 0.42, 0.58], ['openSign', 0.86, 2.18, 0.44, 0.165]];
    for (const [m, px, py, pw, ph] of pm) { const g = new THREE.PlaneGeometry(pw, ph); g.translate(px, py, 3.03); bin.add(m, g); }
  }
  // ---------- faded striped linen awning (sagging cloth + wavy valance) + steel posts/arms
  {
    const aLen = 6.9, aRun = 1.5, aPitch = 11 * PI / 180, yTop = 2.80, zTop = hz + 0.02, sag = 0.052;
    const sheet = awningSheet(aLen, aRun, aPitch, { sag, bays: 8, sx: 48, sy: 7 }); sheet.translate(0, yTop, zTop); bin.add('awning', sheet);
    const eZ = zTop + aRun, eY = yTop - aRun * Math.tan(aPitch);
    const val = awningValance(aLen, 0.22, { sx: 48, sy: 2, wave: 0.022, sag, bays: 8 }); val.translate(0, eY + 0.006, eZ + 0.03); bin.add('awning', val);
    // front rod
    const rod = gCyl(0.022, 0.022, 6.94, 8, 1, 1); rod.rotateZ(PI / 2); rod.translate(0, eY - 0.005, eZ + 0.018); bin.add('steel', rod);
    // wall rail
    const wr = gCyl(0.022, 0.022, 6.94, 8, 1, 1); wr.rotateZ(PI / 2); wr.translate(0, 2.815, hz + 0.065); bin.add('steel', wr);
    // posts + cross bar + arms from the wall to the bar
    const aT = Math.tan(aPitch), yAt = (zz) => yTop - (zz - zTop) * aT;
    const pzz = 4.62, barZ = 4.52, postH = yAt(pzz) - 0.015 - 0.035, barY = yAt(barZ) - 0.085;
    for (const sx of [-3.3, 3.3]) {
      const post = gCyl(0.032, 0.032, postH, 10, 1, 1); post.translate(sx, 0.015 + postH / 2, pzz); bin.add('steel', post);
      const plate = gBox(0.12, 0.02, 0.12); plate.translate(sx, 0.026, pzz); bin.add('steel', plate);
      const cap = gBox(0.08, 0.035, 0.08); cap.translate(sx, 0.015 + postH + 0.012, pzz); bin.add('steel', cap);
      const y0 = barY - 0.16, z0 = hz + 0.045, dy = barY - y0, dzz = barZ - z0, lenA = Math.hypot(dy, dzz), angA = Math.atan2(dy, dzz);
      const arm = gCyl(0.018, 0.018, lenA, 8, 1, 1); arm.rotateX(PI / 2 - angA); arm.translate(sx, (y0 + barY) / 2, (z0 + barZ) / 2); bin.add('steel', arm);
      const wb = gBox(0.08, 0.11, 0.03); wb.translate(sx, y0, hz + 0.045); bin.add('rustMetal', wb);
      const link = gBox(0.05, 0.05, 0.16); link.translate(sx, barY, (barZ + pzz) / 2); bin.add('steel', link);
    }
    const bar = gCyl(0.02, 0.02, 6.62, 8, 1, 1); bar.rotateZ(PI / 2); bar.translate(0, barY, barZ); bin.add('steel', bar);
  }
  // ---------- fascia signboard above the awning (painted timber, faded; bespoke canvas face)
  {
    const sb = gBox(6.92, 0.70, 0.06); sb.translate(0, 3.14, hz + 0.19); bin.add('woodDark', sb);
    const sf = new THREE.PlaneGeometry(6.82, 0.64); sf.translate(0, 3.14, hz + 0.227); bin.add('signBoard', sf);
    const cap = gBox(6.98, 0.045, 0.11); cap.translate(0, 3.505, hz + 0.19); bin.add('gutter', cap);
    const bot = gBox(6.98, 0.035, 0.09); bot.translate(0, 2.785, hz + 0.19); bin.add('gutter', bot);
    // small brackets from wall
    for (const bx of [-3.2, -1.1, 1.1, 3.2]) { const br = gBox(0.05, 0.05, 0.20); br.translate(bx, 2.82, hz + 0.10); bin.add('gutter', br); }
    // rust drips under the sign
    addDecal(bin, 'stain', -1.6, 2.70, hz + 0.255, 0.8, 0.3, 0);
    addDecal(bin, 'stain', 2.3, 2.70, hz + 0.255, 0.6, 0.26, 0);
    // small exterior tube lamp under the sign bracket
    const larm = gCyl(0.014, 0.014, 0.24, 6, 1, 1); larm.rotateX(PI / 2); larm.translate(-2.35, 2.86, hz + 0.12); bin.add('steel', larm);
    const lampB = gBox(0.34, 0.05, 0.09); lampB.translate(-2.35, 2.86, hz + 0.25); bin.add('acBody', lampB);
    const lamp = gCyl(0.017, 0.017, 0.30, 6, 1, 1); lamp.rotateZ(PI / 2); lamp.translate(-2.35, 2.83, hz + 0.25); bin.add('lightGlow', lamp);
  }
  // ---------- wall posters, meter box, side windows, stains
  { const pl = [[-3.3, 1.62, 3.132, 'posterRamune'], [2.98, 1.68, 3.252, 'posterMatsuri'], [3.47, 1.68, 3.252, 'posterIce']];
    for (const [px, py, pz, m] of pl) { const g = new THREE.PlaneGeometry(0.42, 0.58); g.translate(px, py, pz); bin.add(m, g); }
    const mb = gBox(0.28, 0.38, 0.11); mb.translate(-3.3, 2.26, hz + 0.075); bin.add('meterBox', mb);
    const mf = new THREE.PlaneGeometry(0.25, 0.35); mf.translate(-3.3, 2.26, hz + 0.132); bin.add('meterFace', mf);
    const pipe = gCyl(0.02, 0.02, 0.75, 6, 1, 1); pipe.translate(-3.44, 2.8, hz + 0.05); bin.add('gutter', pipe);
    addDecal(bin, 'stain', -3.3, 0.75, hz + 0.05, 0.55, 0.85, 0);
    addDecal(bin, 'stain', 3.2, 0.85, hz + 0.05, 0.5, 0.95, 0);
    addDecal(bin, 'moss', -3.0, 0.26, hz + 0.03, 1.3, 0.36, 0);
    // right side wall (-X, field side) small window
    addWindow(bin, { x: -hx, y: 1.65, z: 0.6, w: 1.1, h: 0.9, cols: 2, frame: 'alu', glass: 'glassFrosted', sash: false, protrude: 0.07, ry: -PI / 2 });
    addWindow(bin, { x: 2.0, y: 1.55, z: -hz, w: 1.3, h: 1.0, cols: 2, frame: 'alu', glass: 'glassDim', curtain: 'curtainCream', curtainFrac: 0.7, protrude: 0.08, ry: PI, seed: 41 });
    addDecal(bin, 'stain', -hx - 0.012, 1.45, 1.6, 0.5, 1.8, -PI / 2);
    addDecal(bin, 'stain', -2.2, 1.3, -hz - 0.012, 0.5, 1.9, PI);
    addDecal(bin, 'moss', 0.0, 0.3, -hz - 0.012, 6.6, 0.38, PI);
  }
  return { hx, hz, ridgeY, eaveY: 2.80 - 1.5 * Math.tan(11 * PI / 180) };
}

function buildShopProps(bin, req) {
  const y = 0.015;
  // wooden bench against the facade (slightly left of centre), facing the road
  addBench(bin, -1.4, y, 4.0, 0, 1.5);
  // crate stack right of the entrance + second stack near the mailbox
  addCrate(bin, 1.82, y, 3.68, 0.07); addCrate(bin, 1.85, y + 0.312, 3.67, -0.10); addCrate(bin, 2.44, y, 3.74, 0.28);
  addCrate(bin, 5.76, y, 4.86, -0.18); addCrate(bin, 5.73, y + 0.312, 4.84, 0.12);
  // low round table + two real plastic stools (library model, lod 0)
  addLowTable(bin, 1.42, y, 4.62, 0.4);
  addStool(bin, req, 2.06, y, 4.66, 0.2);
  addStool(bin, req, 2.62, y, 4.22, -0.3);
  // A-frame sign by the door
  addAFrame(bin, 3.2, y, 4.42, -0.22);
  // old red post mailbox
  addMailbox(bin, 4.9, y, 5.5, 0.2);
  // potted plants at the shop front (library models; queued)
  addPlant(bin, req, -3.32, y, 3.60, 0.72, 1, 0.5);
  addPlant(bin, req, -2.94, y, 3.94, 0.82, 2, 1.1);
  // rubber doormat in front of the leftmost sliding door
  const mat = gBox(0.5, 0.02, 0.5); mat.translate(-2.45, y + 0.008, 3.72); bin.add('darkGreenPaint', mat);
  // broom leaning on the right pier + galvanised bucket beside the crates
  addBroom(bin, 3.52, y, 3.30, 0, { len: 1.1, base: 0.24, ang: 0.2 });
  { const P = xf(3.06, y, 3.62, 0.4);
    const bk = gCyl(0.155, 0.115, 0.27, 14, 1, 1, true); bk.translate(0, 0.135, 0); bin.add('steelPainted', bk, P);
    const bt = gCyl(0.115, 0.115, 0.012, 14, 1, 1); bt.translate(0, 0.008, 0); bin.add('steelPainted', bt, P);
    const br = new THREE.TorusGeometry(0.158, 0.01, 5, 16); br.rotateX(PI / 2); br.translate(0, 0.27, 0); bin.add('rustMetal', br, P);
    const hd = new THREE.TorusGeometry(0.15, 0.007, 4, 12, PI); hd.rotateY(0.5); hd.translate(0.02, 0.265, 0); bin.add('rustMetalDark', hd, P);
  }
}

// ---------------------------------------------------------------- distant filler houses & field shed (axis-aligned, low detail)
// Rebuilt with the architecture kit roof + windows/door; walls stay simple plastered boxes in the
// existing far-wall materials so draw calls and the hazy distant look are preserved.
function addFarHouse(bin, mats, kits, cx, cz, o) {
  const { w, d, wallTop, pitch, wall = 'plasterOld', twoStory = false, battens = false, gableMat = 'plasterWhite',
    wins = [], door = null } = o;
  const hw = w / 2, hd = d / 2, pitchDeg = pitch * 180 / PI, over = 0.55, run = hd + over, len = w + 0.9;
  // kit kawara roof (timber parts share one material so the roof stays at 3 draw calls)
  const roof = buildKawaraRoof({
    width: len, depth: d, pitchDeg, overhang: over, type: 'gable', thickness: 0.09, rafters: true, rafterSpacing: 0.5,
    tileMaterial: mats.roofTile, trimMaterial: mats.roofCap, woodMaterial: mats.woodDark,
  });
  const roofY = wallTop - roof.userData.rafterUnderAtWallY;
  roof.position.set(cx, roofY, cz);
  kits.push(roof);
  const apexY = roofY + roof.userData.ridgeY - 0.03;
  // base plinth + wall box + gables + simple box gutter (merged into the filler bin)
  const base = gBox(w + 0.12, 0.60, d + 0.12); base.translate(cx, 0.15, cz); bin.add('concreteDark', base);
  const body = gBox(w, wallTop, d); body.translate(cx, wallTop / 2, cz); bin.add(wall, body);
  const gut = gBox(len - 0.06, 0.075, 0.11); gut.translate(cx, roofY - 0.135, cz + run + 0.075); bin.add('gutter', gut);
  for (const sx of [-1, 1]) {
    const g = gTri([[-hd, wallTop - 0.12], [hd, wallTop - 0.12], [0, apexY]], [[-hd, wallTop - 0.12], [hd, wallTop - 0.12], [0, apexY]]);
    g.rotateY(sx * PI / 2); g.translate(cx + sx * (hw + 0.002), 0, cz); bin.add(gableMat, g);
  }
  // kit windows (solid-wall install with dark backing; no sills/curtains on the distant houses)
  const winZ = cz + hd + 0.075;
  for (const [wx, wy, ww, wh] of wins) {
    const win = buildSlidingWindow({
      width: ww, height: wh, panes: 2, frame: 'aluBronze', frosted: false, curtain: false, sill: false,
      backingMaterial: mats.interiorDark, position: [cx + wx, wy, winZ],
    });
    kits.push(win);
  }
  // kit sliding door on a concrete step
  if (door) {
    const dw = door.w ?? 0.95, dh = door.h ?? 1.95, dx = door.x ?? 0, dy = door.y ?? 0.17;
    const dg = buildSlidingDoor({
      width: dw, height: dh, panels: 2, frosted: true, frame: 'aluBronze', kickPanel: true, curtain: false,
      backingMaterial: mats.interiorDark, threshold: true, position: [cx + dx, dy, cz + hd + 0.135],
    });
    kits.push(dg);
    const st = gBox(dw + 0.28, 0.31, 0.44); st.translate(cx + dx, dy - 0.155, cz + hd + 0.06 + 0.22); bin.add('concrete', st);
  }
  // vertical battens on the plaster facade, skipped where openings sit
  if (battens) {
    const spans = wins.map(([wx, wy, ww, wh]) => [wx - ww / 2 - 0.07, wx + ww / 2 + 0.07]);
    if (door) spans.push([(door.x ?? 0) - (door.w ?? 0.95) / 2 - 0.07, (door.x ?? 0) + (door.w ?? 0.95) / 2 + 0.07]);
    for (let i = 0; i < Math.floor(w / 0.55); i++) {
      const bx = -hw + 0.3 + i * 0.55;
      if (spans.some(([x0, x1]) => bx > x0 && bx < x1)) continue;
      const b = gBox(0.032, wallTop - 0.4, 0.035); b.translate(cx + bx, wallTop / 2 + 0.12, cz + hd + 0.022); bin.add('woodPost', b);
    }
  }
}
function buildFiller(bin, mats, kits) {
  // far houses beyond the paddies (+X side, partially hazy) - muted scanned wall tints, tiled kit roofs
  addFarHouse(bin, mats, kits, 57, -29, {
    w: 9.2, d: 7.0, wallTop: 3.1, pitch: 24 * PI / 180, wall: 'plasterOld', battens: true, gableMat: 'plasterOld',
    wins: [[-4.6 * 0.42, 1.30, 1.4, 1.15], [4.6 * 0.35, 1.30, 1.5, 1.2]],
    door: { x: -0.15, w: 0.92, h: 1.95 },
  });
  addFarHouse(bin, mats, kits, 63, -55, {
    w: 8.4, d: 6.8, wallTop: 5.15, pitch: 23 * PI / 180, wall: 'farWall2', twoStory: true, gableMat: 'farWall2',
    wins: [[-4.2 * 0.40, 5.15 - 1.85, 1.2, 1.05], [4.2 * 0.42, 5.15 - 1.85, 1.2, 1.05], [-3.30, 1.35, 0.85, 1.15], [4.2 * 0.42, 1.35, 1.3, 1.2]],
    door: { x: -1.75, w: 0.98, h: 2.0 },
  });
  addFarHouse(bin, mats, kits, 56.5, -66, {
    w: 6.4, d: 5.2, wallTop: 2.8, pitch: 22 * PI / 180, wall: 'woodSiding', gableMat: 'farWall2',
    wins: [[-3.2 * 0.42, 1.30, 1.4, 1.15], [3.2 * 0.35, 1.30, 1.5, 1.2]],
    door: { x: -2.62, w: 0.86, h: 1.85 },
  });
  // corrugated storehouse far right near house 2
  {
    const sx = 56.2, sz = -37.2, sw = 5.6, sd = 4.2, sh = 2.6;
    const b = gBox(sw + 0.1, 0.35, sd + 0.1); b.translate(sx, 0.025, sz); bin.add('concrete', b);
    const body = gBox(sw, sh, sd); body.translate(sx, 0.2 + sh / 2, sz); bin.add('corrugated', body);
    const p = 14 * PI / 180, run = sd / 2 + 0.4, len = sw + 0.7;
    const F = addSlope(bin, { len, run, pitch: p, thick: 0.05, x: sx, y: 0.2 + sh + (sd / 2) * Math.tan(p) + 0.02, z: sz, dir: '+z', top: 'corrugated', under: 'soffit', uo: 0.2 });
    const B = addSlope(bin, { len, run, pitch: p, thick: 0.05, x: sx, y: 0.2 + sh + (sd / 2) * Math.tan(p) + 0.02, z: sz, dir: '-z', top: 'corrugated', under: 'soffit', uo: 0.6 });
    addEaveTrim(bin, F, { len, fascia: 'woodGrey', gutter: null, fh: 0.09, brackets: false });
    addEaveTrim(bin, B, { len, fascia: 'woodGrey', gutter: null, fh: 0.09, brackets: false });
    const door = gBox(1.8, 2.0, 0.06); door.translate(sx, 1.2, sz + sd / 2 + 0.03); bin.add('woodGrey', door);
  }
  // small shed near the left tree line (close to the shrine path gap)
  {
    const sx = -18.2, sz = -24.5, sw = 3.2, sd = 2.6, pitch = 12 * PI / 180;
    const base = gBox(sw + 0.12, 0.30, sd + 0.12); base.translate(sx, 0.0, sz); bin.add('concreteDark', base);
    const wf = gBox(sw, 1.66, 0.05); wf.translate(sx, 0.15 + 0.83, sz + sd / 2); bin.add('corrugated', wf);
    const wb = gBox(sw, 2.30, 0.05); wb.translate(sx, 0.15 + 1.15, sz - sd / 2); bin.add('corrugated', wb);
    for (const s of [-1, 1]) { const ws = gBox(0.05, 1.74, sd); ws.translate(sx + s * sw / 2, 0.15 + 0.87, sz); bin.add('woodSiding', ws); }
    const FS = addSlope(bin, { len: sw + 0.6, run: sd + 0.55, pitch, thick: 0.045, x: sx, y: 0.15 + 1.66 + 0.32, z: sz - sd / 2 - 0.12, dir: '+z', top: 'corrugated', under: null, uo: 0.33 });
    addEaveTrim(bin, FS, { len: sw + 0.6, fascia: 'woodGrey', gutter: null, fh: 0.08, brackets: false });
    const door = gBox(0.95, 1.5, 0.05); door.translate(sx - 0.6, 0.88, sz + sd / 2 + 0.045); bin.add('woodGrey', door);
    for (const dx of [-1.14, -0.06]) { const j = gBox(0.08, 1.62, 0.08); j.translate(sx + dx, 0.94, sz + sd / 2 + 0.05); bin.add('woodGreyPost', j); }
    const board = gBox(1.05, 0.08, 0.08); board.translate(sx - 0.6, 1.68, sz + sd / 2 + 0.05); bin.add('woodGrey', board);
  }
}

// ---------------------------------------------------------------- public API
// NOTE: kept synchronous on purpose - main.js currently invokes createBuildings(scene) without
// returning/awaiting the stage value, so an async function would hand main.js a Promise instead of
// { group, colliders, update }. Library models (stools, potted plants) load in the background and are
// attached to their building groups as soon as they arrive; on failure procedural stand-ins are added.
export function createBuildings(scene) {
  const mats = makeMaterials();
  const group = new THREE.Group();
  group.name = 'buildings';
  scene.add(group);
  const colliders = [];
  const modelTargets = [];
  const place = (bin, name, px, pz, ry, req) => { const g = bin.flush(group, name); g.position.set(px, 0, pz); g.rotation.y = ry; if (req) modelTargets.push({ group: g, req }); return g; };

  // A/B) curved concrete block walls, return wall + gate pillar
  { const bin = new Bin(mats); buildWalls(bin, colliders, mats, group); bin.flush(group, 'walls'); }
  // F) shop forecourt slab
  { const bin = new Bin(mats); buildForecourt(bin); bin.flush(group, 'forecourt'); }

  // C) House A (left, two-storey plaster + timber, faces road toward +X)
  {
    const L = LANDMARKS.houseA, ry = PI / 2 + roadYaw(L.z), p = roadPos(L.z, L.lateral, 0), req = [];
    const bin = new Bin(mats); buildHouseA(bin); buildHouseADetails(bin); buildHouseAOpenings(bin, req);
    place(bin, 'houseA', p.x, p.z, ry, req);
    colliders.push({ ...localAABB(p.x, p.z, ry, -5.42, 5.42, -4.42, 5.64, 0), label: 'house A' });
  }
  // D) House B (left, older dark timber house with veranda + shed, faces road)
  {
    const L = LANDMARKS.houseB, ry = PI / 2 + roadYaw(L.z), p = roadPos(L.z, L.lateral, 0), req = [];
    const bin = new Bin(mats); buildHouseB(bin); buildHouseBVeranda(bin, req);
    place(bin, 'houseB', p.x, p.z, ry, req);
    colliders.push({ ...localAABB(p.x, p.z, ry, -6.12, 8.52, -4.42, 6.10, 0), label: 'house B' });
  }
  // E) House C (left, smaller sand-plaster house, faces road)
  {
    const L = LANDMARKS.houseC, ry = PI / 2 + roadYaw(L.z), p = roadPos(L.z, L.lateral, 0), req = [];
    const bin = new Bin(mats); const kits = []; buildHouseC(bin, req, mats, kits);
    const hc = place(bin, 'houseC', p.x, p.z, ry, req);
    hc.add(mergeKitGroups(kits, 'houseCKit'));
    colliders.push({ ...localAABB(p.x, p.z, ry, -4.62, 4.62, -3.86, 4.46, 0), label: 'house C' });
  }
  // F) Local shop "Murakami Shoten" (right, faces road toward -X) + forecourt props
  {
    const L = LANDMARKS.shop, ry = -PI / 2 + roadYaw(L.z), p = roadPos(L.z, L.lateral, 0), req = [];
    const bin = new Bin(mats); buildShop(bin); buildShopProps(bin, req);
    place(bin, 'shop', p.x, p.z, ry, req);
    const addC = (x0, x1, z0, z1, label) => colliders.push({ ...localAABB(p.x, p.z, ry, x0, x1, z0, z1, 0), label });
    addC(-3.82, 3.82, -3.32, 3.42, 'shop');
    addC(-2.22, -0.58, 3.64, 4.34, 'bench');
    addC(1.50, 2.70, 3.48, 3.95, 'crates');
    addC(1.08, 1.76, 4.28, 4.96, 'low table');
    addC(1.87, 2.25, 4.47, 4.85, 'stool');
    addC(2.43, 2.81, 4.03, 4.41, 'stool');
    addC(5.50, 6.02, 4.64, 5.08, 'crates');
    addC(2.90, 3.50, 4.18, 4.66, 'A-frame sign');
    addC(4.68, 5.12, 5.28, 5.72, 'mailbox');
    addC(3.24, 3.36, 4.56, 4.68, 'shop awning post');
    addC(-3.36, -3.24, 4.56, 4.68, 'shop awning post');
  }
  // G) distant filler houses, storehouse + field shed
  { const bin = new Bin(mats); const kits = []; buildFiller(bin, mats, kits); bin.flush(group, 'filler'); group.add(mergeKitGroups(kits, 'fillerKits')); }

  // Library models: two plastic stools (lod 0, the only LOD available) and potted plants (lod 1 - visually
  // indistinguishable from lod 0 at close range but ~12k tris instead of 45-61k each).
  const want = [['plastic_stool', 0], ['potted_plant_01', 1], ['potted_plant_02', 1]];
  Promise.all(want.map(([slot, lod]) => instantiateModel(slot, { lod, castShadow: true, receiveShadow: true }))).then((got) => {
    const map = new Map();
    want.forEach(([slot, lod], i) => { if (got[i]) map.set(slot + ':' + lod, got[i]); });
    for (const { group: g, req } of modelTargets) {
      const fbBin = new Bin(mats);
      for (const r of req) {
        const src = map.get(r.key);
        if (src) {
          const o = src.clone(true);
          o.position.set(r.x, r.y, r.z);
          o.rotation.y = r.ry || 0;
          o.scale.setScalar(r.s || 1);
          o.name = r.key;
          g.add(o);
        } else if (r.fb === 'stool') addStoolProc(fbBin, r.x, r.y, r.z, r.ry || 0);
        else addPotProc(fbBin, r.x, r.y, r.z, (r.s || 1) * 1.15, r.fb === 'pot2' ? 0 : 1, 'terracotta');
      }
      if (fbBin.buckets.size) fbBin.flush(g, 'propFallback');
    }
  }).catch((e) => console.warn('[buildings] model attach failed', e));

  const fridgeMat = mats.shopFridge;
  return {
    group,
    colliders,
    update(time, dt) {
      // old drink refrigerator: faint fluorescent flicker
      fridgeMat.emissiveIntensity = 1.02 + 0.05 * Math.sin(time * 1.7) + 0.025 * Math.sin(time * 9.3 + 1.1);
    },
  };
}
