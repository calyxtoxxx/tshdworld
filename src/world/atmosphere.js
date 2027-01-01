// R12: airborne atmosphere. A camera-following volume of sunlit dust motes, pollen and drifting
// seeds rendered as soft GPU points. This is the single cheapest "make it real" cue in summer
// daylight: every real outdoor frame has particulate drifting through it. Points live in one
// BufferGeometry, drift with the prevailing wind, sway individually, sink slowly (seeds) and wrap
// seamlessly in a box centred on the camera so walking never reveals the volume edge.
import * as THREE from 'three';

const VERT = /* glsl */`
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uWind;
uniform float uPixelPerWorld; // drawing-buffer height / (2 * tan(fov/2)) for perspective point sizing
attribute vec3 aSeed;         // x: phase 0..1, y: class (0 dust, 1 seed), z: speed factor 0..1
varying float vAlpha;
varying float vClass;

void main() {
  float ph = aSeed.x * 6.2831853;
  float cls = aSeed.y;
  float sp = aSeed.z;
  vec3 p = position;

  // prevailing-wind drift with per-particle speed variation
  p += uWind * (uTime * (0.45 + 0.75 * sp));
  // individual sway (different rates per axis so no two particles sync)
  vec3 sway = vec3(
    sin(uTime * (0.55 + 0.5 * sp) + ph),
    sin(uTime * (0.40 + 0.35 * sp) + ph * 1.71),
    cos(uTime * (0.48 + 0.42 * sp) + ph * 1.31)
  );
  p += sway * (0.28 + 0.55 * cls);
  // seeds float down slowly, dust sinks almost imperceptibly
  p.y -= uTime * (0.055 + 0.075 * cls * sp);

  // wrap seamlessly in a box around the camera
  vec3 box = vec3(16.0, 8.0, 16.0);
  vec3 rel = mod(p - uCamPos + box * 0.5, box) - box * 0.5;

  // fade near the wrap boundary so particles never pop in/out
  vec3 f = 1.0 - smoothstep(vec3(0.30), vec3(0.495), abs(rel / box));
  vAlpha = f.x * f.y * f.z;
  vClass = cls;

  vec4 mv = modelViewMatrix * vec4(uCamPos + rel, 1.0);
  float dist = max(0.35, -mv.z);
  // dust ~1.4-2.2 cm, seeds ~2.8-3.6 cm across — small glints, never orbs
  float size = mix(0.014, 0.022, aSeed.x) + cls * 0.014;
  gl_PointSize = clamp(size * uPixelPerWorld / dist, 1.0, 26.0);
  // distant sub-pixel motes fade out instead of aliasing into fireflies
  vAlpha *= smoothstep(1.0, 2.2, gl_PointSize);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
precision highp float;
uniform float uOpacity;
varying float vAlpha;
varying float vClass;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  // soft irregular disc: dust is a faint puff, seeds are slightly denser blobs
  float a = smoothstep(0.5, 0.10 + 0.18 * vClass, d);
  vec3 col = mix(vec3(1.0, 0.972, 0.918), vec3(0.96, 0.93, 0.84), vClass);
  gl_FragColor = vec4(col, a * uOpacity * vAlpha * (1.0 - 0.22 * vClass));
  if (gl_FragColor.a < 0.004) discard;
}`;

export function createAtmosphere(scene, { count = 480 } = {}) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 3);
  let rs = 1234567;
  const rnd = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x7fffffff; };
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rnd() - 0.5) * 16; pos[i * 3 + 1] = rnd() * 8; pos[i * 3 + 2] = (rnd() - 0.5) * 16;
    seed[i * 3] = rnd();
    // 12% of particles are the larger seeds / fluff
    seed[i * 3 + 1] = rnd() < 0.08 ? 1 : 0;
    seed[i * 3 + 2] = rnd();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));

  const uniforms = {
    uTime: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
    uWind: { value: new THREE.Vector3(0.9, 0.12, 0.55) }, // gentle summer breeze along the road
    uOpacity: { value: 0.42 },
    uPixelPerWorld: { value: 900 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.NormalBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 4;
  scene.add(points);

  let time = 0;
  return {
    points,
    update(dt, camera) {
      if (!points.visible) return;
      time += dt;
      uniforms.uTime.value = time;
      uniforms.uCamPos.value.copy(camera.position);
      // point size stays perspective-correct through resize (world-size points, not pixels)
      const h = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 1080;
      uniforms.uPixelPerWorld.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
    },
    setWind(x, y, z) { uniforms.uWind.value.set(x, y, z); },
    setOpacity(v) { uniforms.uOpacity.value = v; },
    setEnabled(on) { points.visible = !!on; },
    dispose() { scene.remove(points); geo.dispose(); mat.dispose(); },
  };
}