export type Controls = {
  throttle: number;
  flaps: number;
  gear: boolean;
  trim: number;
  pitch: number;
  roll: number;
  brakes: boolean;
  battery: boolean;
  avionics: boolean;
  fuelPump: boolean;
  landingLight: boolean;
  ap: boolean;
  hdgMode: boolean;
  altMode: boolean;
  vsMode: boolean;
  hdgBug: number;
  altPreset: number;
  vsPreset: number;
  sound: boolean;
  paused: boolean;
};

export const defaultControls: Controls = {
  throttle: 45,
  flaps: 0,
  gear: false,
  trim: 0,
  pitch: 2,
  roll: 0,
  brakes: false,
  battery: true,
  avionics: true,
  fuelPump: true,
  landingLight: false,
  ap: true,
  hdgMode: true,
  altMode: true,
  vsMode: false,
  hdgBug: 270,
  altPreset: 600,
  vsPreset: -2.5,
  sound: true,
  paused: false,
};

export type Phase = "flying" | "rollout" | "stopped" | "crashed" | "missed";

export type Sim = {
  t: number;
  s: number;
  y: number;
  alt: number;
  hdg: number;
  v: number;
  vs: number;
  gamma: number;
  pitch: number;
  pitchCmd: number;
  bank: number;
  fuel: number;
  rpm: number;
  gearPos: number;
  flapPos: number;
  phase: Phase;
  stall: boolean;
  apDisconnect: number;
  touchdown: null | { vs: number; s: number; y: number; v: number; pitch: number };
  score: null | { points: number; verdict: string; detail: string };
  events: string[];
};

export const RUNWAY_HEADING = 270;
export const RUNWAY_LENGTH = 1200;
export const RUNWAY_WIDTH = 30;
export const AIM_POINT = 300;
const G = 9.81;
const DEG = Math.PI / 180;
const CROSSWIND = 1.2;
const windAt = (alt: number) => CROSSWIND * clamp(alt / 40, 0, 1);

export function createSim(start = -8000): Sim {
  return {
    t: 0,
    s: start,
    y: start === -8000 ? 140 : 0,
    alt: start === -8000 ? 600 : Math.tan(3.2 * DEG) * (AIM_POINT - start),
    hdg: 270,
    v: 39,
    vs: 0,
    gamma: 0,
    pitch: 3,
    pitchCmd: 3,
    bank: 0,
    fuel: 22,
    rpm: 1900,
    gearPos: 0,
    flapPos: 0,
    phase: "flying",
    stall: false,
    apDisconnect: 0,
    touchdown: null,
    score: null,
    events: [],
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const approach = (v: number, target: number, rate: number) =>
  v < target ? Math.min(target, v + rate) : Math.max(target, v - rate);
export const wrap360 = (h: number) => ((h % 360) + 360) % 360;
const angleDiff = (a: number, b: number) => ((a - b + 540) % 360) - 180;

export function stallSpeed(flaps: number) {
  return 28 - flaps * 0.15;
}

export function apAvailable(c: Controls) {
  return c.battery && c.avionics;
}

export function step(sim: Sim, c: Controls, dt: number) {
  if (c.paused || sim.phase === "crashed" || sim.phase === "stopped" || sim.phase === "missed") return;
  sim.t += dt;

  const engineFed = sim.fuel > 0 && (c.fuelPump || sim.t % 1.3 < 0.9);
  const targetRpm = engineFed ? 750 + (c.throttle / 100) * 1950 : 0;
  sim.rpm = approach(sim.rpm, targetRpm, 900 * dt);
  const power = clamp((sim.rpm - 700) / 1950, 0, 1);
  sim.fuel = Math.max(0, sim.fuel - (0.012 + power * 0.055) * dt);

  sim.gearPos = approach(sim.gearPos, c.gear ? 1 : 0, dt / 4);
  sim.flapPos = approach(sim.flapPos, c.flaps, 7 * dt);

  const onGround = sim.phase === "rollout";
  const apOn = c.ap && apAvailable(c) && !onGround;

  if (apOn && sim.alt < 15 && sim.vs < 0) {
    sim.events.push("ap-disconnect");
    sim.apDisconnect = sim.t;
  }

  const vStall = stallSpeed(sim.flapPos);
  sim.stall = !onGround && sim.v < vStall;

  if (!onGround) {
    // Lateral: bank to turn.
    let bankTarget = clamp(c.roll, -30, 30);
    if (apOn) {
      const crab = (Math.asin(clamp(windAt(sim.alt) / Math.max(sim.v, 15), -0.5, 0.5)) * 180) / Math.PI;
      bankTarget = c.hdgMode ? clamp(angleDiff(c.hdgBug - crab, sim.hdg) * 1.2, -20, 20) : 0;
    }
    sim.bank = approach(sim.bank, bankTarget, 9 * dt);
    const turnRate = (G * Math.tan(sim.bank * DEG)) / Math.max(sim.v, 15);
    sim.hdg = wrap360(sim.hdg + (turnRate / DEG) * dt);

    // Vertical: autopilot flies pitch from a vertical speed target.
    if (apOn && (c.altMode || c.vsMode)) {
      let vsTarget: number;
      const toAlt = c.altPreset - sim.alt;
      if (c.vsMode) {
        vsTarget = c.vsPreset;
        if (c.altMode && Math.sign(toAlt) !== Math.sign(c.vsPreset || 1)) vsTarget = clamp(toAlt * 0.15, -Math.abs(c.vsPreset), Math.abs(c.vsPreset));
        else if (c.altMode && Math.abs(toAlt) < Math.abs(c.vsPreset) * 6) vsTarget = clamp(toAlt * 0.15, -Math.abs(c.vsPreset), Math.abs(c.vsPreset));
      } else {
        vsTarget = clamp(toAlt * 0.15, -3, 3);
      }
      sim.pitchCmd = clamp(sim.pitchCmd + clamp((vsTarget - sim.vs) * 1.4, -2.5, 2.5) * dt, -10, 14);
    } else if (!apOn) {
      sim.pitchCmd = approach(sim.pitchCmd, c.pitch + c.trim, 3 * dt);
    }
    sim.pitch = approach(sim.pitch, sim.pitchCmd, 4 * dt);

    const alphaReq = 6 * (30 / Math.max(sim.v, 10)) ** 2 - sim.flapPos * 0.05;
    let gammaTarget = sim.pitch - alphaReq;
    if (sim.stall) gammaTarget = Math.min(gammaTarget, -12);
    if (sim.alt < 6 && gammaTarget < 0) gammaTarget *= 0.65 + sim.alt * 0.058;
    sim.gamma += (gammaTarget - sim.gamma) * Math.min(1, dt / 1.2);

    const thrust = power * 3.2 * clamp(1.15 - sim.v / 120, 0.5, 1);
    const dragK = 0.00085 * (1 + sim.flapPos * 0.022 + sim.gearPos * 0.28);
    const dv = thrust - dragK * sim.v * sim.v - G * Math.sin(sim.gamma * DEG);
    sim.v = Math.max(5, sim.v + dv * dt);
    sim.vs = sim.v * Math.sin(sim.gamma * DEG);
  } else {
    sim.bank = approach(sim.bank, 0, 10 * dt);
    sim.pitch = approach(sim.pitch, 0, 3 * dt);
    sim.pitchCmd = sim.pitch;
    const thrust = power * 3.2;
    const roll = 0.35 + (c.brakes ? 3.4 : 0);
    sim.v = Math.max(0, sim.v + (thrust - 0.0009 * sim.v * sim.v - roll) * dt);
    sim.vs = 0;
    sim.gamma = 0;
  }

  const e = (sim.hdg - RUNWAY_HEADING) * DEG;
  sim.s += sim.v * Math.cos(e) * dt;
  sim.y += (sim.v * Math.sin(e) + (onGround ? 0 : windAt(sim.alt))) * dt;
  if (!onGround) sim.alt += sim.vs * dt;

  if (!onGround && sim.alt <= 0) touchDown(sim);
  if (onGround) {
    if (Math.abs(sim.y) > RUNWAY_WIDTH / 2 + 4 || sim.s > RUNWAY_LENGTH) {
      sim.phase = "crashed";
      if (sim.score) {
        sim.score = { points: Math.max(0, sim.score.points - 40), verdict: "Ran off the runway", detail: sim.score.detail };
      }
      sim.v = 0;
      sim.events.push("crash");
    } else if (sim.v < 0.5) {
      sim.v = 0;
      sim.phase = "stopped";
      sim.events.push("stopped");
    }
  }
  if (sim.phase === "flying" && sim.s > RUNWAY_LENGTH + 300) {
    sim.phase = "missed";
    sim.score = { points: 0, verdict: "Missed the runway", detail: "Flew past the runway without landing" };
  }
}

function touchDown(sim: Sim) {
  sim.alt = 0;
  const sink = -sim.vs;
  sim.touchdown = { vs: sink, s: sim.s, y: sim.y, v: sim.v, pitch: sim.pitch };
  const side = sim.y > 0 ? "right" : "left";
  const detail = `sink ${sink.toFixed(1)} m/s · ${Math.abs(sim.y).toFixed(0)} m ${side} of centerline · ${Math.round(sim.s)} m past the threshold`;
  const onRunway = sim.s >= 0 && sim.s <= RUNWAY_LENGTH && Math.abs(sim.y) <= RUNWAY_WIDTH / 2;
  sim.vs = 0;
  sim.gamma = 0;
  if (!onRunway) {
    sim.phase = "crashed";
    sim.score = { points: 0, verdict: sim.s < 0 ? "Landed short of the runway" : "Landed off the runway", detail };
    sim.events.push("crash");
    return;
  }
  if (sim.gearPos < 0.95) {
    sim.phase = "crashed";
    sim.score = { points: 0, verdict: "Belly landing: the gear was up", detail };
    sim.events.push("crash");
    return;
  }
  if (sink > 3) {
    sim.phase = "crashed";
    sim.score = { points: 5, verdict: "Hard landing: over 3 m/s", detail };
    sim.events.push("crash");
    return;
  }
  let points = 100;
  points -= Math.max(0, sink - 0.6) * 16;
  points -= Math.abs(sim.y) * 1.6;
  points -= Math.min(20, Math.abs(sim.s - AIM_POINT) / 15);
  points -= Math.max(0, sim.v - 36) * 3;
  if (sim.pitch < -0.5) points -= 10;
  points = Math.round(clamp(points, 0, 100));
  const verdict = points >= 90 ? "Butter landing" : points >= 75 ? "Smooth landing" : points >= 50 ? "Firm but safe" : "Rough landing";
  sim.score = { points, verdict, detail };
  sim.phase = "rollout";
  sim.events.push("touchdown");
}

export function glidePath(sim: Sim) {
  const dist = AIM_POINT - sim.s;
  if (dist <= 50) return { angle: 3, whites: 2, text: "Over the runway" };
  const angle = Math.atan2(sim.alt, dist) / DEG;
  const whites = angle > 4 ? 4 : angle > 3.4 ? 3 : angle > 2.6 ? 2 : angle > 2 ? 1 : 0;
  const words = ["far too low", "slightly low", "on the glide path", "slightly high", "far too high"][whites];
  return { angle, whites, text: `${whites} white, ${4 - whites} red: ${words}` };
}
