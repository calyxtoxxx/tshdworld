# R4 — Lighting Investigation & Result

## 1. What was wrong in R3

- Directional sun was very strong (`sunInt 4.15`) against a modest hemisphere/IBL fill; combined with a 4096 PCF shadow map at default radius 1, this produced hard, high-contrast cut-out shadows on the road, walls and foliage, and close-to-clipped plaster highlights.
- Post exposure was lowered (1.03) to compensate, which darkened midtones rather than fixing the light balance.
- The sky shader had a very small, hot sun disc and a coarse cloud mask; the blue sky did not agree with the hard, warm key light.
- Foliage shadows read as sharp leaf-shaped holes rather than soft dappled light passing through a canopy.

## 2. Three required setups evaluated

All three were captured through the real app using `tools/r4/lighting_compare.mjs` at five identical cameras (entrance, road center, House C yard, first-person House C, canopy from below). Images: `docs/r4/lighting_final/<preset>_<shot>.png`. `present` in that folder is the pre-selection tune; candidate presets are defined in `src/library/environment.js` and switchable live via `__TSHD__.setPresentPreset(name)`.

| Parameter | A — Soft late-morning summer daylight (`r4_soft_morning`) | B — Lightly clouded summer daylight (`r4_clouded`) | C — Diffused afternoon with haze (`r4_haze`) | **Selected final `present` (A with B's softness/cloud)** |
|---|---|---|---|---|
| Sun dir (x,y,z) | -0.45, 0.80, 0.38 | -0.52, 0.70, 0.48 | -0.68, 0.62, 0.38 | **-0.46, 0.79, 0.39** |
| Sun colour | 1.0, 0.955, 0.88 | 1.0, 0.95, 0.89 | 1.0, 0.89, 0.74 | **1.0, 0.95, 0.875** |
| Sun intensity | 2.70 | 1.85 | 2.15 | **2.45** |
| Hemisphere intensity | 1.05 | 1.35 | 1.25 | **1.14** |
| IBL / env intensity | 1.12 | 1.30 | 1.20 | **1.18** |
| Exposure | 1.00 | 1.05 | 1.02 | **1.01** |
| Cloud amount | 0.30 | 0.52 | 0.42 | **0.36** |
| Shadow radius (texels) | 4.5 | 7.5 | 6.0 | **5.0** |
| Fog density | 0.0026 | 0.0028 | 0.0036 | **0.00265** |
| Post heat / vignette / grain / bloom | 0.80 / .24 / .016 / .07 | 0.50 / .22 / .015 / .06 | 0.90 / .24 / .016 / .08 | **0.70 / .23 / .016 / .07** |

### Observations

- **A** restored a believable blue summer sky, directional depth and gentle cast shadows; the road and wall still have modelling and the canopy casts readable dappled shade. Its walls were a touch brighter/cleaner than B.
- **B** gave the softest, most photographic open shadows and the most balanced highlight roll-off, but flattened the road/wall relief slightly and washed the sky toward grey-white. It reads clearly as "lightly clouded" rather than summer daylight.
- **C** added atmospheric depth in the distance (warm haze, softer sky), which was attractive for the vista, but made the foreground slightly too warm/dusty and reduced colour separation between foliage and ground.
- **Selected:** A's geometry of light (sun direction, sky colour, contrast) with a small rise in cloud cover (0.36) and a softer shadow radius (5.0) borrowed from B, plus slightly more IBL fill (1.18) and a small fog increase. This keeps summer brightness, blue sky, haze depth and directional modelling while removing the harsh cut-out look. The chosen values are now the `present` entry in `src/library/environment.js`; the three candidates remain in the file for comparison/reproducibility.

## 3. Implementation changes

- **Direct sunlight system** (`src/library/environment.js`, `src/core/sky.js`): sun intensity reduced from 4.15 to 2.45; warmer but less saturated sun colour; direction raised slightly and kept ahead-left so wall/road modelling agrees with the sky glow. Memory preset was re-balanced (sunInt 3.1, hemi 0.55, env 0.66) so the golden-hour sequence still contrasts with present day.
- **Soft shadows**: renderer stays on `PCFShadowMap` (three r188's hardware-PCF path with Vogel-disk filtering); per-preset `shadowRadius` (5.0 present, 5.0 memory) replaces the hard default radius on the 4096² directional shadow map. This softens penumbrae and breaks up leaf shadows into soft dapple, while preserving contact at object bases via the existing bias/normalBias and shadow frustum. VSM and custom PCSS were considered; VSM was not adopted because light bleeding on thin foliage/walls risked worse artifacts, and PCSS requires a custom dual-depth pass that is not compatible with the current single-map pipeline (documented limitation).
- **Sky / atmosphere** (`src/core/sky.js`): softer multi-scale sun disc + Mie-like glow (reduced peak 60→26, added 420/90/3.5 exponent lobes), warm horizon scattering toward sun azimuth, reworked cloud coverage with wispy detail + silver-lining rim + brighter lit faces and cooler shadowed bases, stronger horizon haze band. The PMREM environment map is rendered from the same sky material so IBL, sky dome, fog and sun colours agree.
- **Fill & bounce**: hemisphere and environment intensity raised (fill-to-key ratio roughly 0.5 → 0.9 for present), giving open shadows with visible detail and blue sky fill instead of black cut-outs; ground bounce colour retained.
- **Post-processing** (`src/core/postfx.js`): grade now receives a per-preset `post` block from the sky blend (heat shimmer 0.70, vignette 0.23, grain 0.016, bloom 0.07; memory keeps its stronger warm bloom/vignette). ACES Filmic tone mapping is retained (exposure ≈1.01); bloom threshold/strength kept low so highlights roll off instead of clipping. No extra grading LUT or exposure trick is used to hide light imbalance.

## 4. Verification

- Lighting A/B/C captures: 20 images in `docs/r4/lighting_final/`.
- Final scene captures with selected preset: `docs/r4/after/` (66 images, same cameras as R3 `before/`) and `docs/r4/after_r4/` (36 R4-specific viewpoints incl. close-ups/contact sheets).
- Headless render, QA, perf and headed walk all report 0 console errors (see `docs/r4/06-performance-tests.md`).
