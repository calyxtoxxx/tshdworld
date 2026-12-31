// First-person walker: pointer-lock look, WASD, smoothed acceleration, footstep bob,
// road-lateral boundaries + extra walkable forecourts, circle-vs-AABB colliders.
import * as THREE from 'three';
import { roadX, LANDMARKS, WORLD } from '../core/layout.js';
import { clamp, lerp, smoothstep } from '../core/rng.js';
import { playerGroundY, isGrateAt } from '../world/surface.js';

export const EYE_HEIGHT = 1.62;

export class FirstPersonController {
  constructor(camera, domElement, { colliders = [], onStep = null } = {}) {
    this.camera = camera;
    this.dom = domElement;
    this.colliders = colliders;
    this.onStep = onStep;
    this.radius = 0.3;
    this.enabled = false;
    this.x = roadX(LANDMARKS.playerStart.z) + LANDMARKS.playerStart.lateral;
    this.z = LANDMARKS.playerStart.z;
    this.yaw = LANDMARKS.playerStart.yaw || 0;
    this.pitch = -0.03;
    this.vx = 0; this.vz = 0;
    this.bobPhase = 0; this.lastStepIndex = 0;
    this.bobAmp = 0;
    this.keys = new Set();
    this.touchMove = { f: 0, r: 0 };
    this.sensitivity = 0.0021;
    this.walkSpeed = 1.65;
    this.briskSpeed = 2.85;
    this.time = 0;
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();

    // optional extended walkable pockets on the right side: [zMin, zMax, latMax]
    this.zones = [
      { zMin: 6.9, zMax: 13.85, latMax: 4.3 },   // vending machine nook
      { zMin: -6.7, zMax: 3.25, latMax: 5.65 },  // shop forecourt
    ];

    this._onKeyDown = (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onBlur = () => this.keys.clear();
    this._onMouseMove = (e) => {
      if (!this.enabled || document.pointerLockElement !== this.dom) return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      this.yaw -= dx * this.sensitivity;
      this.pitch = clamp(this.pitch - dy * this.sensitivity, -1.25, 1.25);
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('mousemove', this._onMouseMove);
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) { this.keys.clear(); this.touchMove.f = 0; this.touchMove.r = 0; this.vx = 0; this.vz = 0; }
  }

  // Virtual joystick input: f in [-1, 1] (forward positive), r in [-1, 1] (right positive).
  setTouchMove(f, r) { this.touchMove.f = clamp(f, -1, 1); this.touchMove.r = clamp(r, -1, 1); }

  // Touch look drag in CSS pixels, using the same convention as mouse movement.
  addTouchLook(dx, dy, sensitivity = 0.0038) {
    if (!this.enabled) return;
    this.yaw -= dx * sensitivity;
    this.pitch = clamp(this.pitch - dy * sensitivity, -1.25, 1.25);
  }

  setLook(yaw, pitch = 0) { this.yaw = yaw; this.pitch = pitch; }

  getPose() { return { x: this.x, z: this.z, yaw: this.yaw, pitch: this.pitch }; }
  setPose(p) {
    this.x = p.x; this.z = p.z; this.yaw = p.yaw; this.pitch = p.pitch ?? 0;
    this.vx = 0; this.vz = 0; this.lastStepIndex = Math.floor(this.bobPhase / Math.PI);
    this._eyeY = null;
    this.applyCamera(0);
  }

  // R11: world height of the visible walk surface (road crown, 0.38 m gutter ditch with solid grates,
  // banks, vending apron / shop forecourt slabs) instead of a flat 0.01 outside the road.
  groundY(x, z) {
    return playerGroundY(x, z);
  }

  latMaxAt(z, lat) {
    let m = WORLD.playLatMax;
    for (const zn of this.zones) {
      if (z >= zn.zMin && z <= zn.zMax) m = Math.max(m, zn.latMax);
    }
    // prevent walking from a normal road segment sideways into a zone past its z range
    return m;
  }

  resolveColliders(px, pz) {
    const r = this.radius;
    for (const c of this.colliders) {
      if (!c || c.disabled) continue;
      const minX = c.minX - r, maxX = c.maxX + r, minZ = c.minZ - r, maxZ = c.maxZ + r;
      if (px > minX && px < maxX && pz > minZ && pz < maxZ) {
        const dxl = px - minX, dxr = maxX - px, dzl = pz - minZ, dzr = maxZ - pz;
        const m = Math.min(dxl, dxr, dzl, dzr);
        if (m === dxl) px = minX; else if (m === dxr) px = maxX; else if (m === dzl) pz = minZ; else pz = maxZ;
      }
    }
    return [px, pz];
  }

  surfaceAt(x, z) {
    const lat = x - roadX(z);
    const a = Math.abs(lat);
    if (a <= 2.12) return 'asphalt';
    if (a <= 2.62) return isGrateAt(x, z) ? 'metal' : 'concrete';
    return 'concrete';
  }

  update(dt, time) {
    this.time = time;
    const clampedDt = Math.min(dt, 0.05);
    let moving = false;

    if (this.enabled) {
      const k = this.keys;
      const keyF = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const keyR = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      let f = keyF + this.touchMove.f;
      let r = keyR + this.touchMove.r;
      const mag = Math.hypot(f, r);
      if (mag > 1) { f /= mag; r /= mag; }
      const touchMag = Math.hypot(this.touchMove.f, this.touchMove.r);
      const sprint = k.has('ShiftLeft') || k.has('ShiftRight') || touchMag > 0.92;
      const speed = sprint ? this.briskSpeed : this.walkSpeed;
      const len = Math.hypot(f, r) || 1;
      const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
      // forward for yaw: (-sin(yaw), -cos(yaw)); right: (cos(yaw), -sin(yaw))
      const tx = ((-sinY) * (f / len) + cosY * (r / len)) * speed;
      const tz = ((-cosY) * (f / len) + (-sinY) * (r / len)) * speed;
      const accel = (f !== 0 || r !== 0) ? 9 : 11;
      const a = 1 - Math.exp(-accel * clampedDt);
      this.vx = lerp(this.vx, tx, a);
      this.vz = lerp(this.vz, tz, a);
      if (Math.abs(this.vx) < 0.005) this.vx = 0;
      if (Math.abs(this.vz) < 0.005) this.vz = 0;

      const oldZ = this.z, oldX = this.x;
      // --- move along X first, then Z, applying lateral boundaries and colliders
      let nx = this.x + this.vx * clampedDt;
      let nz = this.z;
      // X move: clamp lateral to allowed range at current z
      {
        const lat = nx - roadX(nz);
        const latMax = this.latMaxAt(nz, lat);
        const cl = clamp(lat, WORLD.playLatMin, latMax);
        if (cl !== lat) { nx = roadX(nz) + cl; this.vx *= 0.2; }
      }
      [nx, nz] = this.resolveColliders(nx, nz);

      // Z move
      let mz = nz + this.vz * clampedDt;
      const zCl = clamp(mz, WORLD.playZMin, WORLD.playZMax);
      if (zCl !== mz) { mz = zCl; this.vz *= 0.2; }
      // if current lateral is beyond the normal road bound, the destination z must be inside a zone that allows it
      const curLat = nx - roadX(mz);
      if (Math.abs(curLat) > WORLD.playLatMax) {
        let ok = false;
        for (const zn of this.zones) if (mz >= zn.zMin && mz <= zn.zMax && Math.abs(curLat) <= zn.latMax) ok = true;
        if (!ok) { mz = nz; this.vz *= 0.2; }
      }
      [nx, mz] = this.resolveColliders(nx, mz);
      // final lateral clamp safety
      {
        const lat = nx - roadX(mz);
        const cl = clamp(lat, WORLD.playLatMin, this.latMaxAt(mz, lat));
        if (cl !== lat) nx = roadX(mz) + cl;
      }
      // re-resolve after clamp (colliders win)
      [nx, mz] = this.resolveColliders(nx, mz);

      const movedX = nx - oldX, movedZ = mz - oldZ;
      const moved = Math.hypot(movedX, movedZ);
      moving = moved > 0.0005;
      this.x = nx; this.z = mz;

      // --- head bob + footsteps
      const stride = sprint ? 0.92 : 0.72;
      if (moving) {
        this.bobPhase += (moved / stride) * Math.PI;
        const idx = Math.floor(this.bobPhase / Math.PI);
        if (idx !== this.lastStepIndex) {
          this.lastStepIndex = idx;
          if (this.onStep) this.onStep(this.surfaceAt(this.x, this.z), sprint ? 1.25 : 1.0);
        }
      }
      this.bobAmp = lerp(this.bobAmp, moving ? (sprint ? 1.35 : 1.0) : 0, 1 - Math.exp(-8 * clampedDt));
    } else {
      this.vx = 0; this.vz = 0;
      this.bobAmp = lerp(this.bobAmp, 0, 1 - Math.exp(-6 * clampedDt));
    }

    this.applyCamera(time);
    return moving;
  }

  applyCamera(time) {
    const gy = this.groundY(this.x, this.z);
    const stepPhase = this.bobPhase;
    const bobY = Math.sin(stepPhase * 2) * 0.021 * this.bobAmp;
    const swayX = Math.cos(stepPhase) * 0.012 * this.bobAmp;
    const breathe = Math.sin((time || 0) * 1.15) * 0.004;
    const cam = this.camera;
    cam.rotation.order = 'YXZ';
    // lateral sway applied along camera-right in world space
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    // R11: smooth the eye height over abrupt ditch/apron edges (snaps on teleport/pause).
    const targetY = gy + EYE_HEIGHT + bobY + breathe;
    if (this._eyeY == null || !this.enabled) this._eyeY = targetY;
    else {
      const prevT = this._lastEyeTime ?? (time || 0);
      const dt = clamp((time || 0) - prevT, 0.001, 0.05);
      this._eyeY = lerp(this._eyeY, targetY, 1 - Math.exp(-20 * dt));
    }
    this._lastEyeTime = time || 0;
    cam.position.set(this.x + rx * swayX, this._eyeY, this.z + rz * swayX);
    cam.rotation.y = this.yaw;
    cam.rotation.x = this.pitch + Math.cos(stepPhase * 2) * 0.0025 * this.bobAmp;
    cam.rotation.z = Math.cos(stepPhase) * 0.0035 * this.bobAmp;
  }

  get position() {
    if (!this._pos) this._pos = new THREE.Vector3();
    const cx = this.camera.position;
    return this._pos.set(cx.x, cx.y, cx.z);
  }

  get forward() {
    const cp = Math.cos(this.pitch);
    return this._fwd.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('mousemove', this._onMouseMove);
  }
}
