# R9 Physical-Plausibility Audit — TSHDWORLD

Scope: read-only audit of `F:\tshdworld\src` against real-world Japanese-countryside dimensions. Format per defect: `file:line | current | reference | severity | proposed fix`. Absolute paths throughout.

## Category 1 — Vegetation placement, variation, understory, grass scale

1. `F:\tshdworld\src\world\vegetation.js:252-260` | Background conifers (`fir_a/b/c`, used as Japanese-cedar stand-ins) have scan heights 18.8 / 14.0 / 14.5 m, placed at scale `s` 0.72–0.95 (`vegetation.js:1013-1023, 1046, 1094-1099`) → effective 10–18 m | Real sugi: 15–30 m | med | Raise placement scales to ≥1.0 for background sentinels or add a taller scan variant; keep 0.7–0.9 scales only for明确 sapling slots.
2. `F:\tshdworld\src\world\vegetation.js:1041-1044` | Only 3 bamboo clumps in the whole scene (all behind House B), scales 0.86–1.02 | Bamboo groves are a signature element of the reference landscape; clump dia 0.5–1.5 m | low | Add 2–4 more clumps along the left belt / shrine-gap edge; verify clump footprint stays ≤1.5 m dia.
3. `F:\tshdworld\src\world\vegetation.js:776` | Card/filler trees default `baseY = opt.y ?? -0.05` while meadow surface is −0.09 m (`F:\tshdworld\src\world\terrain.js:704-710`) → 4 cm float for any tree not overriding y | Trees must root at ground level | low | Snap default base to `terrainGroundY(x, z)` (see defect 6.1); belts are distant so low severity, but the hero/near trees matter (defect 6.1).
4. Understory/variation — **compliant**: per-instance height squash + leaf tint (`vegetation.js:1761, 1791`), belt understory bushes (`vegetation.js:1099-1129`), clustered ground cover with scale jitter (`vegetation.js:1531-1648`), grass clump heights 0.26–0.5 m (`vegetation.js:302-307`) are all plausible. No action.

## Category 2 — House–yard relationship

5. `F:\tshdworld\src\world\buildings.js:1264-1268` | Gate pillar 1.2 m + return wall 1.1 m + right wall 0.85 m (`buildings.js:1252`) | Fence ref 1.5–1.8 m; concrete post+rail 1.8–2.0 | low | The 0.85 m field-boundary wall is acceptable as a low paddy wall, but the gate pillar/return wall read as矮 for an entrance; raise to 1.5 m if the gate is meant to be a real entrance.
6. `F:\tshdworld\src\world\grounds.js:204` | House B trodden path runs z −6.5…−5.85 ending at lat −5.25, but the veranda edge is at lat −6.02 (`buildings.js:1650` dz1 = hz+1.13) | Paths should connect door → road without a gap | 0.77 m of bare meadow between path end and veranda | low | Extend the path patches ~0.8 m toward −6.0 or add stepping stones across the gap.
7. `F:\tshdworld\src\world\buildings.js:1806-1812` | House C rain gutter centre at hz+0.695, radius 0.055 → gutter inner lip ≈0.02 m *outside* the eave tip (overhang 0.62) | Eave drip should land inside the gutter | low | Move gutter inboard by ~0.08 m (`position z: hz + 0.62`) so drip water is captured.
8. **Compliant items** (no action): plinths/foundations present on all three houses (House A PL 0.55 `buildings.js:1322`, House B BASE 0.42 `buildings.js:1575`, House C PL 0.40 `buildings.js:1721`); inubashiri gravel eave aprons exist for House C (`grounds.js:185`), House A (`grounds.js:207`), House B (`grounds.js:203`); AC units 0.78 m wide, ground-set 0.27 m off the wall (`buildings.js:1112, 1563, 1832`) — within 0.7–1.0 m ref and correctly grounded; downpipes on A (3), B (1), C (kit) and shop; kawara eave drip lips (`buildings.js:266-268`); left block wall continuous z 1.0–34.5 with colliders.
## Category 3 — Roads, paths, drainage, cracks

9. `F:\tshdworld\src\core\layout.js:7` | `ROAD_HALF = 2.1` → 4.2 m asphalt | Rural road 5.5–6.0 m | **high** | Set `ROAD_HALF = 2.75–3.0`. This is the single highest-impact change, but it is coupled: block wall (lat −2.95, `layout.js:43`), right wall (3.05, `layout.js:44`), poles (2.94, `layout.js:48`), bicycle (−2.36, `layout.js:37`) and vending nook (3.62, `layout.js:38`) all sit within 1 m of the current edge and must shift outward by the same delta (gutter/channel profiles are ROAD_HALF-relative and follow automatically; `terrain.js:493-494`).
10. `F:\tshdworld\src\world\terrain.js:680-683` | Gravel farm track profile spans lat 4.36→4.94 = **0.58 m** wide | Farm path 0.9–1.5 m | **high** | Widen the profile to ~1.2 m (e.g. lat 4.30→5.50) and re-check paddy bund clearance.
11. `F:\tshdworld\src\world\terrain.js:493-494` | Side-gutter ditch bottom at y ≈ −0.155 → ditch depth ~0.16 m below road edge | Shoulder ditch 0.4–0.6 m deep | med | Deepen the gutter profile to −0.35…−0.45 (keep GUTTER_W 0.55, which is within ref 0.4–0.6 width) and lower grate frames accordingly (`terrain.js:533-562`).
12. `F:\tshdworld\src\world\terrain.js:647-653` | Paddy bunds 0.14 m high × 0.42 m wide at y −0.02 | Real noro bunds 0.3–0.5 m high | med | Raise bund height to ~0.3 m (keep width ≈0.4–0.5), adjust paddy mud/water quads (`terrain.js:658`) and bund-grass tuft y (`vegetation.js:1370`) to match.
13. Cracks/repairs — **compliant**: tar crack-seal strips wind along the crown with transverse cracks and a trench-repair strip (`terrain.js:456-476`); crown 0.035 m (`terrain.js:12`) is plausible; grates every ~9.5 m (`terrain.js:533`) plausible. No action.

## Category 4 — Distant hills / mountains (why they read flat teal)

14. `F:\tshdworld\src\world\terrain.js:889` | Mountain material `fog: false` — haze is *painted* into vertex colours instead of being lit by scene fog | Real atmosphere: exponential fog integrates mountains into the sky | **high** | Set `fog: true` and delete/reduce the baked haze; with the present preset (`F:\tshdworld\src\library\environment.js:17`, FogExp2 density 0.00215, colour [0.67,0.78,0.885]) the rings at r = 200/315/470 m (`terrain.js:811-820`) would receive ~17/40/63 % fog — exactly the aerial-perspective ramp currently faked.
15. `F:\tshdworld\src\world\terrain.js:816-820` | Baked haze colours ([0.19,0.28,0.33] / [0.30,0.41,0.50] / [0.42,0.54,0.66]) are darker and more saturated than the scene fog colour [0.67,0.78,0.885] | Haze must converge to the fog/sky colour at the horizon | **high** | Even if `fog:false` is kept for perf, retarget the haze triplets toward the fog colour and raise `hazeAmt` on the far ring; the current mismatch is the direct cause of the "flat teal band" read against a paler sky.
16. `F:\tshdworld\src\world\terrain.js:862-875` | Per-vertex mottling + sun term exist, but all three rings share one flat palette per ring; silhouettes are smooth ridge lines | Distant hills show facet-to-facet shading variation and slightly irregular skylines | low | Add a low-frequency per-vertex brightness jitter and small skyline noise so the rings don't read as printed cut-outs. Side hills (`terrain.js:767-807`) already use fog + vertex colours and are the better model to copy.

## Category 5 — Hardcoded dimension audit (scale)

17. `F:\tshdworld\src\core\layout.js:43` + `F:\tshdworld\src\world\buildings.js:1246` | Left block wall height **1.35 m** | Fence 1.5–1.8 m; concrete post+rail 1.8–2.0 m | **high** | Raise to 1.6–1.8 m (and pilaster/moss band proportions with it); update the comment at `layout.js:43`.
18. `F:\tshdworld\src\world\buildings.js:1318` | House A ridge ≈ **7.63 m** (upperTop 5.6 + 4.25·tan 25.5°) | Ridge 4.5–6 m | med | Two-storey massing pushes this over ref; lower `upperTop` to ~5.0 and/or pitch to ~22° to bring ridge to ≈6.3–6.6, or accept as an atypical tall farmhouse (document the choice). Ground-floor skirt eave at 2.57 m (`buildings.js:1377`) is within ref 2.2–2.7 — keep.
19. `F:\tshdworld\src\world\buildings.js:1601` | House B eave edge ≈2.96 m (ridge 5.19 − 5.0·tan 24°) | Eave 2.2–2.7 m | low | Slightly tall; reduce overhang-pitch product or lower `topY` 0.15–0.2 m. Ridge 5.19 m is within ref.
20. `F:\tshdworld\src\world\buildings.js:1804` | House C entrance 2.4 m wide × **2.0 m** high sliding door | Doorway 1.8–1.9 m | low | 2.0 m is plausible for a Japanese sliding entrance; optionally drop to 1.9. Window sills: House A ground-floor window bottom 0.63 m (`buildings.js:1519`) is below the 0.9–1.8 sill ref but reads as an authentic ōki-mado; House C sills 1.25–1.30 m (`buildings.js:1808-1812`) ✓.
21. Compliant dimensions: gutter width 0.55 (`layout.js:8`); utility pole 9.8 m, base Ø0.37 m (`F:\tshdworld\src\world\props.js:822`); vending machine ≈0.93 × 1.85 m (`props.js:1225-1241`); AC 0.78 m (`buildings.js:1112`); potted plants scale 0.6–0.72 (`buildings.js:1564-1565, 1833-1834`); garden stake fence 0.42–0.52 m (`grounds.js:436`) appropriate for a vegetable plot; stepping stones Ø0.44–0.50 (`buildings.js:1701-1704`); shop ridge ≈3.97 m (`buildings.js:1856`) ✓; House C ridge ≈4.8 m ✓.
## Category 6 — Ground contact

22. `F:\tshdworld\src\world\vegetation.js:1823, 1849` | Scanned trees placed at fixed `t.y ?? -0.04` (heroes) or `y: 0` (firs/bamboo/sugi, `vegetation.js:986-1046`) while the ground is −0.09 + yard undulation (`terrain.js:275-283`) | Trunks must meet sampled ground | **high** | Sample `terrainGroundY(x, z)` per tree at placement (grounds.js already does this correctly, e.g. `grounds.js:443`); currently hero trees float ~5 cm and conifers/bamboo ~9 cm above the meadow at close range, and can float more inside yard-undulation zones.
23. `F:\tshdworld\src\world\vegetation.js:1356` | Roadside grass at fixed y = −0.075 ± 0.012 vs meadow −0.09 | Grass roots at ground | low | Sample terrain or lower base to −0.09; verge is narrow so float is ≤2 cm.
24. **Compliant**: yard splat + props use `yardGroundHeight` (`F:\tshdworld\src\world\yard.js:112-114`); grounds patches/rails/posts use `terrainGroundY` (`grounds.js:443, 458`); poles buried 0.3 m (`props.js:822`); paddy mud/water at −0.07/−0.035 consistent.

## Category 7 — Collision proxies vs visuals

25. `F:\tshdworld\src\main.js:175-177` | Colliders come only from `buildings` + `props` + the bike box | Player should not walk through trunks, bamboo, fence posts | med | Hero/near scanned trees (Ø ≈0.4–0.6 m at chest height) are walk-through; add small cylinder/AABB colliders for trunks within ~15 m of play area, and for the garden fence stakes if interaction matters. Distant fillers/poles beyond play bounds can stay uncollided.
26. `F:\tshdworld\src\world\props.js:817-823` vs `F:\tshdworld\src\core\layout.js:44, 48` | Poles at lat 2.94 (base Ø0.37 → spans 2.755–3.125) intersect the right block wall at lat 3.05 (faces 2.975–3.125) at pole z = 15.4 and 33.5, both inside the wall run z 15.2–36.0 (`buildings.js:1251-1253` has no pole exclusion) | Poles and walls never intersect | **high** | Move `poleLateral` to ≈2.55 (road-side of wall) or cut wall segments around the two poles; also re-verify after defect 9's road widening.
27. House AABBs (`buildings.js:2148, 2155, 2162`) are ~0.17 m proud of walls to cover eave/skirt overhang — acceptable proxy behaviour; shop forecourt props all have colliders (`buildings.js:2172-2181`). No action.

---

## Top 10 highest-impact fixes

1. **Road width 4.2 → 5.5–6.0 m** (`layout.js:7`) with coupled shift of wall/pole/bike/vending laterals (`layout.js:37-38, 43-44, 48`).
2. **Left block wall 1.35 → 1.6–1.8 m** (`layout.js:43`, `buildings.js:1246`).
3. **Farm track 0.58 → ~1.2 m** (`terrain.js:683`).
4. **Mountains: enable real fog, drop painted haze** (`terrain.js:889`, `816-820`) — fixes the flat-teal horizon.
5. **Ground all trees via `terrainGroundY`** instead of fixed y (−0.04/0) (`vegetation.js:1823`).
6. **Bicycle floats 16 cm in the gutter** — re-seat or relocate (`main.js:150`).
7. **Utility poles intersect the right block wall** at z 15.4/33.5 (`props.js:822` vs `layout.js:44, 48`).
8. **House A ridge 7.63 → ≤6.5 m** (`buildings.js:1318`).
9. **Shoulder ditch 0.16 → 0.4 m deep** (`terrain.js:493`).
10. **Paddy bunds 0.14 → ~0.3 m high** (`terrain.js:647`) and background cedars raised into the 15–30 m band (`vegetation.js:252-260`).

---

## R9 implementation notes (added during the fix pass)

- Defect 4/15 (mountain fog + haze retarget): DONE this session — `fog:true` enabled, haze triplets retargeted toward the fog colour with reduced `hazeAmt`, albedos raised; fog density settled at 0.0012 after the 0.00215/0.0026 values over-fogged the 200–500 m rings (docs/r9/r9_light2).
- Defect 1/9 (road width): CONSIDERED, DEFERRED — the widening cascades into ~40 coupled laterals across layout/terrain/buildings/props/vegetation/grounds, and the clearance algebra fails at every candidate width: a Ø0.37 m pole cannot fit between the gutter outer edge (ROAD_HALF+0.55) and the right wall's inner face at any ROAD_HALF ≥ 2.45 unless the wall moves ~0.7 m out and the pole relocates outboard, and the 4.2 m carriageway + 2×0.55 m gutters = 5.3 m total is within plausible village-lane range. Revisit only as a dedicated roadside-redesign pass with full recapture.
- Defect 6 (bicycle): resolved together with defect 17 by moving the left block wall outward (−2.95 → −3.35) and re-seating the bicycle upright on the verge strip between gutter edge and wall (lat −2.96, y on meadow surface), which also removes the conflict with the deepened shoulder ditch (defect 11).