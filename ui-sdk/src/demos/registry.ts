import type { ComponentType } from "react";
import type { DemoMeta } from "../lab";
import DrumMachine, { meta as drumMachine } from "./drum-machine";
import FlightDeck, { meta as flightDeck } from "./flight-deck";
import LightingDesk, { meta as lightingDesk } from "./lighting-desk";
import Mixer, { meta as mixer } from "./mixer";

export const demos: { meta: DemoMeta; Component: ComponentType }[] = [
  { meta: drumMachine, Component: DrumMachine },
  { meta: lightingDesk, Component: LightingDesk },
  { meta: flightDeck, Component: FlightDeck },
  { meta: mixer, Component: Mixer },
];
