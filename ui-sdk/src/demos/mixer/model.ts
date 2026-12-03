export type ChannelId = "kick" | "snare" | "hats" | "bass" | "keys" | "lead" | "vocal" | "sweep";

export type Strip = {
  gain: number;
  low: number;
  mid: number;
  high: number;
  pan: number;
  send: number;
  mute: boolean;
  solo: boolean;
  fader: number;
};

export type Master = {
  fader: number;
  reverb: number;
  drive: number;
  threshold: number;
  ratio: number;
};

export type Mix = { strips: Record<ChannelId, Strip>; master: Master };

export type ChannelDef = {
  id: ChannelId;
  name: string;
  color: string;
  /** level relative to the kick in a balanced mix, in dB */
  target: number;
  /** share of energy in low, mid and high bands */
  bands: [number, number, number];
  center: boolean;
  /** good reverb send range, in percent */
  sendRange: [number, number];
};

export const CHANNELS: ChannelDef[] = [
  { id: "kick", name: "Kick", color: "#ff5a4e", target: 0, bands: [0.75, 0.2, 0.05], center: true, sendRange: [0, 15] },
  { id: "snare", name: "Snare", color: "#ff9f43", target: -1, bands: [0.2, 0.55, 0.25], center: true, sendRange: [10, 45] },
  { id: "hats", name: "Hats", color: "#ffd84d", target: -8, bands: [0.02, 0.18, 0.8], center: false, sendRange: [0, 30] },
  { id: "bass", name: "Bass", color: "#7bd88f", target: -2, bands: [0.8, 0.18, 0.02], center: true, sendRange: [0, 12] },
  { id: "keys", name: "Keys", color: "#4fd1c5", target: -6, bands: [0.35, 0.5, 0.15], center: false, sendRange: [15, 55] },
  { id: "lead", name: "Lead", color: "#63a4ff", target: -4, bands: [0.1, 0.6, 0.3], center: false, sendRange: [10, 50] },
  { id: "vocal", name: "Vocal", color: "#b388ff", target: -2, bands: [0.12, 0.63, 0.25], center: true, sendRange: [15, 50] },
  { id: "sweep", name: "Sweep", color: "#ff7ac6", target: -9, bands: [0.1, 0.4, 0.5], center: false, sendRange: [20, 70] },
];

export const RANGES = {
  gain: { min: -12, max: 12, step: 0.5 },
  eq: { min: -12, max: 12, step: 0.5 },
  pan: { min: -100, max: 100, step: 1 },
  send: { min: 0, max: 100, step: 1 },
  fader: { min: -40, max: 10, step: 0.5 },
  masterFader: { min: -40, max: 6, step: 0.5 },
  reverb: { min: 0, max: 100, step: 1 },
  drive: { min: 0, max: 100, step: 1 },
  threshold: { min: -40, max: 0, step: 0.5 },
  ratio: { min: 1, max: 20, step: 0.5 },
} as const;

/** A deliberately bad, muddy and unbalanced starting point. */
export function badMix(): Mix {
  return {
    strips: {
      kick: { gain: -3, low: 2, mid: 4, high: -6, pan: 0, send: 70, mute: false, solo: false, fader: -8 },
      snare: { gain: 0, low: 6, mid: 0, high: -5, pan: -85, send: 5, mute: false, solo: false, fader: -5 },
      hats: { gain: 6, low: 0, mid: 2, high: 9, pan: 0, send: 0, mute: false, solo: false, fader: 4 },
      bass: { gain: 6, low: 10, mid: 6, high: 0, pan: 0, send: 55, mute: false, solo: false, fader: 2 },
      keys: { gain: 4, low: 9, mid: 7, high: -4, pan: 0, send: 20, mute: false, solo: false, fader: 3 },
      lead: { gain: 0, low: 3, mid: 0, high: 0, pan: 100, send: 0, mute: false, solo: false, fader: -6 },
      vocal: { gain: -6, low: 5, mid: -4, high: -6, pan: -40, send: 90, mute: true, solo: false, fader: -14 },
      sweep: { gain: 4, low: 0, mid: 0, high: 4, pan: 0, send: 85, mute: false, solo: false, fader: 2 },
    },
    master: { fader: 4, reverb: 85, drive: 92, threshold: -30, ratio: 8 },
  };
}

const UNITY = -20;
const db = (p: number) => 10 * Math.log10(Math.max(p, 1e-12));
const pow = (d: number) => Math.pow(10, d / 10);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function eqGain(s: Strip, ch: ChannelDef) {
  const [l, m, h] = ch.bands;
  return db(l * pow(s.low) + m * pow(s.mid) + h * pow(s.high));
}

export function audible(mix: Mix, id: ChannelId) {
  const anySolo = CHANNELS.some((c) => mix.strips[c.id].solo);
  const s = mix.strips[id];
  if (anySolo) return s.solo;
  return !s.mute;
}

/** Estimated RMS level of a channel after its fader, in dBFS. */
export function channelLevel(mix: Mix, ch: ChannelDef) {
  const s = mix.strips[ch.id];
  return UNITY + s.gain + eqGain(s, ch) + s.fader;
}

export function masterEstimate(mix: Mix) {
  let p = 0;
  let wet = 0;
  for (const ch of CHANNELS) {
    if (!audible(mix, ch.id)) continue;
    const l = pow(channelLevel(mix, ch));
    p += l;
    wet += l * (mix.strips[ch.id].send / 100);
  }
  const m = mix.master;
  p += wet * Math.pow(m.reverb / 100, 2) * 0.6;
  let level = db(p) + (m.drive / 100) * 4;
  const over = Math.max(0, level - m.threshold);
  const reduction = over * (1 - 1 / m.ratio);
  level = level - reduction + m.fader + 4;
  return { level: Math.max(-60, level), reduction };
}

export type Note = { text: string; weight: number };
export type Score = {
  total: number;
  parts: { balance: number; clarity: number; stereo: number; space: number; master: number };
  notes: Note[];
};

export function scoreMix(mix: Mix): Score {
  const notes: Note[] = [];
  const m = mix.master;
  const offsets = CHANNELS.map((ch) => ({ ch, d: audible(mix, ch.id) ? channelLevel(mix, ch) - ch.target : null }));
  const live = offsets.filter((o) => o.d !== null).map((o) => o.d as number).sort((a, b) => a - b);
  const median = live.length ? live[Math.floor(live.length / 2)] : 0;
  let dev = 0;
  for (const o of offsets) {
    const s = mix.strips[o.ch.id];
    if (o.d === null) {
      dev += 18;
      notes.push({ text: `${o.ch.name} is ${s.solo || !s.mute ? "silenced by a solo" : "muted"}`, weight: 9 });
      continue;
    }
    const e = o.d - median;
    dev += Math.abs(e);
    if (Math.abs(e) > 2.5) {
      notes.push({
        text: `${o.ch.name} is ${Math.round(Math.abs(e))} dB too ${e > 0 ? "loud" : "quiet"}`,
        weight: Math.abs(e) * 0.8,
      });
    }
  }
  dev /= CHANNELS.length;
  const balance = 40 * clamp01(1 - (dev - 1) / 14);

  let mud = 0;
  for (const ch of CHANNELS) {
    const s = mix.strips[ch.id];
    let p = 0;
    if (ch.id === "kick" || ch.id === "bass") {
      if (s.low > 5) p += (s.low - 5) * 0.8;
      if (s.mid > 3) p += (s.mid - 3) * 0.7;
    } else {
      if (s.low > 0) p += s.low * 0.6;
      if (s.mid > 4) p += (s.mid - 4) * 0.5;
    }
    if (ch.id === "keys" && s.low > -2) p += 0.6;
    if (s.high > 5) p += (s.high - 5) * 0.7;
    if ((ch.id === "vocal" || ch.id === "lead" || ch.id === "snare") && s.high < -3) p += (-3 - s.high) * 0.4;
    if (p > 1.2) {
      const why =
        s.high > 5 ? "sounds harsh (high EQ too high)" : s.low > 0 && ch.id !== "kick" && ch.id !== "bass" ? "is muddy (cut its low EQ)" : s.low > 5 ? "has too much low end" : s.mid > 4 ? "is boxy (too much mid EQ)" : "sounds dull (raise its high EQ)";
      notes.push({ text: `${ch.name} ${why}`, weight: p * 0.7 });
    }
    mud += p;
  }
  const clarity = 20 * clamp01(1 - mud / 40);

  let st = 0;
  let weighted = 0;
  let wsum = 0;
  for (const ch of CHANNELS) {
    const s = mix.strips[ch.id];
    const a = Math.abs(s.pan);
    if (ch.center && a > 12) {
      const p = (a - 12) / 18;
      st += p;
      notes.push({ text: `${ch.name} should sit in the center (pan is ${s.pan > 0 ? "R" : "L"} ${a})`, weight: p * 2 });
    }
    if (!ch.center && a < 15) st += 0.35;
    if (!ch.center && a > 80) {
      const p = (a - 80) / 12;
      st += p;
      notes.push({ text: `${ch.name} is panned too hard`, weight: p * 2 });
    }
    if (audible(mix, ch.id)) {
      const w = pow(channelLevel(mix, ch));
      weighted += w * s.pan;
      wsum += w;
    }
  }
  const lean = wsum ? weighted / wsum : 0;
  if (Math.abs(lean) > 10) {
    st += (Math.abs(lean) - 10) / 10;
    notes.push({ text: `The mix leans ${lean > 0 ? "right" : "left"}`, weight: (Math.abs(lean) - 10) / 6 });
  }
  if (CHANNELS.filter((c) => !c.center).every((c) => Math.abs(mix.strips[c.id].pan) < 15)) {
    notes.push({ text: "Everything is in the middle: spread hats, keys, lead and sweep", weight: 1.5 });
  }
  const stereo = 15 * clamp01(1 - st / 8);

  let sp = 0;
  for (const ch of CHANNELS) {
    const s = mix.strips[ch.id];
    const [lo, hi] = ch.sendRange;
    const d = s.send < lo ? lo - s.send : s.send > hi ? s.send - hi : 0;
    if (d > 0) {
      const p = d / 25;
      sp += p;
      if (d > 15) notes.push({ text: `${ch.name} reverb send is too ${s.send > hi ? "high" : "low"}`, weight: p * 1.6 });
    }
  }
  if (m.reverb > 65 || m.reverb < 20) {
    const p = (m.reverb > 65 ? m.reverb - 65 : 20 - m.reverb) / 20;
    sp += p;
    notes.push({ text: `Reverb return is too ${m.reverb > 65 ? "wet" : "dry"}`, weight: p * 2 });
  }
  const space = 10 * clamp01(1 - sp / 7);

  const est = masterEstimate(mix);
  let mp = 0;
  if (est.level > -11) {
    mp += (est.level + 11) / 2;
    notes.push({ text: `Master is too hot (${est.level.toFixed(1)} dB), pull the master fader down`, weight: (est.level + 11) / 1.5 + 2 });
  } else if (est.level < -21) {
    mp += (-21 - est.level) / 3;
    notes.push({ text: `Master is too quiet (${est.level.toFixed(1)} dB)`, weight: (-21 - est.level) / 3 });
  }
  if (m.drive > 50) {
    mp += (m.drive - 50) / 15;
    notes.push({ text: "Tape drive is distorting, ease it back", weight: (m.drive - 50) / 12 });
  }
  if (est.reduction > 8) {
    mp += (est.reduction - 8) / 3;
    notes.push({ text: `Compressor is squashing the mix (${est.reduction.toFixed(0)} dB of gain reduction)`, weight: (est.reduction - 8) / 3 });
  } else if (est.reduction < 1) mp += 0.6;
  if (m.ratio > 6) mp += (m.ratio - 6) / 6;
  const master = 15 * clamp01(1 - mp / 12);

  notes.sort((a, b) => b.weight - a.weight);
  const total = Math.round(balance + clarity + stereo + space + master);
  return { total, parts: { balance, clarity, stereo, space, master }, notes };
}

export function formatDb(v: number) {
  if (v <= -59.5) return "-inf dB";
  return `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`;
}

export function formatPan(v: number) {
  if (Math.abs(v) < 0.5) return "Center";
  return `${v < 0 ? "L" : "R"} ${Math.round(Math.abs(v))}`;
}
