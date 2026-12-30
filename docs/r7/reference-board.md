# R7 Photographic Reference Board

Status: working reference set for the House C hero frame. These are genuine photographs, not 3D renders. Each downloaded image below was opened and inspected at full resolution on 2026-12-30. The earlier R4 natural-history references remain valid supporting material for species and season.

## Newly inspected architecture / surface references

| Local file | Subject / photographic properties | Source, creator, licence | Use in R7 |
|---|---|---|---|
| `docs/r7/references/kura_eaves.jpg` | Low-sun white plaster storehouse with dark grey-red pantile roof; deep eave overhang casts a hard, irregular roofline shadow across plaster; dark timber lintels and deep-set shuttered openings; real tile rows have varied specular response, imperfect alignment and edge thickness. | “Kura eaves.JPG,” Kenchikuben, CC BY-SA 3.0. https://commons.wikimedia.org/wiki/File:Kura_eaves.JPG (1920px Wikimedia thumbnail downloaded 2026-12-30). | Key reference for roof-to-wall light, eave shadow, recessed openings, plaster value, tile surface response. It shows a storehouse rather than House C and redder tiles than House C’s weathered grey kawara. |
| `docs/r7/references/farmhouse_tanaka.jpg` | Close crop of aged dark wood siding and vertical timber lattice, with bright plaster behind; raised grain, knots, uneven board widths, shadows cast by lattice onto wood; small projecting box with shadowed opening. | “Japanese traditional style farm house - 古民家(こみんか) (4180236402).jpg,” TANAKA Juuyoh (田中十洋), CC BY 2.0. https://commons.wikimedia.org/wiki/File:Japanese_traditional_style_farm_house_-_%E5%8F%A4%E6%B0%91%E5%AE%B6(%E3%81%93%E3%81%BF%E3%82%93%E3%81%8B)_(4180236402).jpg (1920px thumbnail downloaded 2026-12-30). | Reference for timber grain scale, wood roughness and deep shadow in small openings. Despite the file title, this Commons image is a detail crop, not a full-building establishing shot. |
| `docs/r7/references/farmhouse_ongeve.jpg` | Interior through timber-framed openings; bright exterior exposure outside vs dimmer interior; sliding frames and track depth; mixed warm/cool illumination. | “Traditional Japanese Farmhouse.jpg,” Bernie Ongewe, CC BY-SA 4.0. https://commons.wikimedia.org/wiki/File:Traditional_Japanese_Farmhouse.jpg (1920px thumbnail downloaded 2026-12-30). | Reference for interior/exterior exposure difference and recess depth at glazing. Not an exterior House C façade reference. |

## Existing project photographs inspected (retained from R4)

| Local file | Subject | Source / licence | Use |
|---|---|---|---|
| `docs/r4/references/satoyama.jpg` | Jige Furusato Village: road, grass verges, paddies, continuous wooded slope and modest buildings. | Dakiny, CC BY 2.0. `docs/r4/references/sources.json`. | Macro composition, continuous landscape layering, rural road, vegetation integrated into terrain. |
| `docs/r4/references/keyaki.jpg` | Full mature/trained keyaki form, branching silhouette and dense summer canopy. | Drew Avery, CC BY 2.0. `docs/r4/references/sources.json`. | Tree silhouette and branching hierarchy; specimen is compact/trained, not a direct match to field-grown keyaki. |
| `docs/r4/references/keyaki_leaves.jpg` | Serrated zelkova leaf surface, venation and variegation. | F. D. Richards, CC BY-SA 2.0. `docs/r4/references/sources.json`. | Leaf shape/color, not a lighting calibration target. |
| `docs/r4/references/sugi.jpg` | Mixed conifer forest edge, dark needle volumes and overlapping crowns. | goonmirk, CC BY 2.0. `docs/r4/references/sources.json`. | Woodland depth, conifer foliage density. |
| `docs/r4/references/akamatsu.jpg` | Mature red pine trunk, flaking bark and layered crown. | Drew Avery, CC BY 2.0. `docs/r4/references/sources.json`. | Pine bark/branch structure and irregular needles. |

## Reference properties to reproduce in the House C image

1. **Direct sunlight against fill:** In `kura_eaves.jpg`, direct sun creates a clear value difference between lit plaster and cool shadow, while shadows retain readable texture. The R6 ground/facade is much flatter and more uniformly filled.
2. **Roof material response:** Real tiles vary in specular/highlight and cast fine irregular shadows at lips, ridges and eaves. The current roof still reads as a regular repeating surface, especially at distance.
3. **Wall openings and exposure:** `kura_eaves.jpg` and `farmhouse_ongeve.jpg` show openings as physical recesses with deep shadow; brighter exterior vs darker sheltered interior. A flat bright white curtain panel behind an overlay frame is a clear CG tell in R6.
4. **Wood and plaster value separation:** Timber is dark where protected, bleached/chipped where worn; plaster is not uniformly yellow. Current plaster is fairly even and bright. Material adjustments must follow construction and light exposure, not uniform noise.
5. **Foliage color and light:** Reference summer foliage includes deeper shadows inside crowns, varied olive/green leaves and bright backlit edges. R6 crowns are too consistently bright yellow-green and sparse; simple saturation increases (as in the Neutral tone-map test) make it worse.
6. **Depth and aerial perspective:** Distant wood belts in `satoyama.jpg` lose local contrast and merge into layered mass rather than reading as separated identical silhouettes.

## Reference limitation

None of these Commons references shows House C itself. They are used for photographic light behavior, material response, eave/opening/wood construction cues and landscape layering, not as evidence that a particular building geometry has been matched or copied. No AI-generated photographs were used.