# Audio Attribution & Calibration — Recorded Soundscape Layers (Scene 01)

This file is the source of truth for the **recorded environmental audio** added to the Scene 01 soundscape
(`src/audio/soundscape.js`, runtime files in `public/assets/audio/`, machine-readable copy in
`public/assets/audio/manifest.json`). It covers only the recordings distributed with the project; the synthesised
layers (poles, vending machine, footsteps, memory pad/ticks/bells, residual cicada/wind/bird synthesis) are original
procedural code and need no third-party attribution.

All six source recordings were downloaded from `upload.wikimedia.org` on 2026-12-28 and their licence, author and
description were checked on the Wikimedia Commons file description pages (API `imageinfo` extmetadata **and**
page wikitext). No file was accepted on an unverified URL. Licences used: CC BY 2.1 JP, CC BY-SA 4.0 and Public
Domain — **no NC/ND material is included**.

---

## 1. Files distributed (`public/assets/audio/`)

Every layer ships as **Ogg Vorbis** (primary: gapless, preferred for loops) and **MP3** (fallback for browsers
without Vorbis). `soundscape.js` picks Ogg when `canPlayType('audio/ogg; codecs="vorbis"')` is truthy and falls
back to MP3; if a format fails to fetch/decode the other is tried. Total distributed audio: **2,990,631 bytes
(2.85 MiB)** — Ogg 1,413,827 B + MP3 1,576,804 B.

| Layer file (base name) | Role | Dur. | Ch | Ogg bytes | MP3 bytes | Decoded Ogg RMS / peak (dBFS) | Decoded MP3 RMS / peak (dBFS) |
|---|---|---|---|---|---|---|---|
| `cicada_chorus_loop` | Main abura-zemi chorus bed | 44.00 s | 2 | 629,587 | 705,141 | -18.72 / -2.37 | -18.73 / -2.85 |
| `cicada_minmin_loop` | Minmin-zemi texture | 16.00 s | 1 | 81,411 | 128,566 | -18.21 / -4.74 | -18.45 / -5.56 |
| `wind_leaves_loop` | Breeze through leaves (+ distant birds) | 36.50 s | 2 | 493,742 | 512,044 | -24.21 / -5.98 | -24.27 / -6.07 |
| `breeze_birds_loop` | Gentle breeze + garden birds | 21.00 s | 1 | 170,279 | 168,481 | -29.04 / -2.17 | -29.34 / -2.22 |
| `bird_hototogisu` | Hototogisu one-shot (3 refrains) | 6.27 s | 1 | 28,379 | 50,826 | -20.17 / -3.19 | -20.29 / -3.44 |
| `bird_uguisu` | Uguisu one-shot (1 phrase) | 1.40 s | 1 | 10,429 | 11,746 | -22.54 / -2.67 | -22.78 / -2.43 |

All decoded files are 44.1 kHz. SHA-256 hashes, original download metadata and the exact edit recipes are in
`public/assets/audio/manifest.json`.

---

## 2. Sources, licences and required attribution

Copy-paste credit block for the app's credits panel / README / distribution notice:

```text
Recorded environmental audio — Scene 01 soundscape

- "Aburazemi 07z7315.ogg" by ISAKA Yoji (cory), Wikimedia Commons
  https://commons.wikimedia.org/wiki/File:Aburazemi_07z7315.ogg
  Licensed under CC BY 2.1 JP — https://creativecommons.org/licenses/by/2.1/jp/deed.en
  Changes: high-pass filtered, 44 s stereo loop built from two passages with 1.5 s crossfades, level-normalised, re-encoded.
  Used as: cicada_chorus_loop.ogg / .mp3 (abura-zemi chorus bed, Kanagawa, Japan, 2007-08-21)

- "Hototogisu 07b8051.ogg" by ISAKA Yoji (cory), Wikimedia Commons
  https://commons.wikimedia.org/wiki/File:Hototogisu_07b8051.ogg
  Licensed under CC BY 2.1 JP — https://creativecommons.org/licenses/by/2.1/jp/deed.en
  Changes: high-pass/low-pass filtered, trimmed, faded, peak-normalised, re-encoded.
  Used as: bird_hototogisu.ogg / .mp3 (lesser cuckoo, Kanagawa, Japan, 2007-06-02)

- "Uguisu5740 cu.ogg" by Jnn, Wikimedia Commons
  https://commons.wikimedia.org/wiki/File:Uguisu5740_cu.ogg
  Licensed under CC BY 2.1 JP — https://creativecommons.org/licenses/by/2.1/jp/deed.en
  Changes: high-pass filtered, trimmed to the single phrase, faded, peak-normalised, re-encoded.
  Used as: bird_uguisu.ogg / .mp3 (Japanese bush warbler, Gifu, Japan, 2006)

- "Singing cicada audio.ogg" by Vitalie Ciubotaru, Wikimedia Commons
  https://commons.wikimedia.org/wiki/File:Singing_cicada_audio.ogg
  Licensed under CC BY-SA 4.0 — https://creativecommons.org/licenses/by-sa/4.0/
  Changes: high-pass filtered, 16 s loop with 1.2 s crossfade, level-normalised, re-encoded.
  Adapted loop (cicada_minmin_loop.ogg / .mp3) is shared under CC BY-SA 4.0.
  Used as: cicada_minmin_loop.ogg / .mp3 (minmin-zemi, Saitama, Japan, 2014-08-16)

- "Bourne woods Birdsong breezy day 2020-06-28 0811 01.mp3" by Robert EA Harvey, Wikimedia Commons
  https://commons.wikimedia.org/wiki/File:Bourne_woods_Birdsong_breezy_day_2020-06-28_0811_01.mp3
  Licensed under CC BY-SA 4.0 — https://creativecommons.org/licenses/by-sa/4.0/
  Changes: high-pass filtered, 36.5 s excerpt looped with 1.5 s crossfade, level-normalised, re-encoded.
  Adapted loop (wind_leaves_loop.ogg / .mp3) is shared under CC BY-SA 4.0.
  Used as: wind_leaves_loop.ogg / .mp3 (breeze in leaves + woodland birds, Lincolnshire, UK, 2020-06-28)

- "Gentle breeze and birds singing.ogg" by ezwa (PDSounds.org #129, transferred by Fa), Wikimedia Commons
  https://commons.wikimedia.org/wiki/File:Gentle_breeze_and_birds_singing.ogg
  Public domain (released by the author via PDSounds.org; no attribution legally required, credited as a courtesy).
  Changes: high-pass/low-pass filtered, 21 s loop with 1.8 s crossfade, peak-normalised, re-encoded.
  Used as: breeze_birds_loop.ogg / .mp3 (sunny garden breeze, blackcap + chaffinch, 2007-04-18)
```

### 2.1 Per-file provenance and edit detail

#### `cicada_chorus_loop` — abura-zemi chorus (Japan, genuine summer cicada)
- **Source:** *File:Aburazemi 07z7315.ogg* — `https://upload.wikimedia.org/wikipedia/commons/d/d2/Aburazemi_07z7315.ogg`
  (page: `https://commons.wikimedia.org/wiki/File:Aburazemi_07z7315.ogg`), 880,987 B, 92.88 s, 44.1 kHz mono.
  Recorded 2007-08-21 at Higashitakane Shinrin-koen, Miyamae-ku, Kawasaki, Kanagawa, Japan
  (*Graptopsaltria nigrofuscata*, large brown cicada / abura-zemi) by **ISAKA Yoji (cory)**.
- **Licence:** page wikitext: `{{Self|author=[[User:Cory|Cory]]|cc-by-2.1-jp|BSD|GFDL|migration=relicense}}`;
  used under **CC BY 2.1 JP** (`https://creativecommons.org/licenses/by/2.1/jp/deed.en`).
- **Edits:** FFmpeg 6.1.1 decode → high-pass 110 Hz (2-pole) → 44.0 s **stereo** loop: left channel from source
  0:01.0–0:46.5, right channel from 0:46.4–1:31.9 (two different, uncorrelated passages of the same recording, so the
  bed is genuinely wide); 1.5 s equal-power loop crossfade per channel (source-tail fades out over the duplicated
  start, loop seam is continuous in the source); +1.54 dB gain to RMS **-18.50 dBFS** (peak -1.84 dBFS PCM) →
  Ogg Vorbis q3 (629,587 B) and MP3 128 kbps (705,141 B). Loop seam step after decoding is 0.67× the average
  sample-to-sample step (Ogg) / 0.94× (MP3), i.e. no click.

#### `cicada_minmin_loop` — minmin-zemi (Japan)
- **Source:** *File:Singing cicada audio.ogg* — `https://upload.wikimedia.org/wikipedia/commons/7/72/Singing_cicada_audio.ogg`
  (page: `https://commons.wikimedia.org/wiki/File:Singing_cicada_audio.ogg`), 153,601 B, 35.88 s, 11.025 kHz mono.
  Recorded 2014-08-16 in Shiki, Saitama prefecture, Japan (Commons description: *Oncotympana maculaticollis* /
  "Minminzemi") by **Vitalie Ciubotaru**.
- **Licence:** `{{self|cc-by-sa-4.0}}` → **CC BY-SA 4.0** (`https://creativecommons.org/licenses/by-sa/4.0/`).
  **ShareAlike:** the shipped loop (`cicada_minmin_loop.ogg/.mp3`) is an adaptation and is likewise offered under
  CC BY-SA 4.0.
- **Edits:** resampled to 44.1 kHz, high-pass 1500 Hz (2-pole), 16.0 s mono loop from source 0:04.0–0:21.2 with
  1.2 s equal-power crossfade, +5.51 dB gain to RMS **-18.00 dBFS** (peak -5.16 dBFS PCM) → Ogg q3 (81,411 B) /
  MP3 64 kbps (128,566 B).

#### `wind_leaves_loop` — breeze through leaves (UK woodland)
- **Source:** *File:Bourne woods Birdsong breezy day 2020-06-28 0811 01.mp3* —
  `https://upload.wikimedia.org/wikipedia/commons/3/3e/Bourne_woods_Birdsong_breezy_day_2020-06-28_0811_01.mp3`
  (page: `https://commons.wikimedia.org/wiki/File:Bourne_woods_Birdsong_breezy_day_2020-06-28_0811_01.mp3`),
  2,243,904 B, 82.30 s, 48 kHz stereo MP3 from a handheld Roland R-07. Recorded 2020-06-28 in Bourne Woods,
  Lincolnshire, England: "steady breeze throughout, rustling the leaves" with woodland birdsong; recorded to
  accompany Geograph images. Author **Robert EA Harvey**.
- **Licence:** `{{self|cc-by-sa-4.0}}` → **CC BY-SA 4.0**. **ShareAlike:** the shipped loop
  (`wind_leaves_loop.ogg/.mp3`) is an adaptation and is likewise offered under CC BY-SA 4.0.
- **Edits:** resampled to 44.1 kHz, high-pass 120 Hz (2-pole), 36.5 s stereo loop from source 0:42.0–1:20.0
  (steady-breeze section; the first seconds of the source peak at 0 dBFS and were avoided) with 1.5 s equal-power
  crossfade per channel, +5.85 dB gain to RMS **-24.00 dBFS** (peak -6.29 dBFS PCM) → Ogg q3 (493,742 B) /
  MP3 112 kbps (512,044 B).

#### `breeze_birds_loop` — gentle breeze + garden birds (public domain)
- **Source:** *File:Gentle breeze and birds singing.ogg* —
  `https://upload.wikimedia.org/wikipedia/commons/0/0e/Gentle_breeze_and_birds_singing.ogg`
  (page: `https://commons.wikimedia.org/wiki/File:Gentle_breeze_and_birds_singing.ogg`), 422,735 B, 32.55 s,
  44.1 kHz mono (PDSounds #129, original MP3 128 kbps). Recorded 2007-04-18: sunny afternoon, gentle breeze on the
  mic, blackcap (*Sylvia atricapilla*) and chaffinch (*Fringilla coelebs*) singing in a garden. Author **ezwa**;
  transferred to Commons by Fa.
- **Licence:** `{{PD-pdsounds.org}}` + `{{PD-author|ezwa}}` → **Public domain** (no attribution required;
  credited as a courtesy).
- **Edits:** high-pass 160 Hz (2-pole; the source is dominated by wind rumble below 120 Hz — after filtering the
  residual is RMS -54 dBFS with bird peaks at -27 dBFS), low-pass 11 kHz (1-pole), 21.0 s mono loop from
  source 0:00.8–0:23.6 with 1.8 s equal-power crossfade, +25.1 dB gain with peak ceiling -2.0 dBFS (RMS -28.94 dBFS;
  the loop keeps its natural ~27 dB crest: quiet breeze bed with two close blackcap bursts per 21 s) → Ogg q2
  (170,279 B) / MP3 64 kbps (168,481 B).

#### `bird_hototogisu` — hototogisu / lesser cuckoo (Japan, summer)
- **Source:** *File:Hototogisu 07b8051.ogg* — `https://upload.wikimedia.org/wikipedia/commons/0/06/Hototogisu_07b8051.ogg`
  (page: `https://commons.wikimedia.org/wiki/File:Hototogisu_07b8051.ogg`), 22,090 B, 6.69 s, 7.812 kHz mono.
  Recorded 2007-06-02 at Higashitakane Shinrin-koen, Kawasaki, Kanagawa, Japan: male *Cuculus poliocephalus*,
  three refrains. Author **ISAKA Yoji (cory)**.
- **Licence:** `{{Self|author=[[User:Cory|Cory]]|cc-by-2.1-jp|BSD|GFDL|migration=relicense}}` → used under
  **CC BY 2.1 JP**.
- **Edits:** resampled to 44.1 kHz, high-pass 420 Hz + low-pass 3700 Hz, trimmed to 0:00.28–0:06.55, 15 ms fade-in,
  80 ms fade-out, peak-normalised **-3.00 dBFS** (RMS -19.85 dBFS PCM) → Ogg q3 (28,379 B) / MP3 64 kbps
  (50,826 B).

#### `bird_uguisu` — uguisu / Japanese bush warbler (Japan)
- **Source:** *File:Uguisu5740 cu.ogg* — `https://upload.wikimedia.org/wikipedia/commons/6/68/Uguisu5740_cu.ogg`
  (page: `https://commons.wikimedia.org/wiki/File:Uguisu5740_cu.ogg`), 27,804 B, 4.02 s, 11.025 kHz mono.
  Recorded 2006 at Kegon-ji, Tanigumi-yama, Gifu prefecture, Japan (*Horornis diphone*). Author **Jnn**.
- **Licence:** Commons page template `User:Jnn/C` → **CC BY 2.1 JP**
  (`https://creativecommons.org/licenses/by/2.1/jp/deed.en`).
- **Edits:** resampled to 44.1 kHz, high-pass 900 Hz (2-pole; the unfiltered file is dominated by sub-900 Hz
  rumble), trimmed to the single "hoo-hokekyo" phrase at 0:01.45–0:02.85 (1.40 s), 50 ms fade-in, 150 ms fade-out,
  +11.64 dB gain, peak-normalised **-2.00 dBFS** (RMS -22.33 dBFS PCM) → Ogg q3 (10,429 B) / MP3 64 kbps (11,746 B).

### 2.2 Licence texts
Canonical licence deeds/legal codes: CC BY 2.1 JP `https://creativecommons.org/licenses/by/2.1/jp/deed.en`,
CC BY-SA 4.0 `https://creativecommons.org/licenses/by-sa/4.0/legalcode.en`. The repository already carries
`docs/licenses/CC-BY-4.0.txt` and `docs/licenses/CC0-1.0.txt` for other assets; CC BY-SA 4.0 adaptations are
identified above and in `manifest.json`.

---

## 3. Integration in `src/audio/soundscape.js`

Public API is unchanged: `constructor()`, `async start()`, `configure({vending,poles})`, `update(dt,listener)`,
`footstep(surface,speed)`, `enterMemory()`, `exitMemory()`, `setMasterVolume(v)`, `setMuted(bool)`, `stop()`,
`get isRunning`. `main.js` was not modified.

- **Async loading:** `start()` builds the synth graph exactly as before, sets `_running = true` and calls
  `_loadRecorded()` in the background (not awaited, so start is never blocked). It fetches
  `<BASE_URL>assets/audio/manifest.json` (optional) and each layer's Ogg (or MP3), decodes via
  `decodeAudioData`, and starts loops with short fade-ins. Raw encoded bytes are cached across stop/start; a
  generation token discards results of loads that finish after `stop()`/`start()`. Any failure (network, decode,
  missing manifest) is caught silently — no `console.error`, no rejected promise — and the synthesised layers stay
  at full level (synth-only fallback).
- **Layer routing:**
  - `cicada_chorus_loop` → gain 0.95 → `duck` → `cicadaLP` → `ambienceBus` (main bed; gets memory duck + lowpass).
  - `cicada_minmin_loop` → gain (0.26 × slow swell 0.45..1.0) → StereoPanner (drifting −0.3 ± 0.42) → `duck` →
    `cicadaLP` (texture; gets memory duck + lowpass).
  - `wind_leaves_loop` → gain (1.32 × gust 0.25..1.0 × memory 0.42 in memory) → `ambienceBus`.
  - `breeze_birds_loop` → gain (0.34 × 0.82..1.0) → StereoPanner (drifting 0.38 ± 0.32) → `_recBirdBus` →
    `ambienceBus`.
  - `bird_hototogisu` / `bird_uguisu` one-shots (sparse random scheduler: first after 6–14 s, then every 36–86 s,
    48–110 s in memory; never the same bird twice in a row; random pan ±0.78; playbackRate 0.975–1.025) → gain
    (0.30 / 0.32 × 0.86..1.0) → StereoPanner → `_recBirdBus`.
- **Synth layers reduced only for what actually loaded** (graceful degradation): synthesised abura-zemi layers
  ×0.42 when the recorded bed is playing; synth minmin bus ×0.50 and kana-kana ×0.55 when the recorded minmin
  texture loads; synth breeze gain ×0.40 and leaf-rustle gains ×0.45 when the recorded wind/leaves bed loads; synth
  bird phrases ×0.50 when any recorded bird layer loads. If a file fails, its synth counterpart stays at ×1.0.
- **Unchanged spatial & SFX behaviour:** utility-pole hums (HRTF panners, nearest 2 poles), vending-machine hum/buzz,
  `footstep()` synthesis (asphalt / concrete / metal + gravel alias), and the whole memory pad/chord/freewheel-tick/
  bell synthesis are untouched. Their gains are not modified by the recordings.
- **Memory:** `enterMemory()` still drives `duck` to −7.2 dB (linear 0.4365) and `cicadaLP` to 3 kHz, which now
  applies to **synth + recorded** cicadas; it also ducks `birdBus` and `_recBirdBus` to 0.30 and lowers the
  `wind_leaves` gain by ×0.42; `exitMemory()` restores all of them (duck 1.0, LP 15 kHz, bird buses 1.0).

### 3.1 Tuning guide
- **Per-recording runtime gain:** `REC_GAINS` at the top of `soundscape.js`. Linear gain; dB change =
  `20·log10(new/old)` (e.g. wind 1.32 → 1.00 = −2.4 dB; cicada 0.95 → 0.85 = −1.0 dB). Current values:
  cicada_chorus 0.95, cicada_minmin 0.26, wind_leaves 1.32, breeze_birds 0.34, hototogisu 0.30, uguisu 0.32.
- **Synth reduction:** `REC_SYNTH_MIX` (`cicada 0.42, minmin 0.50, kana 0.55, wind 0.40, rustle 0.45, birds 0.50`).
  Set a value to 1.0 to keep that synth element at full original level even when the recording plays.
- **Memory crossfade:** `REC_MEMORY_MIX` (`birds 0.30`, `wind 0.42`); the cicada duck/LP values live in
  `enterMemory()` / `exitMemory()` (`dbToLin(-7.2)`, 3000 Hz / 15000 Hz) as before.
- **Bird scheduling:** `REC_BIRD_GAP` [36, 86] s, `REC_BIRD_FIRST` [6, 14] s.
- **File normalisation targets** (if files are rebuilt): cicada_chorus RMS −18.5 dBFS, cicada_minmin RMS −18.0,
  wind_leaves RMS −24.0, breeze_birds peak −2.0 (RMS −28.9, natural 27 dB crest), hototogisu peak −3.0, uguisu peak
  −2.0. Loops are built as `out[i] = src[s0+L+i]·cos(πt/2) + src[s0+i]·sin(πt/2)` for `i < X` (t=i/(X−1)) and
  `src[s0+i]` afterwards, which makes the loop seam sample-continuous in the source.
- **Debug hooks:** `audio._rec` exposes `{state, layers, birds, loaded, failed}`; `audio._playRecordedBird(id, pan)`
  fires a recorded bird immediately (used only by the verification scripts).

---

## 4. Calibration by measurement

**Method.** Temporary Playwright scripts (Chromium 1260 headless, 1280×720, `--autoplay-policy=no-user-gesture-required`
`--mute-audio`, Vite dev server on port 5185) booted the real app, clicked `#btn-start`, waited for
`__TSHD__.modules.audio.isRunning === true` and `audio._rec.state === 'ready'`, then attached `ScriptProcessorNode`
taps to the real audio graph nodes and integrated **channel power** `0.5·(L²+R²)` and **peak channel sample** over
real-time windows. All figures below are dBFS at the named node. With default `masterVolume = 0.8`, master gain is
`0.8^1.3 = 0.748` (**−2.52 dB**), so *pre-master* = tapping `master` output + 2.52 dB; `comp_out` is the
post-`DynamicsCompressor` signal sent to `ctx.destination`. The temporary scripts and staging files were removed
after the run.

### 4.1 File-level measurements (FFmpeg decode of the shipped files, whole file)

| File (Ogg, preferred in Chromium) | PCM before encode RMS / peak | Decoded Ogg RMS / peak | Loop seam step ratio |
|---|---|---|---|
| `cicada_chorus_loop.ogg` | −18.50 / −1.84 | −18.72 / −2.37 | 0.67 (seam is smoother than an average sample step) |
| `cicada_minmin_loop.ogg` | −18.00 / −5.16 | −18.21 / −4.74 | 0.27 |
| `wind_leaves_loop.ogg` | −24.00 / −6.29 | −24.21 / −5.98 | 1.35 |
| `breeze_birds_loop.ogg` | −28.94 / −2.00 | −29.04 / −2.17 | 1.13 |
| `bird_hototogisu.ogg` | −19.85 / −3.00 | −20.17 / −3.19 | n/a (one-shot) |
| `bird_uguisu.ogg` | −22.33 / −2.00 | −22.54 / −2.67 | n/a (one-shot) |

MP3 decoded values differ by ≤ 0.3 dB (table in section 1). The decoded loop lengths are exactly 44.000 s, 16.000 s,
36.500 s and 21.000 s in both formats in Chromium/FFmpeg (no codec padding drift).

### 4.2 In-app measurements — normal gameplay (16 s window, all six recordings loaded via Ogg)

| Tap / layer | RMS dBFS | Peak dBFS | Comment |
|---|---|---|---|
| `layer_cicada_chorus` (recorded abura-zemi, gain 0.95) | **−18.89** | −2.62 | across four windows: RMS −18.49…−20.59, peak −2.62…−4.15 (natural swell of the bed) |
| `layer_cicada_minmin` (recorded minmin texture, gain 0.26 × swell) | −33.93 | −18.23 | range −31.49…−36.10 as the slow swell cycles |
| synth abura-zemi layers (×0.42) | ≈ −27.7 (by power subtraction from `duck`) | – | texture under the recorded bed |
| `duck` output (synth + recorded cicadas) | −18.24 | −2.68 | feeds `cicadaLP` → ambienceBus |
| `layer_wind_leaves` (gain 1.32 × gust) | **−26.57** | −8.68 | other windows −25.64, −28.17, −30.42 (gust low point); full-cycle mean ≈ −25.7 |
| `layer_breeze_birds` (gain 0.34) | −38.65 | −11.91 | quiet air bed; close blackcap bursts reach peak −12.2 dBFS (max 4096-sample block RMS −28.35) |
| `synthBirdBus` (synth phrases ×0.50) | −55.32 | −29.53 | sparse, negligible |
| spatial hums (poles + vending, start pose) | ≈ −28.0 (residual) | – | unchanged synth levels, quiet |
| `sfxBus` (4 footsteps during window) | −44.62 | −7.61 | unchanged synth footsteps |
| `ambienceBus` (**pre-master**) | **−17.22** | −1.91 | includes cicadas, wind, birds, spatial hums |
| `master` output (post 0.748 gain) | −19.74 | −4.43 | pre-master = −17.22 RMS / −1.91 peak |
| `comp_out` (destination) | **−17.50** | −2.83 | what the player hears at masterVolume 0.8 |

**Recorded one-shots** (fired with `_playRecordedBird`, measured at `_recBirdBus`, pre-master):

| One-shot | Peak dBFS | Active-phrase RMS (derived) | Notes |
|---|---|---|---|
| `bird_hototogisu` | **−15.88** measured (range −13.6…−16.0 depending on random gain/rate; file peak −3.19 + gain 0.30×0.86..1.0) | ≈ −31 dBFS | 3 refrains, 6.3 s |
| `bird_uguisu` | **−13.72** measured (file peak −2.67 + gain 0.32×0.86..1.0) | ≈ −33 dBFS | 1 phrase, 1.4 s |

So in pre-master terms: **cicada bed −18.5…−19.3 dBFS RMS** (target −20…−16), **wind/leaves mean −25.7 dBFS**
(target −26…−22), **birds gentle** (bird-bed bursts peak ≈ −12 dBFS / block-RMS −28 dBFS; one-shot peaks −13.6…−16
dBFS; bed RMS −38.7), **spatial hums ≈ −28 dBFS** (quiet), matching the design targets.

### 4.3 In-app measurements — memory mode (6 s window, 4.5–10.5 s after `enterMemory()`)

| Tap / layer | Normal | Memory | After `exitMemory()` (+3.5–9.5 s) |
|---|---|---|---|
| `duck` gain (linear) | 1.0 | **0.4365** (−7.20 dB) | 1.0 (≈0.994 at +4.5 s) |
| `cicadaLP` cutoff | 15 kHz | **3000 Hz** | 15 kHz (≈14.9 kHz at +4.5 s) |
| `memSend` gain | 0 | **1.0** | 0 |
| `_recBirdBus` gain | 1.0 | **0.30** | 1.0 |
| `layer_wind_leaves` RMS (post memory gain) | −26.57 | −31.20 (×0.42) | −28.17 |
| `duck` output RMS (pre-LP cicada bus) | −18.24 | −26.59 | −19.14 |
| `ambienceBus` RMS (pre-master) | −17.22 | −29.41 | −18.11 |
| `memoryBus` RMS (pad + ticks + bells, pre-master) | – | **−34.36** (peak −16.50) | – |
| `master` output RMS (post 0.748) | −19.74 | −30.71 (peak −14.50) | −20.63 |
| `comp_out` RMS / peak (destination) | −17.50 / −2.83 | **−27.55 / −11.36** | −18.26 / −2.75 |

Memory behaviour is preserved: the ambient cicada bus (recorded + synth) is ducked −7.2 dB and low-passed at 3 kHz
(which attenuates the 3–9 kHz abura-zemi bed by a further ~7 dB), wind is ×0.42 and birds ×0.30, while the pad
(chords), freewheel ticks and chin-chin bells fade in through the original `memSend → memLP → memoryBus` chain
(measured `memoryBus` RMS **−34.4 dBFS** pre-master — "memory pad low"). Memory mode is therefore ≈ 10 dB quieter
than gameplay in the output (−27.6 vs −17.5 dBFS RMS). That quietness is the pre-existing authored balance (pad
0.055, bells 0.10, ticks 0.16, unchanged); if a louder memory is wanted, raise `_memPad` in `_buildMemory()` or
relax the 3 kHz `cicadaLP` in `enterMemory()` — neither was changed here to respect the original design.

### 4.4 Synth-only fallback measurements (recordings unavailable)
Forced by routing every `assets/audio/*` response to garbage bytes (manifest invalid + undecodable audio):
`audio._rec.state === 'failed'`, `loaded: 0`, `failed: 6`, all `synthMix` factors stay 1.0, audio still runs
(`isRunning: true`, ctx `running`), **0 console errors, 0 page errors**. Synth-only normal window:
`ambienceBus` RMS −19.40, `master` output RMS −21.92 (pre-master ≈ −19.4 dBFS; the original synth swells between
roughly −19 and −16.4 dBFS pre-master, so the recorded mix at −17.2 dBFS sits inside the original loudness range).
Synth-only memory: `memoryBus` −34.32, `ambienceBus` −26.33, `master` output −28.23. With the manifest 404'd but
audio files present, all 6 layers still load via the built-in fallback table and naming convention
(`recState: ready`); the only console error in that forced test was the browser's own 404 log for the blocked
manifest request.

---

## 5. Verification log (real app, dev server `127.0.0.1:5185`)

- **Boot + click `#btn-start` → `state === 'playing'`:** `audio.isRunning === true`, `ctx.state === 'running'`,
  `audio._rec.state === 'ready'`, 6/6 layers loaded via OGG (44 s stereo cicada bed, 16 s minmin, 36.5 s wind/leaves,
  21 s breeze/birds, two bird one-shots), `synthMix` reduced as configured. **0 console errors, 0 page errors.**
- **Gameplay for > 40 s total** across normal / bird / memory / recovery windows with `audio.update` running every
  frame, four `footstep()` calls covering asphalt/concrete/metal/gravel, `setMuted(true/false)`,
  `setMasterVolume(0.8)`, `configure()` round trip: no exceptions, no console errors.
- **Real memory interaction flow:** teleported near the parked bicycle → prompt "Examine the old bicycle" shown →
  pressed `E` → `state === 'memory'`, `audio.memory === true`, `duck 0.437`, `cicadaLP 3011 Hz`, `memSend 1`,
  `recBirdBus 0.304` → pressed `Space` → `state === 'pausedReturn'`, `audio.memory === false`, `duck 0.994`,
  `cicadaLP 14876 Hz`, `memSend 0`, `recBirdBus 0.993` → clicked resume → `state === 'playing'`, `isRunning true`.
  **0 console errors, 0 page errors.**
- **MP3 fallback path** (forced `canPlayType('audio/ogg…') === ''`): 6/6 layers loaded as MP3 with exact buffer
  durations (44 / 16 / 36.5 / 21 s), normal `ambienceBus` RMS −17.33, memory `duck 0.4365`, **0 console errors,
  0 page errors.**
- **stop()/start():** `stop()` → `isRunning false`, `ctx null`; `start()` again → `recState 'ready'`, 4 loop layers
  + 2 birds restored, no duplicate layers. A second `Soundscape` instance `start()` immediately followed by
  `stop()` (load still in flight) settles to `idle` with 0 layers; its next `start()` reaches `ready` with 6 layers
  and exact durations. **0 console errors.**
- Console warnings seen during these runs came only from the temporary measurement `ScriptProcessorNode` taps
  installed by the test script ("ScriptProcessorNode is deprecated"), not from the app.

---

## 6. Sources searched, not used, and honest caveats

**Searched but not used**
- **xeno-canto:** not used — the bulk of XC recordings are CC BY-NC-SA (NonCommercial), which is not acceptable here.
  (XC mirrors on Commons with CC BY-SA 4.0 exist; none were needed.)
- **freesound.org:** not used directly — downloads require login/API key. Only Commons-hosted transfers from Freesound
  were considered (e.g. *Dobroide - 20060824.forest03* CC BY 3.0, 18.6 MB WAV) and were skipped for size.
- **Internet Archive / OpenGameArt:** not needed — the verified Commons set covered every layer within the size
  budget; no unverified URL was used.
- **Recorded footsteps:** no per-step CC0/PD/CC BY footsteps were found that could replace `footstep()`; the existing
  synthesised scuff/thump (and metal ring) is kept unchanged. (*Forest track.ogg*, PDSounds/PD, on Commons is a
  continuous 22 s walk, not triggerable per footstep, and was not shipped.)
- **Distant river / irrigation water:** not included — no compact PD/CC-BY stream loop was shortlisted inside the
  budget; the scene's air layer is covered by `wind_leaves_loop` + `breeze_birds_loop`. (*Brook.ogg* CC BY-SA 3.0
  is 20.6 MB; *Hemlock stream.ogg* etc. were not evaluated further.)
- **Higurashi** (evening cicada, Commons *Higurashi 06c5856.ogg*, CC BY 2.1 JP) was auditioned by metadata only and
  not shipped — it is a dusk voice and Scene 01 is a midday scene.
- **Other downloaded but unused candidates** (raw files in the temporary work folder, deleted afterwards):
  *Uguisu5707.ogg* (57,538 B, weaker second uguisu take, sub-900 Hz rumble), *SND 4458a.ogg* (265,623 B, PD uguisu,
  60 s with long gaps, 11 kHz), *Hypsipetes-amaurotis-2025-05-20-282646657.ogg* (57,453 B, CC BY 4.0, 48 kHz),
  *Monticola-solitarius-philippensis-2025-05-21-282877190-1.ogg* (214,707 B, CC BY 4.0, 48 kHz, very sparse) —
  all verified and licence-clean, but the chosen files were more iconic / better suited. Raw downloads:
  4,348,327 B total, of which 2,990,631 B are shipped.

**Caveats**
- **Authenticity of place:** the two cicadas (`abura-zemi`, `minmin-zemi`) and two Japanese birds
  (`hototogisu`, `uguisu`) are genuine Japanese field recordings. The wind/leaves bed (Bourne Woods,
  Lincolnshire, UK) and the public-domain garden breeze/birds (Belgium) are temperate European recordings, not
  Japanese; they were chosen because they are clearly CC BY-SA / public domain and suitably gentle. Their birds are
  not Japanese species.
- **Seasonality:** hototogisu is a classic June–August Japanese summer voice (fits the August abura-zemi scene);
  uguisu is primarily a spring bird and is kept sparse and quiet as a nostalgic icon. To drop it, set
  `REC_GAINS.bird_uguisu = 0` (or remove its layer from `manifest.json`).
- **Source quality:** the minmin-zemi, hototogisu and uguisu originals are low-sample-rate mono recordings (11.025,
  7.812 and 11.025 kHz — phone/camera era), so they are band-limited (Nyquist 5.5 / 3.9 / 5.5 kHz). They were
  high-pass cleaned and are mixed quietly (minmin −34 dBFS RMS, birds as gentle one-shots), which keeps them
  pleasant; the main cicada bed is full 44.1 kHz stereo.
- **Repetition:** `breeze_birds_loop` is a 21 s loop with two prominent close blackcap bursts per cycle; at
  gain 0.34 (peaks ≈ −12 dBFS pre-master, bed ≈ −40 dBFS) they are gentle, but a careful listener may notice the
  repeat after several cycles. Lower `REC_GAINS.breeze_birds_loop` (e.g. 0.2) or drop the layer if unwanted.
  `wind_leaves_loop` (36.5 s) contains steady leaf rustle with occasional distant birdsong and faint distant
  traffic from the source recording.
- **Format support:** Ogg Vorbis is the primary path (tested in Chromium 1260); MP3 fallback was tested in Chromium
  by disabling Ogg support in the page and decoded to exact loop lengths. Safari was not available for testing;
  MP3 seeking/gapless decoding is handled by the browser, and if a browser inserts padding in MP3 the loop seam
  could tick slightly — in that case rely on the Ogg files or raise the Vorbis preference.
- **Loudness during fades:** recorded layers fade in over ~1.5–2 s after decoding, and the master fades in over
  ~1.5 s from `start()`; the first bird one-shot arrives 6–14 s after the layers decode. If the page is backgrounded
  (`update()` not called) wind gust/bird scheduling pauses until frames resume — same as the existing memory
  scheduler behaviour.
- **CC BY-SA obligations:** `cicada_minmin_loop` and `wind_leaves_loop` (and the files' encodings) are adaptations
  of CC BY-SA 4.0 sources; if they are distributed, the credit block above (author, licence link, modification
  notice, ShareAlike statement) must accompany them. CC BY 2.1 JP items require author, licence link and
  modification notice. The public-domain item needs no attribution.
