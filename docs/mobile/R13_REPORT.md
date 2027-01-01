# R13 — Mobile smoothness + detail pass

_2027-01-02. Scene 01, touch devices only (desktop path unchanged)._

## Diagnosis (emulated phone profile, before)
- **5.99 M triangles / 1056 draw calls per frame** on the Auto preset (includes ~388 shadow-pass casters).
- Shadow map 1536 covering the whole 116×120 m corridor → 7.6 cm/texel (soft shadows) and every object in the
  corridor rendered into the shadow map each frame.
- **Adaptive resolution** dropped in coarse 0.15 steps to a **0.65 floor** with no way back up → visibly blurry
  ("loses detail") and each step reallocated render targets (hitch). Threshold 32 ms missed 120 Hz judder entirely.
- **120 Hz phones (ProMotion)**: rAF runs at 120 Hz; frames that miss the 8.3 ms budget alternate 8.3/16.7 ms →
  classic judder, at double the GPU load.
- Scanned ground plants/stones loaded LOD0; mobile LOD fallback walked down from `t.lod-1`, dropping bamboo lod1
  trees to the heaviest lod0. Bicycle (100 meshes) cast 94 shadow draw calls and stayed drawn all along the road.
- Shader/texture warm-up was a single title-camera frame → first-time material compiles hitched while walking.

## Changes
### Smoothness / pacing (`src/main.js`)
- **High-refresh pacing**: display cadence is sampled on the title screen (30 frames). On 120/144 Hz panels the
  renderer steps every 2nd vsync for even 60–72 fps pacing instead of alternating hit/miss frames (60/90 Hz panels
  untouched). Exposed as `__TSHD__.mobilePacing` / `setHighRefresh` for QA.
- **Adaptive resolution rewritten**: 0.08 steps, **0.8 floor** (was 0.65), 2.5 s cooldown down / 9 s up, with
  hysteresis (down only >34 ms avg, up only <19.5 ms avg) — never pumps, never crushes detail.
- **Mobile warm-up**: while the loading screen is up, 6 corridor poses render once so materials, shadow-depth
  programs and textures compile/upload before play instead of hitching while walking.

### Shadows (`src/core/sky.js`, `src/main.js`)
- **Tight camera-following shadow box on touch** (`followShadow`, extent 26 m, projected 9 m ahead, snapped to
  0.5 m): Auto map 1024 → **5.1 cm/texel (sharper than the old 7.6 cm)**; High 1536 → 3.4 cm/texel. Far casters are
  frustum-culled from the shadow pass (hundreds of draw calls / ~1 M tris saved).
- Bicycle shadow casters disabled on touch (~90 shadow calls); flush stepping/loose stones no longer cast on touch.

### Scene cost (`src/world/vegetation.js`, `src/world/grounds.js`, `src/main.js`)
- Mobile LOD fallback fixed to search down from `startLod` (bamboo lod1 stays lod1, not lod0).
- Deep backdrop scanned trees (|lat| > 34 m) skipped on touch (~250 k tris; mid-ground garden trees + House C
  vista cone stay).
- Bicycle distance-culled on touch beyond 16 m during play (visible for title, memory sequence and when near).
- Anisotropy capped at 4× on touch (was 16×); dust motes 220 → 140.

## Measured (emulated phone, 390×844 @DPR2, headless ANGLE D3D11 — relative numbers, not phone FPS)
| view | before | after |
|---|---|---|
| walk (z 29) | 1056 calls / 5.99 M tris | **703 calls / 4.75 M tris** |
| House C | 861 calls / 5.85 M tris (spawn) | **330 calls / 3.63 M tris** |
| shadow map | 1536 over 116 m (7.6 cm/texel) | 1024 over 52 m (**5.1 cm/texel**) |
| programs at play | 108 | 105 (warm-up precompiled) |

`tools/mobile_perf.mjs` (new) records pacing + detail per preset to `docs/mobile/mobile_perf.json`;
`tools/mobile_check.mjs` passes (portrait + landscape, 0 issues, calls 704/755, tris 4.74/4.80 M, programs 105).

## Verification
- build, mobile_perf (0 issues), mobile_check (0 issues), r12_check (desktop pass), qa (0 issues).

## Notes
- No engine switch needed: Three.js/WebGL2 remains the right stack for this scene. The jitter was pacing (120 Hz
  judder + resolution pumping + lazy shader compiles) and the detail loss was the 0.65 resolution floor; both are
  addressed above. A native engine (Unity/Godot) would add a large rewrite and load-time cost without changing the
  underlying scene budget.
- Remaining mobile budget: ~4.7 M tris / ~700 calls at the walk view; architecture kit (~230 color calls for the
  four buildings) is the next merge target if more headroom is needed on low-end phones.