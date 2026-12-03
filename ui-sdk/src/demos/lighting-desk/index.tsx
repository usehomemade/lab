"use client";

import { Button } from "@ui-sdk/react/button";
import { Meter } from "@ui-sdk/react/meter";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "@ui-sdk/react/number-input";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Toggle } from "@ui-sdk/react/toggle";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { DemoMeta } from "../../lab";
import { BeatEngine, beatsAt, retime, type Clock } from "./audio";
import { Fader, Knob, touchAttr, type Touch } from "./controls";
import s from "./lighting-desk.module.css";
import {
  CHASES,
  LOOK_KEYS,
  PALETTE,
  SPEEDS,
  STOCK_CUES,
  css,
  mixLook,
  rgb,
  spotFrames,
  type Chase,
  type Cue,
  type Look,
  type LookKey,
  type Speed,
} from "./show";
import { Stage3D, type StageFrame } from "./stage3d";

export const meta: DemoMeta = {
  id: "lighting-desk",
  title: "Lighting desk",
  blurb: "A concert lighting console with eight moving heads, four washes and a live 3D stage, played in time to its own beat.",
  accent: "#ffae3d",
  agentGoal:
    "Run a 32-beat light show to the backing beat: open warm and moody, build with a chase that speeds up, then hit a full-colour drop with strobe on a downbeat, and end on a clean white-out.",
  agentInstructions: [
    "You run a concert lighting desk. A live 3D stage shows 8 moving-head spots on a truss and 4 wash lights on the back wall, in haze.",
    "Start the music first: press the toggle \"Backing beat\". \"Tempo\" is the beat in BPM (70 to 170); \"Beat in bar\" reads 1 to 4 and tells you where the bar is.",
    "Levels (sliders, 0 to 100 %): \"Channel 1 level\" to \"Channel 8 level\" set each spot, left to right. \"Intensity master\" scales all spots, \"Wash level\" sets the 4 washes, \"Grand master\" scales everything (0 = blackout).",
    "Flash buttons \"Flash 1\" to \"Flash 8\": press to punch that spot to full for a moment. Great on a downbeat.",
    "Colour: \"Fixture group\" picks what the colour controls change: Spots, Washes or All. Then use the buttons \"Color red\", \"Color amber\", \"Color lime\", \"Color cyan\", \"Color blue\", \"Color violet\", \"Color pink\", \"Color white\", or the knobs \"Hue\" (0 to 359 degrees: 0 red, 30 amber, 120 green, 190 cyan, 230 blue, 280 violet, 320 pink) and \"Saturation\" (0 to 100 %, 0 = white).",
    "Position (knobs, spots only): \"Pan\" -90 to 90 degrees swings beams left or right; \"Spread\" -60 to 60 degrees fans the beams out (positive) or crosses them (negative); \"Tilt\" 0 to 90 degrees, 0 points straight down, 90 points at the crowd.",
    "Beam: \"Beam width\" 2 to 30 degrees (2 = tight laser-like beams, 30 = wide soft wash). \"Strobe rate\" 0 to 15 Hz (0 = off). \"Haze\" 0 to 100 % makes beams more visible.",
    "Effects: \"Chase effect\" picks Off, Step, Wave, Sweep, Ballyhoo or Rainbow; it is locked to the beat. \"Chase speed\" picks Half, Beat or Double.",
    "Cues: buttons \"Cue 1\" to \"Cue 8\" recall stored looks (1 Warm open, 2 Deep ocean, 3 Magenta fan, 4 Cyan cross, 5 Red alert, 6 Acid green, 7 White out, 8 Blackout). \"Crossfade time\" (0 to 10 s) sets how long a recall fades. To store the current look, press \"Store mode\", then a cue button.",
    "Timing: at 124 BPM one beat is about 0.5 s and one bar (4 beats) about 2 s. Each wait between moves can be at most 4 s, and your next turn takes 1 to 2 s to arrive, so send a batch of 4 to 8 moves per turn with waits of one beat (about 500 ms) or one bar (about 2000 ms) between them. Read \"Beat in bar\" to aim big moments at beat 1.",
    "A great show moves with the music: change something every bar or two, build energy with faster chases, tighter beams and more haze, land big moments on beat 1, and use contrast (blackout, then a white-out or a strobe hit). Keep the Grand master up unless you want a blackout.",
  ].join("\n"),
};

type Group = "spots" | "washes" | "all";
type Touches = Record<string, number>;

const INITIAL = STOCK_CUES[0]!.look;
const pad2 = (n: number) => String(n).padStart(2, "0");
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export default function Demo() {
  const [look, setLook] = useState<Look>(INITIAL);
  const [group, setGroup] = useState<Group>("spots");
  const [chase, setChase] = useState<Chase>("off");
  const [speed, setSpeed] = useState<Speed>("beat");
  const [bpm, setBpm] = useState(124);
  const [playing, setPlaying] = useState(false);
  const [xfade, setXfade] = useState(2);
  const [storeMode, setStoreMode] = useState(false);
  const [cues, setCues] = useState<Cue[]>(STOCK_CUES);
  const [activeCue, setActiveCue] = useState(0);
  const [beatInBar, setBeatInBar] = useState(1);
  const [fadePct, setFadePct] = useState(0);
  const [touches, setTouches] = useState<Touches>({});
  const [webgl, setWebgl] = useState(true);
  const [needsTap, setNeedsTap] = useState(false);

  const lookRef = useRef(look);
  lookRef.current = look;
  const chaseRef = useRef(chase);
  chaseRef.current = chase;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const clockRef = useRef<Clock>({ origin: performance.now(), bpm: 124 });
  const fadeRef = useRef<{ from: Look; to: Look; start: number; dur: number; keys: Set<LookKey> } | null>(null);
  const flashRef = useRef<number[]>(Array(8).fill(0));
  const holdRef = useRef<boolean[]>(Array(8).fill(false));
  const meterRefs = useRef<(HTMLDivElement | null)[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bayRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BeatEngine | null>(null);

  const touch = useCallback((key: string, source?: string) => {
    if (source !== "agent") return;
    setTouches((t) => ({ ...t, [key]: (t[key] ?? 0) + 1 }));
  }, []);
  const tk = (key: string): Touch => touches[key];

  const setParams = useCallback((patch: Partial<Look>) => {
    const fade = fadeRef.current;
    if (fade) for (const k of Object.keys(patch)) fade.keys.delete(k as LookKey);
    setLook((l) => ({ ...l, ...patch }));
  }, []);
  const param = (key: LookKey) => (v: number, details?: { source?: string }) => {
    setParams({ [key]: v } as Partial<Look>);
    touch(key, details?.source);
  };

  // Colour controls follow the fixture group.
  const hueKey: LookKey = group === "washes" ? "washHue" : "spotHue";
  const satKey: LookKey = group === "washes" ? "washSat" : "spotSat";
  const setColor = (patch: { hue?: number; sat?: number }) => {
    const p: Partial<Look> = {};
    if (patch.hue !== undefined) {
      if (group !== "washes") p.spotHue = patch.hue;
      if (group !== "spots") p.washHue = patch.hue;
    }
    if (patch.sat !== undefined) {
      if (group !== "washes") p.spotSat = patch.sat;
      if (group !== "spots") p.washSat = patch.sat;
    }
    setParams(p);
  };

  // Audio engine
  useEffect(() => {
    const engine = new BeatEngine(() => clockRef.current);
    engineRef.current = engine;
    const onGesture = () => engine.unlock();
    window.addEventListener("lab:user-gesture", onGesture);
    return () => {
      window.removeEventListener("lab:user-gesture", onGesture);
      engine.dispose();
    };
  }, []);

  const setPlay = (on: boolean, source?: string) => {
    setPlaying(on);
    touch("beat", source);
    const engine = engineRef.current;
    if (!engine) return;
    if (on) {
      clockRef.current = { origin: performance.now() - 40, bpm: clockRef.current.bpm };
      void engine.start().then(() => setNeedsTap(engine.suspended));
    } else {
      engine.stop();
      setNeedsTap(false);
    }
  };

  const changeBpm = (v: number | null, source?: string) => {
    if (v === null || Number.isNaN(v)) return;
    const next = Math.min(170, Math.max(70, Math.round(v)));
    clockRef.current = retime(clockRef.current, next, performance.now());
    setBpm(next);
    touch("tempo", source);
  };

  const recall = (i: number, source?: string) => {
    touch(`cue${i}`, source);
    if (storeMode) {
      const now = new Date();
      setCues((c) => c.map((cue, j) => (j === i ? { name: `Stored ${pad2(now.getHours())}:${pad2(now.getMinutes())}`, look: { ...lookRef.current } } : cue)));
      setStoreMode(false);
      setActiveCue(i);
      return;
    }
    const target = cues[i]!.look;
    setActiveCue(i);
    if (xfade <= 0) {
      fadeRef.current = null;
      setLook({ ...target });
      setFadePct(100);
      return;
    }
    fadeRef.current = { from: { ...lookRef.current }, to: target, start: performance.now(), dur: xfade * 1000, keys: new Set(LOOK_KEYS) };
  };

  const flash = (i: number, on: boolean) => {
    holdRef.current[i] = on;
    if (on) flashRef.current[i] = 1;
  };

  // Stage + clock loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const bay = bayRef.current;
    if (!canvas || !bay) return;
    let stage: Stage3D | null = null;
    try {
      const low = window.matchMedia("(max-width: 700px), (pointer: coarse)").matches;
      stage = new Stage3D(canvas, low);
    } catch {
      setWebgl(false);
      return;
    }
    const ro = new ResizeObserver(() => {
      const r = bay.getBoundingClientRect();
      stage?.resize(r.width, r.height);
    });
    ro.observe(bay);
    let raf = 0;
    let last = performance.now();
    let lastBeat = -1;
    let lastPct = -1;
    const t0 = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const time = (now - t0) / 1000;

      // Crossfade
      const fade = fadeRef.current;
      if (fade) {
        const t = Math.min(1, (now - fade.start) / fade.dur);
        const mixed = mixLook(lookRef.current, fade.to, 1, []);
        const blended = mixLook(fade.from, fade.to, easeInOut(t), [...fade.keys]);
        for (const k of fade.keys) mixed[k] = blended[k];
        for (const k of fade.keys) if (k !== "spotHue" && k !== "washHue") mixed[k] = Math.round(mixed[k] * 10) / 10;
        lookRef.current = mixed;
        setLook(mixed);
        const pct = Math.round(t * 100);
        if (pct !== lastPct) {
          lastPct = pct;
          setFadePct(pct);
        }
        if (t >= 1) {
          const done = { ...mixed };
          for (const k of LOOK_KEYS) done[k] = Math.round(done[k]);
          setLook(done);
          fadeRef.current = null;
        }
      }

      const lk = lookRef.current;
      const beats = beatsAt(clockRef.current, now);
      const bar = Math.floor(beats) % 4;
      if (bar !== lastBeat) {
        lastBeat = bar;
        setBeatInBar(((bar + 4) % 4) + 1);
      }
      const mult = SPEEDS.find((x) => x.value === speedRef.current)?.mult ?? 1;
      const frames = spotFrames(lk, chaseRef.current, beats * mult);
      const strobe = lk.strobe > 0 ? (((time * lk.strobe) % 1) < 0.32 ? 1 : 0.02) : 1;
      const master = (lk.intensity / 100) * (lk.grand / 100);
      const spots = frames.map((f, i) => {
        if (!holdRef.current[i]) flashRef.current[i] = Math.max(0, flashRef.current[i]! - dt * 3.2);
        const level = Math.max(f.level * master * strobe, flashRef.current[i]! * (lk.grand / 100));
        const el = meterRefs.current[i];
        if (el) el.style.setProperty("--lv", level.toFixed(3));
        return { level, color: rgb(f.hue, lk.spotSat), pan: f.pan, tilt: f.tilt, beam: lk.beam };
      });
      const ch = chaseRef.current;
      const p = beats * mult;
      const washes = [0, 1, 2, 3].map((i) => {
        let level = (lk.wash / 100) * (lk.grand / 100);
        if (ch === "wave" || ch === "step") level *= 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(2 * Math.PI * (p / 4 - i / 4)));
        const hue = ch === "rainbow" ? lk.washHue + i * 70 + p * 20 : lk.washHue;
        return { level, color: rgb(hue, lk.washSat, 0.5) };
      });
      const frame: StageFrame = { spots, washes, haze: lk.haze / 100, beats, time };
      stage?.render(frame);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      stage?.dispose();
    };
  }, []);

  const spotColor = css(rgb(look.spotHue, look.spotSat));
  const washColor = css(rgb(look.washHue, look.washSat, 0.5));
  const chaseLabel = CHASES.find((c) => c.value === chase)?.label ?? "Off";

  return (
    <div className={s.root} style={{ "--ld-spot": spotColor, "--ld-wash": washColor } as CSSProperties}>
      <div className={s.chassis}>
        <span className={s.screw} data-pos="tl" aria-hidden="true" />
        <span className={s.screw} data-pos="tr" aria-hidden="true" />
        <span className={s.screw} data-pos="bl" aria-hidden="true" />
        <span className={s.screw} data-pos="br" aria-hidden="true" />

        <div className={s.bay}>
          <div className={s.bayGlass} ref={bayRef}>
            {webgl ? (
              <canvas ref={canvasRef} className={s.stageCanvas} role="img" aria-label="Live stage view" />
            ) : (
              <div className={s.noGl}>This browser can't draw the 3D stage. The desk still works.</div>
            )}
            <div className={s.osd} aria-hidden="true">
              <span className={s.live}>
                <i /> Live
              </span>
              <span>
                Cue {activeCue + 1} · {cues[activeCue]!.name}
              </span>
              <span>Chase {chaseLabel}</span>
              <span className={s.osdBpm}>{bpm} BPM</span>
            </div>
            {needsTap && (
              <button type="button" className={s.tapAudio} onClick={() => setPlay(true)}>
                Tap to hear the beat
              </button>
            )}
          </div>
        </div>

        <div className={s.deck}>
          {/* Programmer: colour, position and beam */}
          <section className={s.module} data-area="prog" aria-labelledby="ld-prog">
            <h3 id="ld-prog" className={s.moduleTitle}>Programmer</h3>
            <div className={s.groupRow} data-touch={touchAttr(tk("group"))}>
              <SegmentedControl
                aria-label="Fixture group"
                value={group}
                onValueChange={(v, d) => {
                  setGroup(v as Group);
                  touch("group", d.source);
                }}
                className={s.seg}
              >
                <SegmentedControlIndicator className={s.segIndicator} />
                <SegmentedControlItem value="spots" className={s.segItem}>Spots</SegmentedControlItem>
                <SegmentedControlItem value="washes" className={s.segItem}>Washes</SegmentedControlItem>
                <SegmentedControlItem value="all" className={s.segItem}>All</SegmentedControlItem>
              </SegmentedControl>
            </div>
            <div className={s.colorBlock}>
              <Knob
                label="Hue"
                short="Hue"
                size="lg"
                hue
                value={Math.round(look[hueKey]) % 360}
                min={0}
                max={359}
                unit="°"
                ring={group === "washes" ? washColor : spotColor}
                touch={tk("hue")}
                onChange={(v, d) => {
                  setColor({ hue: v });
                  touch("hue", d.source);
                }}
              />
              <div className={s.palette}>
                {PALETTE.map((c) => (
                  <Button
                    key={c.name}
                    aria-label={`Color ${c.name.toLowerCase()}`}
                    className={s.swatch}
                    data-touch={touchAttr(tk(`color-${c.name}`))}
                    style={{ "--sw": css(rgb(c.hue, c.sat)) } as CSSProperties}
                    onClick={(_e, d) => {
                      setColor({ hue: c.hue, sat: c.sat });
                      touch(`color-${c.name}`, d.source);
                    }}
                  >
                    <span className={s.swatchLed} aria-hidden="true" />
                    <span className={s.swatchText} aria-hidden="true">{c.name}</span>
                  </Button>
                ))}
              </div>
              <Knob
                label="Saturation"
                short="Sat"
                value={Math.round(look[satKey])}
                min={0}
                max={100}
                unit="%"
                touch={tk("sat")}
                onChange={(v, d) => {
                  setColor({ sat: v });
                  touch("sat", d.source);
                }}
              />
            </div>
            <div className={s.knobRow}>
              <Knob label="Pan" short="Pan" bipolar value={Math.round(look.pan)} min={-90} max={90} unit="°" touch={tk("pan")} onChange={param("pan")} />
              <Knob label="Tilt" short="Tilt" value={Math.round(look.tilt)} min={0} max={90} unit="°" touch={tk("tilt")} onChange={param("tilt")} />
              <Knob label="Spread" short="Spread" bipolar value={Math.round(look.spread)} min={-60} max={60} unit="°" touch={tk("spread")} onChange={param("spread")} />
              <Knob label="Beam width" short="Beam" value={Math.round(look.beam)} min={2} max={30} unit="°" touch={tk("beam")} onChange={param("beam")} />
              <Knob label="Strobe rate" short="Strobe" value={Math.round(look.strobe)} min={0} max={15} unit=" Hz" display={look.strobe > 0 ? `${Math.round(look.strobe)} Hz` : "Off"} ring="#ff4d4d" touch={tk("strobe")} onChange={param("strobe")} />
              <Knob label="Haze" short="Haze" value={Math.round(look.haze)} min={0} max={100} unit="%" ring="#bfd3ff" touch={tk("haze")} onChange={param("haze")} />
            </div>
          </section>

          {/* Playback: eight channel faders with flash keys */}
          <section className={s.module} data-area="play" aria-labelledby="ld-play">
            <h3 id="ld-play" className={s.moduleTitle}>Playback</h3>
            <div className={s.channels}>
              {Array.from({ length: 8 }, (_, i) => {
                const key = `ch${i + 1}` as LookKey;
                return (
                  <div key={key} className={s.channel}>
                    <span className={s.scribble} aria-hidden="true">
                      <b>{i + 1}</b>
                      <em>Spot</em>
                    </span>
                    <Fader
                      label={`Channel ${i + 1} level`}
                      value={Math.round(look[key])}
                      touch={tk(key)}
                      meterRef={(el) => {
                        meterRefs.current[i] = el;
                      }}
                      onChange={(v, src) => {
                        setParams({ [key]: v } as Partial<Look>);
                        touch(key, src);
                      }}
                    />
                    <Button
                      aria-label={`Flash ${i + 1}`}
                      className={s.flashKey}
                      data-touch={touchAttr(tk(`flash${i}`))}
                      onPointerDown={() => flash(i, true)}
                      onPointerUp={() => flash(i, false)}
                      onPointerLeave={() => flash(i, false)}
                      onPointerCancel={() => flash(i, false)}
                      onClick={(_e, d) => {
                        if (d.source === "mouse" || d.source === "touch" || d.source === "pen") return;
                        flashRef.current[i] = 1;
                        touch(`flash${i}`, d.source);
                      }}
                    >
                      <span className={s.flashLed} aria-hidden="true" />
                      <span className={s.flashText} aria-hidden="true">Flash</span>
                    </Button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Masters, clock and effects */}
          <section className={s.module} data-area="master" aria-labelledby="ld-master">
            <h3 id="ld-master" className={s.moduleTitle}>Masters</h3>
            <div className={s.clock}>
              <div className={s.lcd} data-touch={touchAttr(tk("tempo"))}>
                <NumberInput value={bpm} min={70} max={170} step={1} onValueChange={(v, d) => changeBpm(v, d.source)} className={s.tempo}>
                  <NumberInputGroup className={s.tempoGroup}>
                    <NumberInputDecrement aria-label="Tempo down" className={s.tempoStep}>−</NumberInputDecrement>
                    <div className={s.lcdGlass}>
                      <span className={s.lcdGhost} aria-hidden="true">888</span>
                      <NumberInputControl aria-label="Tempo" className={s.lcdInput} />
                      <span className={s.lcdUnit} aria-hidden="true">BPM</span>
                    </div>
                    <NumberInputIncrement aria-label="Tempo up" className={s.tempoStep}>+</NumberInputIncrement>
                  </NumberInputGroup>
                </NumberInput>
              </div>
              <Meter value={beatInBar} min={1} max={4} aria-label="Beat in bar" className={s.beatLeds} data-playing={playing ? "" : undefined}>
                {[1, 2, 3, 4].map((b) => (
                  <i key={b} data-on={b === beatInBar ? "" : undefined} data-one={b === 1 ? "" : undefined} />
                ))}
              </Meter>
              <Toggle
                aria-label="Backing beat"
                pressed={playing}
                onPressedChange={(on, d) => setPlay(on, d.source)}
                className={s.playKey}
                data-touch={touchAttr(tk("beat"))}
              >
                <span className={s.playIcon} aria-hidden="true" />
                <span className={s.playText} aria-hidden="true">{playing ? "Beat on" : "Beat"}</span>
              </Toggle>
            </div>
            <div className={s.fxBlock} data-touch={touchAttr(tk("chase"))}>
              <SegmentedControl
                aria-label="Chase effect"
                value={chase}
                onValueChange={(v, d) => {
                  setChase(v as Chase);
                  touch("chase", d.source);
                }}
                className={s.chaseGrid}
              >
                {CHASES.map((c) => (
                  <SegmentedControlItem key={c.value} value={c.value} className={s.chaseKey}>
                    <span className={s.keyLed} aria-hidden="true" />
                    {c.label}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
            </div>
            <div className={s.groupRow} data-touch={touchAttr(tk("speed"))}>
              <SegmentedControl
                aria-label="Chase speed"
                value={speed}
                onValueChange={(v, d) => {
                  setSpeed(v as Speed);
                  touch("speed", d.source);
                }}
                className={s.seg}
              >
                <SegmentedControlIndicator className={s.segIndicator} />
                {SPEEDS.map((x) => (
                  <SegmentedControlItem key={x.value} value={x.value} className={s.segItem}>
                    {x.label}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
            </div>
            <div className={s.masters}>
              <div className={s.masterStrip}>
                <Fader label="Wash level" value={Math.round(look.wash)} tone="blue" touch={tk("wash")} onChange={(v, src) => param("wash")(v, { source: src })} />
                <span className={s.masterName} aria-hidden="true">Wash</span>
              </div>
              <div className={s.masterStrip}>
                <Fader label="Intensity master" value={Math.round(look.intensity)} tone="amber" touch={tk("intensity")} onChange={(v, src) => param("intensity")(v, { source: src })} />
                <span className={s.masterName} aria-hidden="true">Inten</span>
              </div>
              <div className={s.masterStrip}>
                <Fader label="Grand master" value={Math.round(look.grand)} tone="red" touch={tk("grand")} onChange={(v, src) => param("grand")(v, { source: src })} />
                <span className={s.masterName} aria-hidden="true">Grand</span>
              </div>
            </div>
          </section>

          {/* Cue stack */}
          <section className={s.module} data-area="cues" aria-labelledby="ld-cues">
            <h3 id="ld-cues" className={s.moduleTitle}>Cues</h3>
            <div className={s.cueRow}>
              <div className={s.cues}>
                {cues.map((cue, i) => (
                  <Button
                    key={i}
                    aria-label={`Cue ${i + 1} ${cue.name}`}
                    className={s.cuePad}
                    data-active={i === activeCue ? "" : undefined}
                    data-armed={storeMode ? "" : undefined}
                    data-touch={touchAttr(tk(`cue${i}`))}
                    style={
                      {
                        "--cue-a": css(rgb(cue.look.spotHue, cue.look.spotSat)),
                        "--cue-b": css(rgb(cue.look.washHue, cue.look.washSat, 0.5)),
                        "--cue-lv": String(cue.look.grand > 0 && (cue.look.wash > 0 || cue.look.ch1 > 0) ? 1 : 0.15),
                      } as CSSProperties
                    }
                    onClick={(_e, d) => recall(i, d.source)}
                  >
                    <span className={s.cueNum} aria-hidden="true">{pad2(i + 1)}</span>
                    <span className={s.cueName} aria-hidden="true">{cue.name}</span>
                  </Button>
                ))}
              </div>
              <div className={s.cueTools}>
                <Toggle
                  aria-label="Store mode"
                  pressed={storeMode}
                  onPressedChange={(on, d) => {
                    setStoreMode(on);
                    touch("store", d.source);
                  }}
                  className={s.storeKey}
                  data-touch={touchAttr(tk("store"))}
                >
                  <span className={s.keyLed} aria-hidden="true" />
                  Store
                </Toggle>
                <Knob label="Crossfade time" short="Fade" size="sm" value={xfade} min={0} max={10} step={0.5} unit=" s" touch={tk("xfade")} onChange={(v, d) => { setXfade(v); touch("xfade", d.source); }} />
                <Meter value={fadePct} min={0} max={100} aria-label="Crossfade progress" className={s.fadeMeter}>
                  <i style={{ "--p": `${fadePct}%` } as CSSProperties} />
                </Meter>
              </div>
            </div>
          </section>
        </div>

        <div className={s.brand} aria-hidden="true">
          <span className={s.brandName}>LX-8</span>
          <span className={s.brandSub}>Moving light console</span>
        </div>
      </div>
    </div>
  );
}
