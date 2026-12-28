// ============================================================================
// src/audio/soundscape.js — spatial soundscape: recorded field layers + procedural synthesis.
//
// SELF-CHECK / DESIGN NOTES
//   Graph:      layers -> [ambienceBus | memoryBus | sfxBus] -> master (Gain)
//               -> DynamicsCompressor -> destination
//   Recorded:   public/assets/audio/* (see manifest.json + docs/licenses/AUDIO_ATTRIBUTION.md)
//               is fetched and decoded in the background from start(); the synth graph
//               starts immediately and stays as graceful fallback if anything fails.
//               - cicada_chorus_loop (abura-zemi, stereo 44 s)  -> duck -> cicadaLP  [main bed]
//               - cicada_minmin_loop (minmin-zemi, 16 s texture) -> slow swell + pan LFO -> duck
//               - wind_leaves_loop  (breeze through leaves, stereo 36.5 s) -> gust gain
//               - breeze_birds_loop (gentle breeze + garden birds, mono 21 s) -> drifting pan -> recBirdBus
//               - bird_hototogisu / bird_uguisu (one-shots, sparse, random pan) -> recBirdBus
//               Each decoded layer switches on only its own part of the REC_SYNTH_MIX reduction:
//               the synthesised cicada / wind / rustle / bird layers drop to texture level.
//   Ambience:   3 "abura-zemi" buzz layers (looping noise -> 2 bandpasses,
//               55-75 Hz AM LFO, 9 kHz LP, slow swell envelope, panned
//               L / C / R -> cicadaDuck -> cicadaLP -> ambienceBus).
//               "minmin-zemi" tonal phrases from 3 panned sources (9-22 s
//               gaps), occasional high "kana-kana" chirps, brown-noise breeze
//               (LP LFO 350-800 Hz), gusty leaf rustle, sparse bird phrases.
//   Spatial:    nearest 2 utility poles (100/200/50 Hz hum, HRTF, inverse
//               rolloff) + vending-machine hum/buzz (120/240 Hz + noise,
//               equalpower), both positioned from configure() world coords.
//   Memory:     enterMemory() ducks the cicada bus (synth + recorded) ~-7 dB + LP ~3 kHz,
//               ducks bird buses, and fades in memorySend -> memLP 3 kHz -> memoryBus:
//               warm detuned pad chords (Fmaj7 - Cmaj7/E - Am7 - G6, 3.3 s each),
//               freewheel ticks (15 -> 7 Hz over ~11 s), two "chin-chin" bells.
//   SFX:        footstep() one-shots = filtered noise scuff + sine thump
//               (asphalt | concrete | metal grate), alternating stereo pan.
//   Hygiene:    ~75 persistent synth nodes + 4 recorded loop sources; one-shots
//               disconnect onended and are tracked so stop()/exitMemory() can halt
//               them; stale async loads are discarded via a generation token; all API
//               calls no-op safely before start() or after stop().
// ============================================================================
import { LANDMARKS, roadPos } from '../core/layout.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const dbToLin = (d) => Math.pow(10, d / 20);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const SURFACES = {
  // bp/hp: Hz, dur: seconds, noise/thump: peak gain, ring*: metal-grate resonance
  asphalt:  { bp: 1400, q: 0.7, hp: 200, dur: 0.115, noise: 0.50, thump: 0.27, ringGain: 0,    ringHz: 3200, ringQ: 6 },
  concrete: { bp: 2200, q: 0.9, hp: 380, dur: 0.095, noise: 0.50, thump: 0.20, ringGain: 0,    ringHz: 3200, ringQ: 6 },
  metal:    { bp: 1900, q: 0.8, hp: 450, dur: 0.125, noise: 0.40, thump: 0.16, ringGain: 0.60, ringHz: 3200, ringQ: 9 },
};

const PAD_CHORDS = [
  { notes: [53, 57, 60, 64], bass: 41 }, // Fmaj7
  { notes: [52, 55, 59, 60], bass: 40 }, // Cmaj7/E
  { notes: [57, 60, 64, 67], bass: 45 }, // Am7
  { notes: [55, 59, 62, 64], bass: 43 }, // G6
];
const CHORD_STEP = 3.3;
const BELL_PARTIALS = [[1, 1.0, 0.55], [1.47, 0.38, 0.36], [2.09, 0.2, 0.22], [2.88, 0.08, 0.14]];

const POLE_LEVELS = [0.115, 0.085];
const VENDING_LEVEL = 0.125;
const BIRD_LEVEL = 0.075;

// ---- recorded ambience layer configuration ---------------------------------
// Files live in public/assets/audio/ (manifest.json lists sources, licences and layers).
// Level targets are calibrated by measurement; see docs/licenses/AUDIO_ATTRIBUTION.md.
const REC_DIR = 'assets/audio/';
// Runtime gain (linear) applied to each decoded recording. Raise/lower to rebalance.
const REC_GAINS = {
  cicada_chorus_loop: 0.95, // file RMS -18.7 dBFS -> pre-master ~-19.2 dBFS (main bed; measured -18.4..-20.4 as it swells)
  cicada_minmin_loop: 0.26, // file RMS -18.2 dBFS, swell 0.45..1.0 -> ~-30 dBFS texture
  wind_leaves_loop: 1.32,   // file RMS -24.2 dBFS, gust envelope mean 0.64 -> ~-25.7 dBFS mean (range about -28..-23.5)
  breeze_birds_loop: 0.34,  // file RMS -29.0 dBFS / peak -2.2 dBFS -> bed ~-40 dBFS, bird bursts ~-34..-32 dBFS RMS, peaks ~-11.5 dBFS
  bird_hototogisu: 0.30,    // file peak -3.2 dBFS -> sparse one-shot peak ~-13.6 dBFS
  bird_uguisu: 0.32,        // file peak -2.7 dBFS -> sparse one-shot peak ~-12.6 dBFS
};
// Synthesised layers drop to these multipliers (on the affected part only) once the matching
// recorded layer is playing. They stay at 1.0 if recordings are unavailable (synth-only fallback).
const REC_SYNTH_MIX = {
  cicada: 0.42, minmin: 0.50, kana: 0.55, // when recorded abura-zemi / minmin beds are active
  wind: 0.40, rustle: 0.45,               // when recorded wind/leaves bed is active
  birds: 0.50,                            // when recorded bird layers are active
};
const REC_MEMORY_MIX = { birds: 0.30, wind: 0.42 }; // extra ducking in memory on top of duck/cicadaLP
const REC_BIRD_GAP = [36, 86];   // seconds between recorded Japanese bird phrases (hototogisu / uguisu)
const REC_BIRD_FIRST = [6, 14];  // delay before the first recorded bird phrase after layers decode
// Mirrors manifest.json "layers"; used if the manifest cannot be fetched.
const REC_FALLBACK_LAYERS = [
  { id: 'cicada_chorus', file: 'cicada_chorus_loop', kind: 'cicada-bed' },
  { id: 'cicada_minmin', file: 'cicada_minmin_loop', kind: 'cicada-texture' },
  { id: 'wind_leaves', file: 'wind_leaves_loop', kind: 'wind-bed' },
  { id: 'breeze_birds', file: 'breeze_birds_loop', kind: 'bird-bed' },
  { id: 'bird_hototogisu', file: 'bird_hototogisu', kind: 'bird-oneshot' },
  { id: 'bird_uguisu', file: 'bird_uguisu', kind: 'bird-oneshot' },
];
// Raw (still encoded) downloads are cached across start/stop cycles; decoded AudioBuffers are not
// (they belong to one AudioContext). Failed downloads are evicted so a later start() can retry.
const _rawAudioCache = new Map();

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.masterVolume = 0.8;
    this.muted = false;
    this.memory = false;
    this._started = false;
    this._running = false;
    this._unsupported = false;
    this._footSide = 1;
    this._reset(true);

    // Defaults from the shared layout; configure() can override at any time.
    const v = roadPos(LANDMARKS.vending.z, LANDMARKS.vending.lateral, 1.15);
    this._vending = { x: v.x, y: v.y, z: v.z };
    this._poles = LANDMARKS.polesZ.map((z) => {
      const p = roadPos(z, LANDMARKS.poleLateral, 3.0);
      return { x: p.x, y: p.y, z: p.z };
    });
  }

  get isRunning() {
    return !!(this.ctx && this._running && this.ctx.state === 'running');
  }

  _reset(keepCtx = false) {
    if (!keepCtx) this.ctx = null;
    this.master = this.comp = null;
    this.ambienceBus = this.memoryBus = this.sfxBus = null;
    this.memSend = this.memLP = null;
    this.duck = this.cicadaLP = this.birdBus = null;
    this._buf = null;
    this._cic = [];
    this._rustle = [];
    this._mm = [];
    this._kk = null;
    this._mmBus = this._kanaBus = null;
    this._birdNext = Infinity;
    this._mem = null;
    this._memNodes = [];
    this._memPad = this._memPadLP = this._memBell = this._memTick = null;
    this._spatial = null;
    this._listenerPos = null;
    this._poleCheckAt = -1;
    this._t = 0;
    this._recBirdBus = null;
    this._synthMix = { cicada: 1, minmin: 1, kana: 1, wind: 1, rustle: 1, birds: 1 };
    // Generation token invalidates any in-flight recording load when reset/stopped.
    const token = (this._rec ? this._rec.token : 0) + 1;
    this._rec = { token, state: 'idle', layers: {}, birds: [], oneShots: new Set(), birdNext: Infinity, lastBird: '', loaded: 0, failed: 0 };
  }

  _canAudio() {
    return !!(this.ctx && this._running && this.ctx.state !== 'closed');
  }

  _masterTarget() {
    return this.muted ? 0 : Math.pow(clamp(this.masterVolume, 0, 1), 1.3);
  }

  // ---- node helpers ---------------------------------------------------------
  _gain(v = 1) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  _filter(type, freq, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    return f;
  }
  _osc(type, freq, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.value = freq; o.detune.value = detune;
    return o;
  }
  _pan(pan) {
    const ctx = this.ctx;
    const p = clamp(pan, -1, 1);
    try {
      if (ctx.createStereoPanner) { const n = ctx.createStereoPanner(); n.pan.value = p; return n; }
      if (ctx.createPanner) {
        const n = ctx.createPanner();
        n.panningModel = 'equalpower';
        if (n.positionX) { n.positionX.value = p * 2; n.positionY.value = 0; n.positionZ.value = 1 - Math.abs(p); }
        else if (n.setPosition) n.setPosition(p * 2, 0, 1 - Math.abs(p));
        return n;
      }
    } catch (e) { /* fall through to plain gain */ }
    return this._gain(1);
  }
  _smooth(param, target, tc = 0.15) {
    try {
      const now = this.ctx.currentTime;
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
      else param.cancelScheduledValues(now);
      param.setTargetAtTime(target, now, Math.max(0.001, tc));
    } catch (e) { /* ignore */ }
  }

  // ---- lifecycle ------------------------------------------------------------
  async start() {
    if (this._unsupported) return;
    if (this._started && this.ctx) {
      // Safe to call twice: just make sure the context is awake.
      if (this.ctx.state === 'suspended') { try { await this.ctx.resume(); } catch (e) { /* ignore */ } }
      return;
    }
    const AC = (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext))
      || (typeof AudioContext !== 'undefined' ? AudioContext : null);
    if (!AC) { this._unsupported = true; return; }

    let ctx = null;
    try { ctx = new AC({ latencyHint: 'interactive' }); }
    catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; } }
    if (!ctx) { this._unsupported = true; return; }

    this._reset(true);
    this.ctx = ctx;
    this._started = true;
    try {
      this._buildNoise();
      this._buildGraph();
      this._buildAmbient();
      this._buildSpatial();
      this._buildMemory();
      this._initSchedulers();
      this._updateListener({ position: { x: 0, y: 1.6, z: 31 }, forward: { x: 0, y: 0, z: -1 } });
      this._running = true;

      const now = ctx.currentTime;
      this.master.gain.setValueAtTime(0, now);
      this.master.gain.setTargetAtTime(this._masterTarget(), now, 0.45);

      // Recorded field layers load in the background; synthesis plays immediately and is the fallback.
      try { this._loadRecorded(); } catch (e) { /* synth-only fallback */ }

      if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) { /* ignore */ } }
      if (this.memory) { this.memory = false; this.enterMemory(); }
    } catch (e) {
      console.warn('[Soundscape] audio init failed:', e);
      this._running = false;
      this._started = false;
      this._reset(false);
      try { if (ctx.state !== 'closed') ctx.close(); } catch (e2) { /* ignore */ }
    }
  }

  stop() {
    const ctx = this.ctx;
    this._running = false;
    this._started = false;
    this.memory = false;
    if (ctx) {
      try {
        if (this.master) {
          const now = ctx.currentTime;
          this.master.gain.cancelScheduledValues(now);
          this.master.gain.setTargetAtTime(0, now, 0.035);
        }
      } catch (e) { /* ignore */ }
      const c = ctx;
      setTimeout(() => { try { if (c.state !== 'closed') c.close(); } catch (e) { /* ignore */ } }, 160);
    }
    this._reset(false);
  }

  // ---- noise buffers --------------------------------------------------------
  _noiseBuffer(seconds, kind, channels = 2) {
    const ctx = this.ctx, sr = ctx.sampleRate;
    const n = Math.max(64, Math.floor(seconds * sr));
    const buf = ctx.createBuffer(channels, n, sr);
    const fade = kind === 'white' ? 0 : Math.min(Math.floor(sr * 0.09), n >> 2);
    const tmp = new Float32Array(n + fade);
    for (let c = 0; c < channels; c++) {
      if (kind === 'white') {
        for (let i = 0; i < n; i++) tmp[i] = Math.random() * 2 - 1;
      } else if (kind === 'pink') {
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < n + fade; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.0168980;
          tmp[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
          b6 = w * 0.115926;
        }
      } else { // brown-ish
        let last = 0;
        for (let i = 0; i < n + fade; i++) {
          const w = Math.random() * 2 - 1;
          last = (last + 0.02 * w) / 1.02;
          tmp[i] = last * 3.2;
        }
      }
      const out = buf.getChannelData(c);
      if (fade > 0) {
        for (let i = 0; i < n; i++) out[i] = i < fade ? tmp[i] * (i / fade) + tmp[n + i] * (1 - i / fade) : tmp[i];
      } else {
        out.set(tmp.subarray(0, n));
      }
    }
    return buf;
  }

  _buildNoise() {
    this._buf = {
      white: this._noiseBuffer(3.6, 'white', 2),
      pink: this._noiseBuffer(3.6, 'pink', 2),
      brown: this._noiseBuffer(3.6, 'brown', 2),
      sfx: this._noiseBuffer(0.5, 'white', 1),
    };
  }

  // ---- master / bus graph ---------------------------------------------------
  _buildGraph() {
    const ctx = this.ctx;
    this.master = this._gain(0);
    this.comp = ctx.createDynamicsCompressor();
    try {
      this.comp.threshold.value = -18;
      this.comp.knee.value = 18;
      this.comp.ratio.value = 3;
      this.comp.attack.value = 0.02;
      this.comp.release.value = 0.35;
    } catch (e) { /* ignore */ }
    this.master.connect(this.comp);
    this.comp.connect(ctx.destination);

    this.ambienceBus = this._gain(1); this.ambienceBus.connect(this.master);
    this.memoryBus = this._gain(1); this.memoryBus.connect(this.master);
    this.sfxBus = this._gain(0.55); this.sfxBus.connect(this.master);

    // Cicada sub-bus with duck + lowpass for the memory crossfade.
    this.cicadaLP = this._filter('lowpass', 15000, 0.5);
    this.duck = this._gain(1);
    this.duck.connect(this.cicadaLP); this.cicadaLP.connect(this.ambienceBus);

    this.birdBus = this._gain(BIRD_LEVEL); this.birdBus.connect(this.ambienceBus);
    // Recorded bird layers (breeze + garden birds bed, Japanese bird one-shots); ducked in memory like birdBus.
    this._recBirdBus = this._gain(1); this._recBirdBus.connect(this.ambienceBus);

    // Memory master chain: memSend -> memLP (~3 kHz) -> memoryBus.
    this.memLP = this._filter('lowpass', 3000, 0.5);
    this.memSend = this._gain(0);
    this.memSend.connect(this.memLP); this.memLP.connect(this.memoryBus);
  }

  // ---- ambience -------------------------------------------------------------
  _buildAmbient() {
    const ctx = this.ctx;
    this._buildCicadas();

    this._mmBus = this._gain(0.085); this._mmBus.connect(this.duck);
    this._kanaBus = this._gain(0.032); this._kanaBus.connect(this.duck);

    // Breeze body: looping brown noise -> lowpass whose cutoff slowly drifts.
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this._buf.brown; windSrc.loop = true;
    this._windLP = this._filter('lowpass', 520, 0.6);
    this._windGain = this._gain(0.17);
    windSrc.connect(this._windLP); this._windLP.connect(this._windGain); this._windGain.connect(this.ambienceBus);
    windSrc.start(0, Math.random() * 2.5);
    const wl1 = this._osc('sine', 0.071), wl2 = this._osc('sine', 0.113), wl3 = this._osc('sine', 0.047);
    const wg1 = this._gain(180), wg2 = this._gain(85), wg3 = this._gain(0.05);
    wl1.connect(wg1); wg1.connect(this._windLP.frequency);
    wl2.connect(wg2); wg2.connect(this._windLP.frequency);
    wl3.connect(wg3); wg3.connect(this._windGain.gain);
    wl1.start(); wl2.start(); wl3.start();

    // Leaf rustle: two panned band-passed noise beds, gust envelopes in update().
    this._rustle = [];
    const rcfg = [
      { pan: -0.78, f: 3300, q: 0.75, rate: 0.29, ph: 0.4, g: 0.14 },
      { pan: 0.80, f: 4300, q: 0.9, rate: 0.23, ph: 2.3, g: 0.12 },
    ];
    for (const c of rcfg) {
      const src = ctx.createBufferSource();
      src.buffer = this._buf.white; src.loop = true; src.playbackRate.value = rand(0.95, 1.05);
      const bp = this._filter('bandpass', c.f, c.q);
      const hp = this._filter('highpass', 1800, 0.5);
      const env = this._gain(0);
      const pan = this._pan(c.pan);
      src.connect(bp); bp.connect(hp); hp.connect(env); env.connect(pan); pan.connect(this.ambienceBus);
      src.start(0, Math.random() * 2.5);
      this._rustle.push({ env, g: c.g, rate: c.rate, ph: c.ph });
    }
  }

  _buildCicadas() {
    const ctx = this.ctx;
    // pan, bandpass carriers, AM rate, layer amp, slow-swell rate + phases
    const cfg = [
      { pan: -0.72, f1: 4380, f2: 5820, q1: 1.2, q2: 1.5, am: 63, amp: 0.44, rate: 1.00, off: [0.0, 1.9, 4.1] },
      { pan: 0.03,  f1: 4180, f2: 5600, q1: 1.1, q2: 1.4, am: 69, amp: 0.38, rate: 0.93, off: [0.3, 2.6, 5.0] },
      { pan: 0.74,  f1: 4620, f2: 6080, q1: 1.25, q2: 1.5, am: 57, amp: 0.42, rate: 1.07, off: [0.15, 2.1, 3.6] },
    ];
    this._cic = [];
    for (const c of cfg) {
      const src = ctx.createBufferSource();
      src.buffer = this._buf.white; src.loop = true; src.playbackRate.value = rand(0.94, 1.06);
      const bp1 = this._filter('bandpass', c.f1, c.q1);
      const bp2 = this._filter('bandpass', c.f2, c.q2);
      const sum = this._gain(0.8);
      src.connect(bp1); src.connect(bp2); bp1.connect(sum); bp2.connect(sum);

      const am = this._gain(0.5);
      sum.connect(am);
      const lfo = this._osc('sine', c.am + rand(-1.5, 1.5));
      const lfoG = this._gain(0.5);
      lfo.connect(lfoG); lfoG.connect(am.gain);

      const lp = this._filter('lowpass', 9000, 0.4);
      const env = this._gain(0);
      const pan = this._pan(c.pan);
      am.connect(lp); lp.connect(env); env.connect(pan); pan.connect(this.duck);

      src.start(0, Math.random() * 2.5);
      lfo.start();
      this._cic.push({ env, amp: c.amp, rate: c.rate, off: c.off });
    }
  }

  // ---- recorded field layers (async load, graceful fallback to synthesis) ----
  _loadRecorded() {
    const ctx = this.ctx, rec = this._rec;
    if (!ctx || !rec) return;
    const token = rec.token;
    rec.state = 'loading';
    const base = (import.meta.env && import.meta.env.BASE_URL) || './';
    const dir = base + REC_DIR;
    (async () => {
      try {
        // manifest.json supplies metadata + layer list; files are still found by naming convention if it is missing.
        let manifest = null;
        try {
          const mr = await fetch(dir + 'manifest.json');
          if (mr && mr.ok) manifest = await mr.json();
        } catch (e) { manifest = null; }
        if (token !== this._rec.token || ctx !== this.ctx || !this._running) return;

        const fileMaps = {};
        if (manifest && Array.isArray(manifest.files)) {
          for (const f of manifest.files) if (f && f.name) fileMaps[f.name] = f.files || {};
        }
        const defs = (manifest && Array.isArray(manifest.layers) && manifest.layers.length ? manifest.layers : REC_FALLBACK_LAYERS)
          .filter((l) => l && l.file && REC_GAINS[l.file] !== undefined);

        // Ogg Vorbis is gapless (preferred for loops); MP3 is the fallback for browsers without Vorbis.
        const probe = (typeof document !== 'undefined' && document.createElement) ? document.createElement('audio') : null;
        const canOgg = !!(probe && probe.canPlayType && probe.canPlayType('audio/ogg; codecs="vorbis"'));
        const exts = canOgg ? ['ogg', 'mp3'] : ['mp3', 'ogg'];

        const results = await Promise.allSettled(defs.map(async (def) => {
          let lastErr = null;
          for (const ext of exts) {
            const name = (fileMaps[def.file] && fileMaps[def.file][ext]) || (def.file + '.' + ext);
            try {
              const buffer = await this._fetchDecoded(ctx, dir + name);
              return { def, buffer, ext };
            } catch (e) { lastErr = e; }
          }
          throw lastErr || new Error('undecodable');
        }));
        if (token !== this._rec.token || ctx !== this.ctx || !this._running) return;

        let ok = 0, failed = 0;
        for (const r of results) {
          if (r.status !== 'fulfilled') { failed++; continue; }
          try { this._startRecordedLayer(r.value.def, r.value.buffer, r.value.ext); ok++; } catch (e) { failed++; }
        }
        if (token === this._rec.token) {
          this._rec.loaded = ok;
          this._rec.failed = failed;
          this._rec.state = ok ? (failed ? 'partial' : 'ready') : 'failed';
        }
      } catch (e) {
        if (token === this._rec.token) this._rec.state = 'failed';
      }
    })();
  }

  _fetchDecoded(ctx, url) {
    let raw = _rawAudioCache.get(url);
    if (!raw) {
      raw = fetch(url).then((r) => {
        if (!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : 0));
        return r.arrayBuffer();
      });
      _rawAudioCache.set(url, raw);
      raw.catch(() => { if (_rawAudioCache.get(url) === raw) _rawAudioCache.delete(url); });
    }
    return raw.then((ab) => new Promise((resolve, reject) => {
      let done = false;
      const ok = (b) => { if (!done) { done = true; resolve(b); } };
      const bad = (e) => { if (!done) { done = true; reject(e || new Error('decode failed')); } };
      try {
        // decodeAudioData detaches its input, so always hand it a copy of the cached bytes.
        const p = ctx.decodeAudioData(ab.slice(0), ok, bad);
        if (p && typeof p.then === 'function') p.then(ok, bad);
      } catch (e) { bad(e); }
    }));
  }

  _startRecordedLayer(def, buffer, ext) {
    const ctx = this.ctx, rec = this._rec;
    if (!ctx || !rec || !buffer || !this._running) return;
    const kind = def.kind, key = def.id || def.file;
    const base = REC_GAINS[def.file];
    if (base === undefined) return;
    const now = ctx.currentTime;
    const makeLoop = () => {
      const src = ctx.createBufferSource();
      src.buffer = buffer; src.loop = true;
      src.start(now, Math.max(0, Math.min(buffer.duration - 0.02, rand(0, buffer.duration * 0.9))));
      return src;
    };
    const layer = { key, file: def.file, kind, base, ext, src: null, gain: null, pan: null };

    if (kind === 'cicada-bed') {
      // Main recorded bed: stereo loop -> duck -> cicadaLP -> ambienceBus (memory duck + lowpass apply).
      layer.src = makeLoop();
      layer.gain = this._gain(0);
      layer.src.connect(layer.gain); layer.gain.connect(this.duck);
      layer.gain.gain.setValueAtTime(0, now);
      layer.gain.gain.setTargetAtTime(base, now, 0.8);
      this._setSynthMix('cicada', REC_SYNTH_MIX.cicada);
    } else if (kind === 'cicada-texture') {
      // Recorded minmin-zemi texture: slow swell + drifting pan, ducked with the cicada bus.
      layer.src = makeLoop();
      layer.gain = this._gain(0);
      layer.pan = this._pan(-0.3);
      layer.src.connect(layer.gain); layer.gain.connect(layer.pan); layer.pan.connect(this.duck);
      layer.gain.gain.setValueAtTime(0, now);
      layer.gain.gain.setTargetAtTime(base * 0.7, now, 0.9);
      this._setSynthMix('minmin', REC_SYNTH_MIX.minmin);
      this._setSynthMix('kana', REC_SYNTH_MIX.kana);
    } else if (kind === 'wind-bed') {
      // Breeze through leaves: gust envelope in _updateRecorded(); extra duck in memory.
      layer.src = makeLoop();
      layer.gain = this._gain(0);
      layer.src.connect(layer.gain); layer.gain.connect(this.ambienceBus);
      layer.gain.gain.setValueAtTime(0, now);
      layer.gain.gain.setTargetAtTime(base * (this.memory ? 0.6 * REC_MEMORY_MIX.wind : 0.6), now, 0.9);
      this._setSynthMix('wind', REC_SYNTH_MIX.wind);
      this._setSynthMix('rustle', REC_SYNTH_MIX.rustle);
    } else if (kind === 'bird-bed') {
      // Gentle breeze + garden birds: drifting pan into _recBirdBus (ducked in memory).
      layer.src = makeLoop();
      layer.gain = this._gain(0);
      layer.pan = this._pan(0.38);
      layer.src.connect(layer.gain); layer.gain.connect(layer.pan); layer.pan.connect(this._recBirdBus);
      layer.gain.gain.setValueAtTime(0, now);
      layer.gain.gain.setTargetAtTime(base, now, 1.0);
      this._setSynthMix('birds', REC_SYNTH_MIX.birds);
    } else if (kind === 'bird-oneshot') {
      // Kept as a buffer; _updateRecorded() fires it sparsely via _playRecordedBird().
      rec.birds.push({ id: key, file: def.file, base, buffer });
      this._setSynthMix('birds', REC_SYNTH_MIX.birds);
      if (!Number.isFinite(rec.birdNext)) rec.birdNext = this._t + rand(REC_BIRD_FIRST[0], REC_BIRD_FIRST[1]);
      return;
    } else {
      return;
    }
    rec.layers[key] = layer;
  }

  _setSynthMix(key, value) {
    if (!(key in this._synthMix)) return;
    this._synthMix[key] = value;
    if (!this._canAudio()) return;
    try {
      if (key === 'wind' && this._windGain) this._smooth(this._windGain.gain, 0.17 * value, 0.9);
      else if (key === 'minmin' && this._mmBus) this._smooth(this._mmBus.gain, 0.085 * value, 0.9);
      else if (key === 'kana' && this._kanaBus) this._smooth(this._kanaBus.gain, 0.032 * value, 0.9);
      else if (key === 'birds' && this.birdBus) this._smooth(this.birdBus.gain, BIRD_LEVEL * value * (this.memory ? 0.3 : 1), 0.9);
    } catch (e) { /* ignore */ }
  }

  // Plays one recorded bird phrase through _recBirdBus. Pass an id/file (or null for a random pick).
  _playRecordedBird(id = null, pan = null) {
    const ctx = this.ctx, rec = this._rec;
    if (!ctx || !rec || !this._canAudio() || !rec.birds.length) return false;
    let bird = id ? rec.birds.find((b) => b.id === id || b.file === id) : null;
    if (!bird) {
      const pool = rec.birds.length > 1 ? rec.birds.filter((b) => b.id !== rec.lastBird) : rec.birds;
      bird = pool[Math.floor(Math.random() * pool.length)];
    }
    try {
      const now = ctx.currentTime;
      const at = now + rand(0.06, 0.22);
      const src = ctx.createBufferSource();
      src.buffer = bird.buffer;
      src.playbackRate.value = rand(0.975, 1.025);
      const g = this._gain(bird.base * rand(0.86, 1.0));
      const p = this._pan(pan != null ? pan : rand(-0.78, 0.78));
      src.connect(g); g.connect(p); p.connect(this._recBirdBus);
      const entry = { src, g, p };
      rec.oneShots.add(entry);
      src.onended = () => {
        rec.oneShots.delete(entry);
        for (const n of [src, g, p]) { try { n.disconnect(); } catch (e) { /* ignore */ } }
      };
      src.start(at);
      if (!id) rec.lastBird = bird.id;
      return true;
    } catch (e) { return false; }
  }

  // Per-frame modulation of recorded beds + sparse recorded bird scheduler (called from update()).
  _updateRecorded(t) {
    const rec = this._rec, L = rec.layers;
    const tex = L.cicada_minmin;
    if (tex) {
      const sw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.19 + 1.7));
      this._smooth(tex.gain.gain, tex.base * sw, 0.8);
      if (tex.pan) this._smooth(tex.pan.pan, -0.3 + 0.42 * Math.sin(t * 0.047 + 0.4), 1.2);
    }
    const wind = L.wind_leaves;
    if (wind) {
      const gust = clamp(0.60 + 0.27 * Math.sin(t * 0.19 + 0.6) + 0.13 * Math.sin(t * 0.43 + 2.1), 0.25, 1.0);
      this._smooth(wind.gain.gain, wind.base * gust * (this.memory ? REC_MEMORY_MIX.wind : 1), 0.6);
    }
    const breeze = L.breeze_birds;
    if (breeze) {
      const sw = 0.82 + 0.18 * Math.sin(t * 0.11 + 0.3);
      this._smooth(breeze.gain.gain, breeze.base * sw, 0.9);
      if (breeze.pan) this._smooth(breeze.pan.pan, 0.38 + 0.32 * Math.sin(t * 0.037 + 0.5), 1.5);
    }
    if (rec.birds.length && t >= rec.birdNext) {
      this._playRecordedBird();
      rec.birdNext = t + (this.memory ? rand(48, 110) : rand(REC_BIRD_GAP[0], REC_BIRD_GAP[1]));
    }
  }

  // ---- spatial one-shots: poles + vending ------------------------------------
  _panner3d(pos, model, refDistance, rolloffFactor, maxDistance) {
    const ctx = this.ctx;
    if (!ctx.createPanner || !pos) return null;
    try {
      const p = ctx.createPanner();
      try { p.panningModel = model; } catch (e) { p.panningModel = 'equalpower'; }
      try { p.distanceModel = 'inverse'; } catch (e) { /* ignore */ }
      p.refDistance = refDistance;
      p.rolloffFactor = rolloffFactor;
      p.maxDistance = maxDistance;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
      else if (p.setPosition) p.setPosition(pos.x, pos.y, pos.z);
      return p;
    } catch (e) { return null; }
  }
  _movePanner(p, pos) {
    if (!p || !pos) return;
    try {
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
      else if (p.setPosition) p.setPosition(pos.x, pos.y, pos.z);
    } catch (e) { /* ignore */ }
  }

  _disposeSpatial() {
    const sp = this._spatial;
    if (!sp) return;
    this._spatial = null;
    for (const n of sp.nodes) {
      try { if (n.stop) n.stop(); } catch (e) { /* ignore */ }
      try { n.disconnect(); } catch (e) { /* ignore */ }
    }
  }

  _buildSpatial() {
    this._disposeSpatial();
    const ctx = this.ctx;
    if (!ctx) return;
    const nodes = [];
    const keep = (n) => { nodes.push(n); return n; };
    const sp = { nodes, poleVoices: [], poleIdx: [] };

    // --- vending machine: cooling hum + compressor + ballast buzz ---
    {
      const out = this._panner3d(this._vending, 'equalpower', 1.0, 2.0, 10) || this._gain(1);
      keep(out);
      out.connect(this.ambienceBus);
      const bus = this._gain(VENDING_LEVEL);
      bus.connect(out); keep(bus);

      const o1 = keep(this._osc('triangle', 120));
      const g1 = this._gain(0.5); o1.connect(g1); g1.connect(bus);
      const o2 = keep(this._osc('sine', 240));
      const g2 = this._gain(0.24); o2.connect(g2); g2.connect(bus);
      const o3 = keep(this._osc('sine', 242.6)); // slow beat against 240 Hz
      const g3 = this._gain(0.12); o3.connect(g3); g3.connect(bus);

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this._buf.pink; nSrc.loop = true; nSrc.playbackRate.value = 0.8;
      const nBp = this._filter('bandpass', 900, 0.8);
      const nG = this._gain(0.3);
      nSrc.connect(nBp); nBp.connect(nG); nG.connect(bus);
      nSrc.start(0, Math.random() * 2);

      const buzz = keep(this._osc('square', 120));
      const bHp = this._filter('highpass', 1500, 0.7);
      const bG = this._gain(0.012);
      buzz.connect(bHp); bHp.connect(bG); bG.connect(bus);

      o1.start(); o2.start(); o3.start(); buzz.start();
    }

    // --- utility poles: pool of two voices, assigned to the nearest poles ---
    for (let i = 0; i < 2; i++) {
      const out = this._panner3d(this._poles[i] || null, 'HRTF', 1.2, 2.2, 14) || this._gain(1);
      keep(out);
      out.connect(this.ambienceBus);
      const bus = this._gain(0); keep(bus);
      bus.connect(out);

      const o50 = keep(this._osc('triangle', 50));
      const g50 = this._gain(0.30); o50.connect(g50); g50.connect(bus);
      const o100 = keep(this._osc('sine', 100));
      const g100 = this._gain(0.50); o100.connect(g100); g100.connect(bus);
      const o200 = keep(this._osc('sine', 200.7));
      const g200 = this._gain(0.22); o200.connect(g200); g200.connect(bus);
      const o300 = keep(this._osc('sine', 300));
      const g300 = this._gain(0.05); o300.connect(g300); g300.connect(bus);
      o50.start(); o100.start(); o200.start(); o300.start();
      sp.poleVoices.push({ pan: out, bus });
    }

    this._spatial = sp;
    this._poleCheckAt = -1;
    if (this._listenerPos) this._assignPoles(this._listenerPos);
  }

  _assignPoles(listenerPos) {
    const sp = this._spatial;
    if (!sp || !sp.poleVoices.length) return;
    const lp = listenerPos || { x: 0, y: 1.6, z: 31 };
    let picks = [];
    if (this._poles.length) {
      picks = this._poles
        .map((p, i) => ({ p, i, d: (p.x - lp.x) ** 2 + (p.y - lp.y) ** 2 + (p.z - lp.z) ** 2 }))
        .sort((a, b) => a.d - b.d)
        .slice(0, sp.poleVoices.length);
    }
    for (let v = 0; v < sp.poleVoices.length; v++) {
      const voice = sp.poleVoices[v];
      const pick = picks[v];
      const id = pick ? pick.i : -1;
      if (sp.poleIdx[v] === id) continue;
      sp.poleIdx[v] = id;
      if (pick) {
        this._movePanner(voice.pan, pick.p);
        this._smooth(voice.bus.gain, POLE_LEVELS[v] || 0.07, 0.12);
      } else {
        this._smooth(voice.bus.gain, 0, 0.12);
      }
    }
  }

  // ---- memory buses ---------------------------------------------------------
  _buildMemory() {
    this._memPadLP = this._filter('lowpass', 1400, 0.5);
    this._memPad = this._gain(0.098);   // calibrated in a headed browser: memory RMS about -23.5 dBFS vs ambient -19.8 dBFS
    this._memPad.connect(this._memPadLP); this._memPadLP.connect(this.memSend);

    this._memBell = this._gain(0.13); this._memBell.connect(this.memSend);
    this._memTick = this._gain(0.18); this._memTick.connect(this.memSend);
    this._memNodes = [];
  }

  // ---- generative schedulers (one-shot voices) -------------------------------
  _initSchedulers() {
    this._mm = [
      { pan: -0.86, base: 2740, next: rand(2.5, 6.0) },
      { pan: 0.80, base: 2950, next: rand(5.0, 10.0) },
      { pan: -0.32, base: 2580, next: rand(8.0, 14.0) },
    ];
    this._kk = { next: rand(11.0, 22.0) };
    this._birdNext = rand(4.0, 9.0);
  }

  // "miin-min-min-min-min..." — one triangle osc, pulse envelope, shared vibrato.
  _minminPhrase(when, pitch, pan) {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = Math.max(when, ctx.currentTime + 0.02);
    const pulses = 7 + Math.floor(Math.random() * 5); // 7..11
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch * 1.012, at);
    osc.frequency.linearRampToValueAtTime(pitch * 0.95, at + 2.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    let t = at;
    for (let i = 0; i < pulses; i++) {
      const dur = Math.max(0.12, 0.2 * (1 - 0.055 * i));
      const amp = Math.pow(0.9, i) * rand(0.9, 1.0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.024);
      g.gain.linearRampToValueAtTime(amp * 0.82, t + dur * 0.6);
      g.gain.linearRampToValueAtTime(0, t + dur * 0.86);
      t += dur * 0.86 + 0.055 + Math.random() * 0.015;
    }
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = rand(34, 46);
    const lfoG = ctx.createGain(); lfoG.gain.value = rand(18, 28); // cents
    lfo.connect(lfoG); lfoG.connect(osc.detune);
    const p = this._pan(pan);
    osc.connect(g); g.connect(p); p.connect(this._mmBus);
    const stopAt = t + 0.25;
    osc.start(at); osc.stop(stopAt); lfo.start(at); lfo.stop(stopAt);
    osc.onended = () => {
      for (const n of [osc, g, p, lfo, lfoG]) { try { n.disconnect(); } catch (e) { /* ignore */ } }
    };
  }

  // Optional high "kana-kana-kana" descending chirps from the trees.
  _kanaPhrase(when, pan) {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = Math.max(when, ctx.currentTime + 0.02);
    const pulses = 6 + Math.floor(Math.random() * 4);
    const base = rand(4250, 4850);
    const osc = ctx.createOscillator(); osc.type = 'triangle';
    const g = ctx.createGain(); g.gain.setValueAtTime(0, at);
    let t = at;
    for (let i = 0; i < pulses; i++) {
      const dur = rand(0.06, 0.085);
      const amp = Math.pow(0.94, i) * rand(0.8, 1.0);
      osc.frequency.setValueAtTime(base * (1 - 0.035 * i), t);
      osc.frequency.linearRampToValueAtTime(base * (1 - 0.035 * i) * 1.035, t + dur * 0.7);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.012);
      g.gain.linearRampToValueAtTime(0, t + dur);
      t += dur + rand(0.035, 0.07);
    }
    const p = this._pan(pan);
    osc.connect(g); g.connect(p); p.connect(this._kanaBus);
    const stopAt = t + 0.2;
    osc.start(at); osc.stop(stopAt);
    osc.onended = () => { for (const n of [osc, g, p]) { try { n.disconnect(); } catch (e) { /* ignore */ } } };
  }

  // Sparse bird phrase: 1-4 quick sine/triangle sweeps.
  _birdPhrase(when, pan) {
    const ctx = this.ctx;
    if (!ctx) return;
    const notes = 1 + Math.floor(Math.random() * 4);
    const base = rand(2300, 4200);
    let t = Math.max(when, ctx.currentTime + 0.02);
    for (let i = 0; i < notes; i++) {
      const dur = rand(0.055, 0.105);
      const f0 = base * rand(0.88, 1.12);
      const up = Math.random() < 0.62;
      const f1 = f0 * (up ? rand(1.16, 1.5) : rand(0.66, 0.86));
      const amp = rand(0.7, 1.0) * (i === 0 ? 1 : 0.85);
      const osc = ctx.createOscillator();
      osc.type = Math.random() < 0.35 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.012);
      g.gain.linearRampToValueAtTime(amp * 0.6, t + dur * 0.62);
      g.gain.linearRampToValueAtTime(0, t + dur);
      const p = this._pan(pan + rand(-0.12, 0.12));
      const bus = this.birdBus;
      osc.connect(g); g.connect(p); p.connect(bus);
      const stopAt = t + dur + 0.03;
      osc.start(t); osc.stop(stopAt);
      osc.onended = () => { for (const n of [osc, g, p]) { try { n.disconnect(); } catch (e) { /* ignore */ } } };
      t += dur + rand(0.04, 0.085);
    }
  }

  // ---- memory: pad chords, freewheel ticks, bell pings -----------------------
  _stopMemNodes(when) {
    const arr = this._memNodes;
    this._memNodes = [];
    for (const n of arr) { try { n.stop(when); } catch (e) { /* already stopped */ } }
  }

  _scheduleChord(when, idx) {
    const ctx = this.ctx;
    if (!ctx || !this._memPad) return;
    const chord = PAD_CHORDS[((idx % PAD_CHORDS.length) + PAD_CHORDS.length) % PAD_CHORDS.length];
    const at = Math.max(when, ctx.currentTime + 0.02);
    const attack = 1.1, release = 1.4, hold = CHORD_STEP + 0.2;

    const cg = ctx.createGain();
    const p = cg.gain;
    p.setValueAtTime(0, at);
    p.linearRampToValueAtTime(1, at + attack);
    p.setValueAtTime(1, at + hold);
    p.linearRampToValueAtTime(0, at + hold + release);
    cg.connect(this._memPad);
    const stopAt = at + hold + release + 0.12;

    const addOsc = (type, freq, detune, lvl) => {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.value = freq; o.detune.value = detune;
      const g = ctx.createGain(); g.gain.value = lvl;
      o.connect(g); g.connect(cg);
      o.start(at); o.stop(stopAt);
      o._endAt = stopAt;
      o.onended = () => { try { o.disconnect(); } catch (e) {} try { g.disconnect(); } catch (e) {} };
      this._memNodes.push(o);
      return { o, g };
    };

    // Each chord tone = triangle + sine detuned +/- (4.5..7 cents) for a soft chorus.
    for (const m of chord.notes) {
      const f = mtof(m);
      const c = rand(4.5, 7);
      addOsc('triangle', f, -c + rand(-0.6, 0.6), 0.5 * 0.25);
      const s = addOsc('sine', f, c + rand(-0.6, 0.6), 0.45 * 0.25);
      s.o.onended = () => { try { s.o.disconnect(); } catch (e) {} try { s.g.disconnect(); } catch (e) {} };
    }
    const bass = addOsc('sine', mtof(chord.bass), rand(-3, 3), 0.34);
    bass.o.onended = () => {
      try { bass.o.disconnect(); } catch (e) {} try { bass.g.disconnect(); } catch (e) {}
      try { cg.disconnect(); } catch (e) {}
    };
  }

  // Freewheel ticking: cadence slows 15 -> 7 Hz over ~10.5 s, softly fading.
  _scheduleTicks(t0) {
    const ctx = this.ctx;
    if (!ctx || !this._memTick) return;
    const END = 10.6;
    let t = 0.22, i = 0;
    while (t < END) {
      const rate = 15 - 8 * (t / 11);          // Hz
      const fade = clamp((END - t) / 2.4, 0, 1);
      const amp = rand(0.55, 0.9) * (0.4 + 0.6 * (1 - t / 11)) * fade;
      const at = t0 + t;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = rand(3050, 3850);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(amp, at + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0008, at + 0.011);
      g.gain.linearRampToValueAtTime(0, at + 0.015);
      const p = this._pan(-0.24 + 0.14 * Math.sin(i * 0.85));
      osc.connect(g); g.connect(p); p.connect(this._memTick);
      osc.start(at); osc.stop(at + 0.03);
      osc._endAt = at + 0.03;
      osc.onended = () => { for (const n of [osc, g, p]) { try { n.disconnect(); } catch (e) { /* ignore */ } } };
      this._memNodes.push(osc);
      t += (1 / rate) * rand(0.94, 1.06);
      i++;
    }
  }

  // Two "chin-chin" bells at memory elapsed 2.6 s and 9.5 s.
  _scheduleBells(t0) {
    const ctx = this.ctx;
    if (!ctx || !this._memBell) return;
    const bellPan = this._pan(-0.28);
    bellPan.connect(this._memBell);
    let last = null;
    const ping = (at, scale) => {
      const f0 = 2320 * rand(0.996, 1.004);
      for (const [ratio, level, decay] of BELL_PARTIALS) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f0 * ratio;
        const g = ctx.createGain();
        const peak = level * scale;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(peak, at + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0008, at + decay);
        g.gain.linearRampToValueAtTime(0, at + decay + 0.02);
        osc.connect(g); g.connect(bellPan);
        osc.start(at); osc.stop(at + decay + 0.04);
        osc._endAt = at + decay + 0.04;
        osc.onended = () => { try { osc.disconnect(); } catch (e) {} try { g.disconnect(); } catch (e) {} };
        last = { osc, g };
        this._memNodes.push(osc);
      }
    };
    ping(t0 + 2.6, 1.0); ping(t0 + 2.6 + 0.24, 0.8);
    ping(t0 + 9.5, 0.9); ping(t0 + 9.5 + 0.26, 0.72);
    if (last) {
      const lo = last.osc, lg = last.g;
      lo.onended = () => {
        try { lo.disconnect(); } catch (e) {} try { lg.disconnect(); } catch (e) {}
        try { bellPan.disconnect(); } catch (e) {}
      };
    }
  }

  // ---- memory crossfade API -------------------------------------------------
  enterMemory() {
    this.memory = true;
    if (!this._canAudio()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    try {
      this._smooth(this.duck.gain, dbToLin(-5.8), 0.6);       // cicadas duck ~-5.8 dB (calibrated in headed browser)
      this._smooth(this.cicadaLP.frequency, 4200, 0.6);       // and lose a little air
      this._smooth(this.birdBus.gain, BIRD_LEVEL * this._synthMix.birds * 0.3, 0.8);
      if (this._recBirdBus) this._smooth(this._recBirdBus.gain, REC_MEMORY_MIX.birds, 0.8);
      this._smooth(this.memSend.gain, 1.0, 0.5);              // pad/ticks/bell in
      this._stopMemNodes(now + 2.2);                          // re-entry: clear old one-shots

      const t0 = now + 0.08;
      this._scheduleChord(t0, 0);
      this._scheduleTicks(t0);
      this._scheduleBells(t0);
      this._mem = { t0, elapsed: 0, nextChordAt: CHORD_STEP, chordIdx: 1 };
    } catch (e) { /* ignore */ }
  }

  exitMemory() {
    this.memory = false;
    this._mem = null;
    if (!this._canAudio()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    try {
      const g = this.memSend.gain;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now);
      else g.cancelScheduledValues(now);
      g.setTargetAtTime(0, now, 0.42);        // exponential fade ...
      g.setValueAtTime(0, now + 1.8);         // ... held at true zero afterwards
      this._stopMemNodes(now + 1.75);
      this._smooth(this.duck.gain, 1.0, 0.8);
      this._smooth(this.cicadaLP.frequency, 15000, 0.8);
      this._smooth(this.birdBus.gain, BIRD_LEVEL * this._synthMix.birds, 0.8);
      if (this._recBirdBus) this._smooth(this._recBirdBus.gain, 1.0, 0.8);
    } catch (e) { /* ignore */ }
  }

  // ---- listener / per-frame update ------------------------------------------
  _updateListener(listener) {
    const ctx = this.ctx;
    if (!ctx || !listener) return;
    const L = ctx.listener;
    if (!L) return;
    const pos = listener.position || { x: 0, y: 1.6, z: 31 };
    const f = listener.forward || { x: 0, y: 0, z: -1 };
    let fx = Number(f.x) || 0, fy = Number(f.y) || 0, fz = Number(f.z) || 0;
    const len = Math.hypot(fx, fy, fz);
    if (len > 1e-4) { fx /= len; fy /= len; fz /= len; } else { fx = 0; fy = 0; fz = -1; }
    this._listenerPos = { x: Number(pos.x) || 0, y: Number(pos.y) || 0, z: Number(pos.z) || 0 };
    try {
      const lp = this._listenerPos;
      if (L.positionX) {
        const t = ctx.currentTime;
        L.positionX.setTargetAtTime(lp.x, t, 0.02);
        L.positionY.setTargetAtTime(lp.y, t, 0.02);
        L.positionZ.setTargetAtTime(lp.z, t, 0.02);
        L.forwardX.setTargetAtTime(fx, t, 0.02);
        L.forwardY.setTargetAtTime(fy, t, 0.02);
        L.forwardZ.setTargetAtTime(fz, t, 0.02);
        L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
      } else if (L.setPosition) {
        L.setPosition(lp.x, lp.y, lp.z);
        if (L.setOrientation) L.setOrientation(fx, fy, fz, 0, 1, 0);
      }
    } catch (e) { /* ignore */ }
  }

  update(dt = 0, listener = null) {
    const ctx = this.ctx;
    if (!ctx || !this._running || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    this._t += step;
    const t = this._t;
    try {
      if (listener) this._updateListener(listener);

      // recorded beds: swells, gusts, drifting pans, sparse Japanese bird phrases
      this._updateRecorded(t);

      // cicada swells: sum of three slow, mutually detuned sines per layer
      // (_synthMix.cicada drops to texture level once the recorded abura-zemi bed is playing)
      for (const c of this._cic) {
        const r = c.rate, o = c.off;
        let sw = 0.60
          + 0.24 * Math.sin(t * 0.37 * r + o[0])
          + 0.15 * Math.sin(t * 0.23 * r + o[1])
          + 0.11 * Math.sin(t * 0.61 * r + o[2]);
        sw = clamp(sw, 0.25, 1.0);
        this._smooth(c.env.gain, c.amp * this._synthMix.cicada * sw, 0.3);
      }

      // leaf-rustle gusts (squared so the beds breathe rather than drone)
      for (const l of this._rustle) {
        const g = 0.5 + 0.32 * Math.sin(t * l.rate + l.ph) + 0.2 * Math.sin(t * l.rate * 2.63 + l.ph * 1.7);
        const v = clamp(g, 0, 1);
        this._smooth(l.env.gain, l.g * this._synthMix.rustle * v * v, 0.3);
      }

      // minmin-zemi phrases from three fixed panned sources
      for (const s of this._mm) {
        if (t >= s.next) {
          this._minminPhrase(now + 0.06, s.base * rand(0.955, 1.045), s.pan);
          s.next = t + rand(9, 22);
        }
      }

      // kana-kana chirps
      if (this._kk && t >= this._kk.next) {
        this._kanaPhrase(now + 0.06, rand(-0.8, 0.8));
        this._kk.next = t + rand(17, 40);
      }

      // birds
      if (t >= this._birdNext) {
        this._birdPhrase(now + 0.05, rand(-0.85, 0.85));
        this._birdNext = t + (this.memory ? rand(11, 22) : rand(6, 16));
      }

      // memory pad chord step scheduler
      if (this.memory && this._mem) {
        const m = this._mem;
        m.elapsed = Math.max(m.elapsed + step, now - m.t0);
        // If the tab was hidden for a while, skip ahead instead of bursting chords.
        if (m.nextChordAt < m.elapsed - CHORD_STEP * 2) {
          const skip = Math.floor((m.elapsed - m.nextChordAt) / CHORD_STEP);
          m.nextChordAt += skip * CHORD_STEP;
          m.chordIdx += skip;
        }
        let guard = 0;
        while (m.elapsed >= m.nextChordAt && guard++ < 4) {
          // drop references to finished one-shots so long memory sessions do not grow
          if (this._memNodes.length > 40) this._memNodes = this._memNodes.filter((n) => n._endAt > now - 0.25);
          this._scheduleChord(m.t0 + m.nextChordAt, m.chordIdx);
          m.chordIdx++;
          m.nextChordAt += CHORD_STEP;
        }
      }

      // periodic re-assignment of the two nearest poles
      if (this._poles.length && t >= this._poleCheckAt) {
        this._poleCheckAt = t + 0.4;
        this._assignPoles(this._listenerPos);
      }
    } catch (e) { /* keep the frame loop resilient */ }
  }

  // ---- footsteps ------------------------------------------------------------
  footstep(surface = 'asphalt', speed = 1) {
    const ctx = this.ctx;
    if (!ctx || !this._running || !this._buf) return;
    const S = SURFACES[surface] || SURFACES.asphalt;
    const now = ctx.currentTime + 0.004;
    const sp = clamp(Number.isFinite(speed) ? speed : 1, 0.35, 1.8);
    const lvl = rand(0.62, 0.92) * clamp(0.72 + sp * 0.28, 0.7, 1.25);
    const dur = (S.dur * rand(0.9, 1.12)) / clamp(0.75 + sp * 0.25, 0.8, 1.25);
    this._footSide = -this._footSide;
    const pan = this._footSide * 0.2 + rand(-0.05, 0.05);

    try {
      // scuff: white noise -> highpass -> bandpass -> fast envelope
      const src = ctx.createBufferSource();
      src.buffer = this._buf.sfx;
      const hp = this._filter('highpass', S.hp, 0.5);
      const bp = this._filter('bandpass', S.bp * rand(0.92, 1.08), clamp(S.q * rand(0.9, 1.1), 0.3, 20));
      const env = this._gain(0);
      const p = this._pan(pan);
      src.connect(hp); hp.connect(bp); bp.connect(env); env.connect(p); p.connect(this.sfxBus);
      const parts = [src, hp, bp, env, p];

      const peak = S.noise * lvl;
      env.gain.setValueAtTime(0, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.004);
      env.gain.exponentialRampToValueAtTime(0.001, now + dur);
      env.gain.linearRampToValueAtTime(0, now + dur + 0.012);

      // metal grate: add a short 3.2 kHz resonant ring
      let srcDur = dur + 0.05;
      if (S.ringGain > 0) {
        const rbp = this._filter('bandpass', S.ringHz * rand(0.96, 1.04), S.ringQ);
        const rEnv = this._gain(0);
        hp.connect(rbp); rbp.connect(rEnv); rEnv.connect(p);
        rEnv.gain.setValueAtTime(0, now);
        rEnv.gain.linearRampToValueAtTime(S.ringGain * lvl, now + 0.003);
        rEnv.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
        rEnv.gain.linearRampToValueAtTime(0, now + 0.145);
        parts.push(rbp, rEnv);
        srcDur = Math.max(srcDur, 0.16);
      }

      src.start(now, Math.random() * 0.25, srcDur);
      src.stop(now + srcDur + 0.02);
      src.onended = () => { for (const n of parts) { try { n.disconnect(); } catch (e) { /* ignore */ } } };

      // soft low thump: sine dropping ~115 -> ~52 Hz
      const thOsc = ctx.createOscillator();
      thOsc.type = 'sine';
      const f0 = rand(105, 128), f1 = rand(48, 58);
      thOsc.frequency.setValueAtTime(f0, now);
      thOsc.frequency.exponentialRampToValueAtTime(f1, now + 0.055);
      const thG = ctx.createGain();
      thG.gain.setValueAtTime(0, now);
      thG.gain.linearRampToValueAtTime(S.thump * lvl, now + 0.006);
      thG.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);
      thG.gain.linearRampToValueAtTime(0, now + 0.084);
      thOsc.connect(thG); thG.connect(this.sfxBus);
      thOsc.start(now); thOsc.stop(now + 0.095);
      thOsc.onended = () => { try { thOsc.disconnect(); } catch (e) {} try { thG.disconnect(); } catch (e) {} };
    } catch (e) { /* ignore */ }
  }

  // ---- public controls ------------------------------------------------------
  configure(opts = {}) {
    if (!opts) return;
    if (opts.vending && Number.isFinite(opts.vending.x) && Number.isFinite(opts.vending.z)) {
      this._vending = {
        x: +opts.vending.x,
        y: Number.isFinite(opts.vending.y) ? +opts.vending.y : 1.15,
        z: +opts.vending.z,
      };
    }
    if (Array.isArray(opts.poles)) {
      this._poles = opts.poles
        .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.z))
        .map((p) => ({ x: +p.x, y: Number.isFinite(p.y) ? +p.y : 3.0, z: +p.z }));
    }
    if (this._canAudio()) {
      try { this._buildSpatial(); } catch (e) { /* ignore */ }
    }
  }

  setMasterVolume(v) {
    const n = Number(v);
    this.masterVolume = Number.isFinite(n) ? clamp(n, 0, 1) : 0.8;
    if (this._canAudio() && this.master) this._smooth(this.master.gain, this._masterTarget(), 0.08);
  }

  setMuted(b) {
    this.muted = !!b;
    if (this._canAudio() && this.master) this._smooth(this.master.gain, this._masterTarget(), 0.06);
  }

  // ---- QA / diagnostics helpers (tools/qa.mjs, tools/audio_capture.mjs) ---------------
  // Snapshot of the recorded-layer loader: { state:'idle'|'loading'|'ready'|'failed', loaded, failed, layers:[names] }
  get recordedState() {
    const r = this._rec;
    if (!r) return null;
    return { state: r.state, loaded: r.loaded || 0, failed: r.failed || 0, layers: Object.keys(r.layers || {}), synthMix: r.synthMix ? { ...r.synthMix } : null };
  }

  // Post-compressor MediaStream (audio only) for recording the real output in a browser.
  getOutputTap() {
    if (!this.ctx || !this.comp) return null;
    if (!this._tapDest) {
      this._tapDest = this.ctx.createMediaStreamDestination();
      this.comp.connect(this._tapDest);
    }
    return this._tapDest.stream;
  }
}

