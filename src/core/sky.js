// Sky dome, sun, atmosphere palettes (present afternoon / memory late-afternoon) and IBL.
import * as THREE from 'three';
import { roadX } from './layout.js';

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // force to far plane
}`;

const SKY_FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uHaze;
uniform vec3 uGround;
uniform float uTime;
uniform float uMemory;
uniform float uCloudAmt;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = rot * p * 2.03 + 11.7; a *= 0.5; }
  return s;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  float up = clamp(h, 0.0, 1.0);
  // vertical gradient, slightly brighter toward horizon
  vec3 col = mix(uHorizon, uZenith, pow(up, 0.52));

  // sun disc + glow (HDR values)
  float sd = max(dot(dir, uSunDir), 0.0);
  vec3 sun = uSunColor * (pow(sd, 2400.0) * 60.0 + pow(sd, 180.0) * 0.9 + pow(sd, 16.0) * 0.16 + pow(sd, 4.0) * 0.035);
  col += sun * smoothstep(-0.05, 0.02, h);

  // cumulus clouds on a virtual plane
  if (h > -0.02) {
    vec2 p = dir.xz / (max(h, 0.0) + 0.16);
    p = p * 0.9 + vec2(uTime * 0.008, uTime * 0.003);
    float base = fbm(p);
    float detail = fbm(p * 2.7 + 4.2);
    float cov = smoothstep(0.60 - uCloudAmt * 0.14, 0.82, base + detail * 0.20);
    float dens = smoothstep(0.5, 0.95, base * 0.15 + detail * 0.85);
    // cheap self-shadowing: compare density along sun direction
    vec2 so = normalize(uSunDir.xz) * 0.12;
    float base2 = fbm(p + so);
    float lit = clamp(0.62 + (base - base2) * 3.2, 0.0, 1.0);
    vec3 cloudShadow = mix(uHaze * 0.62, uHorizon * 0.8, 0.4);
    vec3 cloudLit = mix(vec3(1.0), uSunColor * 1.15, 0.35 * (1.0 - uMemory * 0.4)) * (0.72 + 0.38 * lit);
    vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(lit + 0.25, 0.0, 1.0));
    col = mix(col, cloudCol, cov * 0.90 * smoothstep(0.0, 0.11, h));
    // horizon haze band
    col = mix(col, uHaze, (1.0 - smoothstep(0.0, 0.16, h)) * 0.58);
  }
  // below horizon: ground bounce colour
  col = mix(col, uGround, smoothstep(0.0, -0.12, h));
  gl_FragColor = vec4(col, 1.0);
}`;

import { LIGHTING_PRESETS } from '../library/environment.js';
export const PALETTES = LIGHTING_PRESETS;

const lerp = (a, b, t) => a + (b - a) * t;
function lerpRGB(out, a, b, t) { out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t); return out; }
function toVec3(v, arr) { v.set(arr[0], arr[1], arr[2]); return v; }

export function createSky(scene, renderer, { shadows = true } = {}) {
  const geo = new THREE.SphereGeometry(1, 48, 24);
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uZenith: { value: new THREE.Color(0.1, 0.25, 0.6) },
    uHorizon: { value: new THREE.Color(0.6, 0.78, 0.94) },
    uHaze: { value: new THREE.Color(0.7, 0.82, 0.93) },
    uGround: { value: new THREE.Color(0.33, 0.36, 0.30) },
    uTime: { value: 0 },
    uMemory: { value: 0 },
    uCloudAmt: { value: 0.55 },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms,
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  scene.add(mesh);

  // Sun
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.5);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const c = sun.shadow.camera;
    // Cover the whole playable corridor (z -78..+42, x -45..+40) so House C, the yards and the far
    // tree line receive real sun shadows too (earlier frustum stopped around z=-28).
    c.left = -58; c.right = 58; c.top = 60; c.bottom = -60; c.near = 1; c.far = 250;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.045;
  }
  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(roadX(-16), 0, -15);
  scene.add(sunTarget);
  sun.target = sunTarget;
  scene.add(sun);

  const hemi = new THREE.HemisphereLight(0x9dc4f5, 0x6d7355, 0.55);
  scene.add(hemi);

  const fog = new THREE.FogExp2(0xabc8e6, 0.0036);
  scene.fog = fog;
  scene.background = null;

  // Environment map rendered from the same sky material
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(geo, mat);
  envSky.frustumCulled = false;
  envScene.add(envSky);
  let envRT = null;
  function refreshEnv() {
    const old = envRT;
    envRT = pmrem.fromScene(envScene, 0.02, 0.1, 50);
    scene.environment = envRT.texture;
    if (old) old.dispose();
  }

  const cur = {
    sunDir: new THREE.Vector3(), sunColor: new THREE.Color(), zenith: new THREE.Color(), horizon: new THREE.Color(),
    haze: new THREE.Color(), ground: new THREE.Color(), fog: new THREE.Color(), hemiSky: new THREE.Color(), hemiGround: new THREE.Color(),
  };
  const tmpA = new THREE.Color(), tmpB = new THREE.Color();
  let blend = 0;
  let targetBlend = 0;
  let presetA = LIGHTING_PRESETS.present, presetB = LIGHTING_PRESETS.memory;

  function applyBlend(m) {
    const a = presetA, b = presetB;
    toVec3(cur.sunDir, a.sunDir); tmpA.setRGB(...b.sunDir); tmpB.copy(cur.sunDir);
    cur.sunDir.lerp(new THREE.Vector3(...b.sunDir), m).normalize();
    lerpRGB([0], [0], [0], 0);
    cur.sunColor.setRGB(a.sunColor[0], a.sunColor[1], a.sunColor[2]).lerp(tmpA.setRGB(b.sunColor[0], b.sunColor[1], b.sunColor[2]), m);
    cur.zenith.setRGB(a.zenith[0], a.zenith[1], a.zenith[2]).lerp(tmpA.setRGB(b.zenith[0], b.zenith[1], b.zenith[2]), m);
    cur.horizon.setRGB(a.horizon[0], a.horizon[1], a.horizon[2]).lerp(tmpA.setRGB(b.horizon[0], b.horizon[1], b.horizon[2]), m);
    cur.haze.setRGB(a.haze[0], a.haze[1], a.haze[2]).lerp(tmpA.setRGB(b.haze[0], b.haze[1], b.haze[2]), m);
    cur.ground.setRGB(a.ground[0], a.ground[1], a.ground[2]).lerp(tmpA.setRGB(b.ground[0], b.ground[1], b.ground[2]), m);
    cur.fog.setRGB(a.fog[0], a.fog[1], a.fog[2]).lerp(tmpA.setRGB(b.fog[0], b.fog[1], b.fog[2]), m);
    cur.hemiSky.set(a.hemiSky).lerp(tmpA.set(b.hemiSky), m);
    cur.hemiGround.set(a.hemiGround).lerp(tmpA.set(b.hemiGround), m);

    uniforms.uSunDir.value.copy(cur.sunDir);
    uniforms.uSunColor.value.copy(cur.sunColor);
    uniforms.uZenith.value.copy(cur.zenith);
    uniforms.uHorizon.value.copy(cur.horizon);
    uniforms.uHaze.value.copy(cur.haze);
    uniforms.uGround.value.copy(cur.ground);
    uniforms.uMemory.value = m;
    uniforms.uCloudAmt.value = lerp(a.cloudAmt, b.cloudAmt, m);

    sun.color.copy(cur.sunColor);
    sun.intensity = lerp(a.sunInt, b.sunInt, m);
    sun.position.copy(sunTarget.position).addScaledVector(cur.sunDir, 128);
    hemi.color.copy(cur.hemiSky); hemi.groundColor.copy(cur.hemiGround);
    hemi.intensity = lerp(a.hemiInt, b.hemiInt, m);
    scene.environmentIntensity = lerp(a.envInt, b.envInt, m);
    renderer.toneMappingExposure = lerp(a.exposure, b.exposure, m);
    fog.color.copy(cur.fog);
    fog.density = lerp(a.fogDensity, b.fogDensity, m);
  }
  applyBlend(0);
  refreshEnv();

  return {
    mesh, sun, hemi, fog, uniforms, sunDir: cur.sunDir,
    get blend() { return blend; },
    setMemoryTarget(v) { presetA = LIGHTING_PRESETS.present; presetB = LIGHTING_PRESETS.memory; targetBlend = v; },
    snapMemory(v) { presetA = LIGHTING_PRESETS.present; presetB = LIGHTING_PRESETS.memory; blend = targetBlend = v; applyBlend(v); refreshEnv(); },
    // Generic preset API for later scenes: blend from one named preset to another.
    setPresets(fromName, toName, { blend: b0 = 0, snap = false, target = null } = {}) {
      presetA = LIGHTING_PRESETS[fromName] || LIGHTING_PRESETS.present;
      presetB = LIGHTING_PRESETS[toName] || LIGHTING_PRESETS.memory;
      blend = b0; targetBlend = target == null ? 0 : target;
      applyBlend(blend); refreshEnv();
    },
    snapPreset(name) {
      const p = LIGHTING_PRESETS[name] || LIGHTING_PRESETS.present;
      presetA = presetB = p; blend = targetBlend = 0; applyBlend(0); refreshEnv();
    },
    get currentPresets() { return { from: presetA, to: presetB }; },
    update(camera, time, dt) {
      uniforms.uTime.value = time;
      mesh.position.copy(camera.position);
      if (Math.abs(blend - targetBlend) > 0.0005) {
        blend += (targetBlend - blend) * Math.min(1, dt * 1.6);
        applyBlend(blend);
      }
    },
    refreshEnv,
  };
}
