import { CHANNELS, type ChannelId, type Mix, audible } from "./model";

const BPM = 112;
export const STEP = 60 / BPM / 4;

type Chord = { bass: number; notes: number[] };
const AM: Chord = { bass: 33, notes: [57, 60, 64, 69] };
const F: Chord = { bass: 29, notes: [53, 57, 60, 65] };
const C: Chord = { bass: 36, notes: [55, 60, 64, 67] };
const G: Chord = { bass: 31, notes: [55, 59, 62, 67] };

/**
 * The song: a real arrangement instead of one 8-bar loop. Verse 2 is the
 * original loop, so calibration (and the mix score's level model) still
 * measures exactly what it always did.
 */
type Kind = "verse" | "chorus" | "break" | "outro";
type Section = { kind: Kind; bars: number; lead?: boolean };
const SONG: Section[] = [
  { kind: "verse", bars: 8 },
  { kind: "chorus", bars: 8 },
  { kind: "verse", bars: 8, lead: true },
  { kind: "break", bars: 4 },
  { kind: "chorus", bars: 8 },
  { kind: "outro", bars: 4 },
];
const PROGRESSION: Record<Kind, Chord[]> = {
  verse: [AM, F, C, G],
  chorus: [F, G, AM, C],
  break: [AM, F],
  outro: [AM, F],
};
/** Each bar of the song: its section and the bar the section starts on. */
const BARS: { sec: Section; start: number }[] = [];
for (const sec of SONG) {
  const start = BARS.length;
  for (let i = 0; i < sec.bars; i++) BARS.push({ sec, start });
}
export const STEPS = BARS.length * 16;
export const LOOP = STEP * STEPS;
/** Where calibration listens: verse 2, the one section where every stem plays. */
const CAL_START = BARS.findIndex((b) => b.sec.lead) * 16;
const CAL_STEPS = 128;

const mtof = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

type Ctx = BaseAudioContext;

const BASS_STEPS: [number, number, number][] = [
  [0, 0, 3], [3, 0, 2], [6, 12, 1], [8, 0, 2], [10, 0, 1], [11, 7, 2], [14, 12, 2],
];

const LEAD: [number, number, number][] = [
  [64, 76, 2], [66, 79, 2], [68, 81, 4], [74, 79, 2], [76, 76, 4],
  [80, 77, 2], [82, 76, 2], [84, 72, 4], [90, 74, 2], [92, 72, 4],
  [96, 72, 2], [98, 74, 2], [100, 76, 4], [106, 79, 2], [108, 81, 2], [110, 84, 2],
  [112, 83, 4], [118, 79, 2], [120, 81, 6], [126, 79, 2],
];

const BASS_CHORUS: [number, number, number][] = [
  [0, 0, 2], [2, 12, 1], [4, 0, 2], [6, 12, 1], [8, 0, 2], [10, 12, 1], [12, 7, 2], [14, 12, 2],
];

/** The chorus lead answers the vocal in the gaps between its lines. */
const LEAD_CHORUS: [number, number, number][] = [
  [12, 77, 2], [14, 81, 2], [28, 77, 4], [44, 79, 2], [46, 83, 2], [60, 79, 4],
  [76, 76, 2], [78, 81, 2], [92, 76, 4], [108, 79, 2], [110, 84, 2], [124, 79, 4],
];

type Vowel = [number, number, number];
const VOWELS: Record<string, Vowel> = {
  a: [800, 1150, 2900],
  o: [450, 800, 2830],
  e: [400, 2000, 2800],
  u: [325, 700, 2530],
};
const VOCAL: [number, number, number, string, string][] = [
  [0, 64, 6, "a", "o"], [8, 67, 4, "o", "a"], [12, 69, 4, "a", "e"],
  [16, 65, 6, "e", "a"], [24, 64, 4, "a", "o"], [28, 60, 4, "o", "u"],
  [32, 67, 8, "a", "e"], [40, 64, 4, "e", "a"], [44, 67, 4, "a", "o"],
  [48, 62, 10, "o", "a"], [58, 59, 6, "a", "u"],
  [64, 64, 6, "a", "o"], [72, 67, 4, "o", "a"], [76, 72, 4, "a", "e"],
  [80, 69, 8, "e", "a"], [88, 65, 8, "a", "o"],
  [96, 67, 6, "a", "e"], [104, 64, 4, "e", "a"], [108, 67, 4, "a", "o"],
  [112, 62, 8, "o", "a"], [120, 71, 8, "a", "u"],
];

const VOCAL_CHORUS: [number, number, number, string, string][] = [
  [0, 72, 12, "a", "o"], [16, 69, 10, "o", "a"], [32, 74, 12, "a", "e"], [48, 71, 10, "e", "a"],
  [64, 72, 12, "a", "o"], [80, 76, 10, "o", "a"], [96, 79, 14, "a", "e"], [112, 76, 12, "e", "u"],
];
const VOCAL_BREAK: [number, number, number, string, string][] = [
  [0, 76, 14, "a", "o"], [16, 72, 12, "o", "a"], [32, 77, 14, "a", "e"], [48, 72, 14, "e", "u"],
];
const VOCAL_OUTRO: [number, number, number, string, string][] = [[0, 64, 28, "a", "o"]];

const noiseCache = new WeakMap<Ctx, AudioBuffer>();
function noise(ctx: Ctx) {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return b;
}

function noiseSrc(ctx: Ctx, t: number, dur: number) {
  const s = ctx.createBufferSource();
  s.buffer = noise(ctx);
  s.loop = true;
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
  return s;
}

function env(ctx: Ctx, t: number, peak: number, a: number, d: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  return g;
}

function kick(ctx: Ctx, out: AudioNode, t: number, v = 1) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(165, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
  const g = env(ctx, t, 1 * v, 0.003, 0.45);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.5);
  const n = noiseSrc(ctx, t, 0.02);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 2500;
  const ng = env(ctx, t, 0.25 * v, 0.001, 0.015);
  n.connect(hp).connect(ng).connect(out);
}

function snare(ctx: Ctx, out: AudioNode, t: number, v = 1) {
  const n = noiseSrc(ctx, t, 0.3);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 2200;
  bp.Q.value = 0.7;
  const g = env(ctx, t, 0.7 * v, 0.002, 0.22);
  n.connect(bp).connect(g).connect(out);
  const o = ctx.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(200, t);
  o.frequency.exponentialRampToValueAtTime(150, t + 0.1);
  const og = env(ctx, t, 0.6 * v, 0.002, 0.12);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 0.2);
}

function hat(ctx: Ctx, out: AudioNode, t: number, v: number, open: boolean) {
  const dur = open ? 0.3 : 0.045;
  const n = noiseSrc(ctx, t, dur);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 7000;
  const pk = ctx.createBiquadFilter();
  pk.type = "peaking";
  pk.frequency.value = 9000;
  pk.gain.value = 2;
  const g = env(ctx, t, 0.5 * v, 0.001, dur);
  n.connect(hp).connect(pk).connect(g).connect(out);
}

function bass(ctx: Ctx, out: AudioNode, t: number, note: number, dur: number) {
  const f = mtof(note);
  const o = ctx.createOscillator();
  o.type = "sawtooth";
  o.frequency.value = f;
  const sub = ctx.createOscillator();
  sub.type = "sine";
  sub.frequency.value = f / 2;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 7;
  lp.frequency.setValueAtTime(140, t);
  lp.frequency.exponentialRampToValueAtTime(1100, t + 0.02);
  lp.frequency.exponentialRampToValueAtTime(220, t + 0.25);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.55, t + 0.008);
  g.gain.setValueAtTime(0.5, t + dur * 0.8);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
  const sg = ctx.createGain();
  sg.gain.value = 0.6;
  o.connect(lp).connect(g);
  sub.connect(sg).connect(g);
  g.connect(out);
  o.start(t);
  sub.start(t);
  o.stop(t + dur + 0.1);
  sub.stop(t + dur + 0.1);
}

function pad(ctx: Ctx, out: AudioNode, t: number, notes: number[], dur: number) {
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(700, t);
  lp.frequency.linearRampToValueAtTime(2200, t + dur * 0.5);
  lp.frequency.linearRampToValueAtTime(900, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.16, t + 0.35);
  g.gain.setValueAtTime(0.16, t + dur - 0.1);
  g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.5);
  lp.connect(g).connect(out);
  for (const n of notes) {
    for (const det of [-8, 7]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = mtof(n);
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.6);
    }
  }
}

function lead(ctx: Ctx, out: AudioNode, t: number, note: number, dur: number) {
  const f = mtof(note);
  const vib = ctx.createOscillator();
  vib.frequency.value = 5.6;
  const vg = ctx.createGain();
  vg.gain.setValueAtTime(0, t);
  vg.gain.linearRampToValueAtTime(f * 0.012, t + Math.min(dur, 0.4));
  vib.connect(vg);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.18, t + 0.2);
  g.gain.setValueAtTime(0.18, t + dur * 0.9);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 3200;
  lp.Q.value = 2;
  for (const [type, det] of [["square", 0], ["sawtooth", 9]] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f * 0.985, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    o.detune.value = det;
    vg.connect(o.frequency);
    o.connect(lp);
    o.start(t);
    o.stop(t + dur + 0.2);
  }
  lp.connect(g).connect(out);
  vib.start(t);
  vib.stop(t + dur + 0.2);
}

function vocal(ctx: Ctx, out: AudioNode, t: number, note: number, dur: number, from: string, to: string) {
  const f = mtof(note);
  const o = ctx.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(f * 0.97, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
  const vib = ctx.createOscillator();
  vib.frequency.value = 5.2;
  const vg = ctx.createGain();
  vg.gain.setValueAtTime(0, t);
  vg.gain.linearRampToValueAtTime(f * 0.018, t + Math.min(dur * 0.6, 0.7));
  vib.connect(vg).connect(o.frequency);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(1, t + 0.07);
  g.gain.setValueAtTime(1, t + dur * 0.85);
  g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.1);
  const a = VOWELS[from];
  const b = VOWELS[to];
  const amps = [1, 0.55, 0.3];
  for (let i = 0; i < 3; i++) {
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 9 + i * 3;
    bp.frequency.setValueAtTime(a[i], t);
    bp.frequency.setValueAtTime(a[i], t + dur * 0.35);
    bp.frequency.exponentialRampToValueAtTime(b[i], t + dur * 0.8);
    const fg = ctx.createGain();
    fg.gain.value = amps[i] * 1.6;
    o.connect(bp).connect(fg).connect(g);
  }
  const br = noiseSrc(ctx, t, dur);
  const bh = ctx.createBiquadFilter();
  bh.type = "bandpass";
  bh.frequency.value = 3000;
  const bgain = ctx.createGain();
  bgain.gain.value = 0.02;
  br.connect(bh).connect(bgain).connect(g);
  g.connect(out);
  o.start(t);
  vib.start(t);
  o.stop(t + dur + 0.15);
  vib.stop(t + dur + 0.15);
}

function riser(ctx: Ctx, out: AudioNode, t: number, dur: number, up: boolean) {
  const n = noiseSrc(ctx, t, dur);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 5;
  bp.frequency.setValueAtTime(up ? 250 : 7000, t);
  bp.frequency.exponentialRampToValueAtTime(up ? 9000 : 160, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(up ? 0.0001 : 0.9, t);
  g.gain.exponentialRampToValueAtTime(up ? 0.9 : 0.0001, t + dur);
  g.gain.setValueAtTime(0.0001, t + dur + 0.01);
  n.connect(bp).connect(g).connect(out);
}

/** Schedules what one stem plays on one 16th step of the song. */
function play(ctx: Ctx, id: ChannelId, out: AudioNode, step: number, t: number) {
  const bar = Math.floor(step / 16) % BARS.length;
  const { sec, start } = BARS[bar];
  const b = bar - start;
  const s = step % 16;
  const p = b * 16 + s;
  const prog = PROGRESSION[sec.kind];
  const chord = prog[Math.floor(b / 2) % prog.length];
  const last = b === sec.bars - 1;
  switch (id) {
    case "kick":
      if (sec.kind === "break") break;
      if (s % 4 === 0 || (s === 14 && b % 2 === 1)) kick(ctx, out, t, s === 14 ? 0.7 : 1);
      break;
    case "snare":
      if (sec.kind === "break") {
        // A roll that builds into the last chorus
        if (last && (s % 2 === 0 || s >= 8)) snare(ctx, out, t, 0.25 + 0.55 * (s / 15));
        else if (b === sec.bars - 2 && s % 4 === 0) snare(ctx, out, t, 0.3);
        break;
      }
      if (s === 4 || s === 12) snare(ctx, out, t);
      if (last && sec.kind !== "outro" && (s === 13 || s === 15)) snare(ctx, out, t, 0.45);
      break;
    case "hats":
      if (sec.kind === "break" && !last) break;
      if (sec.kind === "outro" && b >= 2) {
        if (s % 4 === 2) hat(ctx, out, t, 0.6, false);
        break;
      }
      if (s % 4 === 2) hat(ctx, out, t, 0.8, true);
      else hat(ctx, out, t, s % 2 === 0 ? 0.9 : 0.4, false);
      break;
    case "bass": {
      if (sec.kind === "break") break;
      const pattern = sec.kind === "chorus" ? BASS_CHORUS : BASS_STEPS;
      for (const [at, off, len] of pattern) if (at === s) bass(ctx, out, t, chord.bass + off, len * STEP);
      break;
    }
    case "keys":
      if (p % 32 === 0) pad(ctx, out, t, chord.notes, 32 * STEP);
      break;
    case "lead": {
      const line = sec.kind === "chorus" ? LEAD_CHORUS : sec.kind === "verse" && sec.lead ? LEAD : null;
      if (line) for (const [at, n, len] of line) if (at === p) lead(ctx, out, t, n, len * STEP);
      break;
    }
    case "vocal": {
      const line = { verse: VOCAL, chorus: VOCAL_CHORUS, break: VOCAL_BREAK, outro: VOCAL_OUTRO }[sec.kind];
      for (const [at, n, len, a, z] of line) if (at === p) vocal(ctx, out, t, n, len * STEP, a, z);
      break;
    }
    case "sweep":
      if (sec.kind === "verse") {
        if (p === 96) riser(ctx, out, t, 32 * STEP, true);
        if (p === 0) riser(ctx, out, t, 16 * STEP, false);
        if (p === 48) riser(ctx, out, t, 16 * STEP, true);
      } else if (sec.kind === "chorus") {
        if (p === 0) riser(ctx, out, t, 16 * STEP, false);
        if (p === 96) riser(ctx, out, t, 32 * STEP, true);
      } else if (sec.kind === "break") {
        if (p === 0) riser(ctx, out, t, 64 * STEP, true);
      } else {
        if (p === 0) riser(ctx, out, t, 16 * STEP, false);
        if (p === 32) riser(ctx, out, t, 32 * STEP, true);
      }
      break;
  }
}

function impulse(ctx: Ctx, seconds: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const x = i / len;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - x, 3.2) * (i < 600 ? i / 600 : 1);
    }
  }
  return b;
}

function satCurve(drive: number) {
  // Even fully driven this is tape warmth and crunch, not fizz
  const k = 1 + (drive / 100) * 4.5;
  const n = 2048;
  const c = new Float32Array(n);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * x) / norm;
  }
  return c;
}

type ChannelNodes = {
  trim: GainNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  fader: GainNode;
  mute: GainNode;
  pan: StereoPannerNode;
  send: GainNode;
  meter: AnalyserNode;
};

export type Meters = {
  channels: number[];
  left: number;
  right: number;
  reduction: number;
  position: number;
};

const dbToGain = (d: number) => Math.pow(10, d / 20);

export class MixerEngine {
  ctx: AudioContext | null = null;
  private calib: Record<string, number> = {};
  private calibrating: Promise<void> | null = null;
  private nodes = new Map<ChannelId, ChannelNodes>();
  private voices = new Map<ChannelId, GainNode>();
  private master!: {
    bus: GainNode;
    pre: GainNode;
    shaper: WaveShaperNode;
    post: GainNode;
    comp: DynamicsCompressorNode;
    fader: GainNode;
    reverb: ConvolverNode;
    ret: GainNode;
    left: AnalyserNode;
    right: AnalyserNode;
  };
  private timer = 0;
  private step = 0;
  private nextTime = 0;
  private startTime = 0;
  private lastDrive = -1;
  playing = false;
  private buf = new Float32Array(1024);
  private mix: Mix | null = null;

  /** Renders each stem once offline and works out a trim that sets it to -20 dBFS RMS. */
  calibrate() {
    if (this.calibrating) return this.calibrating;
    this.calibrating = (async () => {
      const rate = 22050;
      const results = await Promise.all(
        CHANNELS.map(async (ch) => {
          const off = new OfflineAudioContext(1, Math.ceil(rate * STEP * CAL_STEPS), rate);
          for (let i = 0; i < CAL_STEPS; i++) play(off, ch.id, off.destination, CAL_START + i, i * STEP);
          const buf = await off.startRendering();
          const d = buf.getChannelData(0);
          let sum = 0;
          for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
          const rms = Math.sqrt(sum / d.length);
          return [ch.id, 0.1 / Math.max(rms, 1e-4)] as const;
        })
      );
      for (const [id, g] of results) this.calib[id] = g;
    })();
    return this.calibrating;
  }

  private build() {
    // "balanced" buys a bigger output buffer: no crackles when the page is busy
    const ctx = new AudioContext({ latencyHint: "balanced" });
    this.ctx = ctx;
    const bus = ctx.createGain();
    const pre = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.oversample = "2x";
    const post = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.knee.value = 6;
    comp.attack.value = 0.012;
    comp.release.value = 0.18;
    const fader = ctx.createGain();
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(ctx, 2.6);
    const ret = ctx.createGain();
    reverb.connect(ret).connect(bus);
    // A brickwall after the master fader: a bad mix can sound bad, never clip
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.15;
    const out = ctx.createGain();
    out.gain.value = 0.9;
    bus.connect(pre).connect(shaper).connect(post).connect(comp).connect(fader);
    fader.connect(limiter).connect(out).connect(ctx.destination);
    const split = ctx.createChannelSplitter(2);
    fader.connect(split);
    const left = ctx.createAnalyser();
    const right = ctx.createAnalyser();
    left.fftSize = right.fftSize = 1024;
    split.connect(left, 0);
    split.connect(right, 1);
    this.master = { bus, pre, shaper, post, comp, fader, reverb, ret, left, right };
    for (const ch of CHANNELS) {
      const trim = ctx.createGain();
      const low = ctx.createBiquadFilter();
      low.type = "lowshelf";
      low.frequency.value = 160;
      const mid = ctx.createBiquadFilter();
      mid.type = "peaking";
      mid.frequency.value = 900;
      mid.Q.value = 0.8;
      const high = ctx.createBiquadFilter();
      high.type = "highshelf";
      high.frequency.value = 6000;
      const fg = ctx.createGain();
      const mute = ctx.createGain();
      const pan = ctx.createStereoPanner();
      const send = ctx.createGain();
      const meter = ctx.createAnalyser();
      meter.fftSize = 1024;
      trim.connect(low).connect(mid).connect(high).connect(fg).connect(mute);
      mute.connect(pan).connect(bus);
      mute.connect(meter);
      mute.connect(send).connect(reverb);
      this.nodes.set(ch.id, { trim, low, mid, high, fader: fg, mute, pan, send, meter });
    }
    if (this.mix) this.apply(this.mix, false);
  }

  apply(mix: Mix, smooth = true, slow = false) {
    this.mix = mix;
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const tc = !smooth ? 0.001 : slow ? 0.18 : 0.03;
    const set = (p: AudioParam, v: number) => p.setTargetAtTime(v, now, tc);
    for (const ch of CHANNELS) {
      const n = this.nodes.get(ch.id)!;
      const s = mix.strips[ch.id];
      set(n.trim.gain, dbToGain(s.gain) * (this.calib[ch.id] ?? 1));
      set(n.low.gain, s.low);
      set(n.mid.gain, s.mid);
      set(n.high.gain, s.high);
      set(n.fader.gain, dbToGain(s.fader));
      set(n.mute.gain, audible(mix, ch.id) ? 1 : 0);
      set(n.pan.pan, s.pan / 100);
      set(n.send.gain, s.send / 100);
    }
    const m = mix.master;
    set(this.master.ret.gain, Math.pow(m.reverb / 100, 2) * 0.8);
    set(this.master.pre.gain, 1 + (m.drive / 100) * 1.6);
    set(this.master.post.gain, 1 / (1 + (m.drive / 100) * 0.9));
    if (Math.round(m.drive) !== this.lastDrive) {
      this.lastDrive = Math.round(m.drive);
      this.master.shaper.curve = satCurve(m.drive);
    }
    set(this.master.comp.threshold, m.threshold);
    set(this.master.comp.ratio, m.ratio);
    set(this.master.fader.gain, dbToGain(m.fader) * 1.6);
  }

  /** Builds the context if needed and resumes it inside a user gesture, without starting playback. */
  unlock() {
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    if (ctx.state !== "running") void ctx.resume();
    void this.calibrate();
  }

  async play() {
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    if (ctx.state !== "running") await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]);
    await this.calibrate();
    if (this.mix) this.apply(this.mix, false);
    if (this.playing) return;
    this.playing = true;
    this.newVoices();
    this.nextTime = ctx.currentTime + 0.08;
    this.startTime = this.nextTime - this.step * STEP;
    this.timer = window.setInterval(() => this.tick(), 25);
    this.tick();
  }

  private newVoices() {
    const ctx = this.ctx!;
    for (const ch of CHANNELS) {
      const g = ctx.createGain();
      g.connect(this.nodes.get(ch.id)!.trim);
      this.voices.set(ch.id, g);
    }
  }

  private killVoices() {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const g of this.voices.values()) {
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      window.setTimeout(() => g.disconnect(), 400);
    }
    this.voices.clear();
  }

  private tick() {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    // Plan 300 ms ahead so a busy main thread (3D deck, meters) never drops a note
    while (this.nextTime < ctx.currentTime + 0.3) {
      for (const ch of CHANNELS) {
        const v = this.voices.get(ch.id);
        if (v) play(ctx, ch.id, v, this.step, this.nextTime);
      }
      this.step = (this.step + 1) % STEPS;
      if (this.step === 0) this.startTime = this.nextTime + STEP;
      this.nextTime += STEP;
    }
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    window.clearInterval(this.timer);
    this.killVoices();
    this.step = Math.floor(this.position() / STEP) % STEPS;
  }

  rewind() {
    const wasPlaying = this.playing;
    if (wasPlaying) this.stop();
    this.step = 0;
    this.startTime = 0;
    const ctx = this.ctx;
    if (ctx && ctx.state === "running") {
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(900, t);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.55);
      const lp = ctx.createBiquadFilter();
      lp.frequency.value = 1800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(lp).connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.65);
    }
    return wasPlaying;
  }

  position() {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return this.step * STEP;
    const p = ctx.currentTime - this.startTime;
    return ((p % LOOP) + LOOP) % LOOP;
  }

  private peak(a: AnalyserNode) {
    a.getFloatTimeDomainData(this.buf);
    let p = 0;
    for (let i = 0; i < a.fftSize; i++) {
      const v = Math.abs(this.buf[i]);
      if (v > p) p = v;
    }
    return p;
  }

  read(): Meters {
    if (!this.ctx || !this.playing) {
      return { channels: CHANNELS.map(() => 0), left: 0, right: 0, reduction: 0, position: this.position() };
    }
    return {
      channels: CHANNELS.map((ch) => this.peak(this.nodes.get(ch.id)!.meter)),
      left: this.peak(this.master.left),
      right: this.peak(this.master.right),
      reduction: -this.master.comp.reduction,
      position: this.position(),
    };
  }

  dispose() {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}
