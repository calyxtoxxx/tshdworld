# R7 Controlled Experiments — Ledger

All renders use the production build, 1600×900, DPR 1, `present` preset, same fixed camera positions. Post-processing is on unless explicitly noted.

## Experiment 1 — present-day light and tone mapping

**Script:** `tools/r7_controlled_look.mjs`
**Images:** `docs/r7/experiments/look/`

| Variant | Values | Observed visual result |
|---|---|---|
| baseline | ACES, sun 2.45, hemi 1.14, env 1.18, exposure 1.01, fog 0.00265, shadow radius 5.0 | Flat, ambient-heavy image; weak eaves/ground separation. |
| directional | ACES, sun 3.25, hemi 0.62, env 0.86, exposure 1.02, fog 0.0019, shadow radius 3.0 | Stronger roof/eave/ground form and contact shadows. Too strong for the existing pale plaster and synthetic-looking foliage. |
| neutral | Neutral tone mapping + directional | Oversaturated yellow-green foliage and game-like contrast. Rejected. |
| agx | AgX + directional | Washed out, weak separation. Rejected. |

**Decision:** keep ACES; choose a calibrated middle distance between baseline and directional light.

## Experiment 2 — window/glazing response before geometry repair

**Images:** `docs/r7/experiments/glazing/baseline_*`, `transmission_*`.

- Physical transmission on the clear/frosted glass produced only a modest close-up change and no meaningful wide-view gain, while adding a second scene render pass (~+209 draw calls and +4M rendered triangles in that view). Rejected.
- The exploratory harness had a flawed material-restore step after the first swap. Subsequent curtain/reflect captures were confounded and were discarded; they are not used as evidence. The valid comparison is the baseline vs transmission pair only.
- The real opening/glazing issue was then addressed geometrically: recessed apertures, 0.18 m walls, darker interior room depth and less bright House C-only curtains. See `docs/r7/experiments/recess/`.

## Experiment 3 — calibrated light + restrained foliage value

**Script:** `tools/r7_balanced_look.mjs`
**Images:** `docs/r7/experiments/look2/`

| Variant | Values / change | Observation |
|---|---|---|
| baseline | R6 lighting, pre-R7 foliage | Flat fill; luminous yellow-green foliage. |
| balanced_a | ACES, sun 2.85, hemi 0.86, env 1.02, exp 1.00, fog 0.00225, shadow radius 4.0; reduced heat/vignette/grain/bloom | Noticeably more form and shadow depth while retaining readable details. |
| balanced_b | ACES, sun 3.00, hemi 0.78, env 0.96, exp 1.02, fog 0.00215, shadow radius 3.5; further reduced post | Stronger key/fill separation and less washout. Chosen as basis for the production preset. |
| balanced_b_leaves | balanced_b + scanned leaf/plant color × (0.80, 0.88, 0.78), reduction of ground-cover self-fill | Tree/ground-cover greens become deeper and less neon while bark/sky/material hierarchy stays intact. Retained in production. |

An additional close camera was tested during review; the final production values are the intermediate calibration documented in `src/library/environment.js` (sun 3.0 / hemi 0.78 / env 0.96 / exposure 1.02 / fog 0.00215 / shadow radius 3.5 / post heat 0.35, vignette 0.14, grain 0.008, bloom 0.04).

**Decision:** retain the calibrated lighting/post and foliage value correction. This is a visible image-quality improvement, not photographic acceptance.