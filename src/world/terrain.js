// Ground, curved asphalt road, concrete gutters, grates, irrigation channel, rice paddies, mountains.
import * as THREE from 'three';
import { roadX, ROAD_HALF, GUTTER_W, EDGE, WORLD, LANDMARKS } from '../core/layout.js';
import { T, tiled, buildPBR, canvasTex, makeCanvas } from '../core/textures.js';
import { RNG, ridged, vfbm, clamp, smoothstep, pfbm } from '../core/rng.js';

function ribbonGeometry(zStart, zEnd, step, profile, uvScale = 0.5) {
  const rows = Math.ceil((zStart - zEnd) / step) + 1;
  const cols = profile.length;
  const pos = [], uv = [], idx = [];
  // cumulative profile length for U coordinate
  const cum = [0];
  for (let j = 1; j < cols; j++) {
    const dl = profile[j].lat - profile[j - 1].lat, dy = profile[j].y - profile[j - 1].y;
    cum.push(cum[j - 1] + Math.hypot(dl, dy));
  }
  for (let i = 0; i < rows; i++) {
    const z = zStart + (zEnd - zStart) * (i / (rows - 1));
    const cx = roadX(z);
    for (let j = 0; j < cols; j++) {
      pos.push(cx + profile[j].lat, profile[j].y, z);
      uv.push(cum[j] * uvScale, -z * uvScale);
    }
  }
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      if (profile[0].lat <= profile[cols - 1].lat) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function waterRippleTexture() {
  return buildPBR(256, (u, v) => {
    const h = 0.5 + 0.28 * (Math.sin((u * 3 + v * 2) * Math.PI * 2 + 3 * Math.sin(v * Math.PI * 2)) * 0.5 + 0.5)
      + 0.22 * (pfbm(u, v, 6, 3, 77) - 0.5);
    return [0.10, 0.14, 0.11, h, 0.1];
  }, { normalStrength: 2.6 });
}

export function createTerrain(scene) {
  const group = new THREE.Group();
  group.name = 'terrain';
  scene.add(group);
  const zTop = WORLD.roadZMax + 6, zBot = WORLD.roadZMin - 4;

  // --- base soil plane -------------------------------------------------------
  {
    const soil = T.soil();
    const mat = new THREE.MeshStandardMaterial({
      map: tiled(soil.map, 110, 110), normalMap: tiled(soil.normalMap, 110, 110), roughnessMap: tiled(soil.roughnessMap, 110, 110),
      roughness: 1, metalness: 0, color: 0x8e9a6a, envMapIntensity: 0.35,
    });
    const g = new THREE.PlaneGeometry(700, 700, 1, 1);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.position.set(0, -0.09, -60);
    m.receiveShadow = true;
    group.add(m);
  }

  // --- asphalt road ribbon ------------------------------------------------------
  {
    const a = T.asphalt();
    // subdivide across so we can bake soft wheel tracks / edge grime into vertex colours
    const lats = [-2.1, -1.75, -1.45, -1.05, -0.7, -0.25, 0.25, 0.7, 1.05, 1.45, 1.75, 2.1];
    const prof = lats.map((lat) => {
      // slight crown: centre a little higher, edges dip into gutter
      const crown = 0.035 * (1 - (lat / ROAD_HALF) * (lat / ROAD_HALF));
      return { lat, y: crown };
    });
    const g = ribbonGeometry(zTop, zBot, 2.0, prof, 1 / 3.4);
    // vertex colours: darken wheel tracks and edges
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cols = prof.length;
    for (let k = 0; k < pos.count; k++) {
      const lat = lats[k % cols];
      const track = Math.exp(-Math.pow((Math.abs(lat) - 0.95) / 0.22, 2)) * 0.10 + Math.exp(-Math.pow((Math.abs(lat) - 1.55) / 0.18, 2)) * 0.06;
      const edge = smoothstep(1.75, 2.1, Math.abs(lat)) * 0.10;
      const c = 1.0 - track - edge;
      colors[k * 3] = c; colors[k * 3 + 1] = c; colors[k * 3 + 2] = c * 0.995;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.MeshStandardMaterial({
      map: tiled(a.map, 1, 1), normalMap: tiled(a.normalMap, 1, 1), roughnessMap: tiled(a.roughnessMap, 1, 1),
      roughness: 1.0, metalness: 0.0, vertexColors: true, normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: 0.55,
    });
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
  }

  // --- concrete gutters on both sides ---------------------------------------------
  {
    const c = T.concrete();
    const mat = new THREE.MeshStandardMaterial({
      map: tiled(c.map, 1, 1), normalMap: tiled(c.normalMap, 1, 1), roughnessMap: tiled(c.roughnessMap, 1, 1),
      roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.5,
    });
    const profR = [
      { lat: ROAD_HALF, y: 0.0 }, { lat: ROAD_HALF + 0.02, y: -0.02 }, { lat: ROAD_HALF + 0.055, y: -0.135 },
      { lat: ROAD_HALF + 0.09, y: -0.155 }, { lat: ROAD_HALF + 0.40, y: -0.16 }, { lat: ROAD_HALF + 0.44, y: -0.12 },
      { lat: ROAD_HALF + 0.49, y: -0.02 }, { lat: ROAD_HALF + 0.54, y: 0.015 }, { lat: ROAD_HALF + GUTTER_W, y: 0.02 },
    ];
    const gR = ribbonGeometry(zTop, zBot, 2.0, profR, 0.62);
    const mR = new THREE.Mesh(gR, mat); mR.receiveShadow = true; mR.castShadow = false; group.add(mR);
    const profL = profR.map((p) => ({ lat: -p.lat, y: p.y })).reverse();
    const gL = ribbonGeometry(zTop, zBot, 2.0, profL, 0.62);
    const mL = new THREE.Mesh(gL, mat); mL.receiveShadow = true; group.add(mL);

    // concrete grates set into the gutter every few metres
    const grateMat = new THREE.MeshStandardMaterial({ color: 0x2f3234, roughness: 0.55, metalness: 0.75, envMapIntensity: 0.8 });
    const parts = [];
    const box = new THREE.BoxGeometry(1, 1, 1);
    const addBar = (x, y, z, sx, sy, sz) => { const b = box.clone(); b.scale(sx, sy, sz); b.translate(x, y, z); parts.push(b); };
    for (let z = 36; z > zBot + 4; z -= 9.5) {
      for (const s of [-1, 1]) {
        const cx = roadX(z) + s * (ROAD_HALF + 0.275);
        const y = -0.075;
        // frame
        addBar(cx, y, z - 0.24, GUTTER_W - 0.06, 0.035, 0.035);
        addBar(cx, y, z + 0.24, GUTTER_W - 0.06, 0.035, 0.035);
        addBar(cx - 0.24, y, z, 0.035, 0.035, 0.52);
        addBar(cx + 0.24, y, z, 0.035, 0.035, 0.52);
        for (let k = -3; k <= 3; k++) addBar(cx + k * 0.065, y - 0.005, z, 0.022, 0.045, 0.5);
      }
    }
    const merged = mergeGeoms(parts);
    const grates = new THREE.Mesh(merged, grateMat);
    grates.castShadow = true; grates.receiveShadow = true;
    group.add(grates);
  }

  // --- irrigation channel between road and main paddy (right side) -------------------
  const waterMats = [];
  {
    const c = T.concrete();
    const mat = new THREE.MeshStandardMaterial({
      map: tiled(c.map, 1, 1), normalMap: tiled(c.normalMap, 1, 1), roughness: 0.92, metalness: 0,
      side: THREE.DoubleSide, color: 0xbfbdb4, envMapIntensity: 0.45,
    });
    const prof = [
      { lat: 3.30, y: 0.0 }, { lat: 3.32, y: -0.44 }, { lat: 3.40, y: -0.50 }, { lat: 4.24, y: -0.50 },
      { lat: 4.32, y: -0.44 }, { lat: 4.34, y: 0.0 },
    ];
    const g = ribbonGeometry(-11.4, -73.5, 2.0, prof, 0.62);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m);

    const ripple = waterRippleTexture();
    setMaxAnisoSafe(ripple.normalMap);
    const wmat = new THREE.MeshStandardMaterial({
      color: 0x2c3b30, roughness: 0.06, metalness: 0.0, normalMap: tiled(ripple.normalMap, 2, 2),
      normalScale: new THREE.Vector2(0.55, 0.55), transparent: true, opacity: 0.86, envMapIntensity: 1.6,
    });
    const wg = ribbonGeometry(-11.5, -73.4, 2.0, [{ lat: 3.36, y: -0.30 }, { lat: 4.28, y: -0.30 }], 0.5);
    const wm = new THREE.Mesh(wg, wmat); group.add(wm);
    waterMats.push(wmat);

    // footbridge slabs across the channel
    const slabMat = new THREE.MeshStandardMaterial({ map: tiled(c.map, 1.5, 1), normalMap: tiled(c.normalMap, 1.5, 1), roughness: 0.93, metalness: 0 });
    for (const z of [-30.5, -50.5]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 1.3), slabMat);
      slab.position.set(roadX(z) + 3.82, 0.01, z); slab.castShadow = true; slab.receiveShadow = true; group.add(slab);
    }
    // grass verge strip between gutter and channel
    const vergeMat = new THREE.MeshStandardMaterial({ map: tiled(T.soil().map, 1, 30), color: 0x8f9a70, roughness: 1 });
    const vg = new THREE.PlaneGeometry(0.62, 62); vg.rotateX(-Math.PI / 2);
    const vm = new THREE.Mesh(vg, vergeMat); vm.position.set(roadX(-42) + 2.98, -0.03, -42); vm.receiveShadow = true; group.add(vm);
  }

  // --- rice paddies ------------------------------------------------------------------
  const paddyMat = new THREE.MeshStandardMaterial({ color: 0x3b3227, roughness: 0.95, metalness: 0, map: tiled(T.soil().map, 6, 6) });
  const waterMatP = new THREE.MeshStandardMaterial({
    color: 0x37422f, roughness: 0.05, metalness: 0.0, envMapIntensity: 1.9, transparent: true, opacity: 0.80,
    normalMap: tiled(waterNormal(), 26, 26), normalScale: new THREE.Vector2(0.32, 0.32),
  });
  waterMats.push(waterMatP);
  const bundMat = new THREE.MeshStandardMaterial({ map: tiled(T.soil().map, 3, 3), normalMap: tiled(T.soil().normalMap, 3, 3), color: 0x9aa27c, roughness: 1 });
  function addPaddy(x0, x1, z0, z1) {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const mud = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), paddyMat);
    mud.position.set(cx, -0.07, cz); mud.receiveShadow = true; group.add(mud);
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), waterMatP);
    wm.position.set(cx, -0.035, cz); wm.receiveShadow = true; group.add(wm);
    // earth bunds
    const bh = 0.14, bw = 0.42;
    const mk = (sx, sz, x, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, bh, sz), bundMat); b.position.set(x, -0.02, z); b.castShadow = true; b.receiveShadow = true; group.add(b); };
    mk(w + bw, bw, cx, z0); mk(w + bw, bw, cx, z1); mk(bw, d, x0, cz); mk(bw, d, x1, cz);
  }
  {
    const A = LANDMARKS.riceFieldA, B = LANDMARKS.riceFieldB;
    const x0A = roadX((A.zMin + A.zMax) / 2) + A.latMin + 1.6;
    // plots separated by bunds along Z
    addPaddy(x0A, x0A + 46, A.zMax, -26);         // north plot (closest to shop)
    addPaddy(x0A, x0A + 46, -26.5, -47);
    addPaddy(x0A + 2, x0A + 46, -47.5, A.zMin);
    const x0B = roadX((B.zMin + B.zMax) / 2) + B.latMin + 0.3;
    addPaddy(x0B, x0B + 38, B.zMin, B.zMax - 1);
    // muddy track between road and field A
    const trackMat = new THREE.MeshStandardMaterial({ map: tiled(T.gravel().map, 2, 26), color: 0xa3a08c, roughness: 1 });
    const tg = new THREE.PlaneGeometry(0.92, 62).rotateX(-Math.PI / 2);
    const tm = new THREE.Mesh(tg, trackMat); tm.position.set(roadX(-42) + 4.80, -0.045, -42); tm.receiveShadow = true; group.add(tm);
  }

  // --- distant mountains ----------------------------------------------------------------
  group.add(createMountains());

  return {
    group,
    update(t, dt) {
      for (const m of waterMats) {
        if (m.normalMap) {
          m.normalMap.offset.x = t * 0.012;
          m.normalMap.offset.y = t * 0.007;
        }
      }
    },
  };
}

let _waterNormal = null;
function waterNormal() {
  if (!_waterNormal) _waterNormal = waterRippleTexture().normalMap;
  return _waterNormal;
}
function setMaxAnisoSafe() { /* textures already carry renderer anisotropy through canvasTex */ }

function pfbmLocalWrap() {}
function mergeGeoms(geoms) {
  // minimal merge for non-indexed/indexed BoxGeometries with position/normal/uv
  let vCount = 0, iCount = 0;
  for (const g of geoms) { vCount += g.attributes.position.count; iCount += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
  const idx = new Uint32Array(iCount);
  let vo = 0, io = 0;
  for (const g of geoms) {
    pos.set(g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array, vo * 3);
    uv.set(g.attributes.uv.array, vo * 2);
    if (g.index) { for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo; io += g.index.count; }
    else { for (let i = 0; i < g.attributes.position.count; i++) idx[io + i] = i + vo; io += g.attributes.position.count; }
    vo += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

function createMountains() {
  const g = new THREE.Group();
  const layers = [
    { r0: 200, span: 150, base: 16, amp: 34, color: [0.050, 0.085, 0.062], colorTop: [0.080, 0.125, 0.082], seed: 11, seg: 300, rows: 10 },
    { r0: 300, span: 200, base: 44, amp: 80, color: [0.105, 0.155, 0.175], colorTop: [0.15, 0.205, 0.225], seed: 29, seg: 260, rows: 8 },
    { r0: 460, span: 300, base: 72, amp: 125, color: [0.21, 0.29, 0.38], colorTop: [0.27, 0.36, 0.46], seed: 47, seg: 220, rows: 6 },
  ];
  for (const L of layers) {
    const rng = new RNG(L.seed);
    const pos = [], col = [], idx = [];
    const rows = L.rows;
    const phase = rng.range(0, 10);
    for (let i = 0; i <= L.seg; i++) {
      const a = (i / L.seg) * Math.PI * 2;
      // direction on ring: x=sin(a)*r, z=cos(a)*r. Ahead is a=PI (-Z).
      const ahead = 0.5 + 0.5 * Math.cos(a - Math.PI);
      // ridge silhouette as function of angle
      const sa = a * 3.1;
      const n1 = vfbm(Math.cos(a) * 2.2 + 5 + phase, Math.sin(a) * 2.2 + 3, 4, L.seed);
      const n2 = ridged(Math.cos(a) * 4.4 + 2, Math.sin(a) * 4.4 + 7, 3, L.seed + 5);
      const n3 = ridged(Math.cos(a) * 10 + 13, Math.sin(a) * 10 + 4, 2, L.seed + 9);
      const peak = L.base + L.amp * clamp(0.16 + 0.95 * (0.42 * n1 + 0.36 * n2 + 0.22 * n3), 0, 1.25);
      const H = peak * (0.62 + 0.5 * ahead);
      // radial profile: 0 at foot → 1 at ridge → 0.55 behind
      const prof = rows > 1 ? [0, 0.10, 0.26, 0.46, 0.66, 0.84, 0.95, 1.0, 1.12, 1.3] : [0, 1];
      const profH = [0, 0.10, 0.28, 0.50, 0.72, 0.90, 0.985, 1.0, 0.86, 0.66];
      for (let j = 0; j < rows; j++) {
        const f = prof[j], hf = profH[j];
        // radial wobble breaks the circular symmetry
        const wob = 1 + 0.10 * (vfbm(Math.cos(a) * 3 + j * 0.3, Math.sin(a) * 3 + phase, 3, L.seed + 3) - 0.5);
        const r = (L.r0 + L.span * f) * wob;
        const x = Math.sin(a) * r, z = Math.cos(a) * r - 40;
        const bump = (vfbm(x * 0.012 + 3, z * 0.012 + 9, 4, L.seed + 21) - 0.5) * H * 0.16 * (j > 0 ? 1 : 0);
        const y = Math.max(0, H * hf + bump);
        pos.push(x, y, z);
        const t = clamp(hf * (0.55 + 0.45 * (vfbm(x * 0.03, z * 0.03, 3, L.seed + 41))), 0, 1);
        const sunSide = 0.82 + 0.36 * clamp(-Math.sin(a) * 0.5 + 0.5, 0, 1);
        // mottled forest canopy variation breaks up vertical smears
        const mott = 0.72 + 0.56 * vfbm(x * 0.09, z * 0.09, 3, L.seed + 77);
        const k = sunSide * mott;
        col.push(
          (L.color[0] + (L.colorTop[0] - L.color[0]) * t) * k,
          (L.color[1] + (L.colorTop[1] - L.color[1]) * t) * k,
          (L.color[2] + (L.colorTop[2] - L.color[2]) * t) * k,
        );
      }
    }
    for (let i = 0; i < L.seg; i++) {
      for (let j = 0; j < rows - 1; j++) {
        const a = i * rows + j, b = a + 1, c = a + rows, d = c + 1;
        // outward facing (viewed from inside ring)
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.15, fog: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  return g;
}
