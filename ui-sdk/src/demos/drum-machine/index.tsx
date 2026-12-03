import { Button } from "@ui-sdk/react/button";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from "@ui-sdk/react/slider";
import { Listbox, ListboxItem } from "@ui-sdk/react/listbox";
import { Toggle } from "@ui-sdk/react/toggle";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DemoMeta } from "../../lab";
import { Display3D } from "./display-3d";
import { cutoffHz, DrumEngine, noteName, type Pattern, STEPS, VOICES, type VoiceId } from "./engine";
import { Knob } from "./knob";
import { BANKS, type Bank, defaultPatterns } from "./patterns";
import { useAgentFlash } from "./use-agent-flash";
import "./drum-machine.css";

export const meta: DemoMeta = {
  id: "drum-machine",
  title: "Drum machine",
  blurb: "An 808-style drum machine and bass synth that an AI model programs and plays live.",
  accent: "#ff6a2b",
  agentGoal:
    "Press Play, then build a late-night electro groove on pattern D from nothing: start with kick and closed hats, add snare and clap, write a bass line, then sweep the bass cutoff up for a big lift and add swing.",
  agentInstructions: [
    "You are playing an 808-style drum machine with a mono bass synth. Sound only changes what the listener hears, so make musical moves and give each change a moment to be heard.",
    "Transport: the toggle 'Play' starts and stops the loop (press it, or setPressed true/false). The loop is 16 steps (one bar of 16th notes). 'Clear pattern' empties the drum steps and bass notes of the current pattern.",
    "'Pattern' chooses bank A, B, C or D (setValue 'A'..'D'). A is electro, B is house, C is a breakbeat, D starts empty. Each bank keeps its own steps and bass line; knobs are shared.",
    "Drum steps: one multi-select step list per voice, named 'Kick steps', 'Snare steps', 'Clap steps', 'Closed hat steps', 'Open hat steps', 'Low tom steps', 'High tom steps', 'Cowbell steps'. Its value is the list of active steps as strings '1' to '16' (setValue ['1','5','9','13'] is four on the floor). Steps 1, 5, 9 and 13 are the beats; even steps are the off-beat 16ths.",
    "Voice knobs (sliders), for each voice: '<Voice> level' 0 to 100 %, '<Voice> tune' -12 to +12 semitones, '<Voice> decay' 0 to 100 % (short and tight to long and boomy). Example: 'Kick decay' 70 for a long 808 boom.",
    "Bass line: 16 sliders 'Bass step 1 note' to 'Bass step 16 note'. 0 is a rest; 1 to 13 is C2 up to C3 in semitones (1 C2, 4 D#2, 6 F2, 8 G2, 11 A#2, 13 C3). Minor-pentatonic notes (1, 4, 6, 8, 11, 13) always sound good.",
    "Bass knobs: 'Bass cutoff' 0 to 100 % (filter from about 60 Hz, dark, to 6 kHz, bright), 'Bass resonance' 0 to 100 % (squelch), 'Bass decay' 0 to 100 %, 'Bass level' 0 to 100 %.",
    "Master: 'Tempo' 60 to 180 BPM, 'Swing' 0 to 75 % (shuffle on the off-beat 16ths, 15 to 35 feels good), 'Master volume' 0 to 100 %.",
    "Timing: one bar (16 steps) lasts 2 seconds at 120 BPM (4 s at 60, 1.33 s at 180). Each move may wait at most 4 seconds and a model turn takes 1 to 2 seconds, so batch 3 to 6 moves per turn with short waits (300 to 2000 ms) and let at least one bar play after a big change. For a filter sweep, raise 'Bass cutoff' in steps of 10 to 15 with 250 to 500 ms waits.",
    "A great result: the music keeps playing while you work, the groove builds in clear stages (drums, then bass, then movement), nothing clips into silence, and you finish with a filter sweep or a pattern change that feels like a drop. Make several small timed moves rather than one big jump.",
  ].join("\n"),
};

const FMT = {
  percent: (v: number) => `${Math.round(v)} %`,
  semitones: (v: number) => (v === 0 ? "0 st" : `${v > 0 ? "+" : ""}${v} st`),
  bpm: (v: number) => `${Math.round(v)} BPM`,
  cutoff: (v: number) => {
    const hz = cutoffHz(v);
    return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
  },
};

function Screws() {
  return (
    <>
      {["tl", "tr", "bl", "br"].map((p) => (
        <span key={p} className="dm-screw" data-pos={p} aria-hidden="true" />
      ))}
    </>
  );
}

function VoiceStrip({ engine, id, name, short }: { engine: DrumEngine; id: VoiceId; name: string; short: string }) {
  const p = engine.voices[id];
  return (
    <div className="dm-strip" data-voice={id}>
      <Button className="dm-strip-head" aria-label={`Audition ${name.toLowerCase()}`} onClick={() => engine.trigger(id)}>
        <span className="dm-led" data-voice-led={id} aria-hidden="true" />
        <span className="dm-strip-short" aria-hidden="true">{short}</span>
        <span className="dm-strip-name" aria-hidden="true">{name}</span>
      </Button>
      <div className="dm-strip-knobs">
        <Knob name={`${name} level`} caption="Level" min={0} max={100} defaultValue={p.level} format={FMT.percent} onChange={(v) => (p.level = v)} size="sm" />
        <Knob name={`${name} tune`} caption="Tune" min={-12} max={12} defaultValue={p.tune} format={FMT.semitones} onChange={(v) => (p.tune = v)} size="sm" bipolar />
        <Knob name={`${name} decay`} caption="Decay" min={0} max={100} defaultValue={p.decay} format={FMT.percent} onChange={(v) => (p.decay = v)} size="sm" />
      </div>
    </div>
  );
}

function StepRow({ name, short, value, onChange }: { name: string; short: string; value: string[]; onChange: (v: string[]) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const flash = useAgentFlash(ref);
  return (
    <div className="dm-row" ref={ref}>
      <span className="dm-row-label" aria-hidden="true">
        <b>{short}</b>
        {name}
      </span>
      <Listbox
        multiple
        orientation="horizontal"
        aria-label={`${name} steps`}
        value={value}
        onValueChange={(next, details) => {
          onChange(next);
          if (details.source === "agent") flash();
        }}
        className="dm-pads"
      >
        {STEPS.map((s) => (
          <ListboxItem key={s} value={s} className="dm-pad" data-step={s} data-beat={Math.floor((Number(s) - 1) / 4)}>
            <span className="dm-pad-led" aria-hidden="true" />
            <span className="dm-sr">Step {s}</span>
          </ListboxItem>
        ))}
      </Listbox>
    </div>
  );
}

function BassStep({ step, value, onChange }: { step: number; value: number; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const flash = useAgentFlash(ref);
  return (
    <div className="dm-note" ref={ref} data-step={step} data-on={value > 0 ? "" : undefined} data-beat={Math.floor((step - 1) / 4)}>
      <span className="dm-note-name" aria-hidden="true">{value > 0 ? noteName(value) : "·"}</span>
      <Slider
        value={value}
        min={0}
        max={13}
        step={1}
        orientation="vertical"
        thumbAlignment="edge"
        format={noteName}
        onValueChange={(next, details) => {
          onChange(next);
          if (details.source === "agent") flash();
        }}
        className="dm-note-slider"
      >
        <SliderControl className="dm-note-control">
          <SliderTrack className="dm-note-track">
            <SliderIndicator className="dm-note-fill" />
            <SliderThumb aria-label={`Bass step ${step} note`} className="dm-note-thumb" />
          </SliderTrack>
        </SliderControl>
      </Slider>
      <span className="dm-note-num" aria-hidden="true">{step}</span>
    </div>
  );
}

export default function Demo() {
  const [engine] = useState(() => new DrumEngine());
  useEffect(() => {
    const on = () => engine.unlock();
    window.addEventListener("lab:user-gesture", on);
    return () => window.removeEventListener("lab:user-gesture", on);
  }, [engine]);
  const [patterns, setPatterns] = useState(defaultPatterns);
  const [bank, setBank] = useState<Bank>("A");
  const [playing, setPlaying] = useState(false);
  const [audioOff, setAudioOff] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const stepRef = useRef(-1);
  const hud = useRef<Record<string, HTMLElement | null>>({});
  const playRef = useRef<HTMLDivElement>(null);
  const bankRef = useRef<HTMLDivElement>(null);
  const flashPlay = useAgentFlash(playRef);
  const flashBank = useAgentFlash(bankRef);
  const current = patterns[bank];

  engine.pattern = current;

  useEffect(() => {
    const root = rootRef.current;
    engine.onStep = (step) => {
      stepRef.current = step;
      if (!root) return;
      root.setAttribute("data-playhead", step >= 0 ? String(step + 1) : "");
      const out = hud.current.step;
      if (out) out.textContent = step >= 0 ? String(step + 1).padStart(2, "0") : "--";
      if (step < 0 || !engine.pattern) return;
      const key = String(step + 1);
      for (const v of VOICES) {
        if (!engine.pattern.steps[v.id].includes(key)) continue;
        const led = root.querySelector(`[data-voice-led="${v.id}"]`);
        if (!led) continue;
        led.removeAttribute("data-hit");
        void (led as HTMLElement).offsetWidth;
        led.setAttribute("data-hit", "");
      }
    };
    engine.onState = () => setAudioOff(engine.playing && engine.suspended);
    let agentTimer: number | undefined;
    const onAgent = () => {
      root?.setAttribute("data-agent-live", "");
      window.clearTimeout(agentTimer);
      agentTimer = window.setTimeout(() => root?.removeAttribute("data-agent-live"), 4000);
    };
    root?.addEventListener("drum-machine-agent", onAgent);
    const check = window.setInterval(() => setAudioOff(engine.playing && engine.suspended), 800);
    return () => {
      root?.removeEventListener("drum-machine-agent", onAgent);
      window.clearInterval(check);
      window.clearTimeout(agentTimer);
      engine.destroy();
    };
  }, [engine]);

  const getStep = useCallback(() => stepRef.current, []);

  const update = (fn: (p: Pattern) => Pattern) => setPatterns((all) => ({ ...all, [bank]: fn(all[bank]) }));
  const setSteps = (id: VoiceId, steps: string[]) => update((p) => ({ ...p, steps: { ...p.steps, [id]: steps } }));
  const setNote = (index: number, note: number) =>
    update((p) => ({ ...p, bass: p.bass.map((n, i) => (i === index ? note : n)) }));
  const clear = () =>
    update((p) => ({
      steps: Object.fromEntries(Object.keys(p.steps).map((k) => [k, []])) as unknown as Pattern["steps"],
      bass: p.bass.map(() => 0),
    }));

  const setHud = (key: string, text: string) => {
    const el = hud.current[key];
    if (el) el.textContent = text;
  };

  return (
    <div
      className="drum-machine-root"
      ref={rootRef}
      data-playing={playing ? "" : undefined}
      onPointerDown={() => {
        engine.unlock();
        setAudioOff(engine.playing && engine.suspended);
      }}
    >
      <div className="dm-chassis">
        <span className="dm-cheek" data-side="left" aria-hidden="true" />
        <span className="dm-cheek" data-side="right" aria-hidden="true" />
        <div className="dm-panel">
          <Screws />
          <section className="dm-head">
            <div className="dm-brand">
              <span className="dm-logo" aria-hidden="true">
                HM<i>-</i>16
              </span>
              <span className="dm-model" aria-hidden="true">
                Rhythm Composer <em>Computer controlled</em>
              </span>
              <span className="dm-agent-lamp" aria-hidden="true">
                <span className="dm-led" /> Agent
              </span>
            </div>

            <div className="dm-screen">
              <Display3D engine={engine} getStep={getStep} />
              <div className="dm-hud" aria-hidden="true">
                <span className="dm-hud-cell">
                  <small>Tempo</small>
                  <b ref={(el) => void (hud.current.tempo = el)}>120</b>
                </span>
                <span className="dm-hud-cell">
                  <small>Pattern</small>
                  <b>{bank}</b>
                </span>
                <span className="dm-hud-cell">
                  <small>Step</small>
                  <b ref={(el) => void (hud.current.step = el)}>--</b>
                </span>
                <span className="dm-hud-cell">
                  <small>Swing</small>
                  <b ref={(el) => void (hud.current.swing = el)}>0</b>
                </span>
              </div>
              {audioOff && <span className="dm-hud-alert">Tap the machine to turn on sound</span>}
              <span className="dm-glass" aria-hidden="true" />
            </div>

            <div className="dm-transport">
              <div className="dm-play-wrap" ref={playRef}>
                <Toggle
                  aria-label="Play"
                  pressed={playing}
                  onPressedChange={(next, details) => {
                    if (next) engine.start();
                    else engine.stop();
                    setPlaying(next);
                    setAudioOff(next && engine.suspended);
                    if (details.source === "agent") flashPlay();
                  }}
                  className="dm-play"
                >
                  <span className="dm-play-icon" aria-hidden="true" />
                  <span className="dm-play-text" aria-hidden="true">{playing ? "Stop" : "Start"}</span>
                  <span className="dm-led" aria-hidden="true" />
                </Toggle>
              </div>
              <div className="dm-bank" ref={bankRef}>
                <span className="dm-print" aria-hidden="true">Pattern</span>
                <SegmentedControl
                  aria-label="Pattern"
                  value={bank}
                  onValueChange={(next, details) => {
                    if (next) setBank(next as Bank);
                    if (details.source === "agent") flashBank();
                  }}
                  className="dm-seg"
                >
                  <SegmentedControlIndicator className="dm-seg-indicator" />
                  {BANKS.map((b) => (
                    <SegmentedControlItem key={b} value={b} className="dm-seg-item">
                      {b}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
              </div>
              <Button className="dm-clear" onClick={clear}>
                Clear pattern
              </Button>
            </div>

            <div className="dm-master">
              <Knob
                name="Tempo"
                caption="Tempo"
                min={60}
                max={180}
                defaultValue={engine.tempo}
                format={FMT.bpm}
                onChange={(v) => {
                  engine.tempo = v;
                  setHud("tempo", String(Math.round(v)));
                }}
                size="lg"
              />
              <Knob
                name="Swing"
                caption="Swing"
                min={0}
                max={75}
                defaultValue={engine.swing}
                format={FMT.percent}
                onChange={(v) => {
                  engine.swing = v;
                  setHud("swing", String(Math.round(v)));
                }}
              />
              <Knob name="Master volume" caption="Volume" min={0} max={100} defaultValue={engine.master} format={FMT.percent} onChange={(v) => engine.setMaster(v)} />
            </div>
          </section>

          <section className="dm-voices">
            {VOICES.map((v) => (
              <VoiceStrip key={v.id} engine={engine} id={v.id} name={v.name} short={v.short} />
            ))}
          </section>

          <section className="dm-seq">
            <div className="dm-seq-scroll">
              <div className="dm-ruler" aria-hidden="true">
                <span className="dm-row-label" />
                <div className="dm-ruler-steps">
                  {STEPS.map((s) => (
                    <span key={s} data-step={s} data-beat={Math.floor((Number(s) - 1) / 4)}>
                      <i className="dm-ruler-led" />
                      {s}
                    </span>
                  ))}
                </div>
              </div>
              {VOICES.map((v) => (
                <StepRow key={v.id} name={v.name} short={v.short} value={current.steps[v.id]} onChange={(next) => setSteps(v.id, next)} />
              ))}
            </div>
          </section>

          <section className="dm-bass">
            <div className="dm-bass-panel">
              <span className="dm-bass-title" aria-hidden="true">
                <b>Bass</b> mono synth
              </span>
              <div className="dm-bass-knobs">
                <Knob name="Bass cutoff" caption="Cutoff" min={0} max={100} defaultValue={engine.bass.cutoff} format={FMT.cutoff} onChange={(v) => (engine.bass.cutoff = v)} />
                <Knob name="Bass resonance" caption="Reso" min={0} max={100} defaultValue={engine.bass.resonance} format={FMT.percent} onChange={(v) => (engine.bass.resonance = v)} />
                <Knob name="Bass decay" caption="Decay" min={0} max={100} defaultValue={engine.bass.decay} format={FMT.percent} onChange={(v) => (engine.bass.decay = v)} />
                <Knob name="Bass level" caption="Level" min={0} max={100} defaultValue={engine.bass.level} format={FMT.percent} onChange={(v) => (engine.bass.level = v)} />
              </div>
            </div>
            <div className="dm-notes-scroll">
              <div className="dm-notes">
                {current.bass.map((note, i) => (
                  <BassStep key={STEPS[i]} step={i + 1} value={note} onChange={(v) => setNote(i, v)} />
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
