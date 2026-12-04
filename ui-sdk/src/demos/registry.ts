import type { ComponentType } from "react";
import type { DemoMeta } from "../lab";

export type DemoModule = { default: ComponentType; meta: DemoMeta };

/**
 * The consoles. Each runs as its own Homemade service (see .homemade/config.jsonc);
 * the server names the one to show. Only the fields the shell needs before a console loads live here;
 * each console's code and full meta load when the page opens. Keep title and
 * accent in step with the meta in each demo's index.tsx and with server.mjs.
 */
export const demos: { id: string; title: string; accent: string; load: () => Promise<DemoModule> }[] = [
  {
    id: "drum-machine",
    title: "Drum machine",
    accent: "#ff6a2b",
    load: () => import("./drum-machine"),
  },
  {
    id: "lighting-desk",
    title: "Lighting desk",
    accent: "#ffae3d",
    load: () => import("./lighting-desk"),
  },
  {
    id: "flight-deck",
    title: "Flight deck",
    accent: "#ff9d2e",
    load: () => import("./flight-deck"),
  },
  {
    id: "mixer",
    title: "Tape studio mixer",
    accent: "#f2a93b",
    load: () => import("./mixer"),
  },
  {
    id: "drum-machine-3d",
    title: "Drum machine 3D",
    accent: "#ff6a2b",
    load: () => import("./drum-machine-3d"),
  },
];
