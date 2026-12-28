# Milestone 1 · Visual Direction Sheet

**Project:** THE SUMMER WE LEFT BEHIND
**Use:** pin this next to every render review. If a still or a build disagrees with this sheet, the sheet wins until the team agrees to change it here.
**Source of truth for numbers:** `src/core/sky.js` (palettes, sun, fog, shadows), `src/core/textures.js` (materials), `src/core/layout.js` (positions). Hex values are approximations derived from those values; estimates are marked **[est]**.

```
STATUS LEGEND
  [built]   in the repository and verified (sky.js, textures.js, terrain.js, layout.js)
  [slice]   vertical slice of this milestone; module authored in parallel — verify on integration
  [planned] scenes 02–08; design intent only
```

---

## 1. Mood & keywords

| Use these | Never these |
|-----------|-------------|
| Sun-heavy stillness · cicada-saturated air · pale concrete glare · deep paddy green · distance turning blue · quiet use, not decay · warm late light held carefully · the feeling of a place that stayed the same | Theme-park Japan · anime cel-shading · ruins / apocalypse · fog-choked horror · heavy bloom · collect-a-thon UI · AI gloss · over-saturation · neon dusk |

**One-line pitch for an artist:** *A Japanese country village at 3 p.m. in late July, rendered as if a photograph you took yourself had been left in the sun.*

**Emotional register by state**

| State | Register | Strongest tool |
|-------|----------|----------------|
| Present (exploring) | Clear, bright, ordinary, slightly empty | Sun + haze + real material cues + cicadas |
| First seconds of a memory | Warmth arriving like a blush | Palette blend + letterbox + audio narrowing |
| Inside memory | Tender, specific, unhurried, a little painful | Late-afternoon palette + figures only here + restrained pad |
| Returning | The ordinary world again, slightly different | Exact pose/light restored; audio expands back to full present |

---

## 2. Time of day & palettes

### 2.1 Present afternoon — `PALETTES.present` [built]

| Uniform / setting | Linear RGB (as in `sky.js`) | Authored hex | Display estimate after ACES + sRGB | Notes |
|-------------------|------------------------------|--------------|-------------------------------------|-------|
| `sunColor` | (1.00, 0.93, 0.82) | `#FFEDD1` | `#E2E0DC` | Warm white sunlight |
| `sunDir` | (−0.62, 0.74, 0.30) | — | — | Elevation **47.1°**, azimuth ≈ 64° west of south (behind-left of a viewer facing north) |
| `zenith` | (0.085, 0.24, 0.58) | `#163D94` | `#5C94CA` | Deep summer blue at the top of the dome |
| `horizon` | (0.58, 0.76, 0.93) | `#94C2ED` | `#CFD9DF` | Pale near-white blue |
| `haze` | (0.69, 0.81, 0.93) | `#B0CFED` | `#D6DBE0` | Horizon band (75 % mix below ~11° elevation) |
| `ground` | (0.33, 0.36, 0.30) | `#545C4D` | `#ACB1A6` | Below-horizon bounce, grey-green |
| `fog` (FogExp2) | (0.67, 0.79, 0.91) | `#ABC9E8` | `#D4DADF` | density **0.0036** |
| `hemiSky` / `hemiGround` | sRGB `#9DC4F5` / `#6D7355` | — | tint ≈ `#88A5C3` / `#4C5235` (× 0.55 intensity) | Sky-cool fill from above, warm-olive bounce from below |
| Derived: mid-sky at 30° elevation (no clouds) | (0.32, 0.48, 0.74) | — | `#AEC3D6` | Good single swatch for "present sky blue" |
| Derived: horizon band at ~3° elevation | (0.64, 0.77, 0.91) | — | `#D2D9DF` | Use as the "distance blue" for mountains |

| Setting | Value |
|---------|-------|
| `sunInt` (directional) | **3.7** |
| `hemiInt` | **0.55** |
| `envInt` (scene.environmentIntensity) | **0.72** |
| `exposure` | **1.0** |
| `cloudAmt` | **0.55** |
| Fog density | **0.0036** (≈ 3 % at 50 m, 12 % at 100 m, 40 % at 200 m) |

*Display estimates are computed by applying three.js's `ACESFilmicToneMapping` matrices + sRGB encoding to the clean gradient values (no clouds, no sun disc, no fog on geometry). Treat them as palette-check swatches, not pixel-measured render output.*

### 2.2 Memory late afternoon — `PALETTES.memory` [built]

| Uniform / setting | Linear RGB | Authored hex | Display estimate after ACES + sRGB | Notes |
|-------------------|------------|--------------|-------------------------------------|-------|
| `sunColor` | (1.00, 0.60, 0.32) | `#FF9952` | `#E4CFB2` | Low amber sun |
| `sunDir` | (−0.80, 0.40, 0.45) | — | — | Elevation **23.5°**, azimuth ≈ 61° west of south; same side as present, lower → long shadows toward north-east |
| `zenith` | (0.13, 0.19, 0.44) | `#213070` | `#6D84BB` | Dusk-leaning blue, slightly violet |
| `horizon` | (1.00, 0.56, 0.32) | `#FF8F52` | `#E5CCB1` | Orange horizon glow |
| `haze` | (0.98, 0.66, 0.44) | `#FAA870` | `#E3D3C2` | Warm haze band |
| `ground` | (0.30, 0.23, 0.17) | `#4D3B2B` | `#A4927E` | Warm brown bounce |
| `fog` (FogExp2) | (0.93, 0.66, 0.45) | `#EDA873` | `#E1D3C3` | density **0.0056** |
| `hemiSky` / `hemiGround` | sRGB `#F3B98A` / `#5B4634` | — | tint ≈ `#C59E76` / `#352315` (× 0.42 intensity) | Amber sky fill, dark umber bounce |
| Derived: mid-sky at 30° elevation | (0.53, 0.36, 0.38) | — | `#C8B2B6` | Mauve transition band — the signature memory gradient |
| Derived: horizon band at ~3° elevation | (0.94, 0.62, 0.42) | — | `#E1D0BE` | Warm cream glow |

| Setting | Value |
|---------|-------|
| `sunInt` | **3.3** |
| `hemiInt` | **0.42** |
| `envInt` | **0.52** |
| `exposure` | **1.0** (unchanged — the shift is colour and contrast from light, not exposure) |
| `cloudAmt` | **0.70** (slightly more cloud, same white-warm lit / haze-grey shadow logic with 0.4 weight of sun tint) |
| Fog density | **0.0056** (≈ 8 % at 50 m, 27 % at 100 m) |

### 2.3 Palette usage rules

1. **Blend only through the sky system.** `sky.setMemoryTarget(1)` eases at `dt × 1.6`; `sky.snapMemory(v)` is for deterministic debug captures only. Never lerp `scene.fog` or `renderer.toneMappingExposure` elsewhere.
2. **Memory never changes time of day abruptly.** Enter: palette eases in over ~0.8–1.2 s under a soft warm fade + letterbox. Exit: palette eases back; the present must be *exactly* the state you left.
3. **No third palette.** Scenes 05 and 08 use the same present palette in exploration and the same memory palette in memory; 08 simply holds the memory blend longer before release (slower release constant — [planned], configure per memory, not per scene).
4. **Fog stays thin.** Present density must stay ≤ 0.0045 and memory ≤ 0.0060 unless this sheet is revised; distance is expressed by horizon haze colour and blue-shifted mountain colours, not by milk.
5. **Clouds are cumulus, not overcast.** Present coverage 0.55 gives scattered towers with clear blue between; never let cloud cover exceed ~0.75 in the present.

---

## 3. Material direction per surface

Target values are what the eye should read on screen in present afternoon light. "Authored base" approximates the procedural generator's mid value before lighting. Roughness values are `MeshStandardMaterial` targets / generator midpoints.

| Surface | Looks like | Authored base (approx.) | Roughness / normal | Procedural source [built] | Weathering allowed | Avoid |
|---------|------------|-------------------------|--------------------|---------------------------|--------------------|-------|
| **Asphalt** | Sun-bleached mid-dark grey, fine aggregate sparkle, hairline sealed cracks, two slightly darker wheel tracks, dusty edges | `#252524` base, lit to mid-grey | R 0.86, normal 1.6 | `T.asphalt()` + vertex-colour tracks in `terrain.js` | Faint tar cracks, wheel-track sheen, edge grime into gutter | Blue-black fresh tarmac, painted lines, puddles everywhere, uniform noise |
| **Concrete** (gutters, channel, slabs, bases) | Cool-warm pale grey, porous pinholes, faint form lines, green algae only where damp | `#999691` | R 0.88–0.92, normal 1.8 | `T.concrete()` | Algae at channel bottom and wall bases, grime patches, drip streaks | Bright white kerb, stark black joints, cracked/broken slabs |
| **Block wall (CMU)** | Warm grey unfilled blocks, per-block tone jitter, recessed mortar, slight bevel, algae at base | Block ≈ `#868379`, mortar ≈ `#9E9C94` | R 0.90, normal 3.2 | `T.blockWall()` — tile 0.8 × 0.8 m = 2 × 4 blocks (0.4 × 0.2 m module) | Algae/low grime, darker damp courses, slight tone drift per block | Painted murals, moss carpets up the whole face, broken/collapsed sections |
| **Plaster** | Cream, white, sand or ochre lime plaster, patchy, soft trowel variation, rain streaks under eaves, algae near plinth | Cream ≈ `#DBD6C4`; sand ≈ `#C7B899` | R 0.86, normal 1.5 | `T.plaster('cream' \| 'white' \| 'sand' \| 'ochre')` | Vertical drip streaks, faint algae, uneven sun-fade | Clean plastic white, black mould everywhere, peeling to brick |
| **Wood** (siding, engawa, eaves, frames) | Weathered cedar going grey-brown, visible board gaps, grain streaks, sun-bleached board edges | Dark ≈ `#332216`, grey ≈ `#5C4D3D` | R 0.82, normal 3.0 | `T.woodSiding()` — 8 boards per 1.6 m; engawa boards can reuse with horizontal repeat | Grey weathering on sun side, darker damp near ground, worn engawa edge | Orange varnished pine, plastic-looking logs, charred wood |
| **Kawara tiles** | Slate blue-grey to charcoal, glossy enough to catch sky highlights, lipped overlapping courses, pronounced ridges | ≈ `#36393F` | R 0.62 (0.55–0.70), normal 5.0 | `T.roofTile()` — 6 columns × 4 courses ≈ 1.2 × 1.0 m | Lichen/bleach patches, a little warm rust bloom, darker under course lips | Terracotta orange, neon blue, mirror-glazed plastic |
| **Painted metal** (vending, shutters, rails, bridge) | Chalky paint with scratches, grime in lower corners, rust creeping from edges and fittings | Default ≈ `#DBD9CC`; body colours chosen per prop | R 0.32 → 0.72 with grime/rust, normal 1.0 | `T.paintedMetal(color, seed)` | Edge rust, lower-skirt dust, faded top surfaces | Chrome mirror, saturated toy colours, totally clean showroom paint |
| **Glass** | Slightly green-grey or warm-tinted panes; strong sky reflection at grazing angles; visible interior shadow behind | — | Low roughness (≈ 0.05–0.12) `MeshPhysicalMaterial` or standard with envMap; transparency/opacity per pane | Material parameters + `scene.environment`; interior shell behind | Dust film at edges, one slightly cleaner hand-wiped patch (est.) | Pure black holes, mirror without transparency, cracked panes everywhere |
| **Water** (paddy, channel, later river) | Dark green-brown body, mirror of sky/poles at grazing angles, fine wind ripples, no foam except at obstacles (river) | Paddy `#37422F`, channel `#2C3B30` | R 0.05–0.06, envMapIntensity 1.6–1.9, normal ≈ 0.3–0.55 | `terrain.js` ripple normal map + scrolling offsets | Slight turbidity, drowned weeds near bunds | Tropical cyan, opaque paint, sun-glitter carpet, oil-slick rainbow |
| **Leaves / grass / rice** | Layered green with yellow-green lit tips and deep shaded interior; mid-summer lush but not neon | Leaf hue 78–120°, sat 34–64 %, lightness 16–42 % + outer-leaf lift | Alpha cards, double-sided; standard material roughness 0.9 | `genLeafCluster`, `genGrassClump`, `genRicePlant` | Slight yellowing on outer leaf rims (already in cards), dust near road | Saturated `#00FF00`, plastic broadleaf gloss, autumn colours in July, flower spam |
| **Fabric** (curtains, zabuton, noren, bag, clothing in memory) | Matte woven cotton/linen, soft folds, sun-warmed; whites are off-white not paper-white | Off-white `#EDE6D8`, indigo `#2E3F5C`, muted olive `#6B6F4E` [est] | R 0.9–1.0, sheen none (standard material) | Procedural weave normal/texture (new generator) or solid colour + normal | Faint sun-bleach on folds, dust at hem | Glossy polyester, logo prints, saturated primary colours |
| **Furniture** (low table, tansu, bench, desk, crates) | Used timber and aged lacquer, rounded worn edges, matte with small specular from handling | Wood ≈ `#5C4D3D`; lacquer dark brown `#2F2119` [est] | R 0.45–0.75, normal 1.5–3 | `T.woodSiding` / `T.paintedMetal` variants + Blender kit later | Worn edges, ring marks on tables, dust line on shelves | Modern flat-pack gloss, showroom white, rusted junk |
| **Paper / print** (photos, notebook, receipt) | Matte off-white with slight curl, warm aged whites, crisp ink | Paper `#F1EBDD`, ink `#2A2622` [est] | R 0.85–0.95, no metal | Canvas-drawn text/handwriting; in-engine photo captures | Soft creases, sun-tan on edges, one coffee ring at most | Glowing white, synthetic-looking fonts, gibberish pseudo-text |

**Universal material rules**

- **Two greys, two greens.** Keep most values in a narrow mid-range; let sun, sky and one saturated man-made accent (vending front) carry contrast.
- **Roughness breaks the CG look.** Almost everything architectural sits at 0.75–0.95 roughness; only water, tiles, glass, painted metal and fresh paint go lower.
- **Normals are felt, not seen.** At eye height the normal map should show on grazing light and disappear in flat frontal light.
- **No texture should contain its own lighting.** No baked shadows, no painted highlights (except tiny card details drawn as material variation).

---

## 4. Lighting rules

### 4.1 Present afternoon

1. **One sun, one shadow.** Directional light from `sunDir` (−0.62, 0.74, 0.30); sunlit faces warm white, shadows cool blue-grey from hemi + env. Shadows fall toward **north-east** (away from the south-west sun).
2. **Shadow crispness.** 4096² PCFSoft over a 76 × 68 m frustum (≈ 1.9 cm per texel); poles and wires must cast thin readable shadows on asphalt; foliage cards cast dappled, broken shadow, never a solid black blob (alpha-tested cards in the shadow pass, no double-sided blobs).
3. **Warm bounce from concrete.** Sunlit concrete and pale plaster are the second light source of the scene. Keep concrete bright enough to bounce; hemisphere ground tint (`#6D7355`) and environment handle the warmth — do not add extra fill lights in the present.
4. **Deep vegetation greens.** Leaves in direct sun are yellow-green; leaves in shade drop two stops and stay *green*, never black. No glowing subsurface.
5. **Blue atmospheric distance.** Mountains step from forest green (near ring, base 0.085/0.13/0.085) to blue-grey (far ring, 0.14/0.19/0.24); the horizon haze band ties the furthest ridge into the sky. Distance should read blue before fog reads grey.
6. **No heavy fog, no heavy bloom.** FogExp2 0.0036; bloom threshold high, strength low; a viewer should *notice* bloom only on the sun disc and the vending-machine light.
7. **Emissives.** Exactly one intended emissive in Scene 01: the vending machine display + tube (cool-white interior glow, warm-white tube). Optional small warm point light with ≤ 2 m reach [est]; nothing else emits.
8. **Exposure discipline.** `toneMappingExposure = 1.0` in both palettes. If a frame looks dark, fix albedo/fill, not exposure.

### 4.2 Memory late afternoon

1. Same sun rig, lower (23.5°) and amber (sunColor `#FF9952` linear): long shadows, warm rim on figures and roofs, cooler violet-blue sky above (`#6D84BB` display estimate).
2. Longer shadow reach means **more of the road sits in building/wall/tree shadow** — compose so the sunlit strip is where the memory happens.
3. Haze and fog density rise (0.0056); the horizon glows amber (`#E5CCB1` display estimate) and the mid-sky turns mauve (`#C8B2B6`).
4. Ambient drops (hemi 0.55 → 0.42, env 0.72 → 0.52): shadows deepen slightly, colours get richer, overall exposure unchanged.
5. **Figures only here.** Jay and Sunghoon, their bicycles, hands and silhouettes exist only while the memory layer is active. Figures are warm-rimmed, partially backlit, slightly soft at the edge of focus — never crisp front-lit character models.
6. **Heat shimmer reduces** in memory; grain and vignette hold.

### 4.3 Exposure & contrast targets (for still review)

| Check | Present | Memory |
|-------|---------|--------|
| Sky near horizon | Pale blue-white, not clipped to pure white | Warm cream-orange, not clipped to pure white |
| Sky at zenith | Clearly blue | Violet-blue |
| Deepest vegetation shadow | Readable green interior, not black | Deeper, still readable |
| Sunlit concrete | Bright but textured (not blown) | Amber-lit, texture visible |
| Asphalt in sun | Mid-grey | Warm grey with amber highlights |
| Overall feel | "It's hot." | "It's getting late." |

---

## 5. Camera & motion rules

### 5.1 First-person exploration [slice]

| Parameter | Value | Note |
|-----------|-------|------|
| Eye height | **1.62 m** above local ground | Fixed in the slice (no crouch) |
| Field of view | **55° vertical** (≈ 88° horizontal at 16:9) | [est] target; keep 50–60° so poles and eaves feel tall without wide-angle distortion |
| Walk speed | **1.5–1.8 m/s** (default ≈ 1.6 m/s) | Unhurried; 17.4 m from START to the bicycle ≈ 10–12 s. No sprint in the slice |
| Acceleration / deceleration | ≈ 0.15–0.25 s time constant each way | Smooth ease-in/out; no instant velocity steps |
| Step bob | Amplitude **1.5–2.5 cm**, ≈ **1.9 Hz** at walk speed, vertical only | Subtle; halved or off during memories and while reading a prompt |
| Look | Pointer lock; yaw free, pitch clamped ≈ ±75°; responsive, no sluggish smoothing | No auto-centering, no cinematic look-away while walking |
| Roll / FOV kick | None | Never add speed-FOV or camera roll |
| Near / far plane | Near 0.08–0.10 m, far ≥ 700 m (sky dome forced to far plane via `gl_Position.xyww`) | Avoid z-fighting on grates and walls |
| Collision | Corridor clamp (`lateral ±2.72`, `z −70…+35`) + interactable AABBs [slice] | Slide along walls; no tunnelling, no step-down wobble in gutters |
| Turning | Pointer-lock look only | No third-person orbit, no shoulder camera |

### 5.2 Memory camera

| Memory type | Camera behaviour |
|-------------|------------------|
| **A — cinematic** (e.g. 01 bicycle memory) | Authored motion: near-static hold with very slow drift/pan (≤ 1 m movement, ≤ 15° yaw), looking along the action so riders pass through the present frame. Player look/move suspended; eye height may drop to seated (≈ 1.1 m) per memory; FOV may tighten to ≈ 50° [est]. |
| **B — environmental** | Player keeps free look and slow walk inside a small radius around the anchor; FOV tightens slightly (≈ 52°); bob suppressed; palette + audio + ephemeral elements carry the memory. |
| **C — audio-led** | As A or B with the camera deliberately still; subtitles and spatial audio do the work. |

**Memory transitions (all types)**

1. Interact → input locked (≈ 0.25 s) → warm fade overlay rises (0.4–0.6 s) while the palette starts easing to memory (`dt × 1.6`) → letterbox bars close to **2.39:1** (0.4 s) → memory audio bed crossfades in (0.8–1.2 s).
2. During the memory the reticle and prompts are hidden; only letterbox, optional subtitles and any minimal hint remain.
3. Exit (authored end or automatic after the final beat): subtitles clear → letterbox opens (0.4 s) → warm fade dissolves (0.6 s) → palette eases back to present → **restore the exact stored pose** (position, yaw, pitch, FOV, bob phase = 0), audio returns to the exact present mix state, input unlocks only after the pose is restored. No leftover drift, overlay, FOV change or bloom difference.
4. **Snap rule:** returning must never move the player, even a centimetre. Store the pose before the first fade frame and write it back verbatim.

---

## 6. Memory presentation design

| Element | Specification |
|---------|---------------|
| **Warm fade / tint** | Full-screen overlay in warm amber-white (≈ `#FFD9B4`, alpha 0 → 1 → 0) under the memory palette. Never hard-cut to black unless the memory's first beat is a blink. On exit the last frame dissolves back to the present. |
| **Letterbox** | Aspect mask to **2.39:1** (bars top/bottom), matte near-black `#0E0C0A`; subtitles and hints sit inside the picture area, never on the bars. |
| **Subtitles** | Clean humanist sans (open licence), ≈ 0.95 rem, off-white `#F4EFE6` at 92 % with a soft 1 px dark shadow, centred in the lower picture area, max 2 lines; speaker name small-caps or omitted when obvious; timed to the voice track; 120 ms fade; no karaoke animation. |
| **Scene label** | On entering a scene during exploration: small serif caption "01 — Village Entrance" fades in for ≈ 2.5 s at ≈ 45 % opacity in a corner of the picture; no banner, no icon, no sound sting. |
| **Audio (memory)** | Restrained pad: 2–4 sustained notes, slow attack, no melody lead, low in the mix. **Freewheel ticking** as the rhythm of 01; **one bicycle bell** as punctuation; cicadas narrowed and slightly reverberant; voices dry and close. Pad sits clearly *under* cicadas/voices [est]. |
| **Figures in memory** | Jay and Sunghoon only; seen from behind/side or partially backlit at 4–20 m; natural riding posture; both riders heading north, homeward, in the same direction; laughter arrives slightly before they fully enter frame. No floating name tags. |
| **Photograph interaction (07)** | Physical, not UI: the view moves to table level, photographs are looked at and one is "picked up" with the reticle. No grid, no folder, no counter. The back of a print may show a handwritten date. |
| **Re-entry** | Any memory can be entered again from the same interactable (or from the Photograph Room). Nothing is consumed and nothing is marked "done" in the world. |

---

## 7. UI tone

| Element | Rule |
|---------|------|
| **Title** | Minimal serif (SIL OFL serif chosen when the UI is built), generous letter-spacing, large, warm off-white `#F2EDE4` over the first frame; optional small line "a summer we left behind". No logo mark, no drop-shadow glam, no animated shine. |
| **Reticle** | Thin ring or 3 px dot at screen centre, ≈ 35–50 % opacity with a 1 px dark halo; expands ~20 % or brightens when an interactable is in range. Hidden during memories and photo examination. |
| **Prompt** | One line, lower-centre: *Examine the bicycle* with a small neutral key glyph (E / left-click). Fades in over 150 ms when the interactable is inside radius + gaze cone, disappears immediately on leaving. No exclamation marks, no "Press E to…!". |
| **HUD** | Nothing else in exploration: no minimap, compass, objective list, stamina, memory counter ("3/8" is forbidden), or collectible toasts. |
| **Pause / settings** | Serif headings, quiet sans items: Resume · Audio · Quality · Back to title. Quality: Auto / High / Mid / Low (see `03-tech-audit.md` §8). |
| **Colour** | Text `#F2EDE4` at 88–94 %; secondary `#C9C0B2`; the only accent is memory-amber `#FF9952`, used as a hairline or tiny indicator during memory — never as a button fill. |
| **Motion** | Fades 150–300 ms, ease-out; no bounces, no spring overshoot, no parallax menus; hover and press sounds are soft ticks at most. |
| **Loading** | Title over a calm warm-grey field or a slowly resolving still of the road; no spinner, no percentage bar, no gameplay tips. Target ≤ 2.5 s on Tier A. |

---

## 8. Anti-slop checklist (run on every render review)

### Composition & camera
- [ ] Horizon sits naturally (roughly lower third to centre) with readable mountain layering; the road curves out of frame rather than stopping.
- [ ] At least one of pole/wire line, gutter line or bund line leads the eye into depth; no symmetrical, staged "concept art" framing.
- [ ] Eye height reads as a 1.62 m person: the 1.35 m wall top sits just below eye level; eaves and poles feel tall.
- [ ] Foreground has one specific, non-decorative anchor (grate, wall corner, bicycle, step) — not an empty blur.

### Light & atmosphere
- [ ] Shadows fall consistently toward the north-east in the present (sun south-west, elevation ≈ 47°); no baked light from another direction.
- [ ] Sky shows blue between cumulus; the horizon carries the haze band; distant ridges are blue-shifted, not grey-fogged.
- [ ] No bloom veil over the frame; the sun disc and the vending-machine light are the only obvious bright emitters.
- [ ] In memory, the palette reads amber/mauve (display estimates `#E5CCB1` horizon glow, `#C8B2B6` mid-sky, `#6D84BB` zenith) with longer shadows and visibly calmer heat shimmer.
- [ ] Exposure is identical across states (1.0); nothing is crushed to black or clipped to white except the sun disc.

### Materials & geometry
- [ ] Concrete reads pale and slightly porous; asphalt is mid-grey with aggregate and two wheel tracks; the block wall shows its 0.4 × 0.2 m module.
- [ ] Kawara reads slate blue-grey with lipped courses and soft sky highlights; pitch ≈ 4.5–5.5 sun (24–29°) [est].
- [ ] No texture repeats obviously more than ~4–5 times at eye level in the foreground.
- [ ] Vegetation varies hue and lightness; shaded leaves stay green; no neon, no autumn colours in July.
- [ ] Paddy and channel water are dark and mirror sky/poles; river water later follows the same rule; no cyan, no foam lines in paddies.
- [ ] 1 m close-ups pass: no melted geometry, floating wheels, z-fighting, paper-thin walls or unreadable props.

### Life, emptiness & memory
- [ ] Present-day shows *use without people*: swept gutter, stocked vending machine, water in paddies, half-open shutter, parked bicycle — zero NPCs and zero "abandoned" cues (broken glass, collapse, overgrowth across the road).
- [ ] Jay and Sunghoon appear only while a memory is active; figures are backlit/partial, well-proportioned, never front-lit mannequins.
- [ ] Memory 01 reads as *riding home, laughing* — not racing, not a chase, not a stunt.
- [ ] Scene 06's ambiguity is a sound/shadow/leaf detail — no creature, no gore, no jump-scare frame.
- [ ] Exiting a memory reproduces the identical present frame (compare before/after stills at START, bicycle, shop apron, vista).

### UI & sound
- [ ] Title is serif, quiet, legible; reticle is thin; prompt is one line; no markers, counters or minimaps anywhere.
- [ ] Subtitles sit inside the 2.39:1 picture, max two lines, readable over bright sky.
- [ ] Present audio is cicada-led with wind/gutter/small man-made details; memory pad never buries cicadas or voices; one bell in 01, not a cascade.
- [ ] No UI sound louder than a soft tick; no collectible chimes.

### Immediate fails
- [ ] Any AI-generated-looking texture/image/asset, real brand logo, or anime/cel-shaded treatment.
- [ ] Any visible figure, ghost or name-tag in present-day exploration.
- [ ] Any "quest" or "memory 3/8" UI, minimap, or glowing objective marker.
- [ ] Heavy fog, heavy bloom, lens flare, teal-orange grade, or a vignette strong enough to notice at first glance.

---

## 9. Scene-by-scene look targets

| Scene | Present look target | Memory look target | Signature frames for review |
|-------|---------------------|--------------------|------------------------------|
| **01 Village Entrance** [slice] | Afternoon glare on pale asphalt; block wall + bicycle left; vending colour accent + poles right; paddies and blue ridges beyond | Amber low sun from behind-left; two riders passing through the present frame; 2.39:1; bell + freewheel | START (z 31) looking north · bicycle close-up (z ≈ 14.8, lateral ≈ −1.6) · memory peak with riders on the road · return frame identical to pre-memory |
| **02 The House** [planned] | Engawa in shade, garden sunlit, interior cool with warm bounce | Room glowing amber, dust in a shaft, fan turning, a hand reaching for the camera | From the dining table through the open sliding door to the garden |
| **03 The School** [planned] | Empty classroom, hard afternoon light bars across desks, dim corridor | Low amber sun raking from the window side, long desk shadows, chalk dust in the air | Third-row desk with notebook, windows on the left |
| **04 The Local Shop** [planned] | Shaded apron under the awning, vending/garden glow, bright paddies beyond | Shopfront warm-lit, bench at the edge of sun, two seated silhouettes | Seated eye-level along the bench toward the road |
| **05 The Riverside** [planned] | River silver-blue under pale sky, reeds green, bridge clean against it | Water amber-mauve, two figures on the bank, one standing with a camera | From the west bank looking upstream at bridge + figures |
| **06 The Wooded Path** [planned] | Deep green shade, dappled light, cool soil, bright clearing at the old tree | Dimmer, quieter, warmer leaf highlights, a subtle shadow that is not quite right | Trail corridor with the old tree ahead · memory frame with the shape between trunks |
| **07 Photograph Room** [planned] | Tatami pale gold-green, shoji glow, garden green through the opening | Room stays present; memories take over after selection | Low table with photographs, garden soft behind |
| **08 Final Location** [planned] | Late present afternoon, river bend, tall grass, the road bend tiny across the paddies | Memory palette held longer; road bend and river both amber; two figures still, not speaking | Looking west from the bend toward `vistaZ = −58` · same view relit in memory |

---

*End of `04-visual-direction.md`. When in doubt: less effect, better light, real materials — let the place be the main character.*
