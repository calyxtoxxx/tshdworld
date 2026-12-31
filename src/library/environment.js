// TSHDWORLD Environment & Lighting Preset Library
// One data table drives sky colours, sun direction/intensity, hemisphere fill, IBL weight,
// exposure, fog and (optionally) post-processing parameters for every location.
// Scene 01 blends between 'present' (summer daylight) and 'memory' (late afternoon).

export const LIGHTING_PRESETS = {
  // Scene 01 — present day. R4 selected candidate A (soft late-morning summer daylight) with slightly raised
  // cloud cover and a softer 5.0 shadow radius; see docs/r4/05-lighting.md for the A/B/C study.
  present: {
    // R8: aligned to the HDRI sun (brightest pixel direction after sky rotation -1.8419 rad; elevation 47.9 deg).
    sunDir: [-0.5108, 0.742, 0.4336], sunColor: [1.0, 0.935, 0.845],
    zenith: [0.08, 0.215, 0.52], horizon: [0.51, 0.675, 0.855], haze: [0.69, 0.79, 0.895], ground: [0.34, 0.36, 0.29],
    // R7 photographic balance: stronger directional key / lower ambient fill, less haze and less post-processing.
    // Controlled against R6 with fixed cameras (docs/r7/experiments/look2): preserves readable shadow detail
    // while giving eaves, roof relief and ground contact real directional shape.
    // R9 photometric rebalance (docs/r9 light ladder L2-L5): the old 3.0/0.78/0.96 mix put ~70% of verge
    // luminance into ambient fill, erasing the sun story. Sun-dominant mix: lit ground p95 0.61 -> 0.77,
    // zero clipped pixels, shadow detail preserved (region probes in docs/r9/r8_baseline vs L5_exp13).
    // R10 photographic rebalance: pull exposure out of the R9 highlight-stacked range, restore key-to-fill
    // separation, cool the haze and let the grade carry contrast. Keeps zero clipping with richer shadows.
    sunInt: 8.4, hemiInt: 0.47, envInt: 0.55, exposure: 1.24, cloudAmt: 0.34,
    fog: [0.63, 0.74, 0.86], fogDensity: 0.0010, hemiSky: 0xb3cff2, hemiGround: 0x7f8068,
    shadowRadius: 3.2, sunSoft: 1.0,
    // R8: real HDR sky/IBL replaces the procedural sky in present daylight; these scale the procedurally-tuned
    // preset down to the measured HDRI exposure so the image does not blow out. Memory still uses procedural sky.
    hdri: { envScale: 0.60, hemiScale: 0.64 },
    post: { heat: 0.18, vignette: 0.20, grain: 0.004, bloom: 0.035, memory: 0.0 },
  },
  // Scene 01 — bicycle memory, late afternoon golden light (sun ~19 deg, from ahead-left)
  memory: {
    sunDir: [-0.82, 0.33, 0.47], sunColor: [1.0, 0.54, 0.25],
    zenith: [0.075, 0.12, 0.34], horizon: [0.95, 0.46, 0.22], haze: [0.92, 0.55, 0.31], ground: [0.22, 0.16, 0.115],
    sunInt: 3.1, hemiInt: 0.55, envInt: 0.66, exposure: 1.04, cloudAmt: 0.6,
    fog: [0.86, 0.54, 0.33], fogDensity: 0.0040, hemiSky: 0xf0a56e, hemiGround: 0x5e4834,
    shadowRadius: 5.0, sunSoft: 1.0,
    post: { heat: 0.7, vignette: 0.42, grain: 0.020, bloom: 0.24, memory: 1.0 },
  },
  // R4 lighting investigation candidates (evaluated side by side; see docs/r4/05-lighting.md)
  r4_soft_morning: {
    sunDir: [-0.45, 0.80, 0.38], sunColor: [1.0, 0.955, 0.88],
    zenith: [0.075, 0.21, 0.52], horizon: [0.50, 0.67, 0.86], haze: [0.68, 0.79, 0.90], ground: [0.34, 0.36, 0.29],
    sunInt: 2.7, hemiInt: 1.05, envInt: 1.12, exposure: 1.0, cloudAmt: 0.30,
    fog: [0.66, 0.78, 0.89], fogDensity: 0.0026, hemiSky: 0xb4d0f2, hemiGround: 0x8d8a70,
    shadowRadius: 4.5, sunSoft: 1.0,
    post: { heat: 0.8, vignette: 0.24, grain: 0.016, bloom: 0.07, memory: 0.0 },
  },
  r4_clouded: {
    sunDir: [-0.52, 0.70, 0.48], sunColor: [1.0, 0.95, 0.89],
    zenith: [0.12, 0.24, 0.47], horizon: [0.56, 0.68, 0.82], haze: [0.70, 0.79, 0.87], ground: [0.33, 0.35, 0.30],
    sunInt: 1.85, hemiInt: 1.35, envInt: 1.30, exposure: 1.05, cloudAmt: 0.52,
    fog: [0.70, 0.79, 0.86], fogDensity: 0.0028, hemiSky: 0xbdd2ea, hemiGround: 0x8a8975,
    shadowRadius: 7.5, sunSoft: 1.0,
    post: { heat: 0.5, vignette: 0.22, grain: 0.015, bloom: 0.06, memory: 0.0 },
  },
  r4_haze: {
    sunDir: [-0.68, 0.62, 0.38], sunColor: [1.0, 0.89, 0.74],
    zenith: [0.10, 0.20, 0.42], horizon: [0.60, 0.68, 0.78], haze: [0.76, 0.78, 0.80], ground: [0.32, 0.32, 0.27],
    sunInt: 2.15, hemiInt: 1.25, envInt: 1.20, exposure: 1.02, cloudAmt: 0.42,
    fog: [0.72, 0.77, 0.82], fogDensity: 0.0036, hemiSky: 0xc2d0e4, hemiGround: 0x8d8872,
    shadowRadius: 6.0, sunSoft: 1.0,
    post: { heat: 0.9, vignette: 0.24, grain: 0.016, bloom: 0.08, memory: 0.0 },
  },
  // --- presets for later locations (library, not yet wired into a scene) ---
  morning: {
    sunDir: [0.70, 0.42, -0.45], sunColor: [1.0, 0.88, 0.74],
    zenith: [0.07, 0.21, 0.52], horizon: [0.62, 0.74, 0.86], haze: [0.72, 0.80, 0.88], ground: [0.27, 0.29, 0.24],
    sunInt: 3.3, hemiInt: 0.7, envInt: 0.8, exposure: 1.02, cloudAmt: 0.5,
    fog: [0.68, 0.77, 0.86], fogDensity: 0.0032, hemiSky: 0xa9c8ee, hemiGround: 0x858064,
    shadowRadius: 4.0, sunSoft: 1.0,
    post: { heat: 0.3, vignette: 0.28, grain: 0.02, bloom: 0.10, memory: 0.0 },
  },
  overcast: {
    sunDir: [-0.35, 0.86, 0.25], sunColor: [0.80, 0.84, 0.90],
    zenith: [0.26, 0.31, 0.38], horizon: [0.58, 0.62, 0.66], haze: [0.64, 0.67, 0.70], ground: [0.24, 0.25, 0.23],
    sunInt: 1.1, hemiInt: 1.05, envInt: 1.0, exposure: 1.0, cloudAmt: 1.0,
    fog: [0.64, 0.67, 0.70], fogDensity: 0.0045, hemiSky: 0xc8d0da, hemiGround: 0x777466,
    shadowRadius: 9.0, sunSoft: 1.0,
    post: { heat: 0.0, vignette: 0.26, grain: 0.02, bloom: 0.08, memory: 0.0 },
  },
  dusk: {
    sunDir: [-0.72, 0.06, 0.62], sunColor: [1.0, 0.42, 0.22],
    zenith: [0.04, 0.06, 0.18], horizon: [0.62, 0.28, 0.20], haze: [0.50, 0.28, 0.24], ground: [0.10, 0.08, 0.08],
    sunInt: 1.2, hemiInt: 0.32, envInt: 0.4, exposure: 1.05, cloudAmt: 0.55,
    fog: [0.42, 0.26, 0.26], fogDensity: 0.005, hemiSky: 0x8b7fa6, hemiGround: 0x3e322c,
    shadowRadius: 5.0, sunSoft: 1.0,
    post: { heat: 0.0, vignette: 0.42, grain: 0.025, bloom: 0.22, memory: 0.0 },
  },
  night: {
    sunDir: [0.30, 0.55, -0.55], sunColor: [0.62, 0.72, 0.95],
    zenith: [0.006, 0.010, 0.030], horizon: [0.030, 0.045, 0.085], haze: [0.040, 0.055, 0.085], ground: [0.02, 0.022, 0.025],
    sunInt: 0.35, hemiInt: 0.16, envInt: 0.25, exposure: 1.15, cloudAmt: 0.3,
    fog: [0.035, 0.05, 0.085], fogDensity: 0.005, hemiSky: 0x2a3a60, hemiGround: 0x15140f,
    shadowRadius: 4.0, sunSoft: 1.0,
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
    shadowRadius: mix(a.shadowRadius ?? 4, b.shadowRadius ?? 4, t),
  };
  const l = Math.hypot(out.sunDir[0], out.sunDir[1], out.sunDir[2]) || 1;
  out.sunDir = out.sunDir.map((v) => v / l);
  return out;
}
