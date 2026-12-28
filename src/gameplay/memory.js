// Bicycle memory cinematic: two friends ride away down the summer road while the camera
// follows behind at eye level. Present-day riders never exist outside this module's group.
import * as THREE from 'three';
import { roadX, roadYaw } from '../core/layout.js';
import { RNG, clamp, smoothstep } from '../core/rng.js';
import { T } from '../core/textures.js';
import { createRiderVehicle, RIDER_DEFAULTS } from './riders.js';
import { BIKE } from '../world/bicycle.js';

export const DURATION = 26.0;

export const SUBTITLES = [
  { t0: 0.8, t1: 4.0, text: 'SUNGHOON: Last one to the vending machine buys.' },
  { t0: 4.2, t1: 8.0, text: 'JAY: You say that every day. You still owe me three drinks.' },
  { t0: 8.4, t1: 12.0, text: 'SUNGHOON: Look at this road. Nobody around for miles.' },
  { t0: 12.2, t1: 16.0, text: 'JAY: Good. Then nobody saw you lose.' },
  { t0: 16.4, t1: 20.6, text: 'SUNGHOON: …Hey. When summer ends, we\u2019re still doing this, right?' },
  { t0: 21.0, t1: 25.0, text: 'JAY: Every year, Sunghoon-ah. Every single year.' },
];

// ---------- deterministic curve helpers ----------
// Shape-preserving cubic Hermite interpolation (PCHIP): smooth, no overshoot.
function pchip(keys) {
  const n = keys.length, xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  const h = [], d = [];
  for (let i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); d.push((ys[i + 1] - ys[i]) / h[i]); }
  const m = new Array(n).fill(0);
  if (n === 2) { m[0] = m[1] = d[0]; }
  else {
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] > 0) {
        const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
        m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
    let s = ((2 * h[0] + h[1]) * d[0] - h[0] * d[1]) / (h[0] + h[1]);
    if (s * d[0] <= 0) s = 0; else if (d[0] * d[1] <= 0 && Math.abs(s) > 3 * Math.abs(d[0])) s = 3 * d[0];
    m[0] = s;
    s = ((2 * h[n - 2] + h[n - 3]) * d[n - 2] - h[n - 2] * d[n - 3]) / (h[n - 2] + h[n - 3]);
    if (s * d[n - 2] <= 0) s = 0; else if (d[n - 2] * d[n - 3] <= 0 && Math.abs(s) > 3 * Math.abs(d[n - 2])) s = 3 * d[n - 2];
    m[n - 1] = s;
  }
  return function (t) {
    if (t <= xs[0]) return ys[0];
    if (t >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= t) lo = mid; else hi = mid; }
    const hh = h[lo], u = (t - xs[lo]) / hh, u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    return h00 * ys[lo] + h10 * hh * m[lo] + h01 * ys[lo + 1] + h11 * hh * m[lo + 1];
  };
}
// Smooth trapezoid envelope: 0 outside [t0,t3], 1 inside [t1,t2].
function pulse(t, t0, t1, t2, t3) { return smoothstep(t0, t1, t) * (1 - smoothstep(t2, t3, t)); }

// ---------- choreography tables (seconds) ----------
// Jay's road z (ahead in the beginning, coasting to ~-18 by the end).
const zJayC = pchip([[0, 16.9], [4, 7.5], [8, 1.2], [12, -4.0], [16, -8.8], [20, -13.0], [24, -16.6], [26, -18.2]]);
// Sunghoon minus Jay in z (positive = Sunghoon behind). He draws level and edges ahead during the tap.
const dzC = pchip([[0, 0.85], [4, 0.82], [8, 0.68], [12, 0.44], [15, 0.14], [17.5, -0.12], [19.5, -0.20], [21.2, -0.18], [23, 0.05], [24.5, 0.35], [26, 0.62]]);
const latJayC = pchip([[0, -0.72], [4, -0.64], [8, -0.44], [12, -0.46], [16, -0.46], [18.5, -0.42], [20.5, -0.42], [22.5, -0.45], [24, -0.52], [26, -0.60]]);
const latSunC = pchip([[0, 0.60], [4, 0.64], [8, 0.55], [12, 0.52], [16, 0.48], [18.5, 0.365], [20.5, 0.36], [22.5, 0.40], [24, 0.34], [26, 0.26]]);
// Camera path along the road.
const camZC = pchip([[0, 24.4], [4, 14.9], [8, 7.4], [12, 2.2], [16, -3.7], [20, -8.2], [24, -11.8], [26, -13.5]]);
const camLatC = pchip([[0, -0.30], [3, 0.08], [6, 0.46], [9, 0.84], [12, 1.06], [16, 1.12], [19, 0.95], [22, 0.74], [24, 0.58], [26, 0.42]]);
const camYC = pchip([[0, 1.55], [4, 1.62], [8, 1.52], [12, 1.42], [16, 1.34], [20, 1.44], [22.5, 1.60], [24, 1.94], [25.2, 2.28], [26, 2.48]]);
const lookDzC = pchip([[0, -0.9], [6, -0.8], [12, -0.6], [18, -0.35], [21, -0.15], [23, 0.0], [25, 0.25], [26, 0.55]]);
const lookDxC = pchip([[0, 0.35], [8, 0.20], [14, 0.05], [20, 0.0], [23, -0.05], [25, 0.35], [26, 0.85]]);
const lookYC = pchip([[0, 1.05], [6, 1.12], [12, 1.10], [18, 1.12], [22, 1.16], [24, 1.22], [26, 1.30]]);

const R_WHEEL = BIKE.wheelR;
const TAU = Math.PI * 2;
const CROWN = (lat) => 0.035 * (1 - (lat / 2.1) * (lat / 2.1));

export function createBicycleMemory({ scene, camera, audio } = {}) {
  const group = new THREE.Group();
  group.name = 'bicycleMemory';
  group.visible = false;
  if (scene && !group.parent) scene.add(group);

  // ---------- riders ----------
  const jay = createRiderVehicle(RIDER_DEFAULTS.jay, { basket: true, fenders: true });
  const sun = createRiderVehicle(RIDER_DEFAULTS.sunghoon, { basket: true, fenders: true });
  for (const r of [jay, sun]) {
    r.vehicle.rotation.order = 'YXZ';
    r.vehicle.visible = true;
    group.add(r.vehicle);
  }
  jay.bike.group.name = 'jayBike'; sun.bike.group.name = 'sunghoonBike';

  // ---------- memory-only prop: warm dust motes drifting in the low sun ----------
  const MOTES = 150;
  const moteRng = new RNG(0x5eed51);
  const moteBase = new Float32Array(MOTES * 3), motePh = new Float32Array(MOTES * 2);
  for (let i = 0; i < MOTES; i++) {
    moteBase[i * 3] = moteRng.range(-3.6, 3.6);
    moteBase[i * 3 + 1] = moteRng.range(0.25, 3.0);
    moteBase[i * 3 + 2] = moteRng.range(0, 10);
    motePh[i * 2] = moteRng.range(0, TAU);
    motePh[i * 2 + 1] = moteRng.range(0, TAU);
  }
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(MOTES * 3);
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    map: T.softDot(), color: 0xffd9a0, size: 0.045, sizeAttenuation: true, transparent: true,
    opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false; motes.name = 'memoryMotes';
  group.add(motes);

  // ---------- deterministic hand-held drift phases ----------
  const hr = new RNG(0x1337b1);
  const PH = Array.from({ length: 10 }, () => hr.range(0, TAU));
  const DRIFT = {
    lat: (t) => 0.055 * Math.sin(TAU * 0.13 * t + PH[0]) + 0.030 * Math.sin(TAU * 0.31 * t + PH[1]),
    y: (t) => 0.035 * Math.sin(TAU * 0.17 * t + PH[2]) + 0.018 * Math.sin(TAU * 0.39 * t + PH[3]),
    lx: (t) => 0.05 * Math.sin(TAU * 0.11 * t + PH[4]) + 0.025 * Math.sin(TAU * 0.29 * t + PH[5]),
    ly: (t) => 0.04 * Math.sin(TAU * 0.14 * t + PH[6]) + 0.02 * Math.sin(TAU * 0.33 * t + PH[7]),
    roll: (t) => 0.012 * Math.sin(TAU * 0.09 * t + PH[8]) + 0.006 * Math.sin(TAU * 0.27 * t + PH[9]),
  };
  const WEAVE = { jayA: 0.050, jayB: 0.020, sunA: 0.045, sunB: 0.018, phJ: 0.4, phS: 1.1, f: 0.185 };

  // ---------- crank cadence integral tables (analytic in t, dt-independent) ----------
  const speedAt = (fn, t) => {
    const a = Math.max(0, t - 0.06), b = Math.min(DURATION, t + 0.06);
    return Math.max(0.1, (fn(a) - fn(b)) / (b - a));
  };
  const cadence = (sp) => clamp(1.28 * Math.sqrt(Math.max(0.25, sp / 2.3)), 0.55, 1.38);
  const STEP = 1 / 60, NSTEPS = Math.round(DURATION / STEP) + 1;
  const intJ = new Float32Array(NSTEPS), intS = new Float32Array(NSTEPS);
  {
    let aj = 0, as = 0;
    for (let i = 0; i < NSTEPS; i++) {
      const t = i * STEP;
      const zj = zJayC(t), zs = zj + dzC(t);
      const cj = cadence(speedAt(zJayC, t)) * (1 - 0.10 * pulse(t, 17.0, 19.0, 24.5, 26.0)); // soft-pedal near the end
      const cs = cadence(speedAt((tt) => zJayC(tt) + dzC(tt), t) * 1.0) * 0.96;
      intJ[i] = aj; intS[i] = as;
      aj += cj * STEP; as += cs * STEP;
    }
  }
  const sampleInt = (arr, t) => {
    const f = clamp(t / STEP, 0, NSTEPS - 1), i = Math.floor(f), u = f - i;
    return i >= NSTEPS - 1 ? arr[NSTEPS - 1] : arr[i] + (arr[i + 1] - arr[i]) * u;
  };

  // ---------- camera smoothing state ----------
  const camPos = new THREE.Vector3(), camPosV = new THREE.Vector3();
  const lookPos = new THREE.Vector3(), lookPosV = new THREE.Vector3();
  const _posT = new THREE.Vector3(), _lookT = new THREE.Vector3();
  const _sub = new THREE.Vector3();
  function smoothDamp(cur, target, vel, smoothTime, dt) {
    if (dt <= 0) { cur.copy(target); return; }
    const omega = 2 / smoothTime, x = omega * dt;
    const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    _sub.copy(cur).sub(target);
    const tx = (vel.x + omega * _sub.x) * dt, ty = (vel.y + omega * _sub.y) * dt, tz = (vel.z + omega * _sub.z) * dt;
    vel.x = (vel.x - omega * tx) * exp; vel.y = (vel.y - omega * ty) * exp; vel.z = (vel.z - omega * tz) * exp;
    cur.set(target.x + (_sub.x + tx) * exp, target.y + (_sub.y + ty) * exp, target.z + (_sub.z + tz) * exp);
  }

  // ---------- rider pose state (reused) ----------
  const stJ = { t: 0, crankAngle: 0, bob: 0.85, laugh: 0, lookYaw: 0, lookPitch: 0, headRoll: 0, headShake: 0, sway: 0, lean: 0.30, pointR: 0, tapL: 0, tapR: 0, tapGap: 0.78, tapDz: 0 };
  const stS = { t: 0, crankAngle: 0, bob: 0.85, laugh: 0, lookYaw: 0, lookPitch: 0, headRoll: 0, headShake: 0, sway: 0, lean: 0.28, pointR: 0, tapL: 0, tapR: 0, tapGap: 0.78, tapDz: 0 };
  const state = { zJ: 0, zS: 0, latJ: 0, latS: 0, midZ: 0, midLat: 0 };

  function poseRiders(t) {
    const zJ = zJayC(t), dz = dzC(t), zS = zJ + dz;
    const latJ = latJayC(t) + WEAVE.jayA * Math.sin(TAU * WEAVE.f * t + WEAVE.phJ) + WEAVE.jayB * Math.sin(TAU * 0.47 * t + 1.3);
    const latS = latSunC(t) + WEAVE.sunA * Math.sin(TAU * WEAVE.f * t + WEAVE.phS) + WEAVE.sunB * Math.sin(TAU * 0.41 * t + 0.2);
    state.zJ = zJ; state.zS = zS; state.latJ = latJ; state.latS = latS;
    state.midZ = (zJ + zS) * 0.5; state.midLat = (latJ + latS) * 0.5;

    const dtl = 0.05;
    const latJF = latJayC(Math.min(DURATION, t + dtl)) + WEAVE.jayA * Math.sin(TAU * WEAVE.f * (t + dtl) + WEAVE.phJ);
    const latJB = latJayC(Math.max(0, t - dtl)) + WEAVE.jayA * Math.sin(TAU * WEAVE.f * (t - dtl) + WEAVE.phJ);
    const dLatJ = (latJF - latJB) / (Math.min(DURATION, t + dtl) - Math.max(0, t - dtl));
    const latSF = latSunC(Math.min(DURATION, t + dtl)) + WEAVE.sunA * Math.sin(TAU * WEAVE.f * (t + dtl) + WEAVE.phS);
    const latSB = latSunC(Math.max(0, t - dtl)) + WEAVE.sunA * Math.sin(TAU * WEAVE.f * (t - dtl) + WEAVE.phS);
    const dLatS = (latSF - latSB) / (Math.min(DURATION, t + dtl) - Math.max(0, t - dtl));

    const setVehicle = (veh, z, lat, dLat, speed, rollExtra) => {
      const yaw = roadYaw(z) + Math.atan2(-dLat, Math.max(0.6, speed));
      const swayRoll = 0.030 * Math.sin(TAU * 0.235 * t + (veh === jay.vehicle ? 0.3 : 1.9)) + 0.008 * Math.sin(TAU * 0.61 * t + 0.7);
      const weaveLean = clamp(-dLat * 0.42, -0.045, 0.045);
      veh.position.set(roadX(z) + lat, CROWN(lat) + 0.002, z);
      veh.rotation.set(0.004 * Math.sin(TAU * 0.27 * t + 0.5), yaw, swayRoll + weaveLean + (rollExtra || 0));
    };

    // ---- gestures / envelopes ----
    const spJ = speedAt(zJayC, t), spS = speedAt((tt) => zJayC(tt) + dzC(tt), t);

    // Jay: points ahead-right while delivering his line, laughs at his own joke and at the end.
    const pointR = pulse(t, 5.05, 5.55, 7.15, 7.75);
    const jLaugh = 0.25 * pulse(t, 2.9, 3.3, 3.7, 4.0) + 0.38 * pulse(t, 13.3, 13.8, 15.0, 15.7) + 0.48 * pulse(t, 22.1, 22.7, 24.0, 24.8);
    const jLookYaw = -0.24 * pulse(t, 1.2, 1.8, 3.3, 4.1) - 0.10 * pulse(t, 5.0, 5.5, 7.1, 7.8)
      - 0.50 * pulse(t, 8.8, 9.4, 10.9, 11.7) - 0.16 * pulse(t, 15.0, 15.6, 16.0, 16.5)
      - 0.36 * pulse(t, 17.5, 18.1, 19.3, 20.0) - 0.44 * pulse(t, 21.0, 21.7, 23.9, 24.6);
    const jLookPitch = 0.055 * pulse(t, 5.2, 5.7, 7.1, 7.6) + 0.035 * pulse(t, 24.2, 24.8, 26.0, 27.0);
    const jHeadRoll = -0.09 * pulse(t, 21.2, 21.9, 23.8, 24.5) + 0.05 * pulse(t, 9.0, 9.5, 11.0, 11.6);
    const jSway = 0.12 * pulse(t, 5.0, 5.5, 7.2, 7.8) + 0.06 * Math.sin(TAU * 0.31 * t + 0.8);

    stJ.t = t;
    stJ.crankAngle = -TAU * sampleInt(intJ, t);
    stJ.laugh = jLaugh;
    stJ.lookYaw = jLookYaw; stJ.lookPitch = jLookPitch; stJ.headRoll = jHeadRoll; stJ.headShake = 0;
    stJ.sway = jSway;
    stJ.lean = 0.30 + 0.035 * Math.sin(TAU * 0.19 * t + 0.3);
    stJ.pointR = pointR; stJ.tapL = 0; stJ.tapR = 0;

    // Sunghoon: laughs and shakes his head at Jay's pointing, rides up, taps Jay's handlebar.
    const tapL = pulse(t, 19.9, 20.6, 22.0, 22.65);
    const sLaugh = 0.92 * pulse(t, 5.4, 5.95, 7.3, 7.95) + 0.36 * pulse(t, 22.6, 23.0, 24.2, 24.9);
    const sShake = 0.95 * pulse(t, 5.5, 6.05, 7.2, 7.85) + 0.55 * pulse(t, 13.3, 13.75, 15.0, 15.6);
    const sLookYaw = 0.32 * pulse(t, 0.8, 1.4, 3.2, 4.0) + 0.20 * pulse(t, 5.1, 5.7, 6.6, 7.15) - 0.16 * pulse(t, 6.6, 7.0, 7.8, 8.3)
      - 0.46 * pulse(t, 8.8, 9.4, 10.9, 11.7) + 0.10 * pulse(t, 11.4, 11.9, 12.4, 12.9)
      + 0.44 * pulse(t, 12.8, 13.5, 15.3, 16.2) + 0.30 * pulse(t, 16.4, 17.0, 18.7, 19.35)
      + 0.40 * pulse(t, 19.4, 19.9, 22.0, 22.65) - 0.05 * pulse(t, 24.3, 24.9, 26.0, 27.0);
    const sLookPitch = -0.03 * pulse(t, 16.8, 17.3, 19.8, 20.4) + 0.02 * pulse(t, 9.2, 9.8, 11.0, 11.6);
    const sHeadRoll = 0.07 * pulse(t, 0.8, 1.4, 3.2, 4.0) - 0.07 * pulse(t, 22.8, 23.3, 24.2, 24.8) + 0.05 * pulse(t, 19.4, 20.0, 22.0, 22.6);

    stS.t = t;
    stS.crankAngle = -TAU * sampleInt(intS, t) + 1.15;
    stS.laugh = sLaugh; stS.headShake = sShake;
    stS.lookYaw = sLookYaw; stS.lookPitch = sLookPitch; stS.headRoll = sHeadRoll;
    stS.sway = -0.16 * tapL + 0.05 * Math.sin(TAU * 0.27 * t + 2.1);
    stS.lean = 0.28 + 0.045 * tapL + 0.03 * Math.sin(TAU * 0.21 * t + 1.4);
    stS.pointR = 0; stS.tapL = tapL; stS.tapR = 0;
    stS.tapGap = latS - latJ; stS.tapDz = dz;

    // ---- apply vehicle transforms / drivetrain ----
    setVehicle(jay.vehicle, zJ, latJ, dLatJ, spJ, 0);
    setVehicle(sun.vehicle, zS, latS, dLatS, spS, 0.075 * tapL);
    const wheelJ = -((zJayC(0) - zJ) / R_WHEEL), wheelS = -(((zJayC(0) + dzC(0)) - zS) / R_WHEEL);
    jay.bike.setWheelAngle(wheelJ); sun.bike.setWheelAngle(wheelS);
    jay.bike.setCrankAngle(stJ.crankAngle); sun.bike.setCrankAngle(stS.crankAngle);
    jay.update(stJ); sun.update(stS);

    // ---- dust motes follow the riders ----
    const cz = state.midZ - 1.2;
    motes.position.set(roadX(cz) + state.midLat * 0.5, 0, cz);
    const drift = t * 0.35;
    for (let i = 0; i < MOTES; i++) {
      const zz = ((moteBase[i * 3 + 2] + drift * (0.6 + 0.4 * Math.sin(motePh[i * 2]))) % 10 + 10) % 10 - 6;
      motePos[i * 3] = moteBase[i * 3] + 0.25 * Math.sin(TAU * 0.07 * t + motePh[i * 2]);
      motePos[i * 3 + 1] = moteBase[i * 3 + 1] + 0.16 * Math.sin(TAU * 0.11 * t + motePh[i * 2 + 1]);
      motePos[i * 3 + 2] = zz;
    }
    moteGeo.attributes.position.needsUpdate = true;
  }

  function cameraTargets(t) {
    const camZ = camZC(t);
    let camLat = camLatC(t) + DRIFT.lat(t);
    camLat = clamp(camLat, -1.6, 1.6);
    const camY = clamp(camYC(t) + DRIFT.y(t), 1.25, 2.75);
    _posT.set(roadX(camZ) + camLat, camY, camZ);
    const lz = state.midZ + lookDzC(t);
    _lookT.set(roadX(lz) + state.midLat + lookDxC(t) + DRIFT.lx(t), lookYC(t) + DRIFT.ly(t), lz);
  }

  function applyCamera(t, dt, snap) {
    cameraTargets(t);
    if (snap) {
      camPos.copy(_posT); camPosV.set(0, 0, 0);
      lookPos.copy(_lookT); lookPosV.set(0, 0, 0);
    } else {
      smoothDamp(camPos, _posT, camPosV, 0.32, dt);
      smoothDamp(lookPos, _lookT, lookPosV, 0.26, dt);
    }
    if (!camera) return;
    camera.position.copy(camPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(lookPos);
    camera.rotateZ(DRIFT.roll(t));
  }

  // ---------- public API ----------
  let elapsed = 0, active = false;
  const api = {
    group, duration: DURATION,
    get active() { return active; },
    get elapsed() { return elapsed; },
    getSubtitle(t) {
      for (const s of SUBTITLES) if (t >= s.t0 && t <= s.t1) return s.text;
      return null;
    },
    start() {
      elapsed = 0; active = true; group.visible = true;
      if (scene && !group.parent) scene.add(group);
      poseRiders(0);
      cameraTargets(0);
      camPos.copy(_posT); camPosV.set(0, 0, 0);
      lookPos.copy(_lookT); lookPosV.set(0, 0, 0);
      applyCamera(0, 0, true);
    },
    stop() {
      active = false; group.visible = false;
    },
    update(dt, time) {
      if (!active) return { done: false, elapsed, subtitle: null };
      const step = clamp(dt || 0, 0, 0.1);
      elapsed = Math.min(DURATION, elapsed + step);
      const t = elapsed;
      const finishing = t >= DURATION - 1e-6;
      poseRiders(t);
      applyCamera(t, step, false);
      const subtitle = finishing ? null : api.getSubtitle(t);
      if (finishing) {
        elapsed = DURATION;
        active = false;
        group.visible = false;
        return { done: true, elapsed: DURATION, subtitle: null };
      }
      return { done: false, elapsed, subtitle };
    },
  };
  return api;
}
