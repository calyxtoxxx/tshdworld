// Sky dome, sun, atmosphere palettes (present afternoon / memory late-afternoon) and IBL.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { roadX } from './layout.js';

const BASE = () => (import.meta.env && import.meta.env.BASE_URL) || './';
export const DEFAULT_HDRI = 'assets/r8/sky/kloofendal_48d_partly_cloudy_puresky_2k.hdr';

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
uniform sampler2D uHdri;
uniform float uHdriMix;
uniform float uHdriRotation;
uniform float uHdriIntensity;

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

  // sun disc + multi-scale Mie-like glow (soft angular size, warm bloom around the sun)
  float sd = max(dot(dir, uSunDir), 0.0);
  vec3 sun = uSunColor * (pow(sd, 2200.0) * 26.0 + pow(sd, 420.0) * 0.55 + pow(sd, 90.0) * 0.42 + pow(sd, 14.0) * 0.20 + pow(sd, 3.5) * 0.055);
  col += sun * smoothstep(-0.05, 0.02, h);
  // warm horizon scattering toward the sun azimuth
  float sunAz = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
  col += uSunColor * pow(sunAz, 6.0) * (1.0 - smoothstep(0.0, 0.38, up)) * 0.085;

  // cumulus clouds on a virtual plane
  if (h > -0.02) {
    vec2 p = dir.xz / (max(h, 0.0) + 0.16);
    p = p * 0.9 + vec2(uTime * 0.008, uTime * 0.003);
    float base = fbm(p);
    float detail = fbm(p * 2.7 + 4.2);
    float wisp = fbm(p * 6.5 + 9.1);
    float shape = base + detail * 0.24 + wisp * 0.06;
    float cov = smoothstep(0.66 - uCloudAmt * 0.22, 0.86, shape);
    // cheap self-shadowing: compare density along sun direction
    vec2 so = normalize(uSunDir.xz) * 0.12;
    float base2 = fbm(p + so);
    float lit = clamp(0.60 + (shape - (base2 + detail * 0.18)) * 3.4, 0.0, 1.0);
    // bright silver-lining rim where cloud edges face the sun
    float rim = smoothstep(0.50, 0.70, shape) * (1.0 - smoothstep(0.72, 0.90, shape));
    vec3 cloudShadow = mix(uHaze * 0.70, uHorizon * 0.86, 0.45);
    vec3 cloudLit = mix(vec3(1.0), uSunColor * 1.08, 0.32 * (1.0 - uMemory * 0.4)) * (0.78 + 0.30 * lit) + vec3(0.06) * rim;
    vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(lit * 0.85 + rim * 0.35 + 0.18, 0.0, 1.0));
    float cloudFade = smoothstep(0.0, 0.14, h);
    col = mix(col, cloudCol, cov * 0.88 * cloudFade);
    // thin high haze layer near the horizon for aerial perspective
    col = mix(col, uHaze, (1.0 - smoothstep(0.0, 0.22, h)) * 0.62);
  }
  // below horizon: ground bounce colour
  col = mix(col, uGround, smoothstep(0.0, -0.12, h));
  // R8: CC0 HDRI sky for present daylight, cross-fading back to procedural golden-hour sky for memory.
  if (uHdriMix > 0.001) {
    vec3 d = normalize(vDir);
    float c = cos(uHdriRotation), s = sin(uHdriRotation);
    vec3 rd = vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
    vec2 uv = vec2(atan(rd.z, rd.x) * 0.15915494309 + 0.5, asin(clamp(rd.y, -1.0, 1.0)) * 0.31830988618 + 0.5);
    vec3 hdri = texture2D(uHdri, uv).rgb * uHdriIntensity;
    col = mix(col, hdri, clamp(uHdriMix, 0.0, 1.0));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

import { LIGHTING_PRESETS } from '../library/environment.js';
export const PALETTES = LIGHTING_PRESETS;

const lerp = (a, b, t) => a + (b - a) * t;
function lerpRGB(out, a, b, t) { out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t); return out; }
function toVec3(v, arr) { v.set(arr[0], arr[1], arr[2]); return v; }

export function createSky(scene, renderer, { shadows = true, shadowMapSize = 4096, followShadow = false, shadowExtent = 30 } = {}) {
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
    uHdri: { value: null },
    uHdriMix: { value: 0.0 },
    uHdriRotation: { value: -1.8419 },
    uHdriIntensity: { value: 0.75 },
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
    sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    const c = sun.shadow.camera;
    // Desktop: cover the whole playable corridor (z -78..+42, x -45..+40) so House C, the yards and the far
    // tree line receive real sun shadows too. R13 mobile (followShadow): a tight box that tracks the player
    // ahead of the camera — sharper texels at a smaller map size, and distant casters are frustum-culled from
    // the shadow pass (hundreds of draw calls / ~1M tris saved per frame on phones).
    if (followShadow) {
      c.left = -shadowExtent; c.right = shadowExtent; c.top = shadowExtent; c.bottom = -shadowExtent; c.near = 1; c.far = 250;
    } else {
      c.left = -58; c.right = 58; c.top = 60; c.bottom = -60; c.near = 1; c.far = 250;
    }
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.045;
    sun.shadow.radius = 4.5;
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
  let envHDRT = null;
  let hdriTex = null;
  const useHdriEnv = () => !!hdriTex && presentName === 'present' && targetBlend === 0;
  function refreshEnv() {
    const old = envRT;
    envRT = pmrem.fromScene(envScene, 0.02, 0.1, 50);
    if (useHdriEnv()) {
      if (!envHDRT) envHDRT = pmrem.fromEquirectangular(hdriTex);
      scene.environment = envHDRT.texture;
    } else {
      scene.environment = envRT.texture;
    }
    if (old) old.dispose();
  }
  async function loadHDRI(url = DEFAULT_HDRI, { rotation = -1.8419, backgroundIntensity = 0.75 } = {}) {
    try {
      const loader = new HDRLoader();
      loader.setDataType(THREE.HalfFloatType);
      const tex = await loader.loadAsync(BASE() + url);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.LinearSRGBColorSpace;
      hdriTex = tex;
      if (envHDRT) { envHDRT.dispose(); envHDRT = null; }
      envHDRT = pmrem.fromEquirectangular(tex);
      uniforms.uHdri.value = tex;
      uniforms.uHdriRotation.value = rotation;
      uniforms.uHdriIntensity.value = backgroundIntensity;
      scene.environmentRotation.set(0, rotation, 0);
      applyBlend(blend);
      refreshEnv();
      return true;
    } catch (e) {
      console.warn('[sky] HDRI sky unavailable, keeping procedural sky', e && e.message);
      return false;
    }
  }

  const cur = {
    sunDir: new THREE.Vector3(), sunColor: new THREE.Color(), zenith: new THREE.Color(), horizon: new THREE.Color(),
    haze: new THREE.Color(), ground: new THREE.Color(), fog: new THREE.Color(), hemiSky: new THREE.Color(), hemiGround: new THREE.Color(),
    post: { heat: 0.6, vignette: 0.22, grain: 0.015, bloom: 0.06, memory: 0 },
  };
  const tmpA = new THREE.Color(), tmpB = new THREE.Color();
  let blend = 0;
  let targetBlend = 0;
  let presentName = 'present';
  let presetB = LIGHTING_PRESETS.memory;
  const present = () => LIGHTING_PRESETS[presentName] || LIGHTING_PRESETS.present;

  function applyBlend(m) {
    const a = present(), b = presetB;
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
    const hdriOn = !!hdriTex && presentName === 'present';
    uniforms.uHdriMix.value = hdriOn ? Math.max(0, 1 - m) : 0;
    uniforms.uCloudAmt.value = lerp(a.cloudAmt, b.cloudAmt, m);

    sun.color.copy(cur.sunColor);
    sun.intensity = lerp(a.sunInt, b.sunInt, m);
    sun.position.copy(sunTarget.position).addScaledVector(cur.sunDir, 128);
    if (sun.shadow) sun.shadow.radius = lerp(a.shadowRadius ?? 4, b.shadowRadius ?? 4, m);
    hemi.color.copy(cur.hemiSky); hemi.groundColor.copy(cur.hemiGround);
    const hs = a.hdri || {};
    const hemiScale = hdriOn ? lerp(hs.hemiScale ?? 1, 1, m) : 1;
    const envScale = hdriOn ? lerp(hs.envScale ?? 1, 1, m) : 1;
    hemi.intensity = lerp(a.hemiInt, b.hemiInt, m) * hemiScale;
    scene.environmentIntensity = lerp(a.envInt, b.envInt, m) * envScale;
    renderer.toneMappingExposure = lerp(a.exposure, b.exposure, m);
    fog.color.copy(cur.fog);
    fog.density = lerp(a.fogDensity, b.fogDensity, m);
    const pa = a.post || {}, pb = b.post || {};
    cur.post.heat = lerp(pa.heat ?? 1, pb.heat ?? 1, m);
    cur.post.vignette = lerp(pa.vignette ?? 0.30, pb.vignette ?? 0.44, m);
    cur.post.grain = lerp(pa.grain ?? 0.02, pb.grain ?? 0.02, m);
    cur.post.bloom = lerp(pa.bloom ?? 0.10, pb.bloom ?? 0.26, m);
    cur.post.memory = m;
  }
  applyBlend(0);
  refreshEnv();

  return {
    mesh, sun, hemi, fog, uniforms, sunDir: cur.sunDir,
    loadHDRI, get hdriLoaded() { return !!hdriTex; },
    get post() { return cur.post; },
    get blend() { return blend; },
    setMemoryTarget(v) { presetB = LIGHTING_PRESETS.memory; targetBlend = v; },
    snapMemory(v) { presetB = LIGHTING_PRESETS.memory; blend = targetBlend = v; applyBlend(v); refreshEnv(); },
    // R4: switch the present-day preset (e.g. lighting candidates) without touching memory blending.
    setPresentPreset(name) {
      if (!LIGHTING_PRESETS[name]) return false;
      presentName = name; applyBlend(blend); refreshEnv(); return true;
    },
    get presentPresetName() { return presentName; },
    // Generic preset API for later scenes: blend from one named preset to another.
    setPresets(fromName, toName, { blend: b0 = 0, snap = false, target = null } = {}) {
      if (LIGHTING_PRESETS[fromName]) presentName = fromName;
      presetB = LIGHTING_PRESETS[toName] || LIGHTING_PRESETS.memory;
      blend = b0; targetBlend = target == null ? 0 : target;
      applyBlend(blend); refreshEnv();
    },
    snapPreset(name) {
      if (LIGHTING_PRESETS[name]) { presentName = name; presetB = LIGHTING_PRESETS[name]; }
      blend = targetBlend = 0; applyBlend(0); refreshEnv();
    },
    get currentPresets() { return { from: present(), to: presetB }; },
    update(camera, time, dt) {
      uniforms.uTime.value = time;
      mesh.position.copy(camera.position);
      if (followShadow && sun.shadow) {
        // R13 mobile: shadow box follows the camera (projected ahead, snapped to 0.5 m to curb texel swimming)
        const yaw = camera.rotation.y;
        const tx = Math.round((camera.position.x - Math.sin(yaw) * 9) * 2) * 0.5;
        const tz = Math.round((camera.position.z - Math.cos(yaw) * 9) * 2) * 0.5;
        if (tx !== sunTarget.position.x || tz !== sunTarget.position.z) {
          sunTarget.position.set(tx, 0, tz);
          sun.position.copy(sunTarget.position).addScaledVector(cur.sunDir, 128);
          sunTarget.updateMatrixWorld();
        }
      }
      if (Math.abs(blend - targetBlend) > 0.0005) {
        blend += (targetBlend - blend) * Math.min(1, dt * 1.6);
        applyBlend(blend);
      }
    },
    refreshEnv,
  };
}
