// TSHDWORLD Environment & Lighting Preset Library
// One data table drives sky colours, sun direction/intensity, hemisphere fill, IBL weight,
// exposure, fog and (optionally) post-processing parameters for every location.
// Scene 01 blends between 'present' (midsummer afternoon) and 'memory' (late afternoon).
// The remaining presets are ready for the house interior, school, riverside and forest scenes.

export const LIGHTING_PRESETS = {
  // Scene 01 — present day, hot midsummer afternoon (sun ~48 deg, from ahead-left)
  present: {
    sunDir: [-0.62, 0.74, 0.30], sunColor: [1.0, 0.94, 0.83],
    zenith: [0.055, 0.185, 0.52], horizon: [0.42, 0.63, 0.88], haze: [0.62, 0.76, 0.89], ground: [0.30, 0.33, 0.27],
    sunInt: 4.15, hemiInt: 0.80, envInt: 0.96, exposure: 1.03, cloudAmt: 0.34,
    fog: [0.62, 0.75, 0.88], fogDensity: 0.0024, hemiSky: 0xa6c9f5, hemiGround: 0x8f876a,
    post: { heat: 1.0, vignette: 0.30, grain: 0.022, bloom: 0.10, memory: 0.0 },
  },
  // Scene 01 — bicycle memory, late afternoon golden light (sun ~19 deg, from ahead-left)
  memory: {
    sunDir: [-0.82, 0.33, 0.47], sunColor: [1.0, 0.54, 0.25],
    zenith: [0.075, 0.12, 0.34], horizon: [0.95, 0.46, 0.22], haze: [0.92, 0.55, 0.31], ground: [0.22, 0.16, 0.115],
    sunInt: 3.7, hemiInt: 0.42, envInt: 0.58, exposure: 1.04, cloudAmt: 0.6,
    fog: [0.86, 0.54, 0.33], fogDensity: 0.0040, hemiSky: 0xf0a56e, hemiGround: 0x5e4834,
    post: { heat: 0.7, vignette: 0.44, grain: 0.022, bloom: 0.26, memory: 1.0 },
  },
  // --- presets for later locations (library, not yet wired into a scene) ---
  morning: {
    sunDir: [0.70, 0.42, -0.45], sunColor: [1.0, 0.88, 0.74],
    zenith: [0.07, 0.21, 0.52], horizon: [0.62, 0.74, 0.86], haze: [0.72, 0.80, 0.88], ground: [0.27, 0.29, 0.24],
    sunInt: 3.3, hemiInt: 0.7, envInt: 0.8, exposure: 1.02, cloudAmt: 0.5,
    fog: [0.68, 0.77, 0.86], fogDensity: 0.0032, hemiSky: 0xa9c8ee, hemiGround: 0x858064,
    post: { heat: 0.3, vignette: 0.28, grain: 0.02, bloom: 0.10, memory: 0.0 },
  },
  overcast: {
    sunDir: [-0.35, 0.86, 0.25], sunColor: [0.80, 0.84, 0.90],
    zenith: [0.26, 0.31, 0.38], horizon: [0.58, 0.62, 0.66], haze: [0.64, 0.67, 0.70], ground: [0.24, 0.25, 0.23],
    sunInt: 1.1, hemiInt: 1.05, envInt: 1.0, exposure: 1.0, cloudAmt: 1.0,
    fog: [0.64, 0.67, 0.70], fogDensity: 0.0045, hemiSky: 0xc8d0da, hemiGround: 0x777466,
    post: { heat: 0.0, vignette: 0.26, grain: 0.02, bloom: 0.08, memory: 0.0 },
  },
  dusk: {
    sunDir: [-0.72, 0.06, 0.62], sunColor: [1.0, 0.42, 0.22],
    zenith: [0.04, 0.06, 0.18], horizon: [0.62, 0.28, 0.20], haze: [0.50, 0.28, 0.24], ground: [0.10, 0.08, 0.08],
    sunInt: 1.2, hemiInt: 0.32, envInt: 0.4, exposure: 1.05, cloudAmt: 0.55,
    fog: [0.42, 0.26, 0.26], fogDensity: 0.005, hemiSky: 0x8b7fa6, hemiGround: 0x3e322c,
    post: { heat: 0.0, vignette: 0.42, grain: 0.025, bloom: 0.22, memory: 0.0 },
  },
  night: {
    sunDir: [0.30, 0.55, -0.55], sunColor: [0.62, 0.72, 0.95],
    zenith: [0.006, 0.010, 0.030], horizon: [0.030, 0.045, 0.085], haze: [0.040, 0.055, 0.085], ground: [0.02, 0.022, 0.025],
    sunInt: 0.35, hemiInt: 0.16, envInt: 0.25, exposure: 1.15, cloudAmt: 0.3,
    fog: [0.035, 0.05, 0.085], fogDensity: 0.005, hemiSky: 0x2a3a60, hemiGround: 0x15140f,
    post: { heat: 0.0, vignette: 0.45, grain: 0.03, bloom: 0.20, memory: 0.0 },
  },
};

export const PRESET_NAMES = Object.keys(LIGHTING_PRESETS);

export function lerpPreset(a, b, t) {
  const mix = (x, y) => x + (y - x) * t;
  const mix3 = (x, y) => [mix(x[0], y[0]), mix(x[1], y[1]), mix(x[2], y[2])];
  const out = {
    sunDir: mix3(a.sunDir, b.sunDir), sunColor: mix3(a.sunColor, b.sunColor),
    zenith: mix3(a.zenith, b.zenith), horizon: mix3(a.horizon, b.horizon), haze: mix3(a.haze, b.haze),
    ground: mix3(a.ground, b.ground), fog: mix3(a.fog, b.fog),
    sunInt: mix(a.sunInt, b.sunInt), hemiInt: mix(a.hemiInt, b.hemiInt), envInt: mix(a.envInt, b.envInt),
    exposure: mix(a.exposure, b.exposure), cloudAmt: mix(a.cloudAmt, b.cloudAmt), fogDensity: mix(a.fogDensity, b.fogDensity),
  };
  const l = Math.hypot(out.sunDir[0], out.sunDir[1], out.sunDir[2]) || 1;
  out.sunDir = out.sunDir.map((v) => v / l);
  return out;
}