// THE SUMMER WE LEFT BEHIND — Scene 01: The Village Entrance (vertical slice)
// Orchestrates renderer, world modules, first-person controller, interaction, memory cinematic, UI and audio.
import * as THREE from 'three';
import { roadX, roadYaw, LANDMARKS, BIKE_POS } from './core/layout.js';
import { setMaxAnisotropy } from './core/textures.js';
import { Materials } from './library/materials.js';
import { Models } from './library/models.js';
import { createSky } from './core/sky.js';
import { createHouseCGlassProbe } from './core/reflections.js';
import { createPostFX } from './core/postfx.js';
import { createTerrain } from './world/terrain.js';
import { createYardGround } from './world/yard.js';
import { createBuildings } from './world/buildings.js';
import { createProps } from './world/props.js';
import { createVegetation } from './world/vegetation.js';
import { createGrounds } from './world/grounds.js';
import { createParkedBicycle } from './world/bicycle.js';
import { createBicycleMemory } from './gameplay/memory.js';
import { Soundscape } from './audio/soundscape.js';
import { FirstPersonController } from './gameplay/player.js';

const $ = (id) => document.getElementById(id);
const dom = {
  canvas: $('scene'), hud: $('hud'), reticle: $('reticle'), prompt: $('prompt'), promptText: $('prompt-text'),
  placeLabel: $('place-label'), toast: $('toast'), cinema: $('cinema'), subtitle: $('subtitle'),
  memProgress: $('mem-progress').firstElementChild, fade: $('fade'), startScreen: $('start-screen'),
  btnStart: $('btn-start'), loadbar: $('loadbar').firstElementChild, pauseScreen: $('pause-screen'),
  pauseKicker: $('pause-kicker'), pauseTitle: $('pause-title'), pauseText: $('pause-text'),
  helpPanel: $('help-panel'), resumeHint: $('resume-hint'),
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// state
// ---------------------------------------------------------------------------
let state = 'loading'; // loading | title | playing | paused | memEnter | memory | memExit | pausedReturn
let renderer, scene, camera, sky, terrain, yard, buildings, props, vegetation, grounds, reflections, bike, memory, controller, postfx, audio;
let colliders = [];
let interactables = [];
let currentInteractable = null;
let savedPose = null;
let elapsedGlobal = 0, lastTime = 0, timeScale = 1;
let flash = 0;           // memory entry warm flash
let lastSubtitle = null;
let labelTimer = 0, toastTimer = 0;
let audioStarted = false, soundMuted = false;
let freeCam = null;        // {x,y,z,tx,ty,tz} overrides player camera for QA/close-up inspection
let postEnabled = true;    // debug: false renders the raw scene without post-processing
// Optional GPU frame timer (EXT_disjoint_timer_query_webgl2) used by tools/perf.mjs. No cost when inactive.
const gpu = { supported: false, active: false, ext: null, gl: null, inFlight: [], samples: [], capacity: 180 };
let attractPose = { z: 34.5, t: 0 };

// ---------------------------------------------------------------------------
// GPU frame timer (EXT_disjoint_timer_query_webgl2). Measures the GPU time of the whole frame
// (shadow maps + scene + post chain) between begin/end queries around the render call.
// ---------------------------------------------------------------------------
function initGpuTimer() {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    gpu.gl = gl; gpu.ext = ext; gpu.supported = !!ext;
  } catch (e) { gpu.supported = false; }
}
function gpuBegin() {
  if (!gpu.supported || !gpu.active) return;
  try {
    const gl = gpu.gl, ext = gpu.ext;
    const q = gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);   // WebGL2: beginQuery/endQuery are core GL methods; ext supplies constants only
    gpu._current = q;
  } catch (e) { gpu._current = null; }
}
function gpuEnd() {
  if (!gpu.supported || !gpu._current) return;
  try { gpu.gl.endQuery(gpu.ext.TIME_ELAPSED_EXT); } catch (e) { /* ignore */ }
}
function gpuPoll() {
  if (!gpu.supported) return;
  try {
    const gl = gpu.gl, ext = gpu.ext;
    if (gpu._current) { gpu.inFlight.push(gpu._current); gpu._current = null; }
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (gpu.inFlight.length) {
      const q = gpu.inFlight[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      gpu.inFlight.shift();
      if (!disjoint) {
        const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        if (Number.isFinite(ms) && ms > 0) { gpu.samples.push(ms); if (gpu.samples.length > gpu.capacity) gpu.samples.shift(); }
      }
      gl.deleteQuery(q);
    }
  } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------
boot().catch((err) => {
  console.error(err);
  dom.btnStart.textContent = 'Failed to load — see console';
  dom.btnStart.disabled = false;
});

async function boot() {
  renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());
  initGpuTimer();

  // scanned PBR material library + optimised model library
  dom.btnStart.textContent = 'Loading — scanned materials & models…';
  await nextFrame();
  try { await Materials.load({ anisotropy: renderer.capabilities.getMaxAnisotropy(), preload: 'scene01' }); } catch (e) { console.warn('materials library unavailable, using procedural fallbacks', e); }
  try { await Models.load(); } catch (e) { console.warn('model library unavailable', e); }
  dom.loadbar.style.width = '8%';

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, 1400);
  camera.rotation.order = 'YXZ';
  camera.position.set(roadX(34.5) + 0.5, 1.58, 34.5);

  // Title attract pose
  placeTitleCamera(0);

  const stages = [
    ['Warming the afternoon light', async () => {
      sky = createSky(scene, renderer);
      await sky.loadHDRI();
    }],
    ['Laying the road and paddies', async () => {
      terrain = createTerrain(scene);
      // R4: displaced, multi-layer PBR splat ground over the house-side yards (replaces flat decal blobs)
      try { yard = await createYardGround(terrain.group); } catch (e) { console.warn('[yard] splat ground unavailable', e); }
    }],
    ['Raising the houses and shop', () => { buildings = createBuildings(scene); }],
    ['Stringing the poles and wires', () => { props = createProps(scene); }],
    ['Leaning the bicycle by the wall', () => {
      bike = createParkedBicycle();
      bike.group.position.set(BIKE_POS.x, -0.016, BIKE_POS.z); // R9: re-seated on the verge strip; surface ≈ -0.013 at lat -2.96 (was 0.005, floating 16 cm in the gutter)
      bike.group.rotation.order = 'YXZ';
      bike.group.rotation.y = roadYaw(LANDMARKS.bicycle.z) + 0.05;
      scene.add(bike.group);
    }],
    ['Growing the summer', async () => { vegetation = await createVegetation(scene); }],
    ['Dressing the yards and gardens', async () => { grounds = await createGrounds(scene); }],
    ['Resolving House C reflections', () => {
      try { reflections = createHouseCGlassProbe({ scene, renderer, buildings }); } catch (e) { console.warn('[reflections] House C glass probe unavailable', e); }
    }],
    ['Threading the memory', () => { memory = createBicycleMemory({ scene, camera, audio: null }); }],
    ['Tuning the silence', () => { audio = new Soundscape(); }],
  ];

  for (let i = 0; i < stages.length; i++) {
    dom.btnStart.textContent = 'Loading — ' + stages[i][0] + '…';
    dom.loadbar.style.width = Math.round((i / stages.length) * 100) + '%';
    await nextFrame(); await sleep(0);
    await stages[i][1]();
    await nextFrame();
  }
  dom.loadbar.style.width = '100%';

  // colliders + interactables
  colliders = [];
  for (const src of [buildings, props, vegetation]) {
    if (src && Array.isArray(src.colliders)) for (const c of src.colliders) colliders.push(c);
  }
  colliders.push({
    minX: BIKE_POS.x - 0.34, maxX: BIKE_POS.x + 0.34, minZ: BIKE_POS.z - 0.9, maxZ: BIKE_POS.z + 0.9, label: 'bicycle',
  });

  controller = new FirstPersonController(camera, dom.canvas, {
    colliders,
    onStep: (surface, speed) => { if (audio && audioStarted) audio.footstep(surface, speed); },
  });
  controller.setEnabled(false);

  interactables = [
    {
      id: 'bicycle', label: 'Examine the old bicycle',
      center: new THREE.Vector3(BIKE_POS.x + 0.18, 0.78, BIKE_POS.z + 0.1),
      range: 3.0, facing: 0.12,
      available: () => !memory.active,
      onActivate: () => startMemory(),
    },
  ];

  if (audio) {
    try {
      audio.configure({
        vending: props && props.vending ? { x: props.vending.worldPos.x, y: 1.1, z: props.vending.worldPos.z } : undefined,
        poles: props && props.polePositions ? props.polePositions.map((p) => ({ x: p.x, y: 7.5, z: p.z })) : undefined,
      });
    } catch (e) { console.warn('audio.configure failed', e); }
  }

  postfx = createPostFX(renderer, scene, camera, { samples: 4 });

  window.addEventListener('resize', onResize);
  bindInput();

  // first render to compile shaders / upload textures while still on the loading screen
  dom.btnStart.textContent = 'Loading — first light…';
  await nextFrame(); await sleep(0);
  try { postfx.render(0, 0.016, { memory: 0, flash: 0, heat: 1 }); } catch (e) { console.warn('warm-up render issue', e); }
  await nextFrame();

  // ready
  state = 'title';
  dom.btnStart.disabled = false;
  dom.btnStart.textContent = 'Step onto the road';
  window.__TSHD__.ready = true;
  lastTime = performance.now();
  requestAnimationFrame(frame);
}

function placeTitleCamera(t) {
  const z = 35.0 - ((t * 0.22) % 9.0);
  const x = roadX(z) + 0.42 + Math.sin(t * 0.11) * 0.28;
  camera.position.set(x, 1.56 + Math.sin(t * 0.33) * 0.018, z);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = -0.03 + Math.sin(t * 0.085) * 0.085;
  camera.rotation.x = -0.02 + Math.sin(t * 0.21) * 0.008;
  camera.rotation.z = 0;
}

// ---------------------------------------------------------------------------
// input & pointer lock
// ---------------------------------------------------------------------------
function bindInput() {
  dom.btnStart.addEventListener('click', onStartClick);
  dom.pauseScreen.addEventListener('click', onPauseClick);
  dom.canvas.addEventListener('click', () => {
    if (state === 'playing' && document.pointerLockElement !== dom.canvas) requestLock();
    if (state === 'pausedReturn') continueAfterMemory();
  });
  dom.resumeHint.addEventListener('click', () => { if (state === 'pausedReturn') continueAfterMemory(); });

  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === dom.canvas;
    if (locked) {
      if (state === 'paused') resumeFromPause();
    } else {
      if (state === 'playing') pauseGame();
    }
  });
  document.addEventListener('pointerlockerror', () => { /* keep playing with keyboard; mouse look available after next click */ });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      if (state === 'memory') { e.preventDefault(); exitMemory(); }
      else if (state === 'playing') e.preventDefault();
    }
    if (e.code === 'KeyE' && state === 'playing' && !e.repeat) {
      if (currentInteractable) { const it = currentInteractable; hidePrompt(); it.onActivate(); }
    }
    if (e.code === 'KeyM' && !e.repeat) toggleSound();
    if (e.code === 'KeyH' && !e.repeat && (state === 'playing' || state === 'paused' || state === 'pausedReturn')) {
      dom.helpPanel.classList.toggle('hidden');
    }
    if (e.code === 'KeyR' && e.shiftKey && state === 'playing' && !e.repeat) {
      // convenience: return to the start of the road
      const p = { x: roadX(LANDMARKS.playerStart.z) + LANDMARKS.playerStart.lateral, z: LANDMARKS.playerStart.z, yaw: 0, pitch: -0.03 };
      controller.setPose(p);
    }
  });
}

function requestLock() {
  try {
    const p = dom.canvas.requestPointerLock && dom.canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* ignore */ }
}

async function onStartClick() {
  if (state !== 'title') return;
  state = 'starting';
  dom.btnStart.disabled = true;
  // audio must start from the gesture
  if (audio) {
    try { await audio.start(); audioStarted = true; } catch (e) { console.warn('audio start failed', e); }
  }
  controller.setPose({
    x: roadX(LANDMARKS.playerStart.z) + LANDMARKS.playerStart.lateral,
    z: LANDMARKS.playerStart.z, yaw: LANDMARKS.playerStart.yaw || 0, pitch: -0.03,
  });
  await fadeTo(1, 500, '#050607');
  dom.startScreen.classList.add('leaving');
  await sleep(520);
  dom.startScreen.style.display = 'none';
  dom.hud.classList.remove('hidden');
  dom.hud.setAttribute('aria-hidden', 'false');
  dom.canvas.style.cursor = 'none';
  state = 'playing';
  controller.setEnabled(true);
  requestLock();
  await fadeTo(0, 1100, '#050607');
  showPlaceLabel();
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  controller.setEnabled(false);
  dom.pauseKicker.textContent = 'Paused';
  dom.pauseTitle.textContent = 'The road waits.';
  dom.pauseText.textContent = 'Click anywhere to keep walking.';
  dom.pauseScreen.classList.remove('hidden');
  dom.canvas.style.cursor = 'default';
  hidePrompt();
}

function resumeFromPause() {
  if (state !== 'paused') return;
  state = 'playing';
  dom.pauseScreen.classList.add('hidden');
  dom.canvas.style.cursor = 'none';
  controller.setEnabled(true);
}

async function onPauseClick() {
  if (state !== 'paused') return;
  // Resume optimistically so the game still works if pointer lock is unavailable.
  resumeFromPause();
  requestLock();
}

function continueAfterMemory() {
  if (state !== 'pausedReturn') return;
  dom.resumeHint.classList.add('hidden');
  dom.canvas.style.cursor = 'none';
  state = 'playing';
  controller.setEnabled(true);
  requestLock();
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------
function showPrompt(text) {
  if (!dom.prompt.classList.contains('hidden') && dom.promptText.textContent === text) return;
  dom.promptText.textContent = text;
  dom.prompt.classList.remove('hidden');
  dom.reticle.classList.add('active');
}
function hidePrompt() {
  dom.prompt.classList.add('hidden');
  dom.reticle.classList.remove('active');
}

function fadeTo(opacity, ms, color) {
  return new Promise((resolve) => {
    const f = dom.fade;
    if (color) f.style.background = color;
    f.style.transitionDuration = ms + 'ms';
    // force style flush so the transition always runs
    void f.offsetWidth;
    f.style.opacity = String(opacity);
    setTimeout(resolve, ms + 40);
  });
}

function showPlaceLabel() {
  dom.placeLabel.classList.add('show');
  clearTimeout(labelTimer);
  labelTimer = setTimeout(() => dom.placeLabel.classList.remove('show'), 6500);
}

function showToast(text, ms = 4500) {
  dom.toast.textContent = text;
  dom.toast.classList.remove('hidden');
  void dom.toast.offsetWidth;
  dom.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { dom.toast.classList.remove('show'); setTimeout(() => dom.toast.classList.add('hidden'), 1700); }, ms);
}

function toggleSound() {
  if (!audio) return;
  soundMuted = !soundMuted;
  try { audio.setMuted(soundMuted); } catch (e) { /* ignore */ }
  showToast(soundMuted ? 'Sound off' : 'Sound on', 1400);
}

function setSubtitle(text) {
  if (text === lastSubtitle) return;
  lastSubtitle = text;
  if (!text) { dom.subtitle.classList.remove('show'); return; }
  // "NAME: line" → speaker label styled separately
  const m = /^([A-Za-z]+):\s*(.*)$/.exec(text);
  dom.subtitle.innerHTML = '';
  if (m) {
    const sp = document.createElement('span'); sp.className = 'spk'; sp.textContent = m[1];
    const line = document.createElement('span'); line.textContent = m[2];
    dom.subtitle.append(sp, line);
  } else {
    dom.subtitle.textContent = text;
  }
  dom.subtitle.classList.add('show');
}

// ---------------------------------------------------------------------------
// memory flow
// ---------------------------------------------------------------------------
async function startMemory() {
  if (state !== 'playing' || !memory) return;
  state = 'memEnter';
  controller.setEnabled(false);
  savedPose = controller.getPose();
  hidePrompt();
  dom.canvas.style.cursor = 'default';
  if (audio && audioStarted) { try { audio.enterMemory(); } catch (e) { /* ignore */ } }
  await fadeTo(1, 950, '#f6e6cf');
  if (document.pointerLockElement === dom.canvas) { try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
  dom.hud.classList.add('hidden');
  dom.hud.setAttribute('aria-hidden', 'true');
  dom.placeLabel.classList.remove('show');
  // switch the world into memory light while hidden
  sky.snapMemory(1);
  bike.group.visible = false;
  memory.start();
  dom.cinema.classList.remove('hidden');
  dom.cinema.setAttribute('aria-hidden', 'false');
  void dom.cinema.offsetWidth;
  dom.cinema.classList.add('show');
  lastSubtitle = undefined; setSubtitle(null);
  dom.memProgress.style.width = '0%';
  flash = 0.0;
  state = 'memory';
  await fadeTo(0, 1500, '#f6e6cf');
  flash = 0; // revealed; subtle grade takes over
}

async function exitMemory() {
  if (state !== 'memory') return;
  state = 'memExit';
  flash = 0;
  setSubtitle(null);
  dom.cinema.classList.remove('show');
  await fadeTo(1, 800, '#f6e6cf');
  if (memory) memory.stop();
  sky.snapMemory(0);
  bike.group.visible = true;
  controller.setPose(savedPose);
  controller.setEnabled(false);
  dom.cinema.classList.add('hidden');
  dom.cinema.setAttribute('aria-hidden', 'true');
  dom.memProgress.style.width = '0%';
  if (audio && audioStarted) { try { audio.exitMemory(); } catch (e) { /* ignore */ } }
  dom.hud.classList.remove('hidden');
  dom.hud.setAttribute('aria-hidden', 'false');
  await fadeTo(0, 1250, '#f6e6cf');
  // present-day again: exact location, empty road, bicycle where it was
  state = 'pausedReturn';
  dom.resumeHint.classList.remove('hidden');
  showToast('The road is quiet again.', 5200);
}

// ---------------------------------------------------------------------------
// main loop
// ---------------------------------------------------------------------------
function updateInteraction() {
  if (state !== 'playing') { hidePrompt(); currentInteractable = null; return; }
  const camPos = camera.position;
  const fwd = controller.forward;
  let best = null, bestScore = Infinity;
  for (const it of interactables) {
    if (it.available && !it.available()) continue;
    const dx = it.center.x - camPos.x, dy = it.center.y - camPos.y, dz = it.center.z - camPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > it.range) continue;
    const hLen = Math.hypot(dx, dz) || 1;
    const hx = dx / hLen, hz = dz / hLen;
    const fh = Math.hypot(fwd.x, fwd.z) || 1;
    const facing = (fwd.x * hx + fwd.z * hz) / fh;
    if (facing < it.facing && dist > 1.2) continue;
    const score = dist - facing * 0.6;
    if (score < bestScore) { bestScore = score; best = it; }
  }
  currentInteractable = best;
  if (best) showPrompt(best.label); else hidePrompt();
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (!(dt > 0)) dt = 0.016;
  dt = Math.min(dt, 0.05) * timeScale;
  elapsedGlobal += dt;
  const t = elapsedGlobal;

  try {
    step(dt, t);
  } catch (e) {
    console.error('frame error', e);
  }
}

function step(dt, t) {
  if (state === 'title' || state === 'loading') {
    attractPose.t += dt;
    placeTitleCamera(attractPose.t);
  } else if (state === 'playing') {
    controller.update(dt, t);
    updateInteraction();
  } else if (state === 'paused' || state === 'pausedReturn') {
    controller.applyCamera(t);
  }

  if (freeCam) {
    camera.position.set(freeCam.x, freeCam.y, freeCam.z);
    camera.rotation.order = 'YXZ';
    camera.lookAt(freeCam.tx, freeCam.ty, freeCam.tz);
  }

  // world animation
  if (sky) sky.update(camera, t, dt);
  if (terrain && terrain.update) terrain.update(t, dt);
  if (vegetation && vegetation.update) vegetation.update(t, dt);
  if (grounds && grounds.update) grounds.update(t, dt);
  if (props && props.update) props.update(t, dt);
  if (buildings && buildings.update) buildings.update(t, dt);

  let memBlend = sky ? sky.blend : 0;

  if (state === 'memory' && memory) {
    const res = memory.update(dt, t);
    if (res) {
      setSubtitle(res.subtitle || null);
      const p = clamp((res.elapsed || 0) / (memory.duration || 26), 0, 1);
      dom.memProgress.style.width = (p * 100).toFixed(1) + '%';
      if (res.done) exitMemory();
    }
  }

  // decay the warm entry flash
  flash = Math.max(0, flash - dt * 1.4);
  const flashNow = state === 'memory' && memory ? flash * 0.6 : 0;

  // audio update
  if (audio && audioStarted) {
    try {
      const fwd = controller.forward;
      audio.update(dt, { position: { x: camera.position.x, y: camera.position.y, z: camera.position.z }, forward: { x: fwd.x, y: fwd.y, z: fwd.z } });
    } catch (e) { /* never break the frame for audio */ }
  }

  renderer.info.reset();
  gpuBegin();
  if (postfx && postEnabled) {
    postfx.render(t, dt, { memory: memBlend, flash: flashNow, heat: state === 'memory' ? 0.75 : 1.0, post: sky ? sky.post : null });
  } else {
    renderer.render(scene, camera);
  }
  gpuEnd();
  gpuPoll();
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const pr = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h);
  if (postfx) postfx.setSize(w, h);
}

// ---------------------------------------------------------------------------
// debug / automation API (used by screenshot tooling; harmless in production)
// ---------------------------------------------------------------------------
window.__TSHD__ = {
  ready: false,
  get state() { return state; },
  enter() {
    // skip the title without pointer lock (automation / fallback)
    if (state === 'title') {
      dom.startScreen.style.display = 'none';
      controller.setPose({
        x: roadX(LANDMARKS.playerStart.z) + LANDMARKS.playerStart.lateral, z: LANDMARKS.playerStart.z, yaw: LANDMARKS.playerStart.yaw || 0, pitch: -0.03,
      });
      dom.hud.classList.remove('hidden');
      dom.canvas.style.cursor = 'none';
      state = 'playing';
      controller.setEnabled(true);
      dom.fade.style.opacity = '0';
    }
  },
  teleport(z, lateral = 0, yaw = 0, pitch = 0) {
    controller.setPose({ x: roadX(z) + lateral, z, yaw, pitch });
    controller.applyCamera(elapsedGlobal);
  },
  lookAt(tx, ty, tz) {
    const p = controller.getPose();
    const x = roadX(p.z) + (p.x - roadX(p.z));
    const dx = tx - p.x, dy = ty - camera.position.y, dz = tz - p.z;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    controller.setPose({ ...p, yaw, pitch });
  },
  startMemory,
  skipMemory: exitMemory,
  continue: continueAfterMemory,
  pause: pauseGame,
  resume: () => { resumeFromPause(); },
  setTimeScale(s) { timeScale = s; },
  freeCam(x, y, z, tx, ty, tz) { freeCam = { x, y, z, tx, ty, tz }; },
  releaseCam() { freeCam = null; },
  setPost(on) { postEnabled = !!on; },
  get postEnabled() { return postEnabled; },
  // R4 visual comparison helper: switch the present-day lighting preset live.
  setPresentPreset(name) { return sky ? sky.setPresentPreset(name) : false; },
  // R9 experiment knobs: live overrides for controlled lighting experiments (reset via setPresentPreset).
  setExposure(v) { renderer.toneMappingExposure = v; return v; },
  setToneMapping(name) {
    const map = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping, reinhard: THREE.ReinhardToneMapping, none: THREE.NoToneMapping };
    renderer.toneMapping = map[name] ?? THREE.ACESFilmicToneMapping;
    return name;
  },
  setLight(o = {}) {
    if (!sky) return null;
    if ('sun' in o) sky.sun.intensity = o.sun;
    if ('hemi' in o) sky.hemi.intensity = o.hemi;
    if ('env' in o) scene.environmentIntensity = o.env;
    if ('fogDensity' in o) sky.fog.density = o.fogDensity;
    if ('shadowRadius' in o && sky.sun.shadow) sky.sun.shadow.radius = o.shadowRadius;
    return { sun: sky.sun.intensity, hemi: sky.hemi.intensity, env: scene.environmentIntensity, fog: sky.fog.density, exposure: renderer.toneMappingExposure };
  },
  get presentPreset() { return sky ? sky.presentPresetName : null; },
  hideUI() { dom.hud.classList.add('hidden'); dom.cinema.classList.add('hidden'); dom.resumeHint.classList.add('hidden'); dom.pauseScreen.classList.add('hidden'); },
  hideTransient() { dom.placeLabel.classList.remove('show'); dom.toast.classList.add('hidden'); dom.toast.classList.remove('show'); dom.hud.classList.remove('hidden'); },
  info() {
    return {
      state, pose: controller ? controller.getPose() : null,
      calls: renderer ? renderer.info.render.calls : 0, tris: renderer ? renderer.info.render.triangles : 0,
      memoryActive: memory ? memory.active : false, memoryBlend: sky ? sky.blend : 0,
      colliders: colliders.length,
      geometries: renderer ? renderer.info.memory.geometries : 0,
      textures: renderer ? renderer.info.memory.textures : 0,
      programs: renderer && renderer.info.programs ? renderer.info.programs.length : 0,
      pixelRatio: renderer ? renderer.getPixelRatio() : 1,
      size: [window.innerWidth, window.innerHeight],
      library: { setsLoaded: Materials.stats.setsLoaded, setsTotal: Materials.stats.setsTotal, baseMaps: Materials.stats.baseMaps, cpuTextures: Materials.stats.cpuTextures, variants: Materials.stats.variants, sourceMB: +(Materials.stats.bytes / 1048576).toFixed(1), gpuEstimateMB: Materials.stats.gpuEstimateMB, modelsLoaded: Models.stats.loadedModels, modelVariants: Models.stats.variants },
    };
  },
  get camera() { return camera; },
  get modules() { return { sky, terrain, yard, buildings, props, vegetation, grounds, reflections, bike, memory, controller, postfx, audio }; },
  setFade(opacity, color) { dom.fade.style.transitionDuration = '0ms'; if (color) dom.fade.style.background = color; dom.fade.style.opacity = String(opacity); },
  get library() { return { materials: Materials, models: Models }; },
  gpuProfile(on = true) { gpu.active = !!on; gpu.samples.length = 0; return gpu.supported; },
  gpuStats() {
    const s = gpu.samples.slice().sort((a, b) => a - b);
    const n = s.length;
    if (!n) return { supported: gpu.supported, samples: 0 };
    const avg = s.reduce((a, b) => a + b, 0) / n;
    const q = (p) => s[Math.min(n - 1, Math.floor(p * (n - 1)))];
    return { supported: true, samples: n, avgMs: +avg.toFixed(2), medianMs: +q(0.5).toFixed(2), p95Ms: +q(0.95).toFixed(2), minMs: +s[0].toFixed(2), maxMs: +s[n - 1].toFixed(2), impliedFpsAtMedian: +(1000 / q(0.5)).toFixed(1) };
  },
};
