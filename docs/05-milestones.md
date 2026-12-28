# Milestone Status, Verification Log & Known Limits

_Last verified: 2026-12-28 (browser-tested in headless Chromium on the RTX 5060 Ti)._

> **Second phase note (Scene 01 photorealism upgrade):** this document records the first vertical-slice milestone (procedural environment). A later pass replaced procedural surfaces with scanned Poly Haven / Asia 3D Assets assets, added the reusable asset library, recorded audio and close-up QA. The current numbers (60 fps at 1600×900 DPR1/1920×1080/DPR1.5, ≈822 draw calls, ≈3.58 M triangles incl. shadow pass, 25 texture sets, 16 model slots) and the close-up defect log live in **`docs/08-upgrade-report.md`**; asset provenance is in `docs/06-asset-sources.md` and the library reference in `docs/07-asset-library.md`.

## 1. Milestone status

| Milestone | Brief | Status | Evidence |
|---|---|---|---|
| **1** | Research and world layout: references, visual direction sheet, connected world map, asset/technology audit, scene layout | **Delivered** | `docs/01-research.md`, `docs/02-world-layout.md`, `docs/03-tech-audit.md`, `docs/04-visual-direction.md` |
| **2** | Village road prototype — Scene 01 to near-final visual quality (geometry, materials, lighting, vegetation, sound, movement, first-person exploration) | **Delivered (vertical slice)** | `src/world/*`, `src/core/*`, `src/gameplay/player.js`, `src/audio/soundscape.js`; screenshots `01`–`11` |
| **3** | First memory interaction — bicycle interaction and memory, transition present → memory → present | **Delivered** | `src/world/bicycle.js`, `src/gameplay/riders.js`, `src/gameplay/memory.js`, flow in `src/main.js`; screenshots `11`–`14`, `docs/walkthrough.webm` |
| **4** | Environment expansion — house, school, shop, riverside, forest to the same quality | **Not started** (planned in `docs/02-world-layout.md`; the shop *exterior/forecourt* exists in Scene 01, the house interior does not) | — |
| **5** | Narrative integration — photograph room, memory system for all scenes, final location | **Not started** (layout + memory-type table complete) | — |
| **6** | Final polish across all scenes | **Not applicable yet** | — |

Scene 01 and its memory were deliberately built to a high standard first (the brief forbids eight shallow scenes). The core layout, sky/palette system, texture library, post chain, UI shell and audio engine are written so the remaining scenes can be added as modules without restructuring.

## 2. What was verified in the browser

Tooling: `tools/shoot.mjs` (Playwright 1.66.1, headless Chromium 1260, Playwright-driven `vite preview` server) and `tools/walkthrough.mjs`.

| Check | Result |
|---|---|
| Renderer / GPU | WebGL2 via ANGLE on **NVIDIA GeForce RTX 5060 Ti**, D3D11 (`ANGLE (NVIDIA, NVIDIA GeForce RTX 5060 Ti (0x00002D04) Direct3D11 vs_5_0 ps_5_0, D3D11)`) |
| Production build | `vite build` passes; bundle ≈ 830 KB JS (230 KB gzip) + 9 KB CSS |
| Real start flow (`#btn-start` click) | Audio starts, fade-in plays, pointer lock acquired (`locked: true`), state `playing` |
| Frame rate, start view (1600×900, DPR 1) | **60.0–60.3 fps** (vsync-capped) |
| Draw calls / triangles at start view | ≈ 669–670 draw calls, ≈ 681k triangles (includes shadow pass) |
| Console errors / warnings during full run | **0** |
| Interaction prompt | Appears when facing the bicycle within range: "E — EXAMINE THE OLD BICYCLE" |
| Press E | State → `memory`, cinematic plays (title card, letterbox, 6 subtitle beats, ~26 s) |
| Memory exit | State → `pausedReturn`; player pose restored to the exact saved x/z/yaw/pitch; bicycle visible again; sky/IBL reverted to present palette; toast "The road is quiet again." |
| After clicking "Click to keep walking" | State → `playing`; walking and looking work |
| Audio | `Soundscape.start()` resolves on click with no errors; layers keep scheduling through gameplay and memory (auditioned only programmatically in headless Chromium — see limits) |
| Screenshots | `docs/screenshots/01`–`14` captured from the production build |
| Walkthrough | `docs/walkthrough.webm` — one uninterrupted take (1:06.60, 1280×720 VP9, 25 fps, 21.9 MB): title → click → walk → glance at vending machine & shop → bicycle prompt → E → full memory → return → continue walking (video only, no audio track) |
| Focused QA (`tools/qa.mjs`) | AudioContext `running` at 48 kHz; real click → `playing` in 1.2 s with pointer lock; W walk 2.6 m in 1.6 s (≈1.6 m/s); A strafe 1.14 m in 0.7 s; mouse look Δyaw −1.52 rad; **Space** skipped memory and returned to `pausedReturn` in 2.16 s with pose kept, bicycle visible, memory blend 0; 0 errors |

### Live pose-restore evidence (from `tools/shoot.mjs memory`)

- Before memory: `pose = { x: 0.48153418295110906, z: 15.35, yaw: 0.7601071529065011, pitch: -0.3680695502556539 }`
- After memory: `pose = { x: 0.48153418295110906, z: 15.35, yaw: 0.7601071529065011, pitch: -0.3680695502556539 }`
- `memoryActive: false`, `memoryBlend: 0` after return.

### Scene content counts (final build)

- Vegetation (after the refinement pass): **179 trees**, **172 bushes**, **39,714 leaf cards** (29,136 shadow-casting near layer + 10,578 shadowless far layer), **2,523 grass clumps**, **16,796 rice plants**, 4 hydrangea patches; 16 vegetation draw calls.
- Buildings: 189 meshes, ~30.4k triangles (walls, 3 detailed houses, shop + forecourt, filler buildings).
- Props: 62 meshes, ~66k triangles (6 poles, 7+ long wire runs & service drops, vending machine + nook, guardrail, mirror, signs, cones).
- Total frame at the start view: ≈ 669 draw calls / ≈ 681k triangles including shadow pass; 60 fps at 1600×900, DPR 1 on the RTX 5060 Ti.

## 3. Screenshot index

| File | View |
|---|---|
| `01-title.png` | Title / loading screen over the live attract camera |
| `02-after-click.png` | First frame after clicking "Step onto the road" (place label + HUD) |
| `02-road-start.png` | Present afternoon: start of the road looking toward the village |
| `03-bicycle-approach.png` | Approaching the bicycle against the block wall |
| `04-bicycle-close.png` | Close-range bicycle + interaction prompt |
| `05-vending-machine.png` | Vending machine nook, recycle bin, screen fence, cone, shop beyond |
| `06-local-shop.png` | Murakami Shoten storefront, awning, signboard, forecourt seating |
| `07-house-a.png` | Two-storey plaster/timber house behind the wall |
| `08-rice-paddies.png` | Paddy fields, irrigation channel, guardrail, windbreak, mountains |
| `09-looking-back.png` | Looking back south from the shop: vending machine, pole, bicycle, house |
| `10-road-vista.png` | Further down the road toward the wooded bend |
| `11-interaction-prompt.png` | Reticle prompt at the bicycle |
| `12-memory-01..04.png` | Memory "Riding Home": Jay & Sunghoon cycling through the same road at late-afternoon light |
| `13-return-empty-road.png` | Return: exact same spot, empty road, bicycle in place, toast + resume chip |
| `14-after-continue.png` | Exploration resumed after the memory |

## 4. Known limits & honest caveats

- **Scope**: only Scene 01 + its bicycle memory are implemented. Scenes 02–08 (house interior, school, shop interior, riverside, wooded path, photograph room, final location) are designed on the map but not built.
- **Characters** are procedural geometry riders (IK limbs, summer clothes, simple heads/hair) seen mostly from behind on bicycles in warm light. They read clearly as two young men cycling; they are not scanned/photogrammetry humans and faces are intentionally minimal.
- **Vegetation** is procedural alpha-card foliage. It holds up well at gameplay distance; extreme close-ups of leaf cards reveal flat plane geometry. Trunks are merged cylinders, not sculpted scans.
- **Textures** are generated procedurally at boot. They are physically motivated PBR sets (albedo/normal/roughness) but not photoscanned; the white floral curtains and shop goods mural are stylised canvas drawings.
- **Audio** could not be heard by the build agent (headless environment). All layers are synthesized from documented WebAudio graphs and started/updated without errors in Chromium; absolute loudness/balance was calibrated by calculation and may benefit from a human listening pass (`Soundscape.setMasterVolume`, layer gains in `src/audio/soundscape.js`).
- **Walkthrough video** has no audio track (browser screen recording is video-only); the live experience has full spatial sound.
- **WebGPU** is not enabled; the shipped path is WebGL2 for verified compatibility. `docs/03-tech-audit.md` covers the planned `three/webgpu` + TSL progressive enhancement.
- **Pointer lock** is required for mouse-look; keyboard movement still works if a browser denies pointer lock. `Shift+R` returns to the road start as a convenience.
- **Headless font loading**: the UI uses a Google Fonts stylesheet for Cormorant Garamond / Inter with local serif/sans fallbacks; offline it still renders with fallback fonts.

## 5. How to re-run verification

```powershell
cd F:\tshdworld
cmd /c "npm.cmd install"
cmd /c "npm.cmd run build"
node tools\shoot.mjs all       # screenshots + FPS + console capture + full memory cycle
node tools\shoot.mjs click     # real title-button click -> audio start -> pointer lock
node tools\walkthrough.mjs     # records docs/walkthrough.webm
```

`tools/shoot.mjs` expects Chromium at the Playwright cache path used on this machine (`C:\Users\ADMIN\AppData\Local\ms-playwright\chromium-1260\chrome-win64\chrome.exe`); override with the `PLAYWRIGHT_CHROMIUM` environment variable.