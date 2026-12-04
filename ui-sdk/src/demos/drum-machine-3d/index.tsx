import { Button } from "@ui-sdk/react/button";
import { Listbox, ListboxItem } from "@ui-sdk/react/listbox";
import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Slider, SliderControl, SliderThumb, SliderTrack } from "@ui-sdk/react/slider";
import { Toggle } from "@ui-sdk/react/toggle";
import { type FocusEvent, useEffect, useMemo, useRef, useState } from "react";
import type { DemoMeta } from "../../lab";
import { meta as flat } from "../drum-machine";
import { cutoffHz, DrumEngine, noteName, type Pattern, STEPS, VOICES, type VoiceId } from "../drum-machine/engine";
import { BANKS, type Bank, defaultPatterns } from "../drum-machine/patterns";
import { ALL_KNOBS, type KnobSpec } from "./layout";
import { DrumScene, type HoverInfo } from "./scene";
import "./drum-machine-3d.css";

// The same machine, the same control names, the same agent brief: only the body is 3D.
export const meta: DemoMeta = {
  ...flat,
  id: "drum-machine-3d",
  title: "Drum machine 3D",
  blurb: "The HM-16 drum machine as a 3D model on a DJ table: orbit it, zoom in, and watch an AI program and play it live.",
};

const percent = (v: number) => `${Math.round(v)} %`;
const FORMAT: Record<string, (v: number) => string> = {
  Tempo: (v) => `${Math.round(v)} BPM`,
  Swing: percent,
  "Master volume": percent,
  "Bass cutoff": (v) => {
    const hz = cutoffHz(v);
    return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
  },
};
const format = (spec: KnobSpec) => FORMAT[spec.name] ?? (spec.bipolar ? (v: number) => (v === 0 ? "0 st" : `${v > 0 ? "+" : ""}${v} st`) : percent);

function initialKnobs(engine: DrumEngine) {
  const k: Record<string, number> = { Tempo: engine.tempo, Swing: engine.swing, "Master volume": engine.master };
  for (const v of VOICES) {
    const p = engine.voices[v.id];
    k[`${v.name} level`] = p.level;
    k[`${v.name} tune`] = p.tune;
    k[`${v.name} decay`] = p.decay;
  }
  k["Bass cutoff"] = engine.bass.cutoff;
  k["Bass resonance"] = engine.bass.resonance;
  k["Bass decay"] = engine.bass.decay;
  k["Bass level"] = engine.bass.level;
  return k;
}

/** Push one knob's value into the sound engine. */
function applyKnob(engine: DrumEngine, name: string, v: number) {
  if (name === "Tempo") engine.tempo = v;
  else if (name === "Swing") engine.swing = v;
  else if (name === "Master volume") engine.setMaster(v);
  else if (name.startsWith("Bass ")) {
    const key = { "Bass cutoff": "cutoff", "Bass resonance": "resonance", "Bass decay": "decay", "Bass level": "level" }[name] as keyof DrumEngine["bass"];
    engine.bass[key] = v;
  } else {
    const voice = VOICES.find((x) => name.startsWith(`${x.name} `));
    if (!voice) return;
    const part = name.slice(voice.name.length + 1) as "level" | "tune" | "decay";
    engine.voices[voice.id][part] = v;
  }
}

function labelFor(id: string, knobs: Record<string, number>, pattern: Pattern, bank: Bank, playing: boolean) {
  const [kind, a, b] = id.split(":");
  if (kind === "knob") {
    const spec = ALL_KNOBS.find((k) => k.name === a)!;
    return { name: a, value: format(spec)(knobs[a]) };
  }
  if (kind === "pad") {
    const v = VOICES.find((x) => x.id === a)!;
    return { name: `${v.name} · step ${b}`, value: pattern.steps[a as VoiceId].includes(b) ? "On" : "Off" };
  }
  if (kind === "note") return { name: `Bass step ${a}`, value: noteName(pattern.bass[Number(a) - 1]) };
  if (kind === "bank") return { name: "Pattern", value: a + (a === bank ? " · playing" : "") };
  if (kind === "audition") return { name: `Audition ${VOICES.find((x) => x.id === a)!.name.toLowerCase()}`, value: "" };
  if (kind === "play") return { name: playing ? "Stop" : "Play", value: "" };
  if (kind === "clear") return { name: "Clear pattern", value: "" };
  return { name: id, value: "" };
}

export default function Demo() {
  const [engine] = useState(() => new DrumEngine());
  const [patterns, setPatterns] = useState(defaultPatterns);
  const [bank, setBank] = useState<Bank>("A");
  const [playing, setPlaying] = useState(false);
  const [knobs, setKnobs] = useState(() => initialKnobs(engine));
  const [audioOff, setAudioOff] = useState(false);
  const [hover, setHover] = useState<HoverInfo>(null);
  const [webgl, setWebgl] = useState(true);
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<DrumScene | null>(null);
  const current = patterns[bank];
  engine.pattern = current;

  // Latest state for the scene's callbacks, which are created once.
  const live = useRef({ patterns, bank, playing, knobs });
  live.current = { patterns, bank, playing, knobs };

  const update = (fn: (p: Pattern) => Pattern) => setPatterns((all) => ({ ...all, [live.current.bank]: fn(all[live.current.bank]) }));
  const setKnob = (name: string, v: number) => {
    applyKnob(engine, name, v);
    setKnobs((k) => ({ ...k, [name]: v }));
  };
  const setStep = (voice: VoiceId, step: number, on: boolean) =>
    update((p) => {
      const list = p.steps[voice].filter((s) => s !== String(step));
      if (on) list.push(String(step));
      list.sort((x, y) => Number(x) - Number(y));
      return { ...p, steps: { ...p.steps, [voice]: list } };
    });
  const setNote = (step: number, note: number) => update((p) => ({ ...p, bass: p.bass.map((n, i) => (i === step - 1 ? note : n)) }));
  const togglePlay = (next: boolean) => {
    if (next) engine.start();
    else engine.stop();
    setPlaying(next);
    setAudioOff(next && engine.suspended);
  };
  const clear = () =>
    update((p) => ({
      steps: Object.fromEntries(Object.keys(p.steps).map((k) => [k, []])) as unknown as Pattern["steps"],
      bass: p.bass.map(() => 0),
    }));
  const actions = useRef({ setKnob, setStep, setNote, togglePlay, clear, setBank });
  actions.current = { setKnob, setStep, setNote, togglePlay, clear, setBank };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let scene: DrumScene;
    try {
      scene = new DrumScene(el, {
        pad: (voice, step, on) => actions.current.setStep(voice, step, on),
        knob: (name, v) => actions.current.setKnob(name, v),
        note: (step, v) => actions.current.setNote(step, v),
        press: (id) => {
          engine.unlock();
          const a = actions.current;
          if (id === "play") a.togglePlay(!live.current.playing);
          else if (id === "clear") a.clear();
          else if (id.startsWith("bank:")) a.setBank(id.slice(5) as Bank);
          else if (id.startsWith("audition:")) engine.trigger(id.slice(9) as VoiceId);
        },
        hover: setHover,
      });
    } catch {
      setWebgl(false);
      return;
    }
    sceneRef.current = scene;
    // Development only: lets the browser tests find a control on screen.
    if (import.meta.env.DEV) Object.assign(window, { __dm3: scene });
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [engine]);

  useEffect(() => {
    sceneRef.current?.sync({ steps: current.steps, bass: current.bass, knobs, bank, playing });
  });

  useEffect(() => {
    const on = () => engine.unlock();
    window.addEventListener("lab:user-gesture", on);
    engine.onStep = (step) => {
      const scene = sceneRef.current;
      if (!scene) return;
      scene.setPlayhead(step);
      scene.setAnalyser(engine.analyser);
      if (step < 0 || !engine.pattern) return;
      const key = String(step + 1);
      for (const v of VOICES) if (engine.pattern.steps[v.id].includes(key)) scene.hit(v.id);
    };
    engine.onState = () => setAudioOff(engine.playing && engine.suspended);
    const check = window.setInterval(() => setAudioOff(engine.playing && engine.suspended), 800);
    return () => {
      window.removeEventListener("lab:user-gesture", on);
      window.clearInterval(check);
      engine.destroy();
    };
  }, [engine]);

  // The agent's touch: flash the 3D control it moved, and light the agent lamp.
  const agentTimer = useRef<number | undefined>(undefined);
  const flash = (id: string) => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.flash(id);
    scene.setAgentLive(true);
    window.clearTimeout(agentTimer.current);
    agentTimer.current = window.setTimeout(() => sceneRef.current?.setAgentLive(false), 4000);
  };
  useEffect(() => () => window.clearTimeout(agentTimer.current), []);

  // Keyboard focus on a hidden control outlines its 3D twin.
  const onFocus = (e: FocusEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-ctl]")?.dataset.ctl ?? null;
    sceneRef.current?.setFocus(id);
  };
  const onBlur = (e: FocusEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) sceneRef.current?.setFocus(null);
  };

  const tip = useMemo(() => (hover ? labelFor(hover.id, knobs, current, bank, playing) : null), [hover, knobs, current, bank, playing]);

  return (
    <div
      className="dm3-root"
      onPointerDown={() => {
        engine.unlock();
        setAudioOff(engine.playing && engine.suspended);
      }}
    >
      <div className="dm3-view" ref={host} data-agent-hidden>
        {!webgl && <p className="dm3-fallback">This console needs WebGL, which this browser has turned off.</p>}
        {tip && hover && (
          <div className="dm3-tip" style={{ left: hover.x, top: hover.y }} data-dragging={hover.dragging || undefined} aria-hidden="true">
            <b>{tip.name}</b>
            {tip.value && <span>{tip.value}</span>}
          </div>
        )}
        {audioOff && <span className="dm3-alert">Tap the machine to turn on sound</span>}
        <div className="dm3-hints" aria-hidden="true">
          <span>
            <kbd>Drag</kbd> to orbit
          </span>
          <span>
            <kbd>Scroll</kbd> or <kbd>pinch</kbd> to zoom
          </span>
          <span>
            <kbd>Click</kbd> pads · <kbd>drag</kbd> knobs
          </span>
        </div>
        <button type="button" className="dm3-reset" onClick={() => sceneRef.current?.resetView()}>
          Reset view
        </button>
      </div>

      {/* The real controls. They are what the agent reads and moves, and what a keyboard
          or screen reader uses; the 3D model above is their body. */}
      <div className="dm3-controls" onFocus={onFocus} onBlur={onBlur}>
        <div data-ctl="play">
          <Toggle
            aria-label="Play"
            pressed={playing}
            onPressedChange={(next, details) => {
              togglePlay(next);
              if (details.source === "agent") flash("play");
            }}
          >
            {playing ? "Stop" : "Start"}
          </Toggle>
        </div>
        <SegmentedControl
          aria-label="Pattern"
          value={bank}
          onValueChange={(next, details) => {
            if (next) setBank(next as Bank);
            if (details.source === "agent" && next) flash(`bank:${next}`);
          }}
        >
          {BANKS.map((b) => (
            <SegmentedControlItem key={b} value={b} data-ctl={`bank:${b}`}>
              {b}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <div data-ctl="clear">
          <Button
            onClick={() => {
              clear();
              sceneRef.current?.flash("clear");
            }}
          >
            Clear pattern
          </Button>
        </div>

        {ALL_KNOBS.map((spec) => (
          <div key={spec.name} data-ctl={`knob:${spec.name}`}>
            <Slider
              value={knobs[spec.name]}
              min={spec.min}
              max={spec.max}
              step={spec.step}
              largeStep={spec.step * 10}
              orientation="vertical"
              format={format(spec)}
              onValueChange={(next, details) => {
                setKnob(spec.name, next);
                if (details.source === "agent") flash(`knob:${spec.name}`);
              }}
            >
              <SliderControl>
                <SliderTrack>
                  <SliderThumb aria-label={spec.name} />
                </SliderTrack>
              </SliderControl>
            </Slider>
          </div>
        ))}

        {VOICES.map((v) => (
          <div key={v.id} data-ctl={`audition:${v.id}`}>
            <Button aria-label={`Audition ${v.name.toLowerCase()}`} onClick={() => engine.trigger(v.id)}>
              {v.short}
            </Button>
          </div>
        ))}

        {VOICES.map((v) => (
          <Listbox
            key={v.id}
            multiple
            orientation="horizontal"
            aria-label={`${v.name} steps`}
            value={current.steps[v.id]}
            onValueChange={(next, details) => {
              const before = current.steps[v.id];
              setPatterns((all) => ({ ...all, [bank]: { ...all[bank], steps: { ...all[bank].steps, [v.id]: next } } }));
              if (details.source === "agent") {
                const changed = STEPS.filter((s) => before.includes(s) !== next.includes(s));
                for (const s of changed) flash(`pad:${v.id}:${s}`);
              }
            }}
          >
            {STEPS.map((s) => (
              <ListboxItem key={s} value={s} data-ctl={`pad:${v.id}:${s}`}>
                Step {s}
              </ListboxItem>
            ))}
          </Listbox>
        ))}

        {current.bass.map((note, i) => (
          <div key={STEPS[i]} data-ctl={`note:${i + 1}`}>
            <Slider
              value={note}
              min={0}
              max={13}
              step={1}
              orientation="vertical"
              format={noteName}
              onValueChange={(next, details) => {
                setNote(i + 1, next);
                if (details.source === "agent") flash(`note:${i + 1}`);
              }}
            >
              <SliderControl>
                <SliderTrack>
                  <SliderThumb aria-label={`Bass step ${i + 1} note`} />
                </SliderTrack>
              </SliderControl>
            </Slider>
          </div>
        ))}
      </div>
    </div>
  );
}
