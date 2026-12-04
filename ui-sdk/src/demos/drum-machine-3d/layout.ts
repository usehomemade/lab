// Where everything sits on the HM-16's top panel, in metres. x runs left to right,
// z runs from the back edge (-D/2) to the front edge (+D/2). The 3D model and the
// printed silkscreen both read these numbers, so a label never drifts off its control.
import { VOICES, type VoiceId } from "../drum-machine/engine";
import { BANKS } from "../drum-machine/patterns";

export const PANEL_W = 1.0;
export const PANEL_D = 0.8;
export const BODY_H = 0.07;

export type KnobSpec = {
  name: string;
  caption: string;
  x: number;
  z: number;
  r: number;
  min: number;
  max: number;
  step: number;
  bipolar?: boolean;
};

export type KeySpec = { id: string; x: number; z: number; w: number; d: number; h: number; label?: string };

export const DISPLAY = { x: -0.255, z: -0.252, w: 0.41, d: 0.165 };

export const PLAY: KeySpec = { id: "play", x: 0.065, z: -0.3, w: 0.15, d: 0.05, h: 0.016 };
export const CLEAR: KeySpec = { id: "clear", x: 0.065, z: -0.19, w: 0.15, d: 0.022, h: 0.008, label: "CLEAR PATTERN" };
export const BANK_KEYS: KeySpec[] = BANKS.map((b, i) => ({
  id: `bank:${b}`,
  x: -0.0035 + i * 0.0457,
  z: -0.236,
  w: 0.039,
  d: 0.03,
  h: 0.011,
  label: b,
}));

export const MASTER_KNOBS: KnobSpec[] = [
  { name: "Tempo", caption: "TEMPO", x: 0.235, z: -0.262, r: 0.04, min: 60, max: 180, step: 1 },
  { name: "Swing", caption: "SWING", x: 0.338, z: -0.257, r: 0.026, min: 0, max: 75, step: 1 },
  { name: "Master volume", caption: "VOLUME", x: 0.425, z: -0.257, r: 0.026, min: 0, max: 100, step: 1 },
];

export const STRIP_W = 0.94 / VOICES.length;
export const stripX = (i: number) => -0.47 + STRIP_W * (i + 0.5);
export const VOICE_KNOB_Z = -0.072;
export const AUDITION_Z = -0.118;

export const VOICE_KNOBS: KnobSpec[] = VOICES.flatMap((v, i) => {
  const cx = stripX(i);
  return [
    { name: `${v.name} level`, caption: "LEVEL", x: cx - 0.036, z: VOICE_KNOB_Z, r: 0.0125, min: 0, max: 100, step: 1 },
    { name: `${v.name} tune`, caption: "TUNE", x: cx, z: VOICE_KNOB_Z, r: 0.0125, min: -12, max: 12, step: 1, bipolar: true },
    { name: `${v.name} decay`, caption: "DECAY", x: cx + 0.036, z: VOICE_KNOB_Z, r: 0.0125, min: 0, max: 100, step: 1 },
  ];
});

export const AUDITION_KEYS: KeySpec[] = VOICES.map((v, i) => ({
  id: `audition:${v.id}`,
  x: stripX(i) - 0.041,
  z: AUDITION_Z,
  w: 0.018,
  d: 0.018,
  h: 0.007,
}));

export const BASS_KNOBS: KnobSpec[] = [
  { name: "Bass cutoff", caption: "CUTOFF", x: -0.425, z: 0.31, r: 0.019, min: 0, max: 100, step: 1 },
  { name: "Bass resonance", caption: "RESO", x: -0.35, z: 0.31, r: 0.019, min: 0, max: 100, step: 1 },
  { name: "Bass decay", caption: "DECAY", x: -0.275, z: 0.31, r: 0.019, min: 0, max: 100, step: 1 },
  { name: "Bass level", caption: "LEVEL", x: -0.2, z: 0.31, r: 0.019, min: 0, max: 100, step: 1 },
];

export const ALL_KNOBS: KnobSpec[] = [...MASTER_KNOBS, ...VOICE_KNOBS, ...BASS_KNOBS];

/** Step pads: 8 rows, 16 columns, a small gap between each group of four. */
export const PAD = { w: 0.042, d: 0.022, h: 0.011 };
export const padX = (step: number) => -0.33 + step * 0.0503 + Math.floor(step / 4) * 0.007;
export const padZ = (row: number) => 0.008 + row * 0.03;
export const RULER_Z = -0.014;

/** Bass note faders: 16 slots, 0 (rest) at the front, 13 (C3) at the back. */
export const FADER = { slotFront: 0.356, slotBack: 0.27, capW: 0.024, capD: 0.012, capH: 0.016 };
export const faderX = (step: number) => -0.13 + step * 0.0375 + Math.floor(step / 4) * 0.004;
export const faderZ = (note: number) => FADER.slotFront - (note / 13) * (FADER.slotFront - FADER.slotBack);

export const SEPARATORS = [-0.15, -0.026, 0.238];

/** Beat-group colours, as on the 2D console: red, orange, yellow, cream. */
export const BEAT_COLORS = [0xff4a2a, 0xff8a1e, 0xffc83a, 0xf4ead2];

export const voiceIndex = (id: VoiceId) => VOICES.findIndex((v) => v.id === id);
