// Post-processing chain: HDR render (MSAA) -> GTAO ambient occlusion (R12, quality-gated) ->
// subtle bloom -> grade pass (lens distortion, chromatic aberration, heat shimmer, vignette, grain,
// memory warmth) -> OutputPass (ACES tone mapping + sRGB).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { GTAOPass } from './gtao/GTAOPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uHeat: { value: 1.0 },
    uVignette: { value: 0.3 },
    uGrain: { value: 0.022 },
    uMemory: { value: 0.0 },
    uFlash: { value: 0.0 },
    uAspect: { value: 16 / 9 },
    uCA: { value: 0.0022 },       // radial chromatic aberration strength
    uDistort: { value: -0.020 },  // mild wide-lens barrel distortion
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime, uHeat, uVignette, uGrain, uMemory, uFlash, uAspect, uCA, uDistort;
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.31, 289.17))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }

    void main() {
      // --- lens signature: mild barrel distortion (wide 62-degree view), then radial
      // chromatic aberration that grows toward the frame edge, like a real photographic lens
      vec2 uv = vUv;
      vec2 cc = vUv - 0.5;
      float r2 = dot(cc, cc);
      uv = 0.5 + cc * (1.0 + uDistort * r2);
      // --- heat shimmer: thin columns of rising haze in the mid-distance band above hot asphalt
      float colId = floor(uv.x * 34.0);
      float colMask = smoothstep(0.35, 0.75, noise(vec2(colId * 3.71, 1.3)));
      float band = smoothstep(0.30, 0.44, uv.y) * (1.0 - smoothstep(0.46, 0.63, uv.y));
      float t = uTime;
      float n1 = noise(vec2(uv.x * 90.0 + colId * 7.0, uv.y * 130.0 - t * 3.4)) - 0.5;
      float n2 = noise(vec2(uv.x * 55.0 - colId * 3.0, uv.y * 90.0 - t * 2.1 + 5.0)) - 0.5;
      float sh = band * colMask * uHeat;
      uv.x += n1 * sh * 0.0026;
      uv.y += n2 * sh * 0.0014;

      vec2 caOff = cc * (uCA * r2 * 2.0);
      vec3 col;
      col.r = texture2D(tDiffuse, clamp(uv + caOff, 0.0, 1.0)).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, clamp(uv - caOff, 0.0, 1.0)).b;

      // --- memory warmth (linear space): gentle amber bias + lifted warm shadows
      vec3 warmTint = vec3(1.06, 0.945, 0.82);
      col = mix(col, col * warmTint + vec3(0.010, 0.0045, 0.001), uMemory);
      // slightly lift mid-tones in memory, soften contrast
      col = mix(col, pow(max(col, 0.0), vec3(0.94)) * 0.96, uMemory * 0.55);

      // --- R10 photographic look (present daylight): linear-light contrast around 18% grey,
      // restrained saturation and a cool-shadow / warm-highlight split tone. Memory keeps its own grade.
      float look = 1.0 - 0.62 * uMemory;
      float lum0 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum0), col, mix(1.0, 1.05, look));
      col = pow(max(col, 0.0) / 0.18, vec3(1.0 + 0.085 * look)) * 0.18;
      col += vec3(0.0018, 0.0022, 0.0030) * look; // gentle shadow fill (keeps shaded eaves readable)
      vec3 splitTone = mix(vec3(0.93, 0.985, 1.075), vec3(1.035, 1.0, 0.95), smoothstep(0.012, 0.55, lum0));
      col *= mix(vec3(1.0), splitTone, look);

      // --- soft radial vignette
      vec2 q = (vUv - 0.5) * vec2(min(1.0, uAspect / 1.6), 1.0);
      float v = smoothstep(0.28, 0.86, length(q));
      col *= 1.0 - v * (uVignette + 0.10 * uMemory);

      // --- memory entry flash (warm bloom from frame centre)
      col += uFlash * vec3(1.0, 0.82, 0.62) * (0.55 + 0.45 * (1.0 - length(q)));

      // --- very fine film grain (subtle, luminance-weighted)
      float g = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 91.7) - 0.5;
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col += g * uGrain * (0.35 + smoothstep(0.0, 0.7, lum) * 0.9);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export function createPostFX(renderer, scene, camera, { samples = 4 } = {}) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), {
    type: THREE.HalfFloatType, samples,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
  });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // R12: ground-truth ambient occlusion (GTAO, vendored from three r187 — r188 removed the classic
  // postprocessing pass). Renders its own normal+depth, denoises, and multiplies AO into the beauty
  // buffer. Runs at half resolution to keep the two extra scene renders affordable; quality presets
  // enable it on desktop Auto/High only.
  const gtao = new GTAOPass(scene, camera, size.x, size.y, undefined,
    { radius: 0.62, distanceExponent: 1.35, thickness: 1.0, scale: 1.5, samples: 16, screenSpaceRadius: false, distanceFallOff: 1.0 },
    { radius: 8, rings: 2, samples: 16, lumaPhi: 10, depthPhi: 2, normalPhi: 3 });
  gtao.blendIntensity = 0.9;
  const gtaoSetSize = gtao.setSize.bind(gtao);
  gtao.setSize = (w, h) => gtaoSetSize(Math.max(2, Math.floor(w / 2)), Math.max(2, Math.floor(h / 2)));
  gtao.setSize(size.x, size.y);
  gtao.enabled = false;
  composer.addPass(gtao);

  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.10, 0.5, 1.05);
  composer.addPass(bloom);

  const grade = new ShaderPass(GradeShader);
  grade.uniforms.uAspect.value = window.innerWidth / window.innerHeight;
  composer.addPass(grade);

  // R8: subpixel morphological anti-aliasing in linear light before the tone-map/output pass.
  const smaa = new SMAAPass();
  composer.addPass(smaa);

  const output = new OutputPass();
  composer.addPass(output);

  const baseBloom = 0.10;

  return {
    composer, bloom, grade, smaa, gtao, renderPass,
    uniforms: grade.uniforms,
    setAO(on) { gtao.enabled = !!on; },
    get aoEnabled() { return gtao.enabled; },
    render(time, dt, { memory = 0, flash = 0, heat = 1, post = null } = {}) {
      grade.uniforms.uTime.value = time;
      grade.uniforms.uMemory.value = memory;
      grade.uniforms.uFlash.value = flash;
      grade.uniforms.uHeat.value = post ? post.heat : heat;
      grade.uniforms.uVignette.value = post ? post.vignette : 0.30 + 0.14 * memory;
      grade.uniforms.uGrain.value = post ? post.grain : 0.022;
      bloom.strength = post ? post.bloom : baseBloom + 0.16 * memory;
      composer.render(dt);
    },
    setSize(w, h) {
      const pr = renderer.getPixelRatio();
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloom.resolution.set(w * pr, h * pr);
      grade.uniforms.uAspect.value = w / h;
    },
  };
}
