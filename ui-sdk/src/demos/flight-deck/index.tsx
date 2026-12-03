import { useCallback, useEffect, useRef, useState } from "react";
import type { DemoMeta } from "../../lab";
import { createEngineSound, type Engine } from "./audio";
import { GearLever, Knob, Lever, ModeKey, PanelButton, Rocker } from "./controls";
import "./flight-deck.css";
import { Airspeed, Altimeter, Attitude, ClimbRate, Defs, EngineGauge, Heading } from "./instruments";
import { Readout } from "./readout";
import { AIM_POINT, apAvailable, createSim, defaultControls, glidePath, RUNWAY_LENGTH, stallSpeed, step, type Controls, type Sim } from "./sim";
import { createView, type View } from "./view";

export const meta: DemoMeta = {
  id: "flight-deck",
  title: "Flight deck",
  blurb: "Watch an AI fly a small plane down a dusk approach and try to grease the landing.",
  accent: "#ff9d2e",
  agentGoal:
    "You are on final approach at dusk, 8 km out at 600 m. Fly us down the glide path and land on runway 27 with the gear down, touching down softer than 1 m/s. Aim for a butter landing score of 90 or more.",
  agentInstructions: [
    "You fly a light aircraft on final approach to runway 27 (heading 270°). The simulation runs in real time: the whole approach takes about 4 minutes at 130 km/h, and each of your turns takes 1-2 seconds. Send a few moves per turn (short waits of 0.5-2 s between them are fine), then read the readouts again. Things change slowly far out and fast in the last 60 m, so plan the flare ahead of time.",
    "Readouts (read only): Airspeed (km/h), Altimeter (m above the runway), Climb rate (m/s, negative is descending), Compass heading (degrees), Attitude (pitch and bank), Engine RPM, Fuel quantity, Runway distance (km to the threshold), Centerline (m left or right of the runway centerline), Glide slope (the PAPI lights: 2 white and 2 red is perfect, more white is too high, more red is too low), Status (phase and warnings) and Landing score.",
    "Throttle: 0 to 100 %. About 35-45 % holds 120-140 km/h on the descent; 10-15 % in the last 30 m; 0 % after touchdown.",
    "Flaps: 0, 10, 20 or 30 degrees. More flap means more drag and a lower stall speed (stall about 100 km/h clean, 84 km/h with 30). Do not extend flaps above 180 km/h. Set 20 by 4 km out and 30 by 2 km out.",
    "Landing gear: a switch, checked means gear down. It takes 4 seconds to lower. Landing with it up is a crash, so put it down early (by 3 km).",
    "Autopilot (switch-like toggle, needs Battery and Avionics on): HDG mode steers to HDG bug (0-359°). ALT mode holds or captures ALT preset (0-3000 m). VS mode flies at VS preset (-6 to +4 m/s); with ALT mode also on it levels off at ALT preset. The autopilot ignores Yoke pitch and Yoke roll while its modes are on, and it disconnects by itself at 15 m above the runway.",
    "A good approach: keep Autopilot, HDG mode and VS mode on, turn ALT mode off (or set ALT preset to 0), set VS preset to about -2.5 m/s and adjust it so Glide slope stays at 2 white, 2 red. HDG mode flies a ground track and corrects for the wind itself, so a bug of 270 keeps you parallel to the runway. If Centerline says you are right of centerline, set HDG bug a few degrees left of 270 (for example 265) until you are back on the line, then 270 again; the reverse when left. Below 40 m the wind dies down.",
    "Before 30 m, prepare the flare: set Yoke pitch to +2 or +3 and Throttle to 10-15 %. When the autopilot drops out at 15 m, the plane flares on that pitch (more pitch floats longer and bleeds speed). Manual flying: Yoke pitch (-10 to +15 degrees nose attitude), Yoke roll (-30 to +30 degrees bank, negative is left) and Elevator trim (-5 to +5 degrees, added to Yoke pitch).",
    "After touchdown: Throttle 0 and Wheel brakes on to stop on the runway. Battery, Avionics, Fuel pump and Landing light are master switches: keep the first three on; the landing light looks great at dusk.",
    "Reset approach starts over. Pause freezes the simulation. Engine sound toggles the synthesized engine.",
    "Scoring: under 3 m/s sink is required; under 1 m/s, near the centerline, near the aim point 300 m past the threshold, below 130 km/h and nose up scores best.",
  ].join("\n"),
};

const kmh = (ms: number) => ms * 3.6;
const startAt = () => {
  const s = typeof location === "undefined" ? NaN : Number(new URLSearchParams(location.search).get("fdStart"));
  return Number.isFinite(s) && s < 0 ? s : undefined;
};

function statusText(sim: Sim, c: Controls) {
  if (sim.phase === "stopped") return "Stopped on the runway. Press Reset approach to fly again.";
  if (sim.phase === "crashed") return "Crashed. Press Reset approach to fly again.";
  if (sim.phase === "missed") return "Missed approach: flew past the runway. Press Reset approach.";
  const parts: string[] = [];
  if (c.paused) parts.push("PAUSED");
  parts.push(sim.phase === "rollout" ? "Rolling out on the runway" : "On final approach");
  parts.push(sim.gearPos >= 1 ? "gear down" : sim.gearPos <= 0 ? "gear up" : "gear moving");
  parts.push(`flaps ${c.flaps}`);
  const apOn = c.ap && apAvailable(c) && sim.phase === "flying";
  if (apOn) {
    const modes = [c.hdgMode && "HDG", c.vsMode && "VS", c.altMode && "ALT"].filter(Boolean).join(", ");
    parts.push(`autopilot on (${modes || "wings level"})`);
  } else parts.push("hand flying");
  const warn = warnings(sim, c).map((w) => w.text);
  return [parts.join(", "), ...warn].join(". ");
}

function warnings(sim: Sim, c: Controls) {
  const out: { key: string; text: string }[] = [];
  if (sim.stall) out.push({ key: "STALL", text: "STALL warning: lower the nose and add power" });
  if (sim.phase === "flying" && sim.gearPos < 1 && sim.alt < 150) out.push({ key: "GEAR", text: "Gear is not down" });
  if (sim.phase === "flying" && c.flaps > 0 && sim.v > 50) out.push({ key: "FLAP", text: "Flap overspeed" });
  if (sim.fuel < 3) out.push({ key: "FUEL", text: "Low fuel" });
  if (!c.fuelPump) out.push({ key: "PUMP", text: "Fuel pump off: engine is sputtering" });
  if (!c.battery) out.push({ key: "VOLTS", text: "Battery off: avionics and autopilot are dark" });
  if (sim.t - sim.apDisconnect < 5 && sim.apDisconnect > 0) out.push({ key: "AP", text: "Autopilot disconnected" });
  if (sim.phase === "flying" && sim.alt < 120 && sim.vs < -5) out.push({ key: "SINK", text: "Sink rate: too fast" });
  return out;
}

const ANNUNCIATORS = ["STALL", "GEAR", "FLAP", "SINK", "FUEL", "PUMP", "VOLTS", "AP"];

export default function Demo() {
  const [controls, setControls] = useState<Controls>(defaultControls);
  const controlsRef = useRef(controls);
  controlsRef.current = controls;
  const simRef = useRef<Sim>(createSim(startAt()));
  const [frame, setFrame] = useState<Sim>(() => ({ ...simRef.current }));
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<View | null>(null);
  const audio = useRef<Engine | null>(null);
  const [mobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 700px), (pointer: coarse)").matches);

  const set = useCallback(<K extends keyof Controls>(key: K) => (value: Controls[K]) => setControls((c) => ({ ...c, [key]: value })), []);

  const startAudio = useCallback(() => {
    if (!audio.current) audio.current = createEngineSound();
    audio.current.resume();
  }, []);

  useEffect(() => {
    window.addEventListener("lab:user-gesture", startAudio);
    return () => window.removeEventListener("lab:user-gesture", startAudio);
  }, [startAudio]);

  useEffect(() => {
    if (!host.current) return;
    view.current = createView(host.current, mobile);
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let uiAcc = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const sim = simRef.current;
      const c = controlsRef.current;
      acc += dt;
      while (acc > 1 / 120) {
        step(sim, c, 1 / 120);
        acc -= 1 / 120;
      }
      if (sim.events.length) {
        for (const e of sim.events) {
          if (e === "ap-disconnect") {
            setControls((x) => ({ ...x, ap: false }));
            audio.current?.chime("ap");
          } else if (e === "touchdown") audio.current?.chime("touchdown");
          else if (e === "crash") audio.current?.chime("crash");
        }
        sim.events.length = 0;
      }
      view.current?.render(sim, c, now / 1000);
      audio.current?.update({
        rpm: sim.rpm,
        speed: sim.v,
        on: c.sound && !c.paused,
        stall: sim.stall,
        gearHorn: sim.phase === "flying" && sim.gearPos < 1 && sim.alt < 150 && c.throttle < 25,
      });
      uiAcc += dt;
      if (uiAcc > 1 / 30) {
        uiAcc = 0;
        setFrame({ ...sim });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      view.current?.dispose();
      view.current = null;
      audio.current?.dispose();
      audio.current = null;
    };
  }, [mobile]);

  const reset = useCallback(() => {
    simRef.current = createSim(startAt());
    setControls((c) => ({ ...defaultControls, sound: c.sound }));
  }, []);

  const c = controls;
  const sim = frame;
  const powered = c.battery;
  const avionics = c.battery && c.avionics;
  const apOn = c.ap && avionics;
  const gp = glidePath(sim);
  const distKm = Math.max(0, -sim.s) / 1000;
  const side = sim.y > 0.5 ? "right" : sim.y < -0.5 ? "left" : "on";
  const centerline = side === "on" ? "On the centerline" : `${Math.abs(sim.y).toFixed(0)} m ${side} of centerline`;
  const warn = warnings(sim, c);
  const warnKeys = new Set(warn.map((w) => w.key));
  const dotsLoc = (Math.atan2(sim.y, Math.max(200, RUNWAY_LENGTH + 300 - sim.s)) * 180) / Math.PI / 0.5;
  const dotsGs = sim.s < AIM_POINT - 50 ? (gp.angle - 3) / 0.25 : 0;
  const score = sim.score ? `${sim.score.points}/100 · ${sim.score.verdict} · ${sim.score.detail}` : "Not landed yet";
  const fuelFlow = (0.012 + Math.max(0, (sim.rpm - 700) / 1950) * 0.055) * 3600;

  return (
    <div className="flight-deck-root" onPointerDownCapture={startAudio} onKeyDownCapture={startAudio}>
      <Defs />
      <section className="fd-windshield">
        <div className="fd-gl" ref={host} />
        <div className="fd-frame" aria-hidden="true">
          <i className="fd-post fd-post--l" />
          <i className="fd-post fd-post--r" />
          <i className="fd-wcompass">
            <b style={{ transform: `translateX(${-(12 + sim.hdg / 30 + 0.5) * 30}px)` }}>
              {[0, 1, 2].flatMap((r) => ["N", "3", "6", "E", "12", "15", "S", "21", "24", "W", "30", "33"].map((t) => <span key={`${r}${t}`}>{t}</span>))}
            </b>
          </i>
        </div>
        {sim.score && (
          <div className={`fd-result fd-result--${sim.phase === "crashed" || sim.phase === "missed" ? "bad" : "good"}`} aria-hidden="true">
            <b>{sim.score.points}</b>
            <span>{sim.score.verdict}</span>
            <small>{sim.score.detail}</small>
          </div>
        )}
        {c.paused && <div className="fd-paused" aria-hidden="true">Paused</div>}
      </section>

      <section className="fd-glareshield">
        <div className="fd-annunciators" aria-hidden="true">
          {ANNUNCIATORS.map((k) => (
            <span key={k} className="fd-ann" data-on={(powered && warnKeys.has(k)) || undefined} data-tone={k === "AP" || k === "PUMP" || k === "FUEL" || k === "FLAP" ? "amber" : "red"}>
              {k === "AP" ? "AP DISC" : k === "VOLTS" ? "LOW VOLTS" : k === "PUMP" ? "FUEL PUMP" : k === "FUEL" ? "LOW FUEL" : k}
            </span>
          ))}
        </div>
        <div className="fd-ap" data-lit={avionics || undefined}>
          <div className="fd-fma" aria-hidden="true">
            <span data-on={apOn || undefined} className="fd-fma-ap">AP</span>
            <span data-on={(apOn && c.hdgMode) || undefined}>HDG</span>
            <span data-on={(apOn && c.vsMode) || undefined}>VS</span>
            <span data-on={(apOn && c.altMode) || undefined} className={apOn && c.altMode && c.vsMode ? "fd-armed" : undefined}>
              ALT{apOn && c.altMode && c.vsMode ? "S" : ""}
            </span>
          </div>
          <div className="fd-ap-keys">
            <ModeKey label="Autopilot" text="AP" pressed={c.ap} onChange={set("ap")} disabled={!avionics} />
            <ModeKey label="HDG mode" text="HDG" pressed={c.hdgMode} onChange={set("hdgMode")} />
            <ModeKey label="ALT mode" text="ALT" pressed={c.altMode} onChange={set("altMode")} />
            <ModeKey label="VS mode" text="VS" pressed={c.vsMode} onChange={set("vsMode")} />
          </div>
          <div className="fd-ap-knobs">
            <Knob label="HDG bug" caption="HDG" value={c.hdgBug} min={0} max={359} step={1} sweep={360} dragRange={360} format={(v) => `${String(Math.round(v)).padStart(3, "0")}°`} onChange={set("hdgBug")} lit={avionics} active={apOn && c.hdgMode} />
            <Knob label="ALT preset" caption="ALT" value={c.altPreset} min={0} max={3000} step={10} dragRange={500} format={(v) => `${Math.round(v)} m`} onChange={set("altPreset")} lit={avionics} active={apOn && c.altMode} />
            <Knob label="VS preset" caption="VS" value={c.vsPreset} min={-6} max={4} step={0.1} format={(v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} m/s`} onChange={set("vsPreset")} lit={avionics} active={apOn && c.vsMode} />
          </div>
        </div>
      </section>

      <section className="fd-panel">
        <div className="fd-panel-left">
          <div className="fd-rockers">
            <Rocker label="Battery" checked={c.battery} onChange={set("battery")} tone="red" />
            <Rocker label="Avionics" checked={c.avionics} onChange={set("avionics")} />
            <Rocker label="Fuel pump" checked={c.fuelPump} onChange={set("fuelPump")} tone="amber" />
            <Rocker label="Landing light" checked={c.landingLight} onChange={set("landingLight")} />
          </div>
          <GearLever
            checked={c.gear}
            onChange={set("gear")}
            lights={["Nose", "Left", "Right"].map((n, i) => (
              <span key={n} className="fd-gear-light" data-state={!powered ? "off" : sim.gearPos >= 1 ? "down" : sim.gearPos > 0 ? "transit" : "off"} style={{ transitionDelay: `${i * 120}ms` }}>
                {n}
              </span>
            ))}
          />
        </div>
        <div className="fd-sixpack">
          <Airspeed kmh={kmh(sim.v)} />
          <Attitude pitch={sim.pitch} bank={sim.bank} lit={powered} />
          <Altimeter alt={sim.alt} />
          <Heading hdg={sim.hdg} bug={c.hdgBug} dots={dotsLoc} gs={dotsGs} lit={powered} apLit={apOn && c.hdgMode} />
          <ClimbRate vs={sim.vs} />
          <EngineGauge rpm={sim.rpm} fuel={sim.fuel} flow={fuelFlow} />
        </div>
        <div className="fd-mfd" data-lit={powered || undefined}>
          <div className="fd-mfd-screen">
            <Readout className="fd-row" aria-label="Runway distance" value={sim.s < 0 ? `${distKm.toFixed(1)} km to the threshold` : `${Math.round(sim.s)} m down the runway`}>
              <span>RWY 27</span>
              <b>{sim.s < 0 ? `${distKm.toFixed(1)} km` : `+${Math.round(sim.s)} m`}</b>
            </Readout>
            <Readout className="fd-row" aria-label="Centerline" value={centerline}>
              <span>Centerline</span>
              <b>{side === "on" ? "On" : `${Math.abs(sim.y).toFixed(0)} m ${side === "left" ? "L" : "R"}`}</b>
            </Readout>
            <Readout className="fd-row" aria-label="Glide slope" value={sim.s < AIM_POINT - 50 ? gp.text : "Over the runway"}>
              <span>PAPI</span>
              <span className="fd-papi" aria-hidden="true">
                {[0, 1, 2, 3].map((i) => (
                  <i key={i} data-white={i >= 4 - gp.whites || undefined} />
                ))}
              </span>
              <b>{gp.angle.toFixed(1)}°</b>
            </Readout>
            <Readout className="fd-row" aria-label="Fuel quantity" value={`${sim.fuel.toFixed(1)} L`}>
              <span>Fuel</span>
              <span className="fd-fuelbar" aria-hidden="true">
                <i style={{ width: `${(sim.fuel / 22) * 100}%` }} />
              </span>
              <b>{sim.fuel.toFixed(1)} L</b>
            </Readout>
            <Readout className="fd-row fd-row--flaps" aria-label="Flap position" value={`${Math.round(sim.flapPos)}°`}>
              <span>Flaps</span>
              <span className="fd-flapviz" aria-hidden="true">
                <i style={{ transform: `rotate(${sim.flapPos * 1.3}deg)` }} />
              </span>
              <b>{Math.round(sim.flapPos)}°</b>
            </Readout>
            <Readout className="fd-row fd-row--stall" aria-label="Stall speed" value={`${Math.round(kmh(stallSpeed(sim.flapPos)))} km/h`}>
              <span>Stall</span>
              <b>{Math.round(kmh(stallSpeed(sim.flapPos)))} km/h</b>
            </Readout>
            <Readout className="fd-status" aria-label="Status" value={statusText(sim, c)}>
              {warn.length ? warn[0].text : sim.phase === "flying" ? "Final approach, runway 27" : statusText(sim, c)}
            </Readout>
            <Readout className="fd-score" aria-label="Landing score" value={score} data-state={sim.score ? (sim.score.points >= 75 ? "good" : sim.score.points >= 40 ? "ok" : "bad") : undefined}>
              <span>Landing score</span>
              <b>{sim.score ? sim.score.points : "--"}</b>
            </Readout>
          </div>
        </div>
      </section>

      <section className="fd-pedestal">
        <div className="fd-quadrant">
          <Lever
            label="Throttle"
            placard="Throttle"
            variant="throttle"
            value={c.throttle}
            min={0}
            max={100}
            step={1}
            format={(v) => `${Math.round(v)} %`}
            onChange={set("throttle")}
            marks={[
              { value: 0, label: "IDLE" },
              { value: 50, label: "50" },
              { value: 100, label: "FULL" },
            ]}
          />
          <Lever
            label="Flaps"
            placard="Flaps"
            variant="flaps"
            value={c.flaps}
            min={0}
            max={30}
            step={10}
            format={(v) => `${v}°`}
            onChange={set("flaps")}
            marks={[0, 10, 20, 30].map((v) => ({ value: v, label: `${v}°` }))}
          />
          <Lever
            label="Elevator trim"
            placard="Trim"
            variant="trim"
            value={c.trim}
            min={-5}
            max={5}
            step={0.5}
            format={(v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}°`}
            onChange={set("trim")}
            marks={[
              { value: -5, label: "DN" },
              { value: 0, label: "T/O" },
              { value: 5, label: "UP" },
            ]}
          />
        </div>
        <div className="fd-yoke">
          <Lever
            label="Yoke pitch"
            placard="Pitch"
            variant="pitch"
            value={c.pitch}
            min={-10}
            max={15}
            step={0.5}
            format={(v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}°`}
            onChange={set("pitch")}
            marks={[
              { value: -10, label: "-10" },
              { value: 0, label: "0" },
              { value: 15, label: "+15" },
            ]}
          />
          <div className="fd-yoke-center">
          <svg className="fd-yoke-svg" viewBox="-160 -70 320 170" aria-hidden="true">
            <defs>
              <linearGradient id="fd-yoke-metal" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4a4c52" />
                <stop offset="50%" stopColor="#1b1c1f" />
                <stop offset="100%" stopColor="#0b0b0d" />
              </linearGradient>
              <linearGradient id="fd-yoke-shaft" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#0d0d0f" />
                <stop offset="45%" stopColor="#8f939a" />
                <stop offset="60%" stopColor="#d6d9de" />
                <stop offset="100%" stopColor="#202125" />
              </linearGradient>
            </defs>
            <rect x="-11" y={30 - (c.pitch + c.trim) * 1.6} width="22" height="120" fill="url(#fd-yoke-shaft)" />
            <g style={{ transform: `translateY(${-(c.pitch + c.trim) * 1.6}px) rotate(${(apOn && sim.phase === "flying" ? sim.bank : c.roll) * 1.5}deg)`, transition: "transform 0.25s cubic-bezier(0.2,0.8,0.2,1)" }}>
              <path d="M -140 -40 C -150 10 -130 40 -100 40 L -40 40 C -25 40 -22 22 0 22 C 22 22 25 40 40 40 L 100 40 C 130 40 150 10 140 -40 L 118 -40 C 122 0 112 18 96 18 L 50 18 C 30 18 22 0 0 0 C -22 0 -30 18 -50 18 L -96 18 C -112 18 -122 0 -118 -40 Z" fill="url(#fd-yoke-metal)" stroke="#000" strokeWidth="2" />
              <path d="M -140 -40 L -118 -40 L -116 -22 L -142 -22 Z M 140 -40 L 118 -40 L 116 -22 L 142 -22 Z" fill="#2c2e33" />
              <circle r="15" cy="16" fill="#0b0b0d" stroke="#3a3c41" strokeWidth="2" />
              <circle r="6" cy="16" fill="none" stroke="var(--fd-accent)" strokeWidth="2" />
              <rect x="-133" y="-30" width="9" height="3" rx="1.5" fill="#e03a2f" />
              <rect x="124" y="-30" width="9" height="3" rx="1.5" fill="#e8e3d6" />
            </g>
          </svg>
          <Lever
            label="Yoke roll"
            placard="Roll"
            variant="roll"
            orientation="horizontal"
            value={c.roll}
            min={-30}
            max={30}
            step={1}
            format={(v) => (v === 0 ? "level" : `${Math.abs(v)}° ${v < 0 ? "L" : "R"}`)}
            onChange={set("roll")}
            marks={[
              { value: -30, label: "L30" },
              { value: 0, label: "0" },
              { value: 30, label: "R30" },
            ]}
          />
          </div>
        </div>
        <div className="fd-console">
          <Rocker label="Wheel brakes" checked={c.brakes} onChange={set("brakes")} tone="amber" />
          <div className="fd-console-keys">
            <ModeKey label="Engine sound" text="SOUND" pressed={c.sound} onChange={set("sound")} />
            <ModeKey label="Pause" text="PAUSE" pressed={c.paused} onChange={set("paused")} />
          </div>
          <PanelButton label="Reset approach" onPress={reset} tone="red">
            Reset approach
          </PanelButton>
        </div>
      </section>
    </div>
  );
}
