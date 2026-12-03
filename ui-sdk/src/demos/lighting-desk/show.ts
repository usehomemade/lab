// The show model: a "look" is every number on the desk that a cue stores.
// This file also holds the stock cues, the chase effects and the colour maths.

export const LOOK_KEYS = [
  "ch1", "ch2", "ch3", "ch4", "ch5", "ch6", "ch7", "ch8",
  "wash", "intensity", "grand", "haze",
  "spotHue", "spotSat", "washHue", "washSat",
  "pan", "spread", "tilt", "beam", "strobe",
] as const;

export type LookKey = (typeof LOOK_KEYS)[number];
export type Look = Record<LookKey, number>;
export type Cue = { name: string; look: Look };

export const HUE_KEYS: LookKey[] = ["spotHue", "washHue"];

const base: Look = {
  ch1: 80, ch2: 80, ch3: 80, ch4: 80, ch5: 80, ch6: 80, ch7: 80, ch8: 80,
  wash: 60, intensity: 90, grand: 100, haze: 70,
  spotHue: 32, spotSat: 70, washHue: 18, washSat: 90,
  pan: 0, spread: 18, tilt: 22, beam: 12, strobe: 0,
};

const look = (o: Partial<Look>): Look => ({ ...base, ...o });
const all = (v: number) => ({ ch1: v, ch2: v, ch3: v, ch4: v, ch5: v, ch6: v, ch7: v, ch8: v });

export const STOCK_CUES: Cue[] = [
  { name: "Warm open", look: look({}) },
  { name: "Deep ocean", look: look({ ...all(70), spotHue: 212, spotSat: 100, washHue: 238, washSat: 100, wash: 75, tilt: 34, beam: 7, spread: 30 }) },
  { name: "Magenta fan", look: look({ ...all(90), spotHue: 312, spotSat: 95, washHue: 268, washSat: 100, wash: 55, spread: 58, tilt: 40, beam: 5 }) },
  { name: "Cyan cross", look: look({ ...all(85), spotHue: 186, spotSat: 90, washHue: 210, washSat: 85, wash: 40, pan: 0, spread: -48, tilt: 30, beam: 4 }) },
  { name: "Red alert", look: look({ ...all(100), spotHue: 0, spotSat: 100, washHue: 350, washSat: 100, wash: 85, spread: 10, tilt: 12, beam: 22 }) },
  { name: "Acid green", look: look({ ...all(95), spotHue: 118, spotSat: 100, washHue: 160, washSat: 100, wash: 30, spread: 36, tilt: 58, beam: 3 }) },
  { name: "White out", look: look({ ...all(100), spotSat: 0, washSat: 0, wash: 100, spread: 24, tilt: 70, beam: 30, intensity: 100 }) },
  { name: "Blackout", look: look({ ...all(0), wash: 0, intensity: 90 }) },
];

export const CHASES = [
  { value: "off", label: "Off" },
  { value: "step", label: "Step" },
  { value: "wave", label: "Wave" },
  { value: "sweep", label: "Sweep" },
  { value: "ballyhoo", label: "Ballyhoo" },
  { value: "rainbow", label: "Rainbow" },
] as const;
export type Chase = (typeof CHASES)[number]["value"];

export const SPEEDS = [
  { value: "half", label: "Half", mult: 0.5 },
  { value: "beat", label: "Beat", mult: 1 },
  { value: "double", label: "Double", mult: 2 },
] as const;
export type Speed = (typeof SPEEDS)[number]["value"];

export const PALETTE = [
  { name: "Red", hue: 0, sat: 100 },
  { name: "Amber", hue: 32, sat: 95 },
  { name: "Lime", hue: 95, sat: 100 },
  { name: "Cyan", hue: 186, sat: 95 },
  { name: "Blue", hue: 225, sat: 100 },
  { name: "Violet", hue: 272, sat: 95 },
  { name: "Pink", hue: 318, sat: 90 },
  { name: "White", hue: 40, sat: 0 },
] as const;

export function mixLook(a: Look, b: Look, t: number, keys: readonly LookKey[]): Look {
  const out = { ...a };
  for (const k of keys) {
    if (HUE_KEYS.includes(k)) {
      let d = ((b[k] - a[k] + 540) % 360) - 180;
      out[k] = (a[k] + d * t + 360) % 360;
    } else {
      out[k] = a[k] + (b[k] - a[k]) * t;
    }
  }
  return out;
}

export function rgb(h: number, s: number, l = 0.55): [number, number, number] {
  const sat = s / 100;
  const light = l + (1 - sat) * (0.98 - l);
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] =
    hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = light - c / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export const css = ([r, g, b]: [number, number, number], a = 1) => `rgba(${r},${g},${b},${a})`;

/** What one spot does this frame once the chase is applied. */
export type SpotFrame = { level: number; pan: number; tilt: number; hue: number };

export function spotFrames(lk: Look, chase: Chase, beats: number): SpotFrame[] {
  const out: SpotFrame[] = [];
  for (let i = 0; i < 8; i++) {
    const side = (i - 3.5) / 3.5;
    let level = lk[`ch${i + 1}` as LookKey] / 100;
    let pan = lk.pan + lk.spread * side;
    let tilt = lk.tilt;
    let hue = lk.spotHue;
    const p = beats;
    if (chase === "step") {
      const d = (((Math.floor(p) - i) % 8) + 8) % 8;
      const frac = p - Math.floor(p);
      level *= d === 0 ? 1 - frac * 0.35 : d === 1 ? 0.25 * (1 - frac) : 0.04;
    } else if (chase === "wave") {
      level *= 0.12 + 0.88 * (0.5 + 0.5 * Math.sin(2 * Math.PI * (p / 2 - i / 8)));
    } else if (chase === "sweep") {
      pan += 38 * Math.sin((2 * Math.PI * p) / 4);
    } else if (chase === "ballyhoo") {
      const a = 2 * Math.PI * (p / 4 + i / 8);
      pan += 34 * Math.sin(a);
      tilt = Math.min(90, Math.max(0, tilt + 22 * Math.cos(a * 1.5)));
    } else if (chase === "rainbow") {
      hue = (hue + i * 45 + p * 30) % 360;
    }
    out.push({ level, pan, tilt, hue });
  }
  return out;
}
