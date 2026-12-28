// TSHDWORLD Asset Library — live showcase page (library.html entry, separate from the main app bundle).
// Views: scanned material swatches, model turntable / all-slots gallery, architecture-kit test facade, wind grove.
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Materials } from './materials.js';
import { Models } from './models.js';
import { LIGHTING_PRESETS, PRESET_NAMES } from './environment.js';
import { createSky } from '../core/sky.js';
import {
  KIT_COMPONENTS, SCAN_TILE, GeoBatch, projectBoxUV,
  buildBlockWall, buildKawaraRoof, buildSlidingWindow, buildSlidingDoor, buildEngawa,
  buildRainGutter, buildCorrugatedAwning,
} from './architecture.js';

const TAU = Math.PI * 2;
const $ = (id) => document.getElementById(id);
const dom = {
  canvas: $('stage'), labels: $('labels'), panel: $('panel'), tabs: $('tabs'), presets: $('presets'),
  hudAuto: $('btn-auto'), autoLabel: $('auto-label'), windRange: $('wind-range'), windVal: $('wind-val'),
  stats: $('stats-text'), loader: $('loader'), ldBar: $('ld-bar'), ldStatus: $('ld-status'), ldError: $('ld-error'),
};
const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
const fmtMB = (bytes) => (bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1) + ' MB';

/* ========================================================================== */
/* Wind system — local copy with the same uniform contract as                  */
/* src/world/vegetation.js windUniforms ({ uTime, uWindStrength, uWindDir }).  */
/* Patches GLB materials in place via onBeforeCompile (no geometry edits).    */
/* ========================================================================== */
const windUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 1.0 },
  uWindDir: { value: new THREE.Vector2(0.82, -0.57).normalize() },
};

const WIND_VERT_DECL = /* glsl */`
uniform float uTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
float twvHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float twvNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(twvHash(i), twvHash(i + vec2(1.0, 0.0)), u.x), mix(twvHash(i + vec2(0.0, 1.0)), twvHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

const WIND_HEAD = /* glsl */`
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  vec3 twvBase = ( modelMatrix * vec4( instanceMatrix[3].xyz, 1.0 ) ).xyz;
#else
  vec3 twvBase = ( modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
#endif
vec4 twvWorld = modelMatrix * mvPosition;
`;
const WIND_TAIL = /* glsl */`
mvPosition = viewMatrix * twvWorld;
gl_Position = projectionMatrix * mvPosition;
`;

const WIND_BODY = {
  // Leaves, blades, grain heads, whole grass / fern / shrub cards.
  foliage: (amp, flutter) => /* glsl */`
float twvH = clamp( ( twvWorld.y - twvBase.y ) / 3.2, 0.0, 1.0 );
float twvW = pow( twvH, 1.35 );
float twvGust = twvNoise( twvWorld.xz * 0.16 - uWindDir * uTime * 0.5 )
              + 0.55 * twvNoise( twvWorld.xz * 0.52 - uWindDir * uTime * 1.12 + 7.3 );
float twvPh = dot( twvBase.xz, vec2( 0.37, 0.61 ) );
float twvSlow = sin( uTime * 1.05 + twvPh + twvWorld.y * 0.16 ) * 0.42 + ( twvGust - 0.78 ) * 1.05;
float twvFlut = sin( uTime * 4.7 + dot( twvWorld.xz, vec2( 2.1, 1.7 ) ) + twvWorld.y * 1.9 ) * 0.55
              + sin( uTime * 7.3 + dot( twvWorld.xz, vec2( -1.4, 2.6 ) ) + twvWorld.y * 3.1 ) * 0.35;
vec2 twvSide = vec2( -uWindDir.y, uWindDir.x );
vec2 twvOff = uWindDir * ( twvSlow * ${amp.toFixed(3)} * twvW * uWindStrength )
            + twvSide * ( ( twvFlut * ${(amp * 0.28).toFixed(3)} + twvSlow * ${(amp * 0.24).toFixed(3)} ) * twvW * uWindStrength );
twvWorld.xz += twvOff;
twvWorld.y -= length( twvOff ) * 0.22 + twvFlut * ${flutter.toFixed(3)} * twvW * uWindStrength;
`,
  // Trunks, branches, bamboo culms, rice stems: small lean, no flutter.
  stem: (amp) => /* glsl */`
float twvH = clamp( ( twvWorld.y - twvBase.y ) / 3.2, 0.0, 1.0 );
float twvW = pow( twvH, 1.6 );
float twvGust = twvNoise( twvWorld.xz * 0.16 - uWindDir * uTime * 0.5 );
float twvSlow = sin( uTime * 1.05 + dot( twvBase.xz, vec2( 0.37, 0.61 ) ) ) * 0.4 + ( twvGust - 0.5 ) * 0.9;
vec2 twvOff = uWindDir * ( twvSlow * ${amp.toFixed(3)} * twvW * uWindStrength );
twvWorld.xz += twvOff;
twvWorld.y -= length( twvOff ) * 0.15;
`,
};

/** Classifies a GLB material name into a wind kind ('foliage' | 'stem' | null). */
function windKindForMaterial(name) {
  const n = (name || '').toLowerCase();
  if (!n) return null;
  if (/(pot\b|_pot|plastic|stool|husk)/.test(n)) return null;
  if (/(leaf|leaves|blade|grain|fern|grass|shrub|nettle|foliage)/.test(n)) return 'foliage';
  if (/(bamboo_green|branch|trunk|stem)/.test(n)) return 'stem';
  return null;
}

const windPatched = new WeakSet();
const windRegistry = []; // { name, kind } for the Wind panel
function patchWindMaterial(material) {
  if (!material || !material.isMeshStandardMaterial) return null;
  const kind = windKindForMaterial(material.name);
  if (!kind) return null;
  if (windPatched.has(material)) return kind;
  windPatched.add(material);
  const body = kind === 'foliage' ? WIND_BODY.foliage(0.15, 0.012) : WIND_BODY.stem(0.045);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindDir = windUniforms.uWindDir;
    shader.vertexShader = WIND_VERT_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', WIND_HEAD + body + WIND_TAIL);
  };
  material.customProgramCacheKey = () => 'tshd-showcase-wind-' + kind;
  material.needsUpdate = true;
  const label = material.name || '(unnamed)';
  if (!windRegistry.some((r) => r.name === label && r.kind === kind)) windRegistry.push({ name: label, kind });
  return kind;
}
function patchModelWind(root) {
  const kinds = new Set();
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) { const k = patchWindMaterial(m); if (k) kinds.add(k); }
  });
  return [...kinds];
}

/* ========================================================================== */
/* Renderer, scene, sky                                                        */
/* ========================================================================== */
const canvas = dom.canvas;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const sky = createSky(scene, renderer, { shadows: true });
sky.snapPreset('present');

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.05, 900);
const groups = {};
for (const name of ['materials', 'models', 'kit', 'wind']) {
  const g = new THREE.Group();
  g.name = 'view_' + name;
  g.visible = false;
  scene.add(g);
  groups[name] = g;
}

/* ========================================================================== */
/* State, stage camera, orbit controls                                         */
/* ========================================================================== */
const state = {
  view: null, preset: 'present', started: false, visited: {}, loading: null,
  wind: 1.0, error: null, modelLoads: 0, modelFails: [],
};
const stage = {
  target: new THREE.Vector3(0, 1.5, 6), dist: 10, theta: 0.3, phi: 1.32,
  minDist: 0.5, maxDist: 90, minPhi: 0.18, maxPhi: 1.54,
  auto: true, autoSpeed: 0.12, sway: 0, swayCenter: 0, time: 0,
};
const VIEW_PRESETS = {
  materials: { target: new THREE.Vector3(0.6, 2.86, 6), dist: 16.0, theta: 0, phi: 1.44, minDist: 6, maxDist: 24, minPhi: 1.05, maxPhi: 1.56, autoSpeed: 0.24, sway: 0.28, swayCenter: 0 },
  models: { target: new THREE.Vector3(0, 2, 0), dist: 10, theta: 0.35, phi: 1.3, minDist: 0.4, maxDist: 140, minPhi: 0.25, maxPhi: 1.52, autoSpeed: 0.32, sway: 0, swayCenter: 0 },
  kit: { target: new THREE.Vector3(-1.0, 1.95, 7.2), dist: 13.6, theta: 0.36, phi: 1.36, minDist: 2.2, maxDist: 32, minPhi: 0.35, maxPhi: 1.54, autoSpeed: 0.16, sway: 0.26, swayCenter: 0.36 },
  wind: { target: new THREE.Vector3(0.8, 3.2, 0.6), dist: 23, theta: 0.5, phi: 1.34, minDist: 6, maxDist: 60, minPhi: 0.6, maxPhi: 1.52, autoSpeed: 0.055, sway: 0, swayCenter: 0 },
};
function applyStagePreset(name, over = {}) {
  const p = { ...VIEW_PRESETS[name], ...over };
  Object.assign(stage, p);
  if (p.sway) stage.theta = p.swayCenter;
}

const _off = new THREE.Vector3(), _tgt = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _sph = new THREE.Spherical();
function panelFrac() {
  if (window.innerWidth <= 900) return 0;
  const panel = dom.panel.getBoundingClientRect();
  return Math.min(0.42, (panel.width + 28) / window.innerWidth);
}
function updateCamera(dt) {
  stage.time += dt;
  if (stage.auto) {
    if (stage.sway) stage.theta = stage.swayCenter + stage.sway * Math.sin(stage.time * stage.autoSpeed * 2.2);
    else stage.theta += dt * stage.autoSpeed;
  }
  _sph.set(stage.dist, stage.phi, stage.theta);
  _off.setFromSpherical(_sph);
  camera.position.copy(stage.target).add(_off);
  camera.lookAt(stage.target);
  _fwd.subVectors(stage.target, camera.position).normalize();
  _right.crossVectors(_fwd, _up).normalize();
  // slide the view so the subject sits in the free area right of the panel
  const shift = stage.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * camera.aspect * panelFrac();
  if (shift > 0) {
    camera.position.addScaledVector(_right, -shift);
    _tgt.copy(stage.target).addScaledVector(_right, -shift);
    camera.lookAt(_tgt);
  }
  camera.updateMatrixWorld();
}

// pointer orbit
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  stage.sway = 0;
  if (stage.auto && stage.swayCenter !== undefined && (state.view === 'materials' || state.view === 'kit')) {
    // keep the current angle as the new orbit centre; switch sway views to slow orbit from here
    stage.theta = stage.theta;
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY;
  if (Math.abs(dx) + Math.abs(dy) > 0) {
    if (stage.sway) { stage.theta = THREE.MathUtils.clamp(stage.theta, stage.swayCenter - stage.sway, stage.swayCenter + stage.sway); stage.sway = 0; }
    stage.theta -= dx * 0.0052;
    stage.phi = THREE.MathUtils.clamp(stage.phi - dy * 0.004, stage.minPhi, stage.maxPhi);
  }
});
const endDrag = (e) => { if (drag && (!e || e.pointerId === drag.id)) drag = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  stage.dist = THREE.MathUtils.clamp(stage.dist * Math.exp(e.deltaY * 0.0011), stage.minDist, stage.maxDist);
}, { passive: false });
canvas.addEventListener('dblclick', () => toggleAuto());
function toggleAuto(force) {
  stage.auto = force !== undefined ? !!force : !stage.auto;
  dom.hudAuto.classList.toggle('on', stage.auto);
  dom.autoLabel.textContent = stage.auto ? 'Auto-rotate' : 'Auto-rotate off';
  if (stage.auto && (state.view === 'materials' || state.view === 'kit')) stage.sway = VIEW_PRESETS[state.view].sway;
}

/* ========================================================================== */
/* 3D labels (projected HTML)                                                  */
/* ========================================================================== */
let matLabels = [];
const _v = new THREE.Vector3();
function updateLabels() {
  const w = window.innerWidth, h = window.innerHeight;
  const show = state.view === 'materials';
  if (!show) { for (const l of matLabels) if (l.el.style.display !== 'none') l.el.style.display = 'none'; return; }
  const panel = dom.panel.getBoundingClientRect();
  const minX = window.innerWidth > 900 ? panel.right + 8 : 8;
  const maxX = window.innerWidth - 8;
  const maxY = window.innerHeight - 42;
  for (const l of matLabels) {
    _v.copy(l.pos).project(camera);
    const x = (_v.x * 0.5 + 0.5) * w, y = (-_v.y * 0.5 + 0.5) * h;
    if (_v.z > 1 || _v.z < -1 || x < minX || x > maxX || y < 66 || y > maxY) { l.el.style.display = 'none'; continue; }
    l.el.style.display = 'block';
    l.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) translate(-50%,0)';
  }
}

/* ========================================================================== */
/* Loader, preset buttons, hash                                                */
/* ========================================================================== */
function setLoad(p, text) {
  dom.ldBar.style.width = Math.round(p * 100) + '%';
  if (text) dom.ldStatus.textContent = text;
}
const PRESET_DOTS = { present: '#7fb7ee', memory: '#f08a4a', morning: '#f3cfa6', overcast: '#aab4bd', dusk: '#c76a4a', night: '#2c4477' };
function buildPresetButtons() {
  dom.presets.innerHTML = '<span class="p-label">Light</span>' + PRESET_NAMES.map((n) =>
    '<button data-preset="' + n + '" title="sky.snapPreset(\'' + n + '\')"><i style="background:' + (PRESET_DOTS[n] || '#888') + '"></i>' + n + '</button>'
  ).join('');
  dom.presets.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-preset]');
    if (b) applyPreset(b.dataset.preset);
  });
}
let facadeLight = null;
function applyPreset(name) {
  if (!LIGHTING_PRESETS[name]) name = 'present';
  state.preset = name;
  sky.snapPreset(name);
  if (facadeLight) facadeLight.intensity = name === 'night' ? 34 : name === 'dusk' ? 16 : name === 'overcast' ? 4 : name === 'memory' ? 7 : 0;
  dom.presets.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.preset === name));
}
function updateHash() {
  if (!state.started) return;
  const h = '#' + state.view;
  if (location.hash !== h) { try { history.replaceState(null, '', h); } catch (e) { /* file:// */ } }
}

/* ========================================================================== */
/* Panel helpers                                                               */
/* ========================================================================== */
function setPanel(html) {
  dom.panel.innerHTML = html;
  dom.panel.scrollTop = 0;
}
function badge(licence) {
  const ccby = /BY/i.test(licence || '');
  return '<span class="badge ' + (ccby ? 'badge-ccby' : 'badge-cc0') + '">' + (ccby ? 'CC BY 4.0' : 'CC0') + '</span>';
}
const MAP_LABEL = { diff: 'albedo', nor_gl: 'normal', arm: 'AO/R/M' };

function tileNote(m) {
  if (m.id === 'concrete_block_wall_03') return m.tileM[0].toFixed(2) + ' m scan → CMU ' + SCAN_TILE.cmuBlock.join(' × ') + ' m';
  if (m.id === 'grey_roof_tiles') return m.tileM[0].toFixed(2) + ' m scan → roof ' + SCAN_TILE.roofTiles.grey_roof_tiles.tile.join(' × ') + ' m';
  if (m.id === 'grey_roof_tiles_02') return m.tileM[0].toFixed(2) + ' m scan → roof ' + SCAN_TILE.roofTiles.grey_roof_tiles_02.tile.join(' × ') + ' m';
  if (m.id === 'worn_corrugated_iron') return m.tileM[0].toFixed(2) + ' m scan → ribs ' + SCAN_TILE.corrugated.join(' × ') + ' m';
  return m.tileM[0].toFixed(2) + ' m tile';
}

/* ========================================================================== */
/* View 01 — material swatch grid                                              */
/* ========================================================================== */
const MAT_VIEW = { cols: 7, dx: 1.74, dy: 1.42, radius: 0.5, origin: new THREE.Vector3(0.6, 1.0, 6.0) };
function initMaterialsView() {
  const g = groups.materials;
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(30, 64),
    new THREE.MeshStandardMaterial({ color: 0x121519, roughness: 0.82, metalness: 0.08, envMapIntensity: 0.4, name: 'showroom_floor' })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(MAT_VIEW.origin.x, 0.16, MAT_VIEW.origin.z);
  floor.receiveShadow = true;
  floor.name = 'showroom_floor';
  g.add(floor);

  // faint plinth rings under each sphere to ground them visually
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.55, metalness: 0.4, envMapIntensity: 0.6 });
  const list = Materials.summary();
  const sphereGeo = new THREE.SphereGeometry(MAT_VIEW.radius, 48, 32);
  const ringGeo = new THREE.CylinderGeometry(0.2, 0.26, 0.05, 32);
  const rows = Math.ceil(list.length / MAT_VIEW.cols);
  matLabels = [];
  list.forEach((m, i) => {
    const row = Math.floor(i / MAT_VIEW.cols), col = i % MAT_VIEW.cols;
    const inRow = Math.min(MAT_VIEW.cols, list.length - row * MAT_VIEW.cols);
    const x = MAT_VIEW.origin.x + (col - (inRow - 1) / 2) * MAT_VIEW.dx;
    const y = MAT_VIEW.origin.y + (rows - 1 - row) * MAT_VIEW.dy;
    const z = MAT_VIEW.origin.z;
    const mat = Materials.get(m.id, { tile: 1.15 });
    const mesh = new THREE.Mesh(sphereGeo, mat);
    mesh.position.set(x, y, z);
    mesh.name = 'swatch:' + m.id;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(x, y - MAT_VIEW.radius - 0.035, z);
    ring.name = 'swatch_plinth';
    g.add(ring);
    const el = document.createElement('div');
    el.className = 'label3d';
    el.innerHTML = '<span class="l-name">' + m.id + '</span><span class="l-sub">' + m.tileM[0].toFixed(2) + ' m · ' + (m.licence || 'CC0').replace('-1.0', '') + '</span>';
    dom.labels.appendChild(el);
    matLabels.push({ el, pos: new THREE.Vector3(x, y - MAT_VIEW.radius - 0.085, z) });
  });
}

function renderMaterialsPanel() {
  const list = Materials.summary();
  const totalBytes = Materials.stats ? Materials.stats.bytes : 0;
  const cards = list.map((m) => {
    const maps = (m.maps || []).filter((k) => MAP_LABEL[k]).map((k) => MAP_LABEL[k]).join(' · ');
    return '<a class="card" href="' + m.source + '" target="_blank" rel="noopener">' +
      '<div class="c-top"><span class="c-id">' + m.id + '</span>' + badge(m.license) + '</div>' +
      '<div class="c-name">' + m.name + '</div>' +
      '<div class="c-meta"><span><b>' + tileNote(m) + '</b></span>' + (maps ? '<span>' + maps + '</span>' : '') + '<span>source ↗</span></div>' +
      '</a>';
  }).join('');
  setPanel(
    '<div class="p-kicker">01 · Material Library</div>' +
    '<h2 class="p-title">Scanned PBR surfaces</h2>' +
    '<p class="p-lead"><b>' + list.length + ' Poly Haven CC0 sets</b> (' + fmtMB(totalBytes) + ' on disk) loaded through <b>Materials.load()</b>. Swatches use <b>Materials.get(id, { tile: 1.15 })</b>; every kit UV is authored in <b>metres</b> and the library converts with repeat = 1 / tile size.</p>' +
    '<div class="section-label"><span>Swatch grid · 3 maps per set</span><span>' + list.length + ' sets</span></div>' +
    cards +
    '<p class="note">Colour management: diffuse maps load as <em>sRGB</em>; normal (OpenGL) and packed ARM maps load linear. The published sets now ship diff + nor_gl + arm only (displacement is not part of the manifest).</p>'
  );
}

/* ========================================================================== */
/* View 02 — model gallery (turntable focus + all-slots arrangement)           */
/* ========================================================================== */
const modelsView = {
  turn: new THREE.Group(), focus: 'tree_island_01', lod: 0, mode: 'focus',
  busy: false, token: 0, kinds: [], error: null, allLoaded: false, ground: null,
};
function initModelsView() {
  const g = groups.models;
  const geo = new THREE.PlaneGeometry(220, 220);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 220, uv.getY(i) * 220);
  const mat = Materials.get('grass_ground', { tile: [3.4, 3.4], tint: 0xc9d2b4, env: 0.4 });
  const ground = new THREE.Mesh(geo, mat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, 0);
  ground.receiveShadow = true;
  ground.name = 'models_ground';
  g.add(ground);
  modelsView.ground = ground;
  g.add(modelsView.turn);
}
function boundsSize(info) {
  const b = info.bounds;
  return [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
}
function fitDistance(halfW, halfH, depthPad = 0) {
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
  const free = Math.max(0.35, 1 - panelFrac());
  const vFit = halfH / (tan * 0.84);
  const hFit = halfW / (tan * camera.aspect * free * 0.9);
  return Math.max(vFit, hFit) + depthPad;
}
function clearTurn() {
  while (modelsView.turn.children.length) modelsView.turn.remove(modelsView.turn.children[0]);
  modelsView.turn.rotation.y = 0;
}

async function showModel(slot, lod = 0, { keepAuto = true } = {}) {
  const info = Models.info(slot);
  if (!info) { modelsView.error = 'Unknown slot ' + slot; return; }
  const idx = Math.min(Math.max(0, lod | 0), info.lods.length - 1);
  const token = ++modelsView.token;
  modelsView.focus = slot; modelsView.lod = idx; modelsView.mode = 'focus'; modelsView.error = null; modelsView.busy = true;
  renderModelsPanel();
  let obj;
  try {
    obj = await Models.instantiate(slot, { lod: idx });
  } catch (e) {
    if (token === modelsView.token) {
      modelsView.busy = false; modelsView.error = 'Failed to load ' + slot + ': ' + (e && e.message ? e.message : e);
      state.modelFails.push(slot + ': ' + (e && e.message ? e.message : e));
      renderModelsPanel();
    }
    return;
  }
  if (token !== modelsView.token) return;
  modelsView.kinds = patchModelWind(obj);
  modelsView.busy = false;
  clearTurn();
  modelsView.turn.add(obj);
  modelsView.turn.rotation.y = 0.5;
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const dist = Math.max(0.9, fitDistance(Math.max(size.x, size.z) * 0.5, size.y * 0.5, Math.max(size.x, size.z) * 0.18));
  applyStagePreset('models', {
    target: new THREE.Vector3(center.x, center.y, center.z), dist, theta: 0.3, phi: 1.3,
    minDist: Math.max(0.35, Math.min(size.x, size.y, size.z) * 0.25), maxDist: Math.max(12, dist * 4),
    minPhi: 0.25, maxPhi: 1.52, sway: 0, swayCenter: 0, autoSpeed: 0.34,
  });
  state.visited.models = true;
  renderModelsPanel();
}

const ALL_TALL = ['tree_jacaranda', 'tree_island_01', 'tree_island_02', 'tree_small_02', 'bamboo_clump'];
async function showAllModels() {
  const token = ++modelsView.token;
  modelsView.mode = 'all'; modelsView.busy = true; modelsView.error = null;
  renderModelsPanel();
  const slots = Models.entries.map((e) => e.slot);
  const tall = slots.filter((s) => ALL_TALL.includes(s));
  const small = slots.filter((s) => !ALL_TALL.includes(s));
  const placed = [];
  try {
    for (const [rowSlots, zRow, gap] of [[tall, -5.2, 0.8], [small, 4.6, 0.6]]) {
      let cursor = 0;
      const row = [];
      for (const slot of rowSlots) {
        const info = Models.info(slot);
        const lowLod = info.lods.length - 1;
        const useLod = (ALL_TALL.includes(slot) || slot === 'rice_plants' || slot === 'rice_growing') && info.lods.length > 1 ? Math.min(1, lowLod) : 0;
        const obj = await Models.instantiate(slot, { lod: useLod });
        if (token !== modelsView.token) return;
        patchModelWind(obj);
        const [sx] = boundsSize(info);
        const w = Math.max(0.45, sx);
        const x = cursor + w / 2;
        obj.position.set(x, 0, zRow);
        obj.rotation.y = 0.35;
        cursor += w + gap;
        row.push({ obj, x });
        placed.push(obj);
      }
      const width = cursor - gap;
      for (const r of row) r.obj.position.x = r.x - width / 2;
    }
  } catch (e) {
    if (token === modelsView.token) {
      modelsView.busy = false; modelsView.error = 'Failed to arrange all slots: ' + (e && e.message ? e.message : e);
      renderModelsPanel();
    }
    return;
  }
  if (token !== modelsView.token) return;
  clearTurn();
  for (const o of placed) modelsView.turn.add(o);
  modelsView.turn.rotation.y = 0;
  modelsView.busy = false;
  modelsView.allLoaded = true;
  const box = new THREE.Box3().setFromObject(modelsView.turn);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const dist = Math.max(6, fitDistance(size.x * 0.5, size.y * 0.5, size.z * 0.18) * 0.8);
  stage.auto = false;
  dom.hudAuto.classList.remove('on'); dom.autoLabel.textContent = 'Auto-rotate off';
  modelsView.allStage = {
    target: new THREE.Vector3(center.x, center.y * 0.92, center.z), dist, theta: 0.0, phi: 1.36,
    minDist: 4, maxDist: Math.max(90, dist * 2.2), minPhi: 0.3, maxPhi: 1.52, sway: 0, swayCenter: 0, autoSpeed: 0.1,
  };
  applyStagePreset('models', modelsView.allStage);
  renderModelsPanel();
}

function renderModelsPanel() {
  const prevScroll = dom.panel.scrollTop;
  const entries = Models.entries;
  let top = '';
  if (modelsView.mode === 'all') {
    top = '<div class="focus-card"><h2>All 16 slots</h2><div class="f-slot">one of every model · lower LODs for trees &amp; rice · real-world scale</div>' +
      '<p class="note">Tall slots stand in the back row at LOD 1; ground cover, pots, rice and the stool sit in the front row. Drag to orbit, scroll to zoom.</p>' +
      '<div class="chips"><button class="chip" data-action="focus" data-slot="' + (modelsView.focus || 'tree_island_01') + '">Back to turntable</button></div></div>';
  } else {
    const info = Models.info(modelsView.focus);
    const lods = info.lods;
    const l0 = lods[0].triangles || 1;
    const cur = lods[modelsView.lod] || lods[0];
    const sz = boundsSize(info);
    const wind = modelsView.kinds.length ? '<span class="badge badge-wind">Wind · ' + modelsView.kinds.join(' + ') + '</span>' : '';
    const lodChips = lods.map((l, i) => '<button class="chip' + (i === modelsView.lod ? ' active' : '') + '" data-action="lod" data-lod="' + i + '">LOD ' + i + '<small>' + fmtInt(l.triangles) + ' tris · ' + fmtMB(l.bytes) + '</small></button>').join('');
    const bars = lods.map((l, i) => '<i class="l' + i + '" style="width:' + ((l.triangles / l0) * 100).toFixed(2) + '%"></i>').join('');
    const legend = lods.map((l, i) => '<span><i class="l' + i + '" style="background:' + ['#e8c98a', '#b7925a', '#7d6646'][i] + '"></i>LOD ' + i + ' · ' + fmtInt(l.triangles) + '</span>').join('');
    const attribution = /BY/i.test(info.license)
      ? info.attribution
      : 'Poly Haven · CC0 1.0 (no attribution required; credited voluntarily). Source: <a href="' + info.source + '" target="_blank" rel="noopener">' + info.source.replace('https://', '') + '</a>';
    top = '<div class="focus-card">' +
      '<h2>' + info.name + '</h2>' +
      '<div class="f-slot">' + info.slot + ' · ' + badge(info.license) + ' ' + wind + '</div>' +
      '<div class="lod-row">' + lodChips + '</div>' +
      '<div class="kv">' +
        '<div><span>Live triangles</span><b>' + fmtInt(cur.triangles) + '</b></div>' +
        '<div><span>GLB size</span><b>' + fmtMB(cur.bytes) + '</b></div>' +
        '<div><span>Source triangles</span><b>' + fmtInt(info.source_triangles) + '</b></div>' +
        '<div><span>Of source kept</span><b>' + ((cur.triangles / Math.max(1, info.source_triangles)) * 100).toFixed(2) + '%</b></div>' +
        '<div><span>Real bounds X × Y × Z</span><b>' + sz[0].toFixed(2) + ' × ' + sz[1].toFixed(2) + ' × ' + sz[2].toFixed(2) + ' m</b></div>' +
        '<div><span>Loaded LOD</span><b>LOD ' + modelsView.lod + (modelsView.busy ? ' · loading…' : '') + '</b></div>' +
      '</div>' +
      '<div class="bar">' + bars + '</div>' +
      '<div class="bar-legend">' + legend + '</div>' +
      '<div class="chips">' +
        '<button class="chip" data-action="all">Arrange all 16 slots</button>' +
        '<button class="chip" data-action="auto">' + (stage.auto ? 'Pause turntable' : 'Resume turntable') + '</button>' +
        '<a class="chip" href="' + info.source + '" target="_blank" rel="noopener">Source ↗</a>' +
      '</div>' +
      (modelsView.error ? '<p class="note" style="color:#f08a7a">' + modelsView.error + '</p>' : '') +
      '<div class="attr">' + attribution + '</div>' +
    '</div>';
  }
  const list = entries.map((e) => {
    const l0 = e.lods[0];
    const active = modelsView.mode === 'focus' && e.slot === modelsView.focus;
    const sz = boundsSize(e);
    return '<button class="card' + (active ? ' active' : '') + '" data-action="focus" data-slot="' + e.slot + '">' +
      '<div class="c-top"><span class="c-id">' + e.slot + '</span>' + badge(e.license) + '</div>' +
      '<div class="c-name">' + e.name + '</div>' +
      '<div class="c-meta"><span><b>' + fmtInt(l0.triangles) + '</b> tris @ LOD 0</span><span>' + e.lods.length + ' LOD' + (e.lods.length > 1 ? 's' : '') + '</span><span><b>' + sz[1].toFixed(2) + ' m</b> tall</span><span>' + fmtMB(l0.bytes) + '</span></div>' +
      '</button>';
  }).join('');
  setPanel(
    '<div class="p-kicker">02 · Model Library</div>' +
    '<h2 class="p-title">Optimised GLB models</h2>' +
    '<p class="p-lead"><b>' + entries.length + ' slots</b> loaded with <b>Models.instantiate(slot, { lod })</b> — Meshopt + WebP GLBs at real-world scale. Pick a card to load a turntable; <em>Arrange all 16</em> shows the full cast at once.</p>' +
    top +
    '<div class="section-label"><span>All slots</span><span>' + entries.length + ' models</span></div>' +
    list
  );
  dom.panel.scrollTop = prevScroll;
}

/* ========================================================================== */
/* View 03 — architecture kit test facade                                      */
/* ========================================================================== */
const KIT_POS = { x: -0.35, z: 7.0 };
const KIT_CAMS = {
  facade: { target: [-0.95, 1.92, 7.35], dist: 14.2, theta: 0.36, phi: 1.37, sway: 0.24 },
  roof: { target: [-0.35, 3.35, 6.3], dist: 9.6, theta: 0.42, phi: 1.12, sway: 0.3 },
  window: { target: [-2.25, 1.62, 7.05], dist: 3.5, theta: 0.26, phi: 1.42, sway: 0.18 },
  door: { target: [0.15, 1.36, 7.05], dist: 4.4, theta: 0.3, phi: 1.4, sway: 0.22 },
  engawa: { target: [-1.1, 0.52, 7.65], dist: 5.6, theta: 0.55, phi: 1.22, sway: 0.28 },
  wall: { target: [-7.35, 0.72, 9.55], dist: 7.4, theta: 0.28, phi: 1.36, sway: 0.3 },
  gutter: { target: [-0.9, 2.1, 7.55], dist: 6.8, theta: 0.5, phi: 1.18, sway: 0.3 },
  awning: { target: [2.3, 1.45, 7.55], dist: 4.9, theta: 0.5, phi: 1.32, sway: 0.2 },
};
const KIT_COMP_CAM = {
  buildBlockWall: 'wall', buildKawaraRoof: 'roof', buildSlidingWindow: 'window', buildSlidingDoor: 'door',
  buildEngawa: 'engawa', buildRainGutter: 'gutter', buildCorrugatedAwning: 'awning', buildEaveRafters: 'roof',
  buildPlasterWall: 'facade', buildGableWall: 'roof',
};

function projectUVByNormal(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, x, z);
    else if (ax >= az) uv.setXY(i, z, y);
    else uv.setXY(i, x, y);
  }
  uv.needsUpdate = true;
  return geo;
}
function hash(x) { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function sstep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

/** Assembles the facade used by the Architecture Kit view. Returns { group, light, props }. */
function buildFacade() {
  const group = new THREE.Group();
  group.name = 'TestFacade';
  const WW = 6.6, WD = 4.6, wallTop = 2.72, wy0 = 0.34, wt = 0.18, floorY = 0.36;
  const wy1 = wallTop - wy0;

  const plasterMat = Materials.get('white_plaster_rough_01', { tile: [1.0, 1.0], tint: 0xf2ede3, vertexColors: true, env: 0.55 });
  const woodTrim = Materials.get('dark_wooden_planks', { tile: [0.9, 0.9], tint: 0xa48f77, env: 0.45 });
  const concrete = Materials.get('brushed_concrete', { tile: [2.0, 2.0], tint: 0xb3aea4, env: 0.5 });
  const apronMat = Materials.get('brushed_concrete', { tile: [2.2, 2.2], tint: 0xbab5ab, env: 0.45 });
  const floorMat = Materials.get('japanese_cedar_planks', { tile: [1.13, 1.13], tint: 0x93806a, env: 0.35 });
  const grassMat = Materials.get('grass_ground', { tile: [3.1, 3.1], tint: 0xc5cdb0, env: 0.4 });

  const pb = new GeoBatch();  // plaster (vertex colours)
  const wb = new GeoBatch();  // dark timber trim
  const cb = new GeoBatch();  // concrete

  const plasterColor = (x, y, z) => {
    const n = hash(x * 1.7 + y * 0.9 + z * 2.1 + 4.2);
    const damp = 1 - sstep(0.36, 0.95 + n * 0.28, y);
    const streak = (1 - sstep(0.0, 1.7, y - 0.34)) * 0.5 * hash(x * 5.3 + 1.2 + z * 0.7);
    const k = (1 - 0.09 * damp - 0.035 * streak) * (0.97 + 0.05 * n);
    return [k, k * 0.985, k * 0.955];
  };
  const wallBox = (x0, x1, y0, y1, zc, depth, batch = pb, mat = plasterMat, cfn = plasterColor) => {
    const w = x1 - x0, h = y1 - y0;
    if (w < 0.01 || h < 0.01) return;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const g = new THREE.BoxGeometry(w, h, depth, 1, Math.max(1, Math.round(h / 0.3)), 1);
    projectBoxUV(g, { offset: [cx, cy, 0] });
    batch.add(mat, g, new THREE.Matrix4().makeTranslation(cx, cy, zc), cfn);
  };

  // ---- ground + apron
  {
    const gg = new THREE.PlaneGeometry(80, 80, 1, 1);
    const uv = gg.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 80, uv.getY(i) * 80);
    const gm = new THREE.Mesh(gg, grassMat);
    gm.rotation.x = -Math.PI / 2;
    gm.position.set(0, -0.012, 4);
    gm.receiveShadow = true;
    gm.name = 'kit_grass';
    group.add(gm);
    const ag = new THREE.PlaneGeometry(9.2, 4.6);
    const auv = ag.attributes.uv;
    for (let i = 0; i < auv.count; i++) auv.setXY(i, auv.getX(i) * 9.2, auv.getY(i) * 4.6);
    const am = new THREE.Mesh(ag, apronMat);
    am.rotation.x = -Math.PI / 2;
    am.position.set(0.75, 0.004, 2.15);
    am.receiveShadow = true;
    am.name = 'kit_apron';
    group.add(am);
  }

  // ---- foundation slab
  cb.add(concrete, (() => { const g = new THREE.BoxGeometry(WW + 0.16, 0.36, WD + 0.18); projectBoxUV(g, { offset: [0, 0.18, 0] }); return g; })(), new THREE.Matrix4().makeTranslation(0, 0.18, 0.06 - (WD + 0.18) / 2));

  // ---- front wall with three openings
  const openings = [
    { x: -1.9, w: 1.6, yb: 1.02, yt: 2.22 },
    { x: 0.5, w: 1.7, yb: 0.42, yt: 2.42 },
    { x: 2.5, w: 1.2, yb: 1.15, yt: 2.25 },
  ].sort((a, b) => a.x - b.x);
  let cursor = -WW / 2;
  for (const o of openings) {
    const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2;
    wallBox(cursor, x0, wy0, wallTop, -wt / 2, wt);
    wallBox(x0, x1, wy0, o.yb, -wt / 2, wt);
    wallBox(x0, x1, o.yt, wallTop, -wt / 2, wt);
    cursor = x1;
  }
  wallBox(cursor, WW / 2, wy0, wallTop, -wt / 2, wt);

  // ---- side walls, back wall, interior floor
  wallBox(-WW / 2, -WW / 2 + wt, wy0, wallTop, -WD / 2, WD);
  wallBox(WW / 2 - wt, WW / 2, wy0, wallTop, -WD / 2, WD);
  wallBox(-WW / 2 + wt, WW / 2 - wt, wy0, wallTop, -WD + wt / 2, wt);
  {
    const g = new THREE.BoxGeometry(WW - wt * 2, 0.05, WD - 0.16);
    projectBoxUV(g, { offset: [0, 0, 0] });
    const m = Materials.get('japanese_cedar_planks', { tile: [1.13, 1.13], tint: 0x93806a, env: 0.3 });
    const floor = new THREE.Mesh(g, m);
    floor.position.set(0, floorY - 0.025, -WD / 2 - 0.02);
    floor.receiveShadow = true;
    floor.name = 'interior_floor';
    group.add(floor);
  }

  // ---- roof (gable, eaves over the facade)
  const roof = buildKawaraRoof({ width: 7.3, depth: WD, pitchDeg: 25.5, overhang: 0.65, type: 'gable' });
  const roofY = wallTop - roof.userData.rafterUnderAtWallY;
  roof.position.set(0, roofY, -WD / 2);
  group.add(roof);

  // ---- gable triangles (extruded prisms at both ends)
  {
    const apexY = roofY + roof.userData.ridgeY - 0.105;
    const shape = new THREE.Shape();
    shape.moveTo(0, wallTop - 0.07);
    shape.lineTo(WD, wallTop - 0.07);
    shape.lineTo(WD / 2, apexY);
    shape.closePath();
    for (const tx of [-3.39, WW / 2 - wt - 0.09]) {
      const eg = new THREE.ExtrudeGeometry(shape, { depth: wt, bevelEnabled: false, steps: 1, curveSegments: 1 });
      eg.rotateY(Math.PI / 2);
      eg.translate(tx, 0, 0);
      projectUVByNormal(eg);
      pb.add(plasterMat, eg, null, plasterColor);
    }
  }

  // ---- timber trim: corner posts, head beam, base beam, opening surrounds
  const trimBox = (w, h, d, x, y, z, ox = 0.35) => {
    const g = new THREE.BoxGeometry(w, h, d);
    projectBoxUV(g, { offset: [x + ox, y, 0] });
    wb.add(woodTrim, g, new THREE.Matrix4().makeTranslation(x, y, z));
  };
  for (const sx of [-1, 1]) trimBox(0.115, wy1 + 0.02, 0.11, sx * (WW / 2 - 0.0575), wy0 + wy1 / 2, 0.008);
  trimBox(WW + 0.06, 0.11, 0.075, 0, wallTop - 0.066, 0.02);
  trimBox(WW + 0.06, 0.085, 0.075, 0, wy0 + 0.042, 0.024);
  for (const o of openings) {
    const xL = o.x - o.w / 2 - 0.037, xR = o.x + o.w / 2 + 0.037;
    trimBox(0.075, wy1 - 0.15, 0.052, xL, wy0 + 0.085 + (wy1 - 0.15) / 2, 0.02);
    trimBox(0.075, wy1 - 0.15, 0.052, xR, wy0 + 0.085 + (wy1 - 0.15) / 2, 0.02);
    trimBox(o.w + 0.19, 0.075, 0.052, o.x, o.yt + 0.037, 0.02);
  }
  pb.build(group, { prefix: 'facade:plaster' });
  wb.build(group, { prefix: 'facade:timber' });
  cb.build(group, { prefix: 'facade:concrete' });

  // ---- sliding window + door components
  const winA = buildSlidingWindow({ width: 1.6, height: 1.2, panes: 2, frame: 'aluBronze', curtain: true, curtainColor: 0xdcc59c });
  winA.position.set(-1.9, 1.02, 0.03);
  group.add(winA);
  const door = buildSlidingDoor({ width: 1.7, height: 2.0, panels: 2, frosted: true, frame: 'aluBronze' });
  door.position.set(0.5, 0.42, 0.03);
  group.add(door);
  const winB = buildSlidingWindow({ width: 1.2, height: 1.1, panes: 2, frame: 'aluChampagne', curtain: true, curtainColor: 0xcdb88e, curtainWidth: 0.58 });
  winB.position.set(2.5, 1.15, 0.03);
  group.add(winB);

  // ---- engawa + step stone
  const engawa = buildEngawa({ length: 4.4, depth: 1.05, height: 0.42, posts: 3, seed: 5 });
  engawa.position.set(-0.75, 0, 0.02 + 1.05 / 2);
  group.add(engawa);
  {
    const g = new THREE.BoxGeometry(1.25, 0.2, 0.44);
    projectBoxUV(g, { offset: [0, 0, 0] });
    const m = Materials.get('brushed_concrete', { tile: [1.5, 1.5], tint: 0xaaa69d, env: 0.45 });
    const step = new THREE.Mesh(g, m);
    step.position.set(0.35, 0.1, 1.32);
    step.castShadow = true; step.receiveShadow = true;
    step.name = 'step_stone';
    group.add(step);
  }

  // ---- rain gutter with downpipe at the left eave end
  const gutY = roofY - 0.185, gutZ = 0.65 + 0.075;
  const gutter = buildRainGutter({ length: 7.34, color: 0x4a3f36, downpipe: true, downpipeHeight: Math.max(0.5, gutY - 0.07), downpipeX: -3.22, downpipeRun: 0.40 });
  gutter.position.set(0, gutY, gutZ);
  group.add(gutter);

  // ---- corrugated awning over the right-hand window, posts standing on the apron
  const awning = buildCorrugatedAwning({ width: 2.15, depth: 1.08, drop: 0.25, posts: true, postHeight: 2.14, postEvery: 3, armEvery: 3, footing: true });
  awning.position.set(2.62, 2.42, 0.03);
  group.add(awning);

  // ---- CMU garden wall on the left
  const wall = buildBlockWall({ length: 6.6, height: 1.32, thickness: 0.15, pilasterEvery: 2.2, moss: true, seed: 3 });
  wall.position.set(-7.0, 0, 2.55);
  wall.rotation.y = 0.05;
  group.add(wall);

  // ---- warm interior light (driven by the lighting preset)
  const light = new THREE.PointLight(0xffc98a, 0, 9, 1.7);
  light.position.set(0.4, 2.05, -2.1);
  group.add(light);

  const props = new THREE.Group();
  props.name = 'facade_props';
  group.add(props);
  return { group, light, props, roofY, gutterY: gutY, info: { wallTop, roofY, ridgeTopY: roofY + roof.userData.ridgeTopY } };
}

const kit = { built: false, facade: null, propsLoaded: false, cam: 'facade', building: null };
async function ensureKit() {
  if (kit.built) return;
  kit.built = true;
  kit.facade = buildFacade();
  kit.facade.group.position.set(KIT_POS.x, 0, KIT_POS.z);
  groups.kit.add(kit.facade.group);
  facadeLight = kit.facade.light;
  applyPreset(state.preset);
}
async function loadKitProps() {
  if (kit.propsLoaded || !kit.facade) return;
  kit.propsLoaded = true;
  const host = kit.facade.props;
  const jobs = [
    ['potted_plant_01', 0, [-3.75, 0.0, 0.62], -0.5],
    ['potted_plant_02', 0, [-1.38, 0.42, 0.64], 0.6],
    ['plastic_stool', 0, [-3.42, 0.0, 1.42], 0.4],
    ['tree_island_02', 1, [-7.55, 0.0, -0.9], 1.1],
  ];
  for (const [slot, lod, pos, ry] of jobs) {
    try {
      const o = await Models.instantiate(slot, { lod });
      patchModelWind(o);
      o.position.set(pos[0], pos[1], pos[2]);
      o.rotation.y = ry;
      host.add(o);
    } catch (e) {
      state.modelFails.push(slot + ': ' + (e && e.message ? e.message : e));
    }
  }
}
function setKitCam(name) {
  const c = KIT_CAMS[name] || KIT_CAMS.facade;
  kit.cam = KIT_CAMS[name] ? name : 'facade';
  applyStagePreset('kit', {
    target: new THREE.Vector3(c.target[0], c.target[1], c.target[2]), dist: c.dist, theta: c.theta, phi: c.phi,
    minDist: 1.6, maxDist: 34, minPhi: 0.3, maxPhi: 1.54, sway: c.sway, swayCenter: c.theta, autoSpeed: 0.22,
  });
  if (!stage.auto) { stage.auto = true; dom.hudAuto.classList.add('on'); dom.autoLabel.textContent = 'Auto-rotate'; }
  renderKitPanel();
}
function renderKitPanel() {
  const prev = dom.panel.scrollTop;
  const cams = [['facade', 'Façade'], ['roof', 'Roof & eave'], ['window', 'Window'], ['door', 'Door'], ['engawa', 'Engawa'], ['wall', 'Block wall'], ['gutter', 'Gutter'], ['awning', 'Awning']];
  const camChips = cams.map(([k, label]) => '<button class="chip small' + (kit.cam === k ? ' active' : '') + '" data-action="kit-cam" data-cam="' + k + '">' + label + '</button>').join('');
  const cards = KIT_COMPONENTS.map((c) => {
    const cam = KIT_COMP_CAM[c.name];
    return '<button class="card" data-action="kit-cam" data-cam="' + cam + '">' +
      '<div class="c-top"><span class="c-id">' + c.name + '()</span><span class="badge badge-cc0">' + c.title + '</span></div>' +
      '<div class="c-name">' + c.description + '</div>' +
      '<div class="c-meta"><span><b>' + c.dimensions + '</b></span></div>' +
      '<div class="c-meta">' + c.materials.map((m) => '<span>' + m + '</span>').join('') + '</div>' +
      '</button>';
  }).join('');
  setPanel(
    '<div class="p-kicker">03 · Architecture Kit</div>' +
    '<h2 class="p-title">Japanese rural building parts</h2>' +
    '<p class="p-lead">Every component below is assembled into this <b>test façade</b> under the live <b>present</b> sky (or whichever lighting preset is selected above). Drag to orbit, scroll to zoom, double-click to toggle auto-rotate.</p>' +
    '<div class="section-label"><span>Camera</span><span>' + KIT_COMPONENTS.length + ' components</span></div>' +
    '<div class="chips">' + camChips + '</div>' +
    cards +
    '<p class="note">All kit geometry uses metre UVs against the scanned material library; trims, eave tiles, ridge caps, rafters, gutter, brackets and awning steelwork are real geometry, merged per material. Utility poles are owned by <em>src/world/props.js</em>.</p>'
  );
  dom.panel.scrollTop = prev;
}

/* ========================================================================== */
/* View 04 — wind grove                                                        */
/* ========================================================================== */
const windView = { built: false, building: null, count: 0 };
async function ensureWindView() {
  if (windView.built) return;
  windView.built = true;
  const g = groups.wind;
  const gg = new THREE.PlaneGeometry(260, 260);
  const uv = gg.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 260, uv.getY(i) * 260);
  const ground = new THREE.Mesh(gg, Materials.get('grass_ground', { tile: [3.6, 3.6], tint: 0xc6cfb0, env: 0.4 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'wind_ground';
  g.add(ground);

  const jobs = [
    ['tree_island_01', 0, [-4.9, 0, -0.7], 0.5],
    ['tree_island_02', 0, [4.9, 0, -1.7], 2.0],
    ['tree_small_02', 0, [1.0, 0, 3.0], -0.4],
    ['bamboo_clump', 0, [8.6, 0, 1.3], 0.3],
  ];
  // a small rice patch in front-left, each clump is a LOD 2 paddy cluster
  for (let i = 0; i < 12; i++) {
    const row = Math.floor(i / 4), col = i % 4;
    jobs.push(['rice_growing', 2, [-3.4 + col * 1.05 + hash(i * 1.7) * 0.25, 0, 3.6 + row * 1.0 + hash(i * 3.3) * 0.2], hash(i * 5.1) * TAU]);
  }
  for (const [slot, lod, pos, ry] of jobs) {
    try {
      const o = await Models.instantiate(slot, { lod });
      patchModelWind(o);
      o.position.set(pos[0], pos[1], pos[2]);
      o.rotation.y = ry;
      g.add(o);
      windView.count++;
    } catch (e) {
      state.modelFails.push(slot + ': ' + (e && e.message ? e.message : e));
    }
  }
  renderWindPanel(false);
}
function renderWindPanel(loading) {
  const rows = windRegistry.map((m) => '<div class="card"><div class="c-top"><span class="c-id">' + m.name + '</span><span class="badge ' + (m.kind === 'foliage' ? 'badge-wind' : 'badge-cc0') + '">' + m.kind + '</span></div></div>').join('');
  setPanel(
    '<div class="p-kicker">04 · Wind &amp; Grove</div>' +
    '<h2 class="p-title">Scanned foliage in motion</h2>' +
    '<p class="p-lead">A shared vertex-shader wind sways the scanned GLB trees, bamboo and rice in real time. GLB materials are patched in place with <b>onBeforeCompile</b> — geometry and textures are untouched.' + (loading ? ' <em>Loading the grove…</em>' : '') + '</p>' +
    '<div class="kv">' +
      '<div><span>uWindStrength</span><b>' + windUniforms.uWindStrength.value.toFixed(2) + '</b></div>' +
      '<div><span>uWindDir</span><b>' + windUniforms.uWindDir.value.x.toFixed(2) + ', ' + windUniforms.uWindDir.value.y.toFixed(2) + '</b></div>' +
      '<div><span>uTime (s)</span><b>' + windUniforms.uTime.value.toFixed(1) + '</b></div>' +
      '<div><span>Grove objects</span><b>' + windView.count + '</b></div>' +
    '</div>' +
    '<div class="section-label"><span>Patched GLB materials</span><span>' + windRegistry.length + '</span></div>' +
    (rows || '<p class="note">No materials patched yet.</p>') +
    '<p class="note"><em>foliage</em> = slow canopy sway + gust waves + leaf flutter; <em>stem</em> = small lean for trunks, branches, bamboo culms and rice stems. The three uniforms mirror <em>src/world/vegetation.js</em> <b>windUniforms</b> ({ uTime, uWindStrength, uWindDir }); share one object and drive uTime from the frame loop so trees, grass and crops move through the same gust field. Use the <b>Wind</b> slider (bottom-right) for 0–2.2 strength.</p>'
  );
}

/* ========================================================================== */
/* View switching + UI events                                                  */
/* ========================================================================== */
async function setView(name) {
  if (!groups[name]) name = 'materials';
  if (state.view === name && state.started) { updateHash(); return; }
  const changing = state.view !== name;
  state.view = name;
  state.visited[name] = true;
  for (const k of Object.keys(groups)) groups[k].visible = k === name;
  dom.tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  updateHash();
  if (changing && !stage.auto) toggleAuto(true);
  if (name === 'materials') {
    renderMaterialsPanel();
    if (changing) applyStagePreset('materials');
  } else if (name === 'models') {
    if (changing) {
      if (modelsView.mode === 'all' && modelsView.allLoaded && modelsView.allStage) {
        applyStagePreset('models', modelsView.allStage);
        renderModelsPanel();
      } else {
        await showModel(modelsView.focus || 'tree_island_01', modelsView.lod || 0);
      }
    }
  } else if (name === 'kit') {
    if (!kit.built) await ensureKit();
    if (changing) setKitCam(kit.cam || 'facade'); else renderKitPanel();
    loadKitProps();
  } else if (name === 'wind') {
    if (!windView.built) { renderWindPanel(true); ensureWindView(); }
    if (changing) applyStagePreset('wind');
  }
}

dom.tabs.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-view]');
  if (b) setView(b.dataset.view);
});
dom.panel.addEventListener('click', (e) => {
  const t = e.target.closest('[data-action]');
  if (!t) return;
  const a = t.dataset.action;
  if (a === 'focus') showModel(t.dataset.slot, 0);
  else if (a === 'lod') showModel(modelsView.focus, +t.dataset.lod);
  else if (a === 'all') showAllModels();
  else if (a === 'auto') { toggleAuto(); renderModelsPanel(); }
  else if (a === 'kit-cam') setKitCam(t.dataset.cam);
});
dom.hudAuto.addEventListener('click', () => toggleAuto());
dom.windRange.addEventListener('input', () => {
  const v = parseFloat(dom.windRange.value) || 0;
  windUniforms.uWindStrength.value = v;
  dom.windVal.textContent = v.toFixed(2);
  if (state.view === 'wind' && windView.built) {
    const b = dom.panel.querySelector('.kv div b');
    if (b) b.textContent = v.toFixed(2);
  }
});
window.addEventListener('hashchange', () => {
  const v = (location.hash || '').replace('#', '');
  if (state.started && groups[v] && v !== state.view) setView(v);
});
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
onResize();

/* ========================================================================== */
/* Frame loop                                                                  */
/* ========================================================================== */
let lastT = performance.now(), fpsAcc = 0, fpsN = 0, fpsShown = 0, statT = 0;
function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
  lastT = now;
  windUniforms.uTime.value += dt;
  if (state.view === 'models' && stage.auto && modelsView.mode === 'focus') modelsView.turn.rotation.y += dt * 0.34;
  updateCamera(dt);
  sky.update(camera, windUniforms.uTime.value, dt);
  renderer.render(scene, camera);
  updateLabels();
  fpsAcc += dt; fpsN++; statT += dt;
  if (statT > 0.5) {
    fpsShown = fpsN / fpsAcc;
    dom.stats.textContent = fpsShown.toFixed(0) + ' fps · ' + renderer.info.render.calls + ' calls · ' + (renderer.info.render.triangles / 1000).toFixed(0) + 'k tris';
    fpsAcc = 0; fpsN = 0; statT = 0;
  }
}

/* ========================================================================== */
/* DRACOLoader workaround                                                      */
/* -------------------------------------------------------------------------- */
/* Four published GLBs (bamboo_clump, plastic_stool, rice_growing, rice_plants)  */
/* are Draco compressed (KHR_draco_mesh_compression). models.js now registers a  */
/* DRACOLoader itself (decoder in public/libs/draco/); this fallback only runs  */
/* if the shared loader has none (older library builds) and never overrides it. */
/* ========================================================================== */
async function attachDracoDecoder() {
  const loader = Models.loader;
  if (!loader || typeof loader.setDRACOLoader !== 'function') return null;
  if (Models.dracoLoader) return 'library (public/libs/draco/)';
  const candidates = ['./node_modules/three/examples/jsm/libs/draco/', 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/'];
  for (const path of candidates) {
    try {
      const res = await fetch(path + 'draco_wasm_wrapper.js', { cache: 'force-cache' });
      if (!res.ok) continue;
      const draco = new DRACOLoader();
      draco.setDecoderPath(path);
      loader.setDRACOLoader(draco);
      return path;
    } catch (e) { /* try the next candidate */ }
  }
  return null;
}

/* ========================================================================== */
/* Boot + verification API                                                     */
/* ========================================================================== */
const api = {
  ready: false, error: null,
  setView,
  setPreset: (name) => applyPreset(name),
  focusModel: (slot, lod = 0) => showModel(slot, lod),
  showAll: () => showAllModels(),
  setKitCam: (name) => setKitCam(name),
  setAuto: (v) => toggleAuto(v),
  setWind: (k) => {
    const v = Math.max(0, Math.min(2.2, +k || 0));
    windUniforms.uWindStrength.value = v;
    dom.windRange.value = v; dom.windVal.textContent = v.toFixed(2);
  },
  windUniforms,
  getState: () => ({
    ready: api.ready, view: state.view, preset: state.preset, auto: stage.auto,
    stage: { theta: +stage.theta.toFixed(3), phi: +stage.phi.toFixed(3), dist: +stage.dist.toFixed(2), target: stage.target.toArray().map((v) => +v.toFixed(2)) },
    models: { focus: modelsView.focus, lod: modelsView.lod, mode: modelsView.mode, busy: modelsView.busy, kinds: modelsView.kinds, error: modelsView.error },
    kit: { built: kit.built, propsLoaded: kit.propsLoaded, cam: kit.cam },
    wind: { built: windView.built, objects: windView.count, patched: windRegistry.length, strength: windUniforms.uWindStrength.value, time: +windUniforms.uTime.value.toFixed(2) },
    labels: matLabels.length,
    counts: { materials: Materials.entries.length, models: Models.entries.length },
    render: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, fps: +fpsShown.toFixed(1) },
    draco: state.dracoPath || null,
    failCount: state.modelFails.length, modelFails: state.modelFails, error: api.error,
  }),
};
window.__SHOWCASE__ = api;

async function boot() {
  try {
    buildPresetButtons();
    applyPreset('present');
    setLoad(0.05, 'Loading scanned CC0 materials — 25 sets, diffuse + normal + ARM…');
    await Materials.load({ anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()), preload: 'all' });
    setLoad(0.42, 'Reading the model manifest…');
    await Models.load();
    state.dracoPath = await attachDracoDecoder();
    setLoad(0.52, 'Building the material swatch grid…');
    initMaterialsView();
    initModelsView();
    setLoad(0.68, 'Rendering the first frame…');
    const initial = (location.hash || '').replace('#', '');
    state.started = true;
    await setView(['materials', 'models', 'kit', 'wind'].includes(initial) ? initial : 'materials');
    lastT = performance.now();
    renderer.setAnimationLoop(frame);
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    setLoad(1, 'Ready');
    api.ready = true;
    dom.loader.classList.add('done');
    updateHash();
  } catch (e) {
    api.error = (e && e.stack) || String(e);
    state.error = api.error;
    dom.ldError.textContent = api.error;
    dom.ldStatus.textContent = 'Failed to start the showcase.';
    console.error('[showcase] boot failed', e);
  }
}
boot();




