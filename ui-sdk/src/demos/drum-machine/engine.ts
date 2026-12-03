export const VOICES = [
  { id: "kick", name: "Kick", short: "BD" },
  { id: "snare", name: "Snare", short: "SD" },
  { id: "clap", name: "Clap", short: "CP" },
  { id: "closedHat", name: "Closed hat", short: "CH" },
  { id: "openHat", name: "Open hat", short: "OH" },
  { id: "lowTom", name: "Low tom", short: "LT" },
  { id: "highTom", name: "High tom", short: "HT" },
  { id: "cowbell", name: "Cowbell", short: "CB" },
] as const;

export type VoiceId = (typeof VOICES)[number]["id"];
export type VoiceParams = { level: number; tune: number; decay: number };
export type Pattern = { steps: Record<VoiceId, string[]>; bass: number[] };

export const STEPS = Array.from({ length: 16 }, (_, i) => String(i + 1));
export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function noteName(value: number): string {
  if (value <= 0) return "Rest";
  const midi = 35 + value;
  return NOTE_NAMES[midi % 12] + String(Math.floor(midi / 12) - 1);
}

export function cutoffHz(percent: number): number {
  return 60 * Math.pow(100, percent / 100);
}

const decayScale = (percent: number) => 0.3 * Math.pow(10, percent / 100);
const levelGain = (percent: number) => Math.pow(percent / 100, 1.6);
const ratio = (semitones: number) => Math.pow(2, semitones / 12);

export class DrumEngine {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  private bus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: number | undefined;
  private nextTime = 0;
  private step = 0;
  private openHat: GainNode | null = null;
  private pending: number[] = [];

  playing = false;
  tempo = 120;
  swing = 0;
  master = 80;
  voices: Record<VoiceId, VoiceParams> = Object.fromEntries(
    VOICES.map((v) => [v.id, { level: 80, tune: 0, decay: 50 }])
  ) as Record<VoiceId, VoiceParams>;
  bass = { cutoff: 45, resonance: 55, decay: 40, level: 75 };
  pattern: Pattern | null = null;
  onStep: ((step: number) => void) | null = null;
  onState: (() => void) | null = null;

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const bus = ctx.createGain();
    bus.gain.value = levelGain(this.master);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.78;
    bus.connect(comp).connect(analyser).connect(ctx.destination);
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    ctx.onstatechange = () => this.onState?.();
    this.ctx = ctx;
    this.bus = bus;
    this.analyser = analyser;
    this.noise = noise;
    return ctx;
  }

  get suspended(): boolean {
    return this.ctx !== null && this.ctx.state !== "running";
  }

  unlock() {
    const ctx = this.ensure();
    if (ctx.state === "suspended") void ctx.resume();
  }

  setMaster(percent: number) {
    this.master = percent;
    if (this.ctx && this.bus) this.bus.gain.setTargetAtTime(levelGain(percent), this.ctx.currentTime, 0.02);
  }

  start() {
    const ctx = this.ensure();
    if (ctx.state === "suspended") void ctx.resume();
    if (this.playing) return;
    this.playing = true;
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.06;
    this.timer = window.setInterval(() => this.tick(), 25);
    this.tick();
  }

  stop() {
    this.playing = false;
    window.clearInterval(this.timer);
    this.pending.forEach((id) => window.clearTimeout(id));
    this.pending = [];
    this.onStep?.(-1);
  }

  destroy() {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }

  private tick() {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.02;
    const sixteenth = 60 / this.tempo / 4;
    while (this.nextTime < ctx.currentTime + 0.12) {
      const swingDelay = this.step % 2 === 1 ? (this.swing / 100) * sixteenth * 0.66 : 0;
      this.schedule(this.step, this.nextTime + swingDelay, sixteenth);
      this.nextTime += sixteenth;
      this.step = (this.step + 1) % 16;
    }
  }

  private schedule(step: number, time: number, sixteenth: number) {
    const pattern = this.pattern;
    const ctx = this.ctx!;
    if (pattern) {
      const key = String(step + 1);
      for (const voice of VOICES) {
        if (pattern.steps[voice.id].includes(key)) this.trigger(voice.id, time);
      }
      const note = pattern.bass[step] ?? 0;
      if (note > 0) this.bassNote(note, time, sixteenth);
    }
    const delay = Math.max(0, (time - ctx.currentTime) * 1000);
    const id = window.setTimeout(() => {
      this.pending = this.pending.filter((p) => p !== id);
      if (this.playing) this.onStep?.(step);
    }, delay);
    this.pending.push(id);
  }

  trigger(id: VoiceId, time?: number) {
    const ctx = this.ensure();
    const t = time ?? ctx.currentTime + 0.005;
    const p = this.voices[id];
    const out = ctx.createGain();
    out.gain.value = levelGain(p.level);
    out.connect(this.bus!);
    const r = ratio(p.tune);
    const d = decayScale(p.decay);
    switch (id) {
      case "kick":
        return this.kick(t, out, r, d);
      case "snare":
        return this.snare(t, out, r, d);
      case "clap":
        return this.clap(t, out, d);
      case "closedHat":
        this.chokeOpenHat(t);
        return this.hat(t, out, r, 0.05 * d, false);
      case "openHat":
        this.chokeOpenHat(t);
        return this.hat(t, out, r, 0.42 * d, true);
      case "lowTom":
        return this.tom(t, out, 98 * r, d);
      case "highTom":
        return this.tom(t, out, 168 * r, d);
      case "cowbell":
        return this.cowbell(t, out, r, d);
    }
  }

  private env(t: number, peak: number, length: number, dest: AudioNode, attack = 0.001) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + length);
    g.connect(dest);
    return g;
  }

  private noiseSource(t: number, length: number) {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.start(t, Math.random() * 0.5);
    src.stop(t + length + 0.05);
    return src;
  }

  private kick(t: number, out: GainNode, r: number, d: number) {
    const ctx = this.ctx!;
    const len = 0.55 * d;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(165 * r, t);
    osc.frequency.exponentialRampToValueAtTime(48 * r, t + 0.07);
    osc.frequency.exponentialRampToValueAtTime(42 * r, t + len);
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 1.8);
    }
    shaper.curve = curve;
    osc.connect(shaper).connect(this.env(t, 1, len, out));
    osc.start(t);
    osc.stop(t + len + 0.05);
    const click = this.noiseSource(t, 0.012);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2400;
    click.connect(hp).connect(this.env(t, 0.35, 0.01, out));
  }

  private snare(t: number, out: GainNode, r: number, d: number) {
    const ctx = this.ctx!;
    for (const [f, amp] of [
      [185, 0.55],
      [330, 0.3],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f * r * 1.3, t);
      osc.frequency.exponentialRampToValueAtTime(f * r, t + 0.02);
      osc.connect(this.env(t, amp, 0.11 * d, out));
      osc.start(t);
      osc.stop(t + 0.2 * d + 0.05);
    }
    const n = this.noiseSource(t, 0.3 * d);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1400 * r;
    n.connect(hp).connect(this.env(t, 0.7, 0.22 * d, out));
  }

  private clap(t: number, out: GainNode, d: number) {
    const ctx = this.ctx!;
    const n = this.noiseSource(t, 0.5 * d);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1150;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (const offset of [0, 0.011, 0.023]) {
      g.gain.setValueAtTime(1, t + offset);
      g.gain.exponentialRampToValueAtTime(0.08, t + offset + 0.01);
    }
    g.gain.setValueAtTime(0.9, t + 0.034);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.034 + 0.26 * d);
    n.connect(bp).connect(g).connect(out);
  }

  private chokeOpenHat(t: number) {
    if (!this.openHat) return;
    this.openHat.gain.cancelScheduledValues(t);
    this.openHat.gain.setTargetAtTime(0, t, 0.006);
    this.openHat = null;
  }

  private hat(t: number, out: GainNode, r: number, len: number, open: boolean) {
    const ctx = this.ctx!;
    const sum = ctx.createGain();
    sum.gain.value = 0.16;
    for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) {
      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = f * 1.5 * r;
      osc.connect(sum);
      osc.start(t);
      osc.stop(t + len + 0.08);
    }
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 10000;
    bp.Q.value = 0.8;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7000;
    const g = this.env(t, 0.9, len, out);
    sum.connect(bp).connect(hp).connect(g);
    if (open) this.openHat = g;
  }

  private tom(t: number, out: GainNode, f: number, d: number) {
    const ctx = this.ctx!;
    const len = 0.38 * d;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f * 1.35, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + len * 0.6);
    osc.connect(this.env(t, 0.95, len, out));
    osc.start(t);
    osc.stop(t + len + 0.05);
    const n = this.noiseSource(t, 0.05);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3000;
    n.connect(lp).connect(this.env(t, 0.12, 0.04, out));
  }

  private cowbell(t: number, out: GainNode, r: number, d: number) {
    const ctx = this.ctx!;
    const sum = ctx.createGain();
    sum.gain.value = 0.35;
    for (const f of [540, 800]) {
      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = f * r;
      osc.connect(sum);
      osc.start(t);
      osc.stop(t + 0.5 * d + 0.1);
    }
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 850 * r;
    bp.Q.value = 2.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05 + 0.4 * d);
    sum.connect(bp).connect(g).connect(out);
  }

  bassNote(value: number, time?: number, sixteenth = 0.125) {
    const ctx = this.ensure();
    const t = time ?? ctx.currentTime + 0.005;
    const b = this.bass;
    const freq = 440 * Math.pow(2, (35 + value - 69) / 12);
    const len = Math.max(0.08, sixteenth * 0.6 + 0.6 * (b.decay / 100));
    const cutoff = cutoffHz(b.cutoff);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = freq;
    const sub = ctx.createOscillator();
    sub.type = "square";
    sub.frequency.value = freq / 2;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.35;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 0.7 + (b.resonance / 100) * 20;
    lp.frequency.setValueAtTime(Math.min(16000, cutoff * 4), t);
    lp.frequency.exponentialRampToValueAtTime(cutoff, t + len * 0.7);
    const amp = this.env(t, levelGain(b.level) * 0.55, len, this.bus!, 0.004);
    osc.connect(lp);
    sub.connect(subGain).connect(lp);
    lp.connect(amp);
    osc.start(t);
    sub.start(t);
    osc.stop(t + len + 0.05);
    sub.stop(t + len + 0.05);
  }
}
