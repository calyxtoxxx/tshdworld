# Milestone 1 · Connected World Layout

**Project:** THE SUMMER WE LEFT BEHIND
**Scope:** one continuous rural village map — not eight unrelated demos. This document defines where every scene sits, how the player walks between them, what the implemented Scene 01 contains down to the metre, and how Scenes 02–08 plug into the same layout format.
**Source of truth for coordinates:** `src/core/layout.js`. Everything in §4 is read from or computed from that file (plus `src/world/terrain.js`). Anything not in `layout.js` yet is labelled **[planned]**.

```
STATUS LEGEND
  [built]    in the repository and verified (layout.js, sky.js, textures.js, terrain.js)
  [slice]    vertical slice for this milestone: Scene 01 + bicycle memory. Modules authored in
             parallel this milestone (vegetation, buildings, props, bicycle, memory, soundscape, main)
  [planned]  designed and placed on this map only; not implemented
```

---

## 1. Coordinate system & conventions

| Convention | Rule |
|------------|------|
| Units | 1 world unit = 1 metre. Eye height 1.62 m. |
| Axes | **+Y up. North = −Z (toward the mountains). South = +Z. West = −X. East = +X.** |
| Facing | Player spawns facing −Z (north, into the village). Facing north, left = west (−X), right = east (+X). |
| Road coordinates | `(z, lateral)` → world `(roadX(z) + lateral, y, z)`. **Negative lateral = left (west) side; positive lateral = right (east) side.** |
| Road centreline | `roadX(z) = 1.4·sin((z+6)·0.022) + 0.4·sin(0.05z + 0.7)` — an S-curve drifting between x ≈ −1.6 and +1.4 m |
| Yaw helper | `roadYaw(z) = atan(roadDeriv(z))` max ≈ **2.9°**, so objects "along the road" only need small yaw corrections |
| Scene 01 play bounds | `z ∈ [−70, +35]`, `lateral ∈ [−2.72, +2.72]` (`WORLD.playZMin/Max`, `playLatMin/Max`) |
| Road mesh bounds | `z ∈ [−80, +42]` (`WORLD.roadZMin/Max`); terrain extends a little beyond (z +48 → −84) |
| Landmark registry | `LANDMARKS` in `layout.js`; every module must read positions from there, never hard-code |

**Why "z +35..−5" for Scene 01:** the entrance scene's *authored* content (walls, vending, bicycle, shop approach) lives between z = +35 and z = −5. Walking past z = −5 is the seam into the mid-village stretch (house B, shrine steps, paddies), which stays walkable in the slice as connective tissue.

---

## 2. Whole-village map (all 8 scenes)

```text
|^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^M O U N T A I N S  (north, -Z)^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
|^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
|                                       :====:                                                      
|^^^^^^^^^^^^^^^^^^^^^^^^^^.............:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~   ≈≈≈≈ bank     
|^^^^^^^^^^^^^^^^^^^^^^^^^^.............:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~   ≈≈≈≈          
|^^^^^^^^^^^^^^^^^^^^^^^^^^.###########.:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~   ≈≈≈≈ bend     
|^^^^^^^^^^^^^^^^^^^^^^^^^^.##  SCHOOL .:====:~~~~~~~~~~R I C E   F I E L D   A~~~~  ≈≈≈≈≈≈[08]     
|^old tree^^^^^.............###########.:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  ≈≈≈≈≈≈         
|^^^^^^^^T.....^^^^^^^^^^^^.............:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  ≈≈≈≈≈≈         
|^^^^^^^^^^..^^^^^^^^^^^^^^.............:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  ≈≈≈≈≈≈         
|^^^^^^^^^^^^..^^^^^^^^^^^^.[03]........:====:----------------.-------------------- [=]≈≈≈          
|^^^^^^^^^^^^^^..^^^^^^^^^^.............:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~   ≈≈≈≈:         
|^^^^^^^^^^^^^^^^..^^^^^^^^.............:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  :≈≈≈≈:[05]     
|^^^^^^^^^^^^^^^^^^...^^^^^....--------.:====:~~~~~~~~~~R I C E   F I E L D   A~~~~  :≈≈≈≈:path     
|^^^^^^^^^^^^^^^^^^^^^...^^......[C]....:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  :≈≈≈≈:         
|^^^[06]^^^^^^^^^^^^^^^^^..    -------- :====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  :≈≈≈≈:         
|^^^trail^^^^^^^^^^^^^^^^^^.^^^^^^^^^^^ :====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  :≈≈≈≈:         
|^^^^^^^^^^^^^^^^^^^^^^^^^^ ^^^shrine^. :====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  :≈≈≈≈:         
|^^^^^^^^^^^^^^^^^^^^^^^^^^ ^^^^[S]^^^..:====:----------------.--------------------  :≈≈≈≈:         
|^^^^^^^^^^^^^^^^^^^^^^^^^^ ^^^^^^^^^^^ :====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  :≈≈≈≈:         
|^^^^^^^^^^^^^^^^^^^^^^^^^^ ^^^^^^^^^^^ :====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  :≈≈≈≈:         
|^^^^^^^^^^^^^^^^^^^^^^^^^^ ^^^^^^^^^^^ :====:~~~~~~~~~~R I C E   F I E L D   A~~~~  :≈≈≈≈:         
|                           ............:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~  :≈≈≈≈:         
|                           .+---------+:====:~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~   ≈≈≈≈          
|                           .|   [B]   |:====:                                        ≈≈≈≈          
|                           .+---------+:====: ..............                         ≈≈≈≈          
|                           ...........::====: ...#######....                         ≈≈≈≈          
|                                      ::====: ...## [04] SHOP #                                    
|                                      ::====: ...#######....                                       
|                                      ::====: ..............                                       
|                                      ::====: ..............                                       
|                                      ::====: ..............                                       
|                        ..............::====: [V]...........                                       
|                        .+------------B:====: ..............                                       
|                        .| [02]  [07] ::====::~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~                 
|                        .|  house A   ::====::~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~                 
|                        .|  + garden  ::====::~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~                 
|                        .+------------.:====::~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~                 
|                        ..............::====::~~~~~~~~~R I C E   F I E L D   B~~~~                 
|                        ..............::====::~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~                 
|                        ..............::S===::~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~                 
|                        ..............::====::~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~                 
|                        ..............::====::~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~                 
|                                       :====: ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~                 
|                                       :====:                                                      
```

**Scale (schematic, not exact):** columns c1 → c99 ≈ x −55 m → +76 m (**≈ 1.33 m per column**); rows r0 → r44 ≈ z −74 m → +42 m (**≈ 2.65 m per row**). East–west is compressed relative to north–south; the road is drawn straight even though `roadX(z)` drifts ±1.6 m.

**Legend**

| Symbol | Meaning | Symbol | Meaning |
|--------|---------|--------|---------|
| `:` | gutter edge of road corridor | `~` | rice paddy (water) |
| `=` | asphalt (road corridor = `:` + 4 × `=` + `:`) | `-` | paddy bund; `.` gap in bund (walkable) |
| `^` | forest / mountain backdrop | `≈` | river |
| `.` | yard, garden, trail, apron, lane | `:` (vertical, by river) | bank path |
| `#` | building footprint | `[01]`…`[08]` | scene zones |
| `[S]` | shrine steps gap (z = −27) | `T` | old tree (Scene 06 end) |
| `[=]` | pedestrian bridge (z ≈ −47) | `[V]` | vending nook (z = +10.4) |
| `S` | player start (z = +31) | `B` | bicycle (z = +13.6) |
| `[A]/[B]/[C]` (A/B/C houses) | House A = Scenes 02 + 07; House B, House C = backdrop houses | `[04]` block | local shop building |

**What the map is saying**

- The **road** is the spine. Everything is reached by leaving it for a short spur and coming back.
- **West of the road** is domestic and wooded: House A (02 + 07), House B, the shrine gap, House C, then the school (03) and the forest trail (06) climbing north-west behind it.
- **East of the road** is productive and open: vending nook, shop apron, Rice Field B (south), Rice Field A (three plots, north), the irrigation channel and muddy track, and finally the river (05, 08) beyond the paddies' east edge.
- The **loops** in §6 (house, forest, riverside) mean almost no scene is a dead end; the river bend in 08 is the one deliberate terminus.

---

## 3. Scenes, zones, interactables & memories

### 3.1 Scene placement table

| Scene | Name | Zone (world coordinates) | Zone centre (x, z) | Reached from | Status |
|-------|------|--------------------------|--------------------|--------------|--------|
| **01** | Village Entrance | Road corridor `roadX(z) ± 2.65`, z **+35 … −5** (walkable corridor to −70) | (≈ +1.3, +13) | **START** at z = +31, lateral +0.55 | **[slice]** — core layout, terrain, sky, textures [built]; buildings, vegetation, props, bicycle, memory, audio, main authored this milestone |
| **02** | The House | House A plot west of road: x **−20 … −3.2**, z **+6 … +27**. House footprint (est.) x −16.5 … −6.6, z +14.5 … +24.5; east garden x −6.6 … −3.0 | (−9.5, +19.5) | Gate gap in left block wall at z ≈ **+20.5** → garden path → engawa (east side) → dining room | House exterior **[slice]** (House A landmark); garden details, interior, camera prop, memory **[planned]** |
| **03** | The School | West of road behind a school lane: x **−25 … −6**, z **−44 … −62**. Building x −22 … −8, z −58 … −50; yard in front (south and east); lane along x ≈ −5.5 | (−15.5, −52) | School lane/gate on the left at z ≈ **−46** (planned 2.4 m gap), or from the forest trail at the north yard | **[planned]** — zone reserved; buildings/vegetation in the slice do not yet include it |
| **04** | The Local Shop | East-of-road apron: x **+4.5 … +16**, z **+2 … −8.5**. Shop building (est.) x +6.6 … +12.4, z −4.6 … −0.2; outdoor bench/seating on the south-west side facing the road | (+9.5, −2.2) | Directly off the road at z ≈ −2.2: cross right gutter onto the apron (no channel here — channel starts at z = −11.4) | Shop building + vending **[slice]**; bench/seating, bottle/receipt props, interior, memory **[planned]** |
| **05** | The Riverside | North-east, beyond Rice Field A: river corridor x **+52 … +64**, z **−34 … −66**; bank strip west x +51.2 … +55; east bank path x +64 … +68. **Pedestrian bridge at (x ≈ +59, z ≈ −47)**, span ≈ 14 m, deck width 2.0 m (est.), deck y ≈ +0.3 above bank | (+59, −47) | Channel slab at z = **−50.5** (exists) → muddy track north → bund gap at z = −47.25 → east along bund → river bank; or bund gap z = −26.25 from slab z = −30.5 | **[planned]** — terrain, river, bridge, bank dressing, memory |
| **06** | The Wooded Path | North-west forest: x **−56 … −27**, z **−28 … −64**, ground rising from y ≈ +2 at trailhead to y ≈ +12–14 at the old tree. Footprint ≈ 29 × 36 m | Trailhead (−3.5, −27) → old tree (−42, −57) | Shrine steps gap on the left at z = **−27** (landmark exists); trail climbs west then north-west; a return spur drops east from the old tree to the school's north yard | **[planned]** — spline terrain, trail, forest kit, belonging prop, memory |
| **07** | The Photograph Room | Tatami room inside House A on the garden (east) side: x **−13 … −7**, z **+15 … +23**, floor at y ≈ +0.45 (est.), engawa strip 1.0 m wide along its east face (x −7 … −6) | (−10, +19) | Through the sliding doors from the engawa (Scene 02); same building as 02 | **[planned]** — interior shell, photographs, selection UI, memory hub |
| **08** | The Final Location | River bend north of the bridge: x **+54 … +64**, z **−50 … −60**; focal spot ≈ (+58.5, −56) on the west/outer bank; line of sight west across Rice Field A plot 3 to the road bend at `vistaZ = −58` | (+58.5, −56) | Across the footbridge → east bank path north → cross back at the bend, or stay on the west bank path from 05 | **[planned]** — final prop, late-afternoon palette pass, sightline grooming, memory |

> **About 08 and "the village road revisited at late afternoon":** the river bend at z ≈ −56 looks straight west across the third paddy plot to the road's vanishing bend at z = −58 (the `vistaZ` landmark). Standing at 08, the road bend is ~60 m away across water and rice — close enough to read, far enough to feel like a different place. The memory relights *that* view in the late-afternoon palette, tying the final scene back to the road you started on.

### 3.2 Scene → interactable → memory table

**Memory types:** **A = cinematic** (authored camera, moving figures, letterbox, pad; plays inside the real environment), **B = environmental** (no cutaway: the same space relit + spatial audio + small diegetic changes), **C = audio** (audio-led: voices, bells, freewheel, room tone carry the memory while the camera stays free or barely moves).

| Scene | Zone | Key interactable (planned unless marked) | Type | Memory summary | Present → memory palette |
|-------|------|------------------------------------------|------|----------------|--------------------------|
| **01** | Village Entrance corridor | **Bicycle** parked in the left gutter against the block wall — `z = 13.6, lateral = −2.36` → world `(−1.38, 0, 13.6)` **[slice]** | **A/B hybrid** — cinematic memory played *in the real environment* | Jay and Sunghoon ride bicycles past, laughing, heading home. The camera stays at the present spot (or a small authored drift); the world blends to the memory palette, the two riders enter from behind-left, pass through the frame, and fade up the road toward the village; ends on a bell + freewheel ticking away north and the palette easing back. | Present afternoon → memory late afternoon |
| **02** | House A — dining room / engawa / east garden | **Old digital camera** on the dining table | **B/C** | A quiet everyday afternoon at home: sliding door half open to the garden, a fan turning, tea going cold, someone picks up the compact camera and photographs the garden/engawa for no reason. Nothing dramatic happens — the memory is the texture of an ordinary day. | Present → memory late afternoon |
| **03** | School — empty classroom | **Handwritten notebook or photograph under a desk** | **B/C** | Ordinary classroom afternoon after the others have left: desks in slanted light, a window left open, chalk dust, chairs slightly out of line; footsteps and voices pass in the corridor but never come in. | Present → memory late afternoon |
| **04** | Local Shop — outdoor seating | **Old drink bottle or receipt** near the bench | **B/C** | Buying drinks and snacks at the shop; a playful disagreement over which bottle/flavour, coins on the counter, the vending hum, laughter moving off down the road. | Present → memory late afternoon |
| **05** | Riverside — bank + footbridge | **Bag / old camera / drink bottle** left on the bank | **B/C** | A long afternoon by the water: one of them photographs the other and the river; comfortable silence held for several seconds; water, wind in the grass, a bicycle lying nearby. | Present → memory late afternoon |
| **06** | Wooded Path — near the old tree | **Small personal belonging** at the roots of the old tree (hair tie, button, or charm — not a phone) | **B** (with audio detail) | A forest walk that ends on an ambiguous detail: a cicada call stops mid-note, a shape between trunks resolves into foliage, leaf litter shifts, a second set of footprints ends at the trail edge. Nothing is named, nothing appears. No monster. | Present → memory late afternoon (dimmer under canopy) |
| **07** | Photograph Room — tatami room | **Photographs** laid on the low table / alcove | **Hub — A/B/C index** | Examine the photographs; selecting one enters its memory (camera → 02, notebook → 03, bottle → 04, river → 05, forest → 06; others unlock later). The room is where the overall story is assembled; the final photograph appears here after 08. | Room stays in present palette; memories use memory palette |
| **08** | Final Location — river bend | **Final photograph / note / belonging** on the handrail post or a bench stone | **B/C (final)** | A restrained final shared moment in late light: few words, the day ending, the road bend visible across the paddies. No twist and no melodrama — the same village, same people, now carrying the meaning of everything revisited. | Present → memory late afternoon held longer before release |

**Design constraint for memories 02–06:** each memory must leave the present-day space *visibly the same place* afterwards (R6). The belonging stays where it was; only the lighting, audio and a few ephemeral memory elements (figures, light shafts, drifting motes) change while the memory is active.

---

## 4. Implemented Scene 01 — Village Entrance (exact coordinates)

### 4.1 Constants (`src/core/layout.js`) [built]

| Constant | Value | Meaning |
|----------|-------|---------|
| `ROAD_HALF` | **2.1 m** | asphalt half-width (4.2 m road, no centre line) |
| `GUTTER_W` | **0.55 m** | concrete side gutter width, both sides |
| `EDGE` | **2.65 m** | `ROAD_HALF + GUTTER_W`: outer edge of the gutter |
| `WORLD.roadZMin / roadZMax` | −80 / +42 | extents of the road ribbon mesh |
| `WORLD.playZMin / playZMax` | −70 / +35 | walkable z-range in the slice |
| `WORLD.playLatMin / playLatMax` | −2.72 / +2.72 | walkable lateral range (just outside the gutter lips) |
| `roadX(z)` | `1.4·sin((z+6)·0.022) + 0.4·sin(0.05z + 0.7)` | centreline x at z |
| `roadDeriv(z)` | `0.0308·cos((z+6)·0.022) + 0.02·cos(0.05z + 0.7)` | d(roadX)/dz; \|max\| ≈ 0.0504 (yaw ≤ 2.88°) |
| `roadYaw(z)` | `atan(roadDeriv(z))` | yaw so an object's local −Z points down-road toward −Z |
| `roadPos(z, lateral, y)` | `{ x: roadX(z) + lateral, y, z }` | world position from road coordinates |
| `BIKE_POS` | `roadPos(13.6, −2.36, 0)` = **\(−1.382, 0, 13.6)** | bicycle anchor |

### 4.2 Landmarks with computed world coordinates [built]

`roadX` at each landmark is evaluated from the formula above; world x = `roadX(z) + lateral`.

| Landmark | z (m) | Lateral (m) | roadX(z) | World x (m) | Notes |
|----------|-------|-------------|----------|-------------|-------|
| `playerStart` | **+31.0** | +0.55 | 1.329 | **+1.879** | yaw 0 (facing −Z); eye at y = 1.62 |
| `bicycle` | **+13.6** | **−2.36** | 0.978 | **−1.382** | in the left gutter channel, ~0.53 m off the block wall's inner face |
| `vending` | **+10.4** | **+3.62** | 0.869 | **+4.490** | right side, recessed nook ~1.0 m beyond the gutter lip |
| `shop` | **−2.2** | **+9.2** | 0.336 | **+9.540** | right side single-storey shop; apron plot x +4.5…+16, z +2…−8.5 |
| `houseA` | +19.5 | −10.6 | 1.136 | **−9.464** | left, two-storey weathered plaster house (02 + 07) |
| `houseB` | −10.5 | −11.4 | −0.068 | **−11.468** | left, older dark wood house, closed shutters |
| `houseC` | −38.0 | −12.5 | −1.280 | **−13.780** | left, far house near the road bend |
| `blockWall` | z **1.0 → 34.5** | **−2.95** | 0.49 → 1.35 | −2.46 → −1.60 | left concrete block wall, height **1.35 m** (texture module 0.4 × 0.2 m) |
| `rightWall` | z **15.0 → 36.0** | **+3.05** | 1.02 → 1.36 | +4.07 → +4.41 | low right concrete wall before Rice Field B / vending nook |
| `riceFieldA` | z **−72 … −11.5** | zone lat 5.0 … 62 | — | plots **x ≈ +5.2 … +51.2** | three plots split at z = −26 / −47.25; third plot +2 m inset |
| `riceFieldB` | z **+16.5 … +40** | zone lat 5.6 … 46 | — | plot **x ≈ +7.2 … +45.2** (z +16.5 … +39) | single plot beside the entrance |
| `polesZ` | **33.5, 15.4, −3.8, −22.6, −41.5, −60.5** | **+2.94** | — | **+4.29, +3.97, +3.20, +2.27, +1.56, +1.34** | right shoulder; spacings 18.1 / 19.2 / 18.8 / 18.9 / 19.0 m (≈ half the real 30–50 m, compressed for the slice) |
| `shrinePathZ` | **−27.0** | left gap (road x −0.87) | −0.873 | gutter outer edge **−3.523** | steps/forest trail start (06) |
| `vistaZ` | **−58.0** | — | −1.601 | −1.601 | road bends out of sight; visible from 08 |

### 4.3 What `src/world/terrain.js` builds for Scene 01 [built]

| Element | Extent / parameters |
|---------|---------------------|
| Base soil plane | 700 × 700 m at y = −0.09, centred (0, −60); soil texture tiled 110× |
| Asphalt ribbon | z +48 → −84, subdivided every 2 m; 12 lateral stations from −2.1 → +2.1; **3.5 cm crown** at centre; UV 1/4.6 per metre; vertex-colour wheel-track darkening at \|lat\| 0.95 m and 1.55 m, edge grime 1.75 → 2.1 m |
| Side gutters (both sides) | Same z-range; 9-point profile: lip at ±2.10, channel floor at **y = −0.16** across lat ±2.155…±2.50, outer lip +0.02 at ±2.65 |
| Gutter grates | Bar grates (≈ 0.52 × 0.52 m, 7 bars, frame 3.5 cm) every **9.5 m** from z = 36 down, both sides (z ≈ 36, 26.5, 17, 7.5, −2, −11.5 …) |
| Irrigation channel (right) | lat **3.30 → 4.34**, z **−11.4 → −73.5**, bed at −0.50, **water surface y = −0.30**, concrete walls; scrolling ripple normal map |
| Channel footbridge slabs | Concrete slabs 1.25 × 0.12 × 1.30 m at lat 3.82, **z = −30.5 and z = −50.5** |
| Verge & farm track | Grass verge 0.62 m wide at lat 2.98 (z −11 → −73); muddy gravel track 1.5 m wide at lat 4.85 (z −11 → −73) |
| Rice Field A plots | Plot 1: x 5.22 → 51.22, z −11.5 → −26; Plot 2: same x, z −26.5 → −47; Plot 3: x 7.22 → 51.22, z −47.5 → −72. Mud y = −0.07, water y = **−0.035**, earth bunds **0.14 m high × 0.42 m wide** |
| Rice Field B plot | x 7.20 → 45.20, z +16.5 → +39 |
| Water animation | Ripple normals drift: offset.x += t·0.012, offset.y += t·0.007 |
| Mountains | Three vertex-coloured rings centred near z = −40: r₀ = 190 m / span 150 m (peaks ~70 m), r₀ = 300 / span 200 m (peaks ~124 m), r₀ = 460 / span 300 m (peaks ~194 m); colours shift from forest green to blue-grey with distance |

> Note: the paddy water plane (y = −0.035) sits 3.5 cm above the mud plane (y = −0.07). The 0.14 m bund boxes span y −0.09 → +0.05, so the water surface is 8.5 cm below their top while the bunds stand 14 cm above the base soil (y = −0.09). Paddy and channel water materials are animated in `terrain.update(t, dt)`.

### 4.4 Scene 01 ASCII map (implemented corridor, z +36 … −5)

```text
 z=+36  |                                      :*==============:*:#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        |                                      ::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        |                                     #::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
 z=+33.5|                                     #::==============:::P       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        |                                     #::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
 z=+31  |                                     #::=========S====:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        |                                     #::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        |                                     #::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        |                                     #::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        |                          ...........#::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        |                          ...........#:*==============:*:#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        |                          ...........#::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        |                          ...........#::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
 z=+24.5|--------------------------...........#::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        ||........................|...........#::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        ||.H O U S E   A..........|...........#::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        ||........................|............::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        ||.02 + 07 inside.........|............::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
 z=+19.5||........................|............::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        ||........................|...........#::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        ||........................|...........#::==============:::#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
        ||........................|...........#:*==============:*:#       ~~~~~~~~~~~~~~~~~~~~~~~~~~~
 z=+15.4||........................|...........#::==============:::P                                  
        |--------------------------...........#::==============:::#                                  
 z=+13.6|                          ...........#:B==============:::                                   
        |                          ...........#::==============:::......                             
        |                          ...........#::==============:::......                             
        |                                     #::==============:::......                             
 z=+10.4|                                     #::==============:::.[V]..                             
        |                                     #::==============:::......                             
        |                                     #::==============:::......                             
        |                                     #:*==============:*:                                   
        |                                     #::==============:::                                   
        |                                     #::==============:::                                   
        |                                     #::==============:::                                   
        |                                     #::==============:::                                   
        |                                     #::==============:::                                   
        |                                     #::==============:::                                   
 z=+1   |                                     #::==============:::                                   
        |                                      ::==============:::            --------------------   
        |                                      ::==============:::            |.[04] S H O P.....|   
        |                                      :*==============:*:            |.seating in front.|   
 z=-2.2 |                                      ::==============:::            |..................|   
        |                                      ::==============:::P           |..................|   
 z=-4.8 |                                      ::==============:::            --------------------   
 z=-5   |                                      ::==============:::                                   
        ↑ column index 0…91 (lat = −14.0 + col × 0.30 m)
```

**Column reference (lateral → column):** −14.0 m → c0 · −11.0 → c10 · −8.0 → c20 · −5.0 → c30 · **−2.95 (block wall) → c37** · **−2.65 (left gutter outer) → c38** · **−2.1 (asphalt edge) → c40** · **0 → c47** · **+0.55 (start) → c49** · **+2.1 → c54** · **+2.65 → c56** · **+3.05 (right wall) / +2.94 (poles) → c57** · **+3.62 (vending) → c59** · **+5.6 (Field B edge) → c65** · **+9.2 (shop) → c77**.

**Legend:** `=` asphalt · `:` concrete gutter (3 columns each side) · `*` gutter grate · `#` block wall / right wall · `[V]` vending machine in recessed nook · `P` utility pole · `S` player start · `B` bicycle · `.` ground, garden, nook, yard · `~` Rice Field B water · `-`, `|` building outline.

**What to notice in the map**

- The **left block wall (`#` at c37)** runs from z = +34.5 down to z = +1, with a planned **gate gap at z ≈ +19…+21** (drawn as `.`) linking the road to House A's east garden and engawa.
- The **bicycle `B`** sits in the left gutter at z = +13.6, *inside* the corridor, directly against the wall — the first thing the player physically passes.
- The **right wall (`#` at c57)** covers z = +36 → +15 and then stops; immediately after it ends is the **vending nook** (c57…c62, z ≈ +13 → +8.5) with the machine `[V]` at z = +10.4.
- **Rice Field B** starts at c65 (lat +5.6) and runs along the whole right side from z = +16.5 south to z = +39; between the gutter lip (c56) and the paddy (c65) is a 3 m grass/soil verge.
- The **shop** sits at the bottom-right (c68…c87, z +0.2…−4.8), separated from the road by its apron; the irrigation channel has not started yet at this z (it begins at z = −11.4).
- Poles `P` at z = +33.5, +15.4, −3.8 stand on the right at lat +2.94 — the first is just behind the spawn, the second marks the end of the right wall, the third is beyond the shop.
- House B (z = −10.5) and Rice Field A (z ≤ −11.5) begin just south of this map's lower edge.

### 4.5 Mini-walkthrough: from START to the bicycle

| Step | Your z | Lateral | Eye-level read |
|------|--------|---------|----------------|
| 1. Spawn | **+31.0** | +0.55 (world x 1.88) | Facing −Z. Asphalt ahead, curving almost imperceptibly left. **Left:** the 1.35 m block wall starts 3.5 m behind you and runs forward to z = +1, the House A roof and trees rising behind it. **Right:** the low right wall across the gutter runs forward to z = +15; beyond it, Rice Field B, then the blue-grey mountain rings. Overhead/right: pole P1 at z = 33.5 (just behind), P2 at z = 15.4 ahead. |
| 2. Walk ~5 s | +22 | 0 (centre) | Around z = +26.5 a gutter grate passes underfoot on each side. The road crown is 3.5 cm — the camera should feel the faint camber, not a slope. At z ≈ +20.5 on the left (planned) a gate gap opens to House A's garden; the engawa and the sliding doors of Scene 02/07 are visible at an angle. |
| 3. Walk ~8 s | +17 | −0.6 (drift left) | The right wall ends at z = +15; pole P2 stands at its corner (z = 15.4). The view opens right: vending nook, then the apron leading to the shop roof at z ≈ −2. Ahead-left, the **bicycle** becomes clearly readable parked in the left gutter at z = +13.6, leaning on the block wall. |
| 4. Arrive | **+14.8** | **−1.6** | Stand ~1.2 m short of the bicycle; prompt appears ("Examine the bicycle" — tone per `04-visual-direction.md` §7). The bicycle is in the gutter just off the wall, front wheel roughly parallel to the road; the wall top is at about chest height; House A's garden shows over it. |
| 5. Interact | +13.6 | −2.36 | Memory 01 begins: palette eases toward late afternoon, letterbox closes in, audio bed narrows to pad + cicadas + bicycle freewheel/bell. Riders enter from behind-left, pass on the road centreline, and continue north past the vending nook toward the village. On exit the player is returned to the exact same pose, palette and audio. |

**Numbers:** total distance ≈ **17.4 m** along z; at the design walk speed of **1.5–1.8 m/s** that is **≈ 10–12 s** of unhurried walking — long enough to register the wall, the poles, the field and the heat, short enough that the first memory arrives before curiosity runs out.

### 4.6 Play, collision & trigger rules for Scene 01

- **Walk corridor:** lateral clamp ±2.72 m keeps the player over the asphalt + gutters; no sidewalk exists. The block wall (lat −2.95) and poles/vending/shop frontage (lat +3.0 and beyond) remain outside the clamp, acting as visual rails. **[slice]**
- **Hard z stops:** `playZMax = +35` (behind spawn, road continues visually to +42) and `playZMin = −70` (road continues visually to −80).
- **Gutter depth** is 16 cm visually; the slice treats the corridor floor as walkable without a step-down (camera height stays 1.62 m above y = 0) to keep motion smooth. Any later step-down must be tested against the bicycle pose. **[est]**
- **Bicycle trigger:** anchored at `BIKE_POS = (−1.382, 0, 13.6)`; interaction radius **≈ 2.2 m** (est.), facing cone toward the wall. The bicycle is a solid collider (est. footprint 0.6 × 1.8 m).
- **Vending / shop / walls:** collision boxes at their footprints (world x/z per §4.2); vending may be examined in a later milestone, not interactive in the slice beyond a prompt-less prop. **[est]**

---

## 5. Planned scenes — placement, access, dependencies

All coordinates in this section are **[planned]** proposals derived from the terrain already built. They are not yet in `layout.js`. The slices of `terrain.js` they depend on (channel, slabs, bunds, paddies) already exist.

### 5.1 Scene 02 — The House (west of the entrance)

- **Zone:** x −20 … −3.2, z +6 … +27. **House A:** footprint x −16.5 … −6.6, z +14.5 … +24.5, two storeys, gable roof with kawara at ~5 sun (≈ 26.6°), ridge running north–south so the eaves face the road; east garden between house and wall (x −6.6 … −3.0).
- **Engawa:** along the east face at x −7.0 … −6.0, z +15 … +23, timber, floor y ≈ +0.45, under a 0.75 m eave overhang.
- **Entry:** gate gap in the block wall at z ≈ +20.5 (1.2 m wide, 15 cm step), stepping-stone path across the garden to the engawa; sliding glass door into the dining room at z ≈ +18.5.
- **Dining room:** x −13 … −7, z +15 … +21, tatami floor, low table near the garden side; the **old digital camera** sits on the table at ≈ (−8.6, +0.78, +18.4) (est.). A ceiling fan (slow) and open sliding door frame the garden.
- **Memory (B/C):** the room and garden stay free-roam; palette blends to memory, a figure's hands/arm enter frame only in an authored glance, audio = fan hum, distant cicadas, a shutter click, one quiet exchange.
- **Depends on:** `buildings.js` House A exterior (slice), `props.js` camera prop, interior room module (new), `memory.js`, `soundscape.js`.

### 5.2 Scene 07 — The Photograph Room (inside House A)

- **Zone:** x −13 … −7, z +15.5 … +23 (the northern tatami room of House A, garden side), floor y ≈ +0.45, entered from the engawa or from the dining room through a fusuma opening at z ≈ +20.6.
- **Dressing:** low table or tokonoma alcove with 6–10 photographs (in-engine captures of the landmarks + a couple of close stills, never AI-generated). Photographs are physical paper prints: slight curl, glossy or matte, handwritten date on the back if inspected.
- **Memory hub:** selecting a photograph calls the same memory system with its memory id (02–06, 08 after completion). Returning from a memory leaves the photograph on the table; after 08 a new final photograph appears.
- **Depends on:** interior kit, photo prop system, `memory.js` registry, screenshot capture pipeline (`03-tech-audit.md` §3.1).

### 5.3 Scene 03 — The School (further north-west along the road)

- **Zone:** x −25 … −6, z −44 … −62. **Building:** x −22 … −8, z −58 … −50 (two storeys, 14 × 8 m footprint, est. 7 m tall), ridge east–west; long corridor along the south side; main entrance facing the yard to the south-east.
- **School lane:** x ≈ −5.5, z −62 … −44, 2.4 m wide asphalt/gravel strip leaving the road at z ≈ −46 (left side), between House C's plot (z −38) and the school gate. The road's left gutter is crossed with a dropped-lip apron (planned).
- **Yard:** x −22 … −6, z −50 … −44, gravel; a few trees along the boundary; no playground clutter in the present.
- **Classroom (memory):** ground-floor south-east corner room, windows on the south and east; ~6.5 × 8 m; 30–35 desk-chairs; the **notebook / photograph** lies under a desk in the third row. Memory (B/C) = free-roam classroom relit warm; corridor footsteps pass; a curtain lifts.
- **Link to 06:** forest spur arrives at the north yard (x −24, z −60), so 06 → 03 → lane → road is a loop.
- **Depends on:** school building kit, classroom kit, notebook prop, memory, audio zone.

### 5.4 Scene 04 — The Local Shop (right side of the entrance road)

- **Zone:** x +4.5 … +16, z +2 … −8.5. **Building:** x +6.6 … +12.4, z −4.6 … −0.2 (est. 5.8 × 4.4 m, single storey, ~3.4 m to eaves), front facing west/south-west to the road; shallow awning over the front; shutter half-raised in the present.
- **Outdoor seating:** bench + two plastic stools or a small table on the apron at ≈ (+7.4, 0, −3.2), facing the road; the **old drink bottle or receipt** sits on/under the bench at ≈ (+7.4, 0.45, −3.0) (est.).
- **Access:** step across the right gutter from the road at z ≈ −2.2; no channel obstacle (channel starts at z = −11.4, 8.6 m further north); paddy bund of Field A begins at z = −11.5.
- **Memory (B/C):** apron + shopfront relit; interior glow behind glass; audio = playful argument about drinks, bottle-cap clicks, coins, vending hum (the nook machine 12 m south participates).
- **Depends on:** shop module in `buildings.js` (slice exterior), props (bottles, receipt, bench, crates), interior shelf kit (backdrop), memory, audio.

### 5.5 Scene 05 — The Riverside (north-east, beyond the paddies)

- **Zone:** river corridor x +52 … +64 running roughly south-west → north-east from (x 56, z −34) through (x 59, z −47) to (x 59, z −66); water width 8–10 m (est.), bed ~1.0 m below bank, low earth banks with grass and reeds; east bank strip x +64 … +68 with a farm path.
- **Pedestrian bridge:** at z ≈ −47, from west abutment (x ≈ +55, z −47) to east abutment (x ≈ +63, z −47): span ≈ 14 m with approaches, deck width 2.0 m, timber deck on a shallow steel/concrete beam, simple pipe railings 1.05 m high. It aligns with the gap in the bund at z = −47.25 so the bund reads as the approach.
- **Access route (from the road):** channel slab at z = −50.5 → muddy track north along lat 4.85 → bund gap at z = −47.25 → east along the bund ~46 m → west bank at (+54.5, −47.25). Alternative: slab z = −30.5 → track north to bund z = −26.25 → east along that bund → bank path north to the bridge.
- **Interactable:** a bag / old camera / drink bottle on the west bank upstream of the bridge at ≈ (+53.0, 0.25, −41.0) (est.) — chosen so the bridge and river bend are both in frame behind it.
- **Memory (B/C):** the bank, water and bridge relit; one figure sits, one stands and raises a camera; comfortable silence; water and wind loudest here.
- **Depends on:** river spline mesh + water shader (new), bridge kit, reed/grass instancing, props, memory, audio (river panner).

### 5.6 Scene 06 — The Wooded Path (north-west forest trail from the shrine steps)

- **Zone:** x −56 … −27, z −28 … −64, elevation +1.5 m at trailhead rising to +12–14 m at the old tree; steepest section between (−20, −35) and (−32, −46).
- **Trail polyline (planned, est.):** (−3.5, −27) shrine steps → (−9, −28.5) → (−15, −31) → (−20, −35) → (−26, −40) → (−32, −46) → (−39, −53) → **(−42, −57) old tree clearing**. Return spur: (−42, −57) → (−33, −60) → (−24, −60) school north yard.
- **Shrine steps:** at the road's left gutter (world x ≈ −3.52, z = −27): 6–8 mossy stone steps rising west into a gap in the trees, a simple stone lantern or small wooden marker — **no large torii** in the slice (avoid the cliché); deeper in, at ≈ (−28, −42), a small weathered shrine hut (1.2 × 1.2 m) can sit off the trail as a quiet discovery.
- **Old tree:** trunk circumference ~4–5 m, canopy 14–18 m, roots spreading across the clearing at (−42, −57), ground y ≈ +12.5; the **belonging** rests on a root at ≈ (−41.2, +12.75, −56.4) (est.).
- **Memory (B):** dimmer under canopy (memory palette weighted down by shade), a cicada layer cuts out abruptly, leaf litter shifts across the trail, a shape between trunks is only foliage; audio holds a beat of silence before returning.
- **Depends on:** spline-following terrain patch (or heightfield overlay), forest vegetation kit (trunks, canopy cards, understory, leaf litter), shrine steps, belonging prop, memory, audio zones (forest bed, silence event).

### 5.7 Scene 08 — The Final Location (river bend, late afternoon)

- **Zone:** x +54 … +64, z −50 … −60; focal spot ≈ (+58.5, −56) on the outer bank of the bend, where the river turns from south-west→north-east toward north. A low stone or timber bench, one handrail post at the path edge, and tall grass behind.
- **Sightline:** looking west (azimuth ≈ 268°) across Rice Field A plot 3 (x 51.2 → 7.2) to the road bend at `vistaZ = −58` (world x ≈ −1.6). Distance ≈ 60 m. Nothing taller than rice and one pole line may block this line — vegetation along the east bund must stay below 1.2 m.
- **Interactable:** final photograph / note / belonging on the handrail post or bench stone at ≈ (+58.4, +0.55, −56.0) (est.).
- **Memory (B/C, final):** the palette holds memory late-afternoon longer (slower release), the view west toward the road bend is the hero frame, audio = water, wind, distant bicycle bell once, far cicadas; no new characters, no exposition. After it ends, the present palette returns a touch lower in the sky (optional: hold a slightly advanced present blend until the player leaves the bend).
- **Depends on:** riverside assets (shared with 05), final prop, sightline grooming, memory, audio.

---

## 6. How the village loops

```text
                       [06] WOODED PATH
                old tree *----spur----> school north yard
                   /                         |
                  / trail (NW)          [03] THE SCHOOL
                 /                           |  lane (z -46)
   shrine steps [S] (z=-27)                  |
                |                            |
   [02]+[07] HOUSE A -- gate (z=+20.5)       |
        |                                    |
        |      LEFT (west)      ROAD      RIGHT (east)
        |                          |           |
   START [01] z=+31 ---- walk ---->|           +-- [04] SHOP (z=-2.2, apron)
                                   |           |
                        field B (z +16.5..+39)
                                   |
                        channel slab z=-50.5 --> muddy track --> bund gap z=-47.25
                                   |                                   |
                        bund gap z=-26.25                               v
                                   |   RICE FIELD A (3 plots)    [05] RIVERSIDE
                                   +---- east along bund -------> bank / bridge [=]
                                                                       |
                                                                  east-bank path
                                                                       v
                                                               [08] RIVER BEND (z~-56)
                                                                  sightline west ---> road bend (z=-58)
```

| Loop | Route | Walking time (est. at 1.6 m/s) | Scenes touched |
|------|-------|-------------------------------|----------------|
| **Entrance loop** | START (z 31) → bicycle (13.6) → vending nook (10.4) → shop apron (−2.2) → back along road | ≈ 80–100 s round trip | 01, 04 |
| **House loop** | Road at z ≈ 20.5 → gate → garden → engawa → 02 dining room ↔ 07 photograph room → back to road | ≈ 40 s inside, plus memory time | 02, 07 |
| **North road loop** | Road z −5 → House B → shrine steps (−27) → House C (−38) → school lane (−46) → vista bend (−58) → z −70 limit and back | ≈ 3–4 min round trip | connects 03, 06, 08 viewpoint |
| **Forest loop** | Shrine steps (−27) → 06 trail → old tree (−42, −57) → spur → school north yard → 03 → lane → road (−46) | ≈ 2.5–3.5 min (climb + descent) | 06, 03 |
| **Riverside loop** | Road z −50.5 → channel slab → muddy track → bund gap (−47.25) → bund east → 05 bridge → east bank → 08 bend → back over bridge | ≈ 4–5 min round trip | 05, 08 |

---

## 7. Expansion notes — plugging future environments into the same format

### 7.1 Shared core (already in the repo or fixed by this milestone)

| Module | Role | Status |
|--------|------|--------|
| `src/core/layout.js` | `ROAD_HALF`, `GUTTER_W`, `EDGE`, `WORLD`, `roadX/roadDeriv/roadYaw/roadPos`, `LANDMARKS`, `BIKE_POS` | [built] — extend `LANDMARKS` / add `ZONES` for 02–08 |
| `src/core/sky.js` | Palettes `present` / `memory`, sky dome shader, sun + shadow rig, hemi light, `FogExp2`, PMREM environment, `setMemoryTarget` / `snapMemory` / `refreshEnv` | [built] |
| `src/core/textures.js` | Procedural PBR library `T.*`, `buildPBR`, `tiled`, alpha cards | [built] |
| `src/core/rng.js` | Seeded RNG and noise helpers (`pfbm`, `pnoise`, `hash2`, `RNG`, `ridged`, `vfbm`) | [built] |
| `src/world/terrain.js` | Base soil, road, gutters, grates, channel, slabs, paddies, mountains | [built] — river for 05/08 is a new module, not an edit inside terrain |
| `src/world/vegetation.js`, `buildings.js`, `props.js`, `bicycle.js` | Scene 01 dressing, houses A/B/C, poles/wires, vending, shop shell, bicycle | [slice] |
| `src/gameplay/memory.js` | Memory registry and player (Type A/B/C), palette blend, letterbox, return-to-pose | [slice] |
| `src/audio/soundscape.js` | WebAudio spatial beds (cicadas, wind, water, bicycle) | [slice] |
| `src/main.js` | Renderer, composer chain, input, loop, wiring | [slice] |

### 7.2 Environment-module contract [planned, for Milestones 2–3]

Every new environment (house interior, school, shop interior, riverside, forest, photograph room, river bend) is one module under `src/world/` or `src/world/env/` with the same shape:

```js
// src/world/env/riverside.js  (illustrative signature — not yet implemented)
import { LANDMARKS, ZONES, roadPos } from '../../core/layout.js';
import { T, tiled } from '../../core/textures.js';

export function createRiverside(ctx) {
  // ctx = { scene, sky, audio, memory, colliders, triggers, quality }
  const group = new THREE.Group();
  // ... build meshes from shared T.* textures and local geometry helpers ...
  return {
    id: 'riverside',
    scenes: ['05', '08'],
    group,
    update(t, dt) {},          // water normals, wind, ephemeral memory elements
    dispose() {},              // free geometries/materials/textures owned here
    // registration only — never mutate ctx.sky fog/palette directly:
    setup() {
      ctx.memory.register('05', { type: 'B/C', anchor: [53.0, 0.25, -41.0], radius: 2.4 });
    },
  };
}
```

**Rules**

1. **Coordinates only from `layout.js`.** New scenes add their anchors/zones to `LANDMARKS` (or a new `ZONES` export) *before* the module reads them.
2. **Textures only from `textures.js` `T.*`** (new generators are added there and cached, never duplicated in a module).
3. **Palette only through `sky`** (`setMemoryTarget`, `snapMemory`); never set `scene.fog`, sun intensity or exposure directly.
4. **One module owns its colliders and triggers**; they are registered in `ctx.colliders` / `ctx.triggers` at creation and removed on dispose.
5. **Lazy build / streaming:** each module exposes a cheap `create` and may be built only when its zone is within the streaming radius (see `03-tech-audit.md` §8).
6. **Memory ids are stable strings** (`m01_bicycle`, `m02_camera`, `m03_notebook`, `m04_bottle`, `m05_river`, `m06_tree`, `m08_final`), and 07 is a hub that references them.
7. **No global state**; randomness through seeded `RNG` so scenes rebuild identically.

### 7.3 Scene registry (declarative level format) [planned]

```js
// proposed export in src/core/layout.js — data only, no THREE dependency
export const SCENES = [
  { id: '01', name: 'Village Entrance', status: 'slice',     zone: { z: [35, -5],   lateral: [-2.72, 2.72] }, entry: 'start',    memory: 'm01_bicycle',  type: 'A/B' },
  { id: '02', name: 'The House',       status: 'planned',   zone: { x: [-20, -3.2], z: [6, 27] },   entry: 'houseGate', memory: 'm02_camera',   type: 'B/C' },
  { id: '03', name: 'The School',      status: 'planned',   zone: { x: [-25, -6],  z: [-62, -44] }, entry: 'schoolLane',memory: 'm03_notebook', type: 'B/C' },
  { id: '04', name: 'The Local Shop',  status: 'planned',   zone: { x: [4.5, 16],  z: [-8.5, 2] },  entry: 'shopApron', memory: 'm04_bottle',   type: 'B/C' },
  { id: '05', name: 'The Riverside',   status: 'planned',   zone: { x: [51.2, 68], z: [-66, -34] }, entry: 'bundEast',  memory: 'm05_river',    type: 'B/C' },
  { id: '06', name: 'The Wooded Path', status: 'planned',   zone: { x: [-56, -27], z: [-64, -28] }, entry: 'shrineSteps',memory: 'm06_tree',    type: 'B'   },
  { id: '07', name: 'Photograph Room', status: 'planned',   zone: { x: [-13, -6], z: [15, 23] },    entry: 'engawa',    memory: 'hub',          type: 'hub' },
  { id: '08', name: 'Final Location',  status: 'planned',   zone: { x: [54, 64],  z: [-60, -50] },  entry: 'riverBend', memory: 'm08_final',    type: 'B/C' },
];
```

*(Illustrative schema only — none of `SCENES` or the `ZONES` registry exists in `layout.js` yet; Milestone 2 adds them with the first non-slice zone.)*

### 7.4 Asset list needed per future environment

| Env | New geometry / kit | Props & hero interactables | Vegetation / terrain | Audio cues |
|-----|--------------------|----------------------------|----------------------|------------|
| **02 The House** | Interior shell (dining room: tatami floor, plaster + timber walls, ceiling boards, sliding glass doors, ranma transom), engawa boards, stepping stones, garden bed | Low dining table, zabuton cushions, tea set, tray, **old compact digital camera** (hero), tissue box, fan, calendar, wall clock | Garden: clipped shrub, potted plants, small pine/maple, stepping stones, moss | Room tone, fan hum, shutter click, garden cicadas through open door, quiet voices (C layer) |
| **03 The School** | School building exterior (2-storey, Showa), corridor shell, classroom shell (blackboard, podium, lockers, cubbies, curtains, ceiling light fixtures, wall clock, notice board, sliding door) | Desk-chairs ×30–35, **notebook / photograph** (hero), chalk, eraser, forgotten items on desks, school bag | Yard gravel, boundary trees, weeds in gravel edge | Corridor footsteps (no entry), distant voices, open-window cicadas, chair scrape, chalk tap |
| **04 The Local Shop** | Shop interior backdrop (shelves, cooler glow, counter), awning, shutter, signboard (fictional/no brand), crates, outdoor bench/stools, small table | **Old drink bottle / receipt** (hero), bottle caps, coin, snack packets, generic (non-trademark) drink labels | Hedge/planter at apron edge, weeds in gutter joint | Playful argument, bottle fizz/cap, coins on counter, vending hum, shop door chime (soft) |
| **05 The Riverside** | River spline terrain + flowing water surface, low banks, stepping stones, **pedestrian bridge** (deck, beams, pipe rails), bank path, simple bench | Bag, old camera, drink bottle (hero cluster), towel, bicycle lying in grass (optional) | Reeds, tall bank grass (instanced), riverside trees, overhanging branches, water plants | River flow (spatial loop), wind in grass, water lapping bridge pier, camera shutter, long silence |
| **06 The Wooded Path** | Trail terrain (splines + height), stone shrine steps, small stone lantern, optional tiny shrine hut, old tree (hero), roots, fallen log, leaf litter | **Belonging** (hero: hair tie/button/charm), disturbed leaf patch, faint second set of footprints (memory-only decal) | Cedar/broadleaf trunks, canopy cards, understory ferns/shrubs, moss, bamboo edge, dappled gobo light | Forest cicada bed with hard **cut-out event**, leaf rustle, branch creak, footsteps on soil, one unexplained soft sound |
| **07 Photograph Room** | Tatami room shell (8-mat room, shoji windows, fusuma, tokonoma, ceiling, low table, zabon, tansu chest), garden view through open shoji | **Photographs** ×6–10 (in-engine captures; physical print meshes), photo album, magnifying glass (optional), pen | Garden visible through opening (reuses 02 garden) | Quiet room tone, paper handling, cicadas muffled behind shoji, gate of memory audio on selection |
| **08 Final Location** | River-bend dressing (outer bank, tall grass, bench stone, handrail post, path), sightline corridor across plot 3 | **Final photograph / note / belonging** (hero), pressed flower or ticket tucked in a notebook (optional) | Tall grass, reeds, one slender tree at the bend (not blocking the west sightline) | Water, evening wind, distant bicycle bell once, tsukutsukuboshi/higurashi, long fade |

---

## 8. Layout assumptions & risks

| # | Assumption / risk | Mitigation |
|---|-------------------|------------|
| 1 | School zone (x −25…−6) and forest zone (x −56…−27) share a 1–2 m boundary; forest ground rises there | Keep forest terrain strictly west of x = −27 (steps + retaining edge), school yard flat at y = 0 up to x = −25 |
| 2 | Scene 04 shop apron lies between Field B (starts z = +16.5) and Field A (starts z = −11.5); the channel starts at z = −11.4, so the apron is clear | No terrain change needed; keep channel start tucked behind shop's north side |
| 3 | River (x 52…64) lies just beyond Field A's east edge (x ≈ 51.2); bank strip is ~4 m | Bank path max width 2 m; reeds hide the seam; no bund removal |
| 4 | 08 sightline to `vistaZ = −58` passes over plot 3 and the east bund of Field A | Cap vegetation height along that line (≤ 1.2 m), keep poles as they are (thin verticals read well) |
| 5 | Scene 01 poles are spaced ~19 m, denser than real 30–50 m | Accept for the slice; for the extended road, thin new poles to ~30–35 m north of z = −60 |
| 6 | Bunds are 0.14 m high vs. the ≥ 20 cm norm | Fine while bunds are visual; if the player walks on bunds (05 route), keep walk surface logic independent of bund mesh height |
| 7 | Houses B/C are slice backdrop with no interiors | Lock doors / shutter closed; no prompts |
| 8 | Scene 01 walkable corridor ends at z = −70 while the road mesh ends at −80 | Fog + vista bend at −58 hide the end; place a soft invisible wall before any visible edge |
| 9 | Existing slice modules may not yet expose the `ctx` contract of §7.2 | Treat §7.2 as the target for Milestone 2; adapt names when `main.js` lands |

---

*End of `02-world-layout.md`. Coordinates: `src/core/layout.js`; scene dressing: `04-visual-direction.md`; build pipeline and budgets: `03-tech-audit.md`.*
