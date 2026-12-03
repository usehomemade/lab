export type Engine = {
  update: (o: { rpm: number; speed: number; on: boolean; stall: boolean; gearHorn: boolean }) => void;
  chime: (kind: "ap" | "touchdown" | "crash") => void;
  resume: () => void;
  dispose: () => void;
};

export function createEngineSound(): Engine {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);

  const comp = ctx.createDynamicsCompressor();
  comp.connect(master);

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 2.5;
  lp.connect(comp);

  const engineGain = ctx.createGain();
  engineGain.gain.value = 0.14;
  engineGain.connect(lp);

  const osc1 = ctx.createOscillator();
  osc1.type = "sawtooth";
  const osc2 = ctx.createOscillator();
  osc2.type = "sawtooth";
  const sub = ctx.createOscillator();
  sub.type = "square";
  const subGain = ctx.createGain();
  subGain.gain.value = 0.35;
  osc1.connect(engineGain);
  osc2.connect(engineGain);
  sub.connect(subGain).connect(engineGain);

  const putter = ctx.createGain();
  putter.gain.value = 0.6;
  const lfo = ctx.createOscillator();
  lfo.type = "sine";
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0.4;
  lfo.connect(lfoDepth).connect(putter.gain);
  engineGain.disconnect();
  engineGain.connect(putter).connect(lp);

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
    data[i] = last * 6;
  }
  const wind = ctx.createBufferSource();
  wind.buffer = noiseBuf;
  wind.loop = true;
  const windBp = ctx.createBiquadFilter();
  windBp.type = "bandpass";
  windBp.frequency.value = 600;
  windBp.Q.value = 0.6;
  const windGain = ctx.createGain();
  windGain.gain.value = 0;
  wind.connect(windBp).connect(windGain).connect(comp);

  const horn = ctx.createOscillator();
  horn.type = "square";
  horn.frequency.value = 520;
  const hornLp = ctx.createBiquadFilter();
  hornLp.type = "lowpass";
  hornLp.frequency.value = 1800;
  const hornGain = ctx.createGain();
  hornGain.gain.value = 0;
  horn.connect(hornLp).connect(hornGain).connect(comp);

  for (const o of [osc1, osc2, sub, lfo, horn]) o.start();
  wind.start();

  let enabled = false;
  const update: Engine["update"] = ({ rpm, speed, on, stall, gearHorn }) => {
    const t = ctx.currentTime;
    const running = rpm > 200;
    const fire = Math.max(8, (rpm / 60) * 2);
    osc1.frequency.setTargetAtTime(fire, t, 0.08);
    osc2.frequency.setTargetAtTime(fire * 2.01, t, 0.08);
    sub.frequency.setTargetAtTime(fire / 2, t, 0.08);
    lfo.frequency.setTargetAtTime(fire / 4, t, 0.08);
    lp.frequency.setTargetAtTime(160 + rpm * 0.45, t, 0.1);
    engineGain.gain.setTargetAtTime(running ? 0.08 + (rpm / 2700) * 0.1 : 0, t, 0.15);
    windBp.frequency.setTargetAtTime(300 + speed * 18, t, 0.2);
    windGain.gain.setTargetAtTime(Math.min(0.4, (speed / 55) ** 2 * 0.22), t, 0.2);
    const beep = (stall || gearHorn) && Math.floor(t * (gearHorn && !stall ? 2 : 6)) % 2 === 0;
    horn.frequency.setTargetAtTime(stall ? 640 : 380, t, 0.01);
    hornGain.gain.setTargetAtTime(beep ? 0.05 : 0, t, 0.01);
    enabled = on;
    master.gain.setTargetAtTime(on ? 0.9 : 0, t, 0.25);
  };

  const chime: Engine["chime"] = (kind) => {
    if (!enabled) return;
    const t = ctx.currentTime;
    if (kind === "ap") {
      for (let i = 0; i < 4; i++) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "triangle";
        o.frequency.value = i % 2 ? 660 : 880;
        g.gain.setValueAtTime(0.0001, t + i * 0.18);
        g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.18 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.17);
        o.connect(g).connect(comp);
        o.start(t + i * 0.18);
        o.stop(t + i * 0.18 + 0.2);
      }
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = kind === "crash" ? "lowpass" : "bandpass";
    f.frequency.value = kind === "crash" ? 400 : 2400;
    f.Q.value = kind === "crash" ? 0.7 : 4;
    const g = ctx.createGain();
    const len = kind === "crash" ? 1.6 : 0.25;
    g.gain.setValueAtTime(kind === "crash" ? 1.2 : 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f).connect(g).connect(comp);
    src.start(t);
    src.stop(t + len);
    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.frequency.setValueAtTime(90, t);
    thump.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    tg.gain.setValueAtTime(0.5, t);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    thump.connect(tg).connect(comp);
    thump.start(t);
    thump.stop(t + 0.32);
  };

  return {
    update,
    chime,
    resume: () => void ctx.resume(),
    dispose: () => void ctx.close(),
  };
}
