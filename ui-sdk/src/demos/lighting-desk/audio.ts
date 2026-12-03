// A small synthesized backing beat: Web Audio only, no samples.
// The beat follows a shared clock so the lights and the sound stay in step.

export type Clock = {
  /** performance.now() at beat 0 */
  origin: number;
  bpm: number;
};

export function beatsAt(clock: Clock, now: number) {
  return ((now - clock.origin) / 60000) * clock.bpm;
}

/** Changes the tempo without jumping the beat position. */
export function retime(clock: Clock, bpm: number, now: number): Clock {
  const beats = beatsAt(clock, now);
  return { bpm, origin: now - (beats / bpm) * 60000 };
}

const BASS = [45, 45, 41, 41, 48, 48, 43, 43]; // A, F, C, G (two bars each half)
const CHORDS = [
  [57, 60, 64],
  [53, 57, 60],
  [55, 60, 64],
  [55, 59, 62],
];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class BeatEngine {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: number | undefined;
  private nextStep = -1;
  private getClock: () => Clock;
  playing = false;

  constructor(getClock: () => Clock) {
    this.getClock = getClock;
  }

  private ensure() {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      const out = ctx.createGain();
      out.gain.value = 0.55;
      out.connect(comp).connect(ctx.destination);
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.ctx = ctx;
      this.out = out;
      this.noise = buf;
    }
  }

  /** Wakes the audio context inside a user gesture without starting the beat. */
  unlock() {
    this.ensure();
    void this.ctx!.resume().catch(() => {});
  }

  async start() {
    this.ensure();
    if (this.ctx!.state !== "running") {
      try {
        await this.ctx!.resume();
      } catch {
        /* the browser wants a gesture first */
      }
    }
    this.playing = true;
    this.nextStep = -1;
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), 25);
    this.tick();
  }

  stop() {
    this.playing = false;
    window.clearInterval(this.timer);
    this.timer = undefined;
  }

  get suspended() {
    return !!this.ctx && this.ctx.state !== "running";
  }

  dispose() {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }

  private tick() {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    const clock = this.getClock();
    const nowPerf = performance.now();
    const offset = ctx.currentTime - nowPerf / 1000;
    const stepMs = 60000 / clock.bpm / 4;
    const current = Math.floor((nowPerf - clock.origin) / stepMs);
    if (this.nextStep < current || this.nextStep > current + 8) this.nextStep = current + 1;
    const horizon = nowPerf + 120;
    while (clock.origin + this.nextStep * stepMs < horizon) {
      const at = (clock.origin + this.nextStep * stepMs) / 1000 + offset;
      if (at >= ctx.currentTime - 0.01) this.step(this.nextStep, Math.max(at, ctx.currentTime), stepMs / 1000);
      this.nextStep++;
    }
  }

  private step(n: number, t: number, len: number) {
    const s = ((n % 16) + 16) % 16;
    const bar = Math.floor(n / 16);
    if (s % 4 === 0) this.kick(t);
    if (s === 4 || s === 12) this.clap(t);
    if (s % 4 === 2) this.hat(t, 0.16, 0.09);
    else if (s % 2 === 1) this.hat(t, 0.05, 0.03);
    if (s % 4 === 2 || s === 15) this.bass(t, hz(BASS[((bar % 4) * 2 + (s >= 8 ? 1 : 0)) % 8]!), len * 1.6);
    if (s === 0) this.pad(t, CHORDS[((bar % 4) + 4) % 4]!, len * 15);
  }

  private kick(t: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    o.connect(g).connect(this.out!);
    o.start(t);
    o.stop(t + 0.45);
  }

  private noiseHit(t: number, type: BiquadFilterType, freq: number, gain: number, decay: number, q = 0.8) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    src.connect(f).connect(g).connect(this.out!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + decay + 0.02);
  }

  private clap(t: number) {
    this.noiseHit(t, "bandpass", 1500, 0.55, 0.02, 1.2);
    this.noiseHit(t + 0.012, "bandpass", 1400, 0.5, 0.02, 1.2);
    this.noiseHit(t + 0.024, "bandpass", 1300, 0.6, 0.22, 1.1);
  }

  private hat(t: number, gain: number, decay: number) {
    this.noiseHit(t, "highpass", 7800, gain, decay, 0.5);
  }

  private bass(t: number, f: number, len: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 7;
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(lp).connect(g).connect(this.out!);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  private pad(t: number, notes: number[], len: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + len * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + len);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1400;
    lp.connect(g).connect(this.out!);
    for (const n of notes) {
      for (const detune of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = hz(n);
        o.detune.value = detune;
        o.connect(lp);
        o.start(t);
        o.stop(t + len + 0.05);
      }
    }
  }
}
