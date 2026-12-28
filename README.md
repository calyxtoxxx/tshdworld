# The Summer We Left Behind

**An immersive photorealistic JayHoon memory world — Scene 01: The Village Entrance (vertical slice).**

A quiet Japanese countryside in midsummer, inspired by the atmosphere and environmental storytelling of *The Summer Hikaru Died*. Jay and Sunghoon are never in the present-day world; they only come back inside the memories held by the objects they left behind.

This repository contains the working Three.js project, the Milestone 1 research and layout documents, the Scene 01 environment, the bicycle interaction and its cinematic memory sequence, procedural spatial audio, and browser-verified screenshots.

![Village entrance](docs/screenshots/02-road-start.png)

---

## Quick start

Requirements: Node.js 20+ (tested on Node 24), a WebGL2-capable browser, and a GPU for the intended experience.

\`\`\`powershell
cd F:\tshdworld
cmd /c "npm.cmd install"
cmd /c "npm.cmd run dev"        # http://127.0.0.1:5173
\`\`\`

Production build and local preview:

\`\`\`powershell
cmd /c "npm.cmd run build"
cmd /c "npm.cmd run preview"    # http://127.0.0.1:4173
\`\`\`

> On this machine PowerShell blocks \`npm.ps1\`, so use \`cmd /c "npm.cmd …"\` (or \`npm.cmd run dev\` directly).

Open the URL, wait for the road to load, click **Step onto the road**, then click once inside the view if the browser asks for pointer lock.

### Controls

| Input | Action |
|---|---|
| \`W\` \`A\` \`S\` \`D\` / arrows | Walk at human pace |
| Mouse | Look around (pointer lock) |
| \`Shift\` | Brisk walk |
| \`E\` | Examine an object when the prompt appears |
| \`Space\` | Skip the current memory |
| \`M\` | Mute / unmute sound |
| \`H\` | Toggle the help panel |
| \`Esc\` | Pause / release the mouse |
| \`Shift+R\` | Return to the start of the road (convenience) |

### The vertical slice, in one minute

1. You arrive at the south end of the village road, looking north toward the wooded bend and the mountains.
2. Walk down the road. A concrete block wall and old houses line the left; a vending machine, a small shop and rice paddies line the right; utility poles and sagging wires follow the curve.
3. A dark green city bicycle leans against the block wall on the left, in the gutter. Walk toward it and look at it until the prompt appears, then press **E**.
4. The afternoon turns to warm late light and the road fills with a memory: Jay and Sunghoon riding home, laughing. Watch it, or press **Space** to skip.
5. You return to the exact spot you were standing. The road is empty again. The bicycle has not moved.

---

## What is implemented in this milestone

Per the brief, the world was built as a vertical slice rather than eight shallow scenes: **Milestone 1 (research & layout)**, **Milestone 2 (Scene 01 to near-final quality)** and **Milestone 3 (first memory interaction)** are implemented and verified in the browser. Scenes 02–08 are laid out and specified, not built.

| Brief item | Status |
|---|---|
| Milestone 1 — research, visual direction sheet, connected world map, technology & asset audit | Done — \`docs/01-research.md\` … \`docs/04-visual-direction.md\` |
| Milestone 2 — Scene 01: The Village Entrance | Built with procedural geometry + procedural PBR textures |
| Milestone 3 — bicycle interaction + riding-home memory + return | Built; verified in headless Chromium on the RTX 5060 Ti |
| Milestone 4 — house, school, shop interior, riverside, forest environments | Not built (layout only) |
| Milestone 5 — photograph room, full memory system, final location | Not built (layout only) |
| Milestone 6 — final polish across all scenes | Not applicable yet |

### Scene 01 scope

- **Three.js 0.188**, WebGL2 renderer, ACES tone mapping, 4096 shadow map, PMREM sky IBL, HDR post chain (subtle bloom → custom grade pass with heat shimmer, vignette, film grain and memory warmth → output pass).
- **Sky & light**: analytic sky dome shader with sun disc, glow and drifting cumulus; two palettes that interpolate between present afternoon and memory late afternoon (sun direction, colours, fog, exposure, IBL).
- **Road system**: curved asphalt ribbon with vertex-baked wear, U-shaped concrete side gutters, cast-iron grates, irrigation channel with water and footbridge slabs, flooded rice paddies with bunds, three hazy mountain ridge layers.
- **Architecture**: weathered concrete block wall following the road curve; two-storey plaster/wood house with tiled roof, eaves/rafters, windows, balcony and AC unit; older dark-wood house with veranda and lean-to; far house; local shop with awning, faded hand-painted signboard, glass storefront with interior, forecourt, bench and crates.
- **Props**: concrete utility poles with crossarms, insulators, transformer, guard wraps, streetlight and swaying catenary wires + service drops; detailed vending machine with glowing drink display, point light and recycle bin; pipe guardrail; curve mirror; road signs; traffic cones.
- **Vegetation**: procedural broadleaf trees with bark trunks and thousands of alpha-tested leaf cards, bushes, roadside grass clumps, and instanced rice plants in the paddies — all animated by a layered wind shader.
- **Bicycle**: detailed procedural city bicycle (frame, spoked wheels, basket, fenders, rack, chain guard, pedals, bell, lamp) leaning on the wall.
- **Memory**: riders on bicycles (skeletal pedalling, leaning, hand gestures, head turns), a scripted cinematic camera, subtitles, letterbox, warm grading, and a state machine that returns the player to the exact saved pose.
- **Audio**: fully procedural Web Audio soundscape — cicada layers, breeze, birds, pole hum, vending-machine compressor hum and footsteps are synthesized and spatially placed; the memory adds a restrained pad, freewheel ticking and a bell.
- **First-person exploration**: pointer-lock look, smoothed WASD walking with head-bob, footsteps keyed to surface (asphalt / concrete / metal grate), road boundaries, walkable vending nook and shop forecourt, collider resolution.

---

## Project structure

\`\`\`text
F:\tshdworld
├─ index.html                  UI shell (title, HUD, cinema overlay, pause, help)
├─ package.json / vite.config.js
├─ src/
│  ├─ main.js                  boot, state machine, interaction, memory flow, debug API
│  ├─ styles.css               UI styling
│  ├─ core/
│  │  ├─ rng.js                seeded RNG + tileable noise/fbm helpers
│  │  ├─ layout.js             WORLD coordinates, road curve, LANDMARKS
│  │  ├─ textures.js           procedural PBR texture library (canvas → albedo/normal/roughness)
│  │  ├─ sky.js                sky dome shader, sun/shadows, IBL, present/memory palettes
│  │  └─ postfx.js             EffectComposer chain + custom grade/heat-shimmer pass
│  ├─ world/
│  │  ├─ terrain.js            road, gutters, grates, irrigation, paddies, mountains
│  │  ├─ buildings.js          block walls, houses, shop
│  │  ├─ props.js              poles, wires, vending machine, guardrail, signs
│  │  ├─ vegetation.js         trees, bushes, grass, rice + wind shaders
│  │  └─ bicycle.js            procedural mamachari bicycle
│  ├─ gameplay/
│  │  ├─ player.js             first-person controller
│  │  ├─ memory.js             bicycle memory sequence (camera, riders, subtitles)
│  │  └─ riders.js             rider models & animation helpers (if present)
│  └─ audio/
│     └─ soundscape.js         procedural Web Audio soundscape
├─ tools/
│  ├─ shoot.mjs                Playwright browser walkthrough + screenshots + FPS/console capture
│  └─ walkthrough.mjs          records the uninterrupted walkthrough video
└─ docs/
   ├─ 01-research.md           Milestone 1 — photographic references & research
   ├─ 02-world-layout.md       Milestone 1 — connected world map + Scene 01 layout
   ├─ 03-tech-audit.md         Milestone 1 — technology & asset audit
   ├─ 04-visual-direction.md   Milestone 1 — visual direction sheet
   ├─ 05-milestones.md         Milestone status, verification log, known limits
   ├─ screenshots/             browser screenshots from multiple viewpoints
   └─ walkthrough.webm         uninterrupted recorded experience
\`\`\`

All scene positions live in \`src/core/layout.js\`; every module reads from there so the world stays geographically coherent.

---

## Verification

The experience is tested in a real browser via Playwright (headless Chromium 1260, GPU-accelerated through ANGLE/D3D11 on the NVIDIA RTX 5060 Ti). Re-run the checks:

\`\`\`powershell
cmd /c "npm.cmd run build"
node tools\shoot.mjs all
\`\`\`

\`tools/shoot.mjs\` boots a preview server, walks the same path a player would (title → road → bicycle prompt → **E** → memory → return → continue), captures screenshots into \`docs/screenshots/\`, measures frame rate, and reports console warnings/errors. Results and known caveats are recorded in \`docs/05-milestones.md\`.

---

## Notes on anti-AI-slop rules

- No AI-generated images are used anywhere. Every texture is synthesized in code from tileable noise and canvas drawing; every model is procedural Three.js geometry.
- No external models, photos or audio files are shipped; the only network request is the optional web-font stylesheet (the UI falls back to local serif/sans fonts offline).
- Research and real photographic references are documented in \`docs/01-research.md\`; dimensions and materials are based on real rural Japanese architecture.
- The present-day world contains no NPCs and no characters. Jay and Sunghoon exist only inside the memory triggered by the bicycle.

## Credits

Design brief and characters: the project author. Built with [Three.js](https://threejs.org/) and [Vite](https://vite.dev/). Real-world architecture references are listed in \`docs/01-research.md\`.
