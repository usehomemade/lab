import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DemoMeta } from "../../lab";
import { Fader, Key, Knob, Leds, Readout, Transport, VuMeter, vuAngle, type Source } from "./controls";
import { createDeck, type Deck } from "./deck3d";
import { LOOP, MixerEngine, STEP } from "./engine";
import {
  CHANNELS,
  type ChannelDef,
  type ChannelId,
  type Master,
  type Strip,
  RANGES,
  audible,
  badMix,
  channelLevel,
  formatDb,
  formatPan,
  masterEstimate,
  scoreMix,
} from "./model";
import { Textarea } from "@ui-sdk/react/textarea";
import "./mixer.css";

export const meta: DemoMeta = {
  id: "mixer",
  title: "Tape studio mixer",
  blurb: "An eight-channel analog desk and tape machine playing a song that starts out badly mixed, for an AI to fix by ear and by meter.",
  accent: "#f2a93b",
  agentGoal: "Press Play, then turn this muddy, lopsided mix into a clean, punchy, radio-ready one. Get the Mix score above 90 without muting anything.",
  agentInstructions: [
    "You are the engineer at an 8-channel analog mixing desk with a tape machine. The channels are Kick, Snare, Hats, Bass, Keys, Lead, Vocal and Sweep (a noise riser).",
    "Transport buttons: Play, Stop, Rewind. Press Play first so the song loops while you work.",
    "Per channel <Name>: '<Name> gain' (input trim, -12 to +12 dB), '<Name> high EQ' (shelf at 6 kHz), '<Name> mid EQ' (bell at 900 Hz), '<Name> low EQ' (shelf at 160 Hz), each -12 to +12 dB with 0 flat; '<Name> reverb send' (0 to 100 %); '<Name> pan' (-100 hard left, 0 center, +100 hard right); 'Mute <Name>' and 'Solo <Name>' toggles; '<Name> fader' (-40 to +10 dB, 0 is unity). Read-only meters: '<Name> level' (estimated channel level in dBFS).",
    "Master section: 'Master fader' (-40 to +6 dB), 'Reverb return' (0 to 100 %), 'Tape drive' (saturation, 0 to 100 %), 'Compressor threshold' (-40 to 0 dB), 'Compressor ratio' (1 to 20). Read-only meters: 'Master level' (dBFS), 'Gain reduction' (dB) and 'Mix score' (0 to 100).",
    "A great mix: Kick and Snare loudest and punchy, Bass just under the kick, Vocal clear on top, Lead a little under the vocal, Keys about 6 dB under, Hats about 8 dB under, Sweep quiet in the background. Kick, Snare, Bass and Vocal panned center; spread Hats, Keys, Lead and Sweep between 20 and 60 left or right, balancing both sides. Cut low EQ on everything except Kick and Bass to remove mud; never boost high EQ past +5. Little or no reverb on Kick and Bass, 15 to 45 % on Snare, Vocal, Lead and Keys, Reverb return 30 to 60 %. Tape drive 10 to 40 %. Compressor ratio 2 to 4 with threshold set for 2 to 6 dB of gain reduction. Master level between -20 and -12 dB. Nothing muted or soloed at the end.",
    "Values are plain numbers in the units above (for example setValue 0 on 'Kick high EQ', setValue -8 on 'Hats fader', setValue 30 on 'Keys pan'). Pass them in setValue args as numbers.",
    "Timing: one model turn takes about 1 to 2 seconds and each move can wait at most 4 seconds. Send 4 to 10 moves per turn with short waits of 300 to 800 ms between them so the visitor can hear and see each change, and keep the music playing the whole time.",
    "Feedback: after each batch read 'Mix score', 'Mix notes' (the biggest problems, in plain words), each '<Name> level', 'Master level' and 'Gain reduction'. Mix notes lists what to fix next.",
    "Work like a person: fix the biggest problem first (the Vocal is muted and buried, the master is clipping and over-compressed), move a few controls per batch, then read the Mix score and levels again. The score rises as you fix balance, mud, stereo, space and master level.",
  ].join("\n"),
};

type StripKey = Exclude<keyof Strip, "mute" | "solo">;
type OnStrip = (id: ChannelId, key: keyof Strip, value: number | boolean, source: Source) => void;

const ChannelStrip = memo(function ChannelStrip({
  ch,
  index,
  s,
  level,
  live,
  flash,
  onChange,
  meterRef,
}: {
  ch: ChannelDef;
  index: number;
  s: Strip;
  level: number;
  live: boolean;
  flash: string;
  onChange: OnStrip;
  meterRef: (el: HTMLDivElement | null) => void;
}) {
  const f = (k: string) => flash.includes(`|${k}|`);
  const knob = (key: StripKey, label: string, short: string, color: string, bipolar: boolean, format: (v: number) => string, range: { min: number; max: number; step: number } = RANGES.eq) => (
    <Knob
      label={`${ch.name} ${label}`}
      short={short}
      value={s[key] as number}
      range={range}
      color={color}
      bipolar={bipolar}
      format={format}
      agent={f(key)}
      onChange={(v, src) => onChange(ch.id, key, v, src)}
    />
  );
  const dbf = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`;
  const pct = (v: number) => `${Math.round(v)} %`;
  return (
    <div className="mixer-strip" data-live={live ? "" : undefined} style={{ "--ch": ch.color } as React.CSSProperties}>
      <div className="mixer-scribble">
        <span className="mixer-scribble-num">{index + 1}</span>
        <span className="mixer-scribble-name">{ch.name}</span>
      </div>
      <div className="mixer-knobs">
        {knob("gain", "gain", "Gain", "#e0463c", true, dbf, RANGES.gain)}
        {knob("send", "reverb send", "Rev", "#e9b949", false, pct, RANGES.send)}
        <div className="mixer-eq">
          {knob("high", "high EQ", "HF", "#5aa8ff", true, dbf)}
          {knob("mid", "mid EQ", "MF", "#59d18b", true, dbf)}
          {knob("low", "low EQ", "LF", "#c98a4b", true, dbf)}
          {knob("pan", "pan", "Pan", "#d8dbe0", true, formatPan, RANGES.pan)}
        </div>
      </div>
      <div className="mixer-keys">
        <Key label={`Mute ${ch.name}`} text="M" tone="mute" pressed={s.mute} agent={f("mute")} onChange={(p, src) => onChange(ch.id, "mute", p, src)} />
        <Key label={`Solo ${ch.name}`} text="S" tone="solo" pressed={s.solo} agent={f("solo")} onChange={(p, src) => onChange(ch.id, "solo", p, src)} />
      </div>
      <div className="mixer-fader-bay">
        <Fader label={`${ch.name} fader`} value={s.fader} range={RANGES.fader} color={ch.color} agent={f("fader")} onChange={(v, src) => onChange(ch.id, "fader", v, src)} />
        <Leds meterRef={meterRef} />
      </div>
      <Readout label={`${ch.name} level`} value={Math.max(-60, Math.round(level * 10) / 10)} min={-60} max={0} format={formatDb} />
    </div>
  );
});

function useLite() {
  const [lite] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 720px), (pointer: coarse)").matches);
  return lite;
}

export default function Demo() {
  const [mix, setMix] = useState(badMix);
  const [flashes, setFlashes] = useState<Record<string, number>>({});
  const [mode, setMode] = useState<"play" | "stop" | "rewind">("stop");
  const [agentAt, setAgentAt] = useState(0);
  const engine = useMemo(() => new MixerEngine(), []);
  const lastAgent = useRef(0);
  const lite = useLite();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const leds = useRef<(HTMLDivElement | null)[]>([]);
  const vuL = useRef<SVGGElement | null>(null);
  const vuR = useRef<SVGGElement | null>(null);
  const grLeds = useRef<HTMLDivElement | null>(null);
  const counter = useRef<HTMLSpanElement | null>(null);
  const barBeat = useRef<HTMLSpanElement | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const flash = useCallback((key: string) => {
    const now = Date.now();
    lastAgent.current = now;
    setAgentAt(now);
    setFlashes((f) => ({ ...f, [key]: now }));
    window.setTimeout(() => {
      setFlashes((f) => {
        if (f[key] !== now) return f;
        const n = { ...f };
        delete n[key];
        return n;
      });
    }, 1400);
  }, []);

  const onStrip = useCallback<OnStrip>(
    (id, key, value, source) => {
      setMix((m) => ({ ...m, strips: { ...m.strips, [id]: { ...m.strips[id], [key]: value } } }));
      if (source === "agent") flash(`${id}.${key}`);
    },
    [flash]
  );
  const onMaster = useCallback(
    (key: keyof Master, value: number, source: Source) => {
      setMix((m) => ({ ...m, master: { ...m.master, [key]: value } }));
      if (source === "agent") flash(`master.${key}`);
    },
    [flash]
  );

  useEffect(() => {
    engine.apply(mix, true, Date.now() - lastAgent.current < 500);
  }, [mix, engine]);

  useEffect(() => {
    void engine.calibrate();
    return () => engine.dispose();
  }, [engine]);

  useEffect(() => {
    const onGesture = () => engine.unlock();
    window.addEventListener("lab:user-gesture", onGesture);
    return () => window.removeEventListener("lab:user-gesture", onGesture);
  }, [engine]);

  const score = useMemo(() => scoreMix(mix), [mix]);
  const est = useMemo(() => masterEstimate(mix), [mix]);
  const levels = useMemo(() => CHANNELS.map((ch) => (audible(mix, ch.id) ? channelLevel(mix, ch) : -60)), [mix]);
  const estRef = useRef(est);
  estRef.current = est;

  useEffect(() => {
    let deck: Deck | null = null;
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        deck = createDeck(canvas, { lite });
      } catch {
        deck = null;
      }
    }
    const ro = new ResizeObserver(() => deck?.resize());
    if (canvas) ro.observe(canvas);
    const sm = { ch: CHANNELS.map(() => 0), pk: CHANNELS.map(() => 0), pt: CHANNELS.map(() => 0), l: 0, r: 0, gr: 0, fill: 0 };
    let last = performance.now();
    let raf = 0;
    const seg = (v: number) => Math.max(0, Math.min(1, (20 * Math.log10(Math.max(v, 1e-5)) + 48) / 51));
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const m = engine.read();
      const md = modeRef.current;
      m.channels.forEach((p, i) => {
        const t = seg(p);
        sm.ch[i] = t > sm.ch[i] ? t : Math.max(t, sm.ch[i] - dt * 1.6);
        if (sm.ch[i] >= sm.pk[i]) {
          sm.pk[i] = sm.ch[i];
          sm.pt[i] = now;
        } else if (now - sm.pt[i] > 900) sm.pk[i] = Math.max(sm.ch[i], sm.pk[i] - dt * 0.8);
      });
      const mt = [seg(m.left), seg(m.right)];
      const lv = leds.current;
      for (let i = 0; i < 10; i++) {
        const el = lv[i];
        if (!el) continue;
        const v = i < 8 ? sm.ch[i] : mt[i - 8];
        el.style.setProperty("--lvl", v.toFixed(3));
        if (i < 8) el.style.setProperty("--pk", sm.pk[i].toFixed(3));
        else el.style.setProperty("--pk", v.toFixed(3));
      }
      const k = 1 - Math.exp(-dt / 0.15);
      sm.l += (m.left - sm.l) * k;
      sm.r += (m.right - sm.r) * k;
      if (vuL.current) vuL.current.style.transform = `rotate(${vuAngle(sm.l * 1.25)}deg)`;
      if (vuR.current) vuR.current.style.transform = `rotate(${vuAngle(sm.r * 1.25)}deg)`;
      const grTarget = md === "play" ? Math.max(m.reduction, 0) : 0;
      sm.gr += (grTarget - sm.gr) * (1 - Math.exp(-dt / 0.08));
      grLeds.current?.style.setProperty("--lvl", Math.min(1, sm.gr / 20).toFixed(3));
      const pos = m.position;
      const targetFill = pos / LOOP;
      sm.fill = md === "rewind" ? Math.max(0, sm.fill - dt * 1.6) : targetFill;
      if (counter.current) {
        const mm = Math.floor(pos / 60);
        const ss = Math.floor(pos % 60);
        const cs = Math.floor((pos * 100) % 100);
        counter.current.textContent = `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
      }
      if (barBeat.current) {
        const st = Math.floor(pos / STEP);
        barBeat.current.textContent = `${Math.floor(st / 16) + 1}.${Math.floor((st % 16) / 4) + 1}`;
      }
      deck?.frame(dt, { speed: md === "play" ? -0.95 : md === "rewind" ? 9 : 0, fill: Math.round(sm.fill * 400) / 400, mode: md });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      deck?.dispose();
    };
  }, [engine, lite]);

  const transport = {
    play: (src: Source) => {
      if (src === "agent") flash("play");
      setMode("play");
      void engine.play();
    },
    stop: (src: Source) => {
      if (src === "agent") flash("stop");
      engine.stop();
      setMode("stop");
    },
    rewind: (src: Source) => {
      if (src === "agent") flash("rewind");
      const was = engine.rewind();
      setMode("rewind");
      window.setTimeout(() => {
        if (was) {
          void engine.play();
          setMode("play");
        } else setMode("stop");
      }, 650);
    },
  };

  const flashKeys = (id: string) =>
    "|" +
    Object.keys(flashes)
      .filter((k) => k.startsWith(id + "."))
      .map((k) => k.slice(id.length + 1))
      .join("|") +
    "|";
  const mf = (k: string) => k in flashes;
  const agentLit = Date.now() - agentAt < 1400;
  const pct = (v: number) => `${Math.round(v)} %`;
  const scoreTone = score.total >= 90 ? "great" : score.total >= 70 ? "good" : score.total >= 45 ? "fair" : "poor";

  return (
    <div className="mixer-root" data-mode={mode}>
      <section className="mixer-top">
        <div className="mixer-deck">
          <div className="mixer-deck-stage">
            <canvas ref={canvasRef} className="mixer-deck-canvas" aria-hidden="true" />
          </div>
          <div className="mixer-deck-strip">
            <div className="mixer-lcd mixer-counter" aria-hidden="true">
              <span className="mixer-lcd-ghost">88:88.88</span>
              <span ref={counter}>00:00.00</span>
              <small>
                BAR <span ref={barBeat}>1.1</span>
              </small>
            </div>
            <div className="mixer-transport" role="group" aria-label="Tape transport">
              <Transport label="Rewind" icon={<svg viewBox="0 0 24 24"><path d="M11 6 3 12l8 6zM21 6l-8 6 8 6z" /></svg>} onPress={transport.rewind} lit={mode === "rewind"} agent={mf("rewind")} />
              <Transport label="Stop" icon={<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1" /></svg>} onPress={transport.stop} lit={mode === "stop"} agent={mf("stop")} />
              <Transport label="Play" icon={<svg viewBox="0 0 24 24"><path d="M7 5v14l12-7z" /></svg>} onPress={transport.play} lit={mode === "play"} agent={mf("play")} />
            </div>
          </div>
        </div>
        <div className="mixer-bridge">
          <div className="mixer-vus">
            <VuMeter label="LEFT" needleRef={(el) => (vuL.current = el)} />
            <VuMeter label="RIGHT" needleRef={(el) => (vuR.current = el)} />
          </div>
          <div className="mixer-scorecard" data-tone={scoreTone}>
            <div className="mixer-score-head">
              <div className="mixer-lcd mixer-score-lcd" aria-hidden="true">
                <span className="mixer-lcd-ghost">888</span>
                <span>{String(score.total).padStart(3, " ")}</span>
              </div>
              <div className="mixer-score-side">
                <span className="mixer-score-title">Mix score</span>
                <Readout className="mixer-score-meter" label="Mix score" value={score.total} min={0} max={100} format={(v) => `${Math.round(v)} of 100`} />
              </div>
              <span className="mixer-agent-lamp" data-on={agentLit ? "" : undefined}>
                <i aria-hidden="true" />
                Agent
              </span>
            </div>
            <Textarea
              className="mixer-notes"
              aria-label="Mix notes"
              readOnly
              rows={4}
              value={(score.notes.length ? score.notes.slice(0, 4).map((n) => n.text) : ["Sounds like a record. Nothing left to fix."]).join("\n")}
            />
          </div>
        </div>
      </section>

      <section className="mixer-desk" aria-label="Mixing desk">
        <div className="mixer-cheek" aria-hidden="true" />
        <div className="mixer-surface">
          <div className="mixer-bank-hint" aria-hidden="true">
            <span>◂</span> Channels 1–8 · slide sideways <span>▸</span>
          </div>
          <div className="mixer-strips">
            {CHANNELS.map((ch, i) => (
              <ChannelStrip
                key={ch.id}
                ch={ch}
                index={i}
                s={mix.strips[ch.id]}
                level={levels[i]}
                live={mode === "play" && audible(mix, ch.id)}
                flash={flashKeys(ch.id)}
                onChange={onStrip}
                meterRef={(el) => (leds.current[i] = el)}
              />
            ))}
          </div>
          <div className="mixer-master">
            <div className="mixer-master-head">
              <span>Master</span>
              <i className="mixer-screw" aria-hidden="true" />
            </div>
            <div className="mixer-master-knobs">
              <Knob label="Compressor threshold" short="Thresh" size="lg" value={mix.master.threshold} range={RANGES.threshold} color="#f2a93b" format={(v) => `${v.toFixed(1)} dB`} agent={mf("master.threshold")} reset={-18} onChange={(v, s) => onMaster("threshold", v, s)} />
              <Knob label="Compressor ratio" short="Ratio" size="lg" value={mix.master.ratio} range={RANGES.ratio} color="#f2a93b" format={(v) => `${v.toFixed(1)}:1`} agent={mf("master.ratio")} reset={3} onChange={(v, s) => onMaster("ratio", v, s)} />
              <Knob label="Tape drive" short="Drive" size="lg" value={mix.master.drive} range={RANGES.drive} color="#e0463c" format={pct} agent={mf("master.drive")} reset={25} onChange={(v, s) => onMaster("drive", v, s)} />
              <Knob label="Reverb return" short="Return" size="lg" value={mix.master.reverb} range={RANGES.reverb} color="#e9b949" format={pct} agent={mf("master.reverb")} reset={40} onChange={(v, s) => onMaster("reverb", v, s)} />
            </div>
            <div className="mixer-gr">
              <span className="mixer-gr-title" aria-hidden="true">GR</span>
              <div className="mixer-gr-leds" ref={grLeds} aria-hidden="true">
                {Array.from({ length: 12 }, (_, i) => (
                  <i key={i} style={{ "--i": i } as React.CSSProperties} />
                ))}
              </div>
              <Readout label="Gain reduction" value={Math.round(est.reduction * 10) / 10} min={0} max={30} format={(v) => `${v.toFixed(1)} dB`} />
            </div>
            <div className="mixer-fader-bay mixer-master-bay">
              <Leds meterRef={(el) => (leds.current[8] = el)} />
              <Fader master label="Master fader" value={mix.master.fader} range={RANGES.masterFader} color="#f4f1ea" agent={mf("master.fader")} onChange={(v, s) => onMaster("fader", v, s)} />
              <Leds meterRef={(el) => (leds.current[9] = el)} />
            </div>
            <Readout label="Master level" value={Math.round(est.level * 10) / 10} min={-60} max={6} format={formatDb} />
          </div>
        </div>
        <div className="mixer-cheek" aria-hidden="true" />
      </section>
    </div>
  );
}
