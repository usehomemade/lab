import type { ComponentType } from "react";
import type { DemoMeta } from "../lab";

export type DemoModule = { default: ComponentType; meta: DemoMeta };

/**
 * The consoles, in home page order. Only the card fields live here so the home
 * page stays small; each console's code (and its full meta, with the agent's
 * goal and instructions) loads when its page opens. Keep title, blurb and accent
 * in step with the meta in each demo's index.tsx.
 */
export const demos: { id: string; title: string; blurb: string; accent: string; load: () => Promise<DemoModule> }[] = [
  {
    id: "drum-machine",
    title: "Drum machine",
    blurb: "An 808-style drum machine and bass synth that an AI model programs and plays live.",
    accent: "#ff6a2b",
    load: () => import("./drum-machine"),
  },
  {
    id: "lighting-desk",
    title: "Lighting desk",
    blurb: "A concert lighting console with eight moving heads, four washes and a live 3D stage, played in time to its own beat.",
    accent: "#ffae3d",
    load: () => import("./lighting-desk"),
  },
  {
    id: "flight-deck",
    title: "Flight deck",
    blurb: "Watch an AI fly a small plane down a dusk approach and try to grease the landing.",
    accent: "#ff9d2e",
    load: () => import("./flight-deck"),
  },
  {
    id: "mixer",
    title: "Tape studio mixer",
    blurb: "An eight-channel analog desk and tape machine playing a song that starts out badly mixed, for an AI to fix by ear and by meter.",
    accent: "#f2a93b",
    load: () => import("./mixer"),
  },
];
