// Procedural textures, drawn once on canvases: walnut, the panel's silkscreen,
// vinyl grooves, a spun-metal knob cap and an acoustic-foam wall.
import * as THREE from "three";
import { VOICES } from "../drum-machine/engine";
import {
  ALL_KNOBS,
  AUDITION_Z,
  BANK_KEYS,
  CLEAR,
  DISPLAY,
  FADER,
  faderX,
  PANEL_D,
  PANEL_W,
  padX,
  padZ,
  RULER_Z,
  SEPARATORS,
  stripX,
} from "./layout";

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

/** A seeded random, so every texture looks the same on every load. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finish(c: HTMLCanvasElement, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Walnut with wavy grain and pores. light/dark pick the stain. */
export function woodTexture(seed = 7, light = "#6b3c22", dark = "#2c160b", w = 1024, h = 512) {
  const [c, g] = canvas(w, h);
  const rand = rng(seed);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, light);
  grad.addColorStop(0.5, dark);
  grad.addColorStop(1, light);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // Growth rings: long wavy lines along x
  for (let i = 0; i < 140; i++) {
    const y0 = rand() * h;
    const amp = 4 + rand() * 18;
    const freq = 0.002 + rand() * 0.006;
    const phase = rand() * 10;
    g.strokeStyle = rand() < 0.5 ? `rgba(20,8,2,${0.12 + rand() * 0.25})` : `rgba(160,95,55,${0.06 + rand() * 0.12})`;
    g.lineWidth = 0.6 + rand() * 2.2;
    g.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1 + phase) * amp * 0.25;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  // Pores
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(15,6,2,${0.15 + rand() * 0.3})`;
    g.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1);
  }
  return finish(c, true, true);
}

/** Pale oak for the table top. */
export function oakTexture() {
  return woodTexture(21, "#8a5a36", "#5a361d", 2048, 1024);
}

/** The panel face: brushed dark anodising with every printed label. */
export function silkscreenTexture(accent: string) {
  const W = 2048;
  const H = Math.round((W * PANEL_D) / PANEL_W);
  const [c, g] = canvas(W, H);
  const rand = rng(3);
  const px = (x: number) => ((x + PANEL_W / 2) / PANEL_W) * W;
  const pz = (z: number) => ((z + PANEL_D / 2) / PANEL_D) * H;
  const m = W / PANEL_W; // pixels per metre

  // Brushed anodised base
  g.fillStyle = "#2a2724";
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    const y = rand() * H;
    g.strokeStyle = rand() < 0.5 ? `rgba(255,240,220,${rand() * 0.05})` : `rgba(0,0,0,${rand() * 0.12})`;
    g.lineWidth = 0.6 + rand();
    g.beginPath();
    const x0 = rand() * W;
    g.moveTo(x0, y);
    g.lineTo(x0 + 200 + rand() * 900, y + (rand() - 0.5) * 2);
    g.stroke();
  }

  const cream = "#e9dfca";
  const dim = "rgba(233,223,202,0.55)";
  const font = (px: number, weight = 650, style = "") => `${style} ${weight} ${px}px "Inter", "Helvetica Neue", Arial, sans-serif`;
  const text = (s: string, x: number, z: number, size: number, opts: { color?: string; align?: CanvasTextAlign; weight?: number; style?: string; spacing?: number } = {}) => {
    g.font = font(size, opts.weight ?? 650, opts.style ?? "");
    g.fillStyle = opts.color ?? dim;
    g.textAlign = opts.align ?? "center";
    g.textBaseline = "middle";
    if (opts.spacing) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${opts.spacing}px`;
    g.fillText(s, px(x), pz(z));
    (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
  };

  // Brand row
  text("HM", -0.462, -0.37, 44, { color: cream, align: "left", weight: 800, style: "italic" });
  g.font = font(44, 800, "italic");
  const hmW = g.measureText("HM").width;
  g.fillStyle = accent;
  g.fillText("-", px(-0.462) + hmW + 2, pz(-0.37));
  const dashW = g.measureText("-").width;
  g.fillStyle = cream;
  g.fillText("16", px(-0.462) + hmW + dashW + 4, pz(-0.37));
  text("RHYTHM COMPOSER", -0.33, -0.368, 19, { color: cream, align: "left", weight: 650, spacing: 3 });
  text("COMPUTER CONTROLLED", -0.155, -0.368, 15, { color: dim, align: "left", weight: 600, spacing: 3 });
  text("AGENT", 0.462, -0.368, 15, { align: "right", spacing: 3 });

  // Display bezel print
  g.strokeStyle = "rgba(0,0,0,0.55)";
  g.lineWidth = 6;
  roundRect(g, px(DISPLAY.x - DISPLAY.w / 2) - 8, pz(DISPLAY.z - DISPLAY.d / 2) - 8, DISPLAY.w * m + 16, DISPLAY.d * m + 16, 14);
  g.stroke();

  // Transport print
  text("PATTERN", BANK_KEYS[0].x - BANK_KEYS[0].w / 2, -0.262, 14, { align: "left", spacing: 3 });
  void CLEAR;

  // Knob scales and captions
  for (const k of ALL_KNOBS) {
    const cx = px(k.x);
    const cy = pz(k.z);
    const r = k.r * m;
    g.strokeStyle = "rgba(233,223,202,0.6)";
    const ticks = k.r > 0.03 ? 21 : 11;
    for (let i = 0; i < ticks; i++) {
      const a = (-135 + (270 * i) / (ticks - 1)) * (Math.PI / 180);
      const major = i === 0 || i === ticks - 1 || i === (ticks - 1) / 2;
      const r0 = r * 1.42;
      const r1 = r * (major ? 1.66 : 1.56);
      g.lineWidth = major ? 3 : 2;
      g.beginPath();
      g.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
      g.lineTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1);
      g.stroke();
    }
    const size = k.r > 0.03 ? 17 : k.r > 0.015 ? 15 : 12;
    text(k.caption, k.x, k.z + k.r * 1.66 + 0.014, size, { spacing: 2.5 });
  }

  // Voice strips: wells and names
  VOICES.forEach((v, i) => {
    const cx = stripX(i);
    g.fillStyle = "rgba(0,0,0,0.22)";
    roundRect(g, px(cx - 0.0555), pz(-0.14), 0.111 * m, 0.108 * m, 14);
    g.fill();
    text(v.short, cx - 0.026, AUDITION_Z - 0.004, 22, { color: cream, align: "left", weight: 800, style: "italic" });
    text(v.name.toUpperCase(), cx - 0.026, AUDITION_Z + 0.013, 11, { align: "left", spacing: 2 });
  });

  // Separators: an engraved groove
  for (const z of SEPARATORS) {
    g.fillStyle = "rgba(0,0,0,0.5)";
    g.fillRect(px(-0.48), pz(z) - 1, 0.96 * m, 2);
    g.fillStyle = "rgba(255,236,210,0.08)";
    g.fillRect(px(-0.48), pz(z) + 1, 0.96 * m, 1);
  }

  // Sequencer: row labels and the step ruler
  VOICES.forEach((v, r) => {
    text(v.short, -0.468, padZ(r), 17, { color: cream, align: "left", weight: 800, style: "italic" });
    text(v.name.toUpperCase(), -0.43, padZ(r), 11, { align: "left", spacing: 2 });
  });
  for (let s = 0; s < 16; s++) {
    text(String(s + 1), padX(s), RULER_Z, 13, { weight: 600 });
    if (s % 4 === 0) {
      g.fillStyle = "rgba(233,223,202,0.35)";
      g.fillRect(px(padX(s) - 0.021), pz(RULER_Z - 0.009), (0.0503 * 3 + 0.042) * m, 2);
    }
  }

  // Bass section
  g.fillStyle = "rgba(0,0,0,0.22)";
  roundRect(g, px(-0.468), pz(0.247), 0.31 * m, 0.13 * m, 16);
  g.fill();
  text("Bass", -0.455, 0.262, 24, { color: cream, align: "left", weight: 800, style: "italic" });
  text("MONO SYNTH", -0.405, 0.263, 12, { align: "left", spacing: 2.5 });
  for (let s = 0; s < 16; s++) {
    const x = faderX(s);
    // Slot well and semitone ticks
    g.fillStyle = "rgba(0,0,0,0.75)";
    roundRect(g, px(x) - 6, pz(FADER.slotBack) - 6, 12, (FADER.slotFront - FADER.slotBack) * m + 12, 6);
    g.fill();
    g.fillStyle = "rgba(233,223,202,0.25)";
    for (let n = 0; n <= 13; n++) {
      const z = FADER.slotFront - (n / 13) * (FADER.slotFront - FADER.slotBack);
      g.fillRect(px(x) + 12, pz(z) - 0.5, n % 4 === 0 ? 10 : 6, 1.5);
    }
    text(String(s + 1), x, 0.374, 12, { weight: 600 });
  }

  return finish(c);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Concentric machining on a knob's top face. */
export function spunTexture() {
  const [c, g] = canvas(256, 256);
  const rand = rng(11);
  g.fillStyle = "#8a8580";
  g.fillRect(0, 0, 256, 256);
  for (let r = 2; r < 128; r += 1.5) {
    g.strokeStyle = `rgba(${rand() < 0.5 ? "255,255,255" : "0,0,0"},${0.05 + rand() * 0.12})`;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(128, 128, r, 0, Math.PI * 2);
    g.stroke();
  }
  return finish(c, false);
}

/** A record: grooves, a run-out, and a printed label in the given colour. */
export function vinylTexture(label: string, title: string) {
  const [c, g] = canvas(1024, 1024);
  const rand = rng(title.length * 13);
  g.fillStyle = "#0b0a0a";
  g.fillRect(0, 0, 1024, 1024);
  for (let r = 170; r < 505; r += 1.6) {
    const band = r > 300 && r < 306;
    g.strokeStyle = band ? "rgba(0,0,0,0.9)" : `rgba(255,255,255,${0.015 + rand() * 0.04})`;
    g.lineWidth = band ? 4 : 1;
    g.beginPath();
    g.arc(512, 512, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = label;
  g.beginPath();
  g.arc(512, 512, 160, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(0,0,0,0.6)";
  g.font = '800 34px "Inter", Arial, sans-serif';
  g.textAlign = "center";
  g.fillText(title, 512, 440);
  g.font = '600 20px "Inter", Arial, sans-serif';
  g.fillText("33 ⅓ RPM · SIDE A", 512, 600);
  g.fillStyle = "#ddd";
  g.beginPath();
  g.arc(512, 512, 10, 0, Math.PI * 2);
  g.fill();
  return finish(c);
}

/** Wedge acoustic foam, as a bump-ish colour map for the back wall. */
export function foamTexture() {
  const [c, g] = canvas(512, 512);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const horizontal = (x + y) % 2 === 0;
      for (let i = 0; i < 8; i++) {
        const t = i / 8;
        const shade = 30 + Math.round(Math.sin(t * Math.PI) * 26);
        g.fillStyle = `rgb(${shade},${shade - 4},${shade - 8})`;
        if (horizontal) g.fillRect(x * 128, y * 128 + i * 16, 128, 16);
        else g.fillRect(x * 128 + i * 16, y * 128, 16, 128);
      }
    }
  }
  return finish(c, true, true);
}
