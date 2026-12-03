import { Button } from "@ui-sdk/react/button";
import { Meter, MeterIndicator, MeterTrack, MeterValue } from "@ui-sdk/react/meter";
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack, SliderValue } from "@ui-sdk/react/slider";
import { Toggle } from "@ui-sdk/react/toggle";
import { type CSSProperties, type ReactNode, type Ref, useRef } from "react";

export type Source = string | undefined;
export type OnValue = (value: number, source: Source) => void;

type Range = { min: number; max: number; step: number };

const SWEEP = 270;

export function Knob({
  label,
  short,
  value,
  range,
  onChange,
  format,
  color,
  bipolar,
  agent,
  size = "md",
  reset = 0,
}: {
  label: string;
  short: string;
  value: number;
  range: Range;
  onChange: OnValue;
  format: (v: number) => string;
  color: string;
  bipolar?: boolean;
  agent?: boolean;
  size?: "sm" | "md" | "lg";
  reset?: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; v: number } | null>(null);
  const t = (value - range.min) / (range.max - range.min);
  const angle = -SWEEP / 2 + t * SWEEP;
  const zero = bipolar ? 0.5 : 0;
  const a0 = Math.min(zero, t);
  const a1 = Math.max(zero, t);
  const snap = (v: number) => {
    const s = Math.round((v - range.min) / range.step) * range.step + range.min;
    return Math.min(range.max, Math.max(range.min, Number(s.toFixed(4))));
  };
  const focusThumb = () => root.current?.querySelector<HTMLInputElement>("input[type=range]")?.focus({ preventScroll: true });
  return (
    <Slider
      ref={root as Ref<HTMLDivElement>}
      className="mixer-knob"
      data-size={size}
      data-agent={agent ? "" : undefined}
      orientation="vertical"
      value={value}
      min={range.min}
      max={range.max}
      step={range.step}
      format={format}
      onValueChange={(v, d) => onChange(v as number, d.source)}
      style={{ "--k": color, "--a": `${angle}deg`, "--a0": a0, "--a1": a1 } as CSSProperties}
    >
      <div
        className="mixer-knob-body"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { y: e.clientY, v: value };
          focusThumb();
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const px = e.shiftKey ? 600 : 160;
          const next = drag.current.v + ((drag.current.y - e.clientY) / px) * (range.max - range.min);
          const s = snap(next);
          if (s !== value) onChange(s, e.pointerType);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onDoubleClick={() => onChange(reset, "mouse")}
        onWheel={(e) => {
          if (document.activeElement !== root.current?.querySelector("input")) return;
          onChange(snap(value - Math.sign(e.deltaY) * range.step), "mouse");
        }}
      >
        <svg className="mixer-knob-scale" viewBox="0 0 100 100" aria-hidden="true">
          <circle className="mixer-knob-arc-bg" cx="50" cy="50" r="44" pathLength="360" />
          <circle
            className="mixer-knob-arc"
            cx="50"
            cy="50"
            r="44"
            pathLength="360"
            style={{
              strokeDasharray: `${(a1 - a0) * SWEEP} 360`,
              strokeDashoffset: `${-(a0 * SWEEP)}`,
            }}
          />
          {Array.from({ length: 11 }, (_, i) => {
            const a = ((-SWEEP / 2 + (i / 10) * SWEEP - 90) * Math.PI) / 180;
            return (
              <line
                key={i}
                x1={50 + Math.cos(a) * 47}
                y1={50 + Math.sin(a) * 47}
                x2={50 + Math.cos(a) * 50}
                y2={50 + Math.sin(a) * 50}
                className={i === 0 || i === 10 || (bipolar && i === 5) ? "mixer-tick mixer-tick-major" : "mixer-tick"}
              />
            );
          })}
        </svg>
        <div className="mixer-knob-skirt">
          <div className="mixer-knob-cap">
            <i className="mixer-knob-pointer" />
          </div>
        </div>
        <SliderValue className="mixer-knob-readout" />
      </div>
      <SliderControl className="mixer-knob-control">
        <SliderTrack className="mixer-knob-track">
          <SliderIndicator />
          <SliderThumb className="mixer-knob-thumb" aria-label={label} />
        </SliderTrack>
      </SliderControl>
      <span className="mixer-legend" aria-hidden="true">
        {short}
      </span>
    </Slider>
  );
}

const FADER_MARKS = [10, 5, 0, -5, -10, -20, -30, -40];

export function Fader({
  label,
  value,
  range,
  onChange,
  agent,
  color,
  children,
  master,
}: {
  label: string;
  value: number;
  range: Range;
  onChange: OnValue;
  agent?: boolean;
  color: string;
  children?: ReactNode;
  master?: boolean;
}) {
  const pos = (v: number) => ((v - range.min) / (range.max - range.min)) * 100;
  return (
    <Slider
      className="mixer-fader"
      data-master={master ? "" : undefined}
      data-agent={agent ? "" : undefined}
      orientation="vertical"
      thumbAlignment="edge"
      value={value}
      min={range.min}
      max={range.max}
      step={range.step}
      largeStep={3}
      format={(v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`}
      onValueChange={(v, d) => onChange(v as number, d.source)}
      style={{ "--k": color } as CSSProperties}
    >
      <div className="mixer-fader-scale" aria-hidden="true">
        {FADER_MARKS.filter((m) => m <= range.max && m >= range.min).map((m) => (
          <span key={m} style={{ bottom: `calc(${pos(m)}% * (1 - 46 / var(--fh)) + 23px)` } as CSSProperties} data-zero={m === 0 ? "" : undefined}>
            {m > 0 ? `+${m}` : m === -40 ? "∞" : m}
          </span>
        ))}
      </div>
      <SliderControl className="mixer-fader-control">
        <SliderTrack className="mixer-fader-track">
          <SliderIndicator className="mixer-fader-fill" />
          <SliderThumb className="mixer-fader-cap" aria-label={label}>
            <i />
          </SliderThumb>
        </SliderTrack>
      </SliderControl>
      {children}
    </Slider>
  );
}

export function Key({
  label,
  text,
  pressed,
  onChange,
  tone,
  agent,
}: {
  label: string;
  text: string;
  pressed: boolean;
  onChange: (p: boolean, s: Source) => void;
  tone: "mute" | "solo";
  agent?: boolean;
}) {
  return (
    <Toggle
      className="mixer-key"
      data-tone={tone}
      data-agent={agent ? "" : undefined}
      aria-label={label}
      pressed={pressed}
      onPressedChange={(p, d) => onChange(p, (d as { source?: string }).source)}
    >
      <span className="mixer-key-lamp" aria-hidden="true" />
      <span aria-hidden="true">{text}</span>
    </Toggle>
  );
}

export function Transport({
  label,
  icon,
  onPress,
  lit,
  agent,
}: {
  label: string;
  icon: ReactNode;
  onPress: (s: Source) => void;
  lit?: boolean;
  agent?: boolean;
}) {
  return (
    <Button
      className="mixer-transport-key"
      data-lit={lit ? "" : undefined}
      data-agent={agent ? "" : undefined}
      onClick={(_e: unknown, d?: { source?: string }) => onPress(d?.source)}
    >
      <span className="mixer-transport-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="mixer-transport-label">{label}</span>
      <span className="mixer-transport-lamp" aria-hidden="true" />
    </Button>
  );
}

export function Readout({
  label,
  value,
  min,
  max,
  format,
  className,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  format: (v: number) => string;
  className?: string;
}) {
  return (
    <Meter className={`mixer-readout ${className ?? ""}`} aria-label={label} value={value} min={min} max={max} format={format}>
      <MeterTrack className="mixer-readout-track">
        <MeterIndicator className="mixer-readout-fill" />
      </MeterTrack>
      <MeterValue className="mixer-readout-value" />
    </Meter>
  );
}

export function Leds({ meterRef, count = 24 }: { meterRef: (el: HTMLDivElement | null) => void; count?: number }) {
  return (
    <div className="mixer-leds" ref={meterRef} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const t = i / (count - 1);
        const zone = t > 0.9 ? "r" : t > 0.72 ? "y" : "g";
        return <i key={i} data-z={zone} style={{ "--i": i } as CSSProperties} />;
      })}
      <b className="mixer-leds-peak" />
    </div>
  );
}

export function VuMeter({ label, needleRef }: { label: string; needleRef: (el: SVGGElement | null) => void }) {
  const ticks = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3];
  const ang = (db: number) => {
    const t = (Math.pow(10, db / 20) - 0.1) / (Math.pow(10, 3 / 20) - 0.1);
    return -48 + Math.max(0, t) * 96;
  };
  return (
    <div className="mixer-vu" aria-hidden="true">
      <div className="mixer-vu-bezel">
        <svg viewBox="0 0 200 120" className="mixer-vu-face">
          <defs>
            <radialGradient id={`vu-glow-${label}`} cx="50%" cy="100%" r="90%">
              <stop offset="0" stopColor="#fff3d0" />
              <stop offset="0.6" stopColor="#f7dc9e" />
              <stop offset="1" stopColor="#d9a95a" />
            </radialGradient>
          </defs>
          <rect width="200" height="120" fill={`url(#vu-glow-${label})`} />
          <path d="M 28 62 A 100 100 0 0 1 172 62" fill="none" stroke="#2b2118" strokeWidth="1" transform="translate(0 0)" />
          <path d="M 138 50 A 100 100 0 0 1 172 62" fill="none" stroke="#c0281c" strokeWidth="4" />
          {ticks.map((d) => {
            const a = ((ang(d) - 90) * Math.PI) / 180;
            const r0 = 82;
            const r1 = d % 5 === 0 || d === 3 || d === -3 ? 92 : 88;
            const cx = 100;
            const cy = 148;
            return (
              <g key={d}>
                <line x1={cx + Math.cos(a) * r0} y1={cy + Math.sin(a) * r0} x2={cx + Math.cos(a) * r1} y2={cy + Math.sin(a) * r1} stroke={d > 0 ? "#c0281c" : "#2b2118"} strokeWidth="1.3" />
                <text x={cx + Math.cos(a) * 101} y={cy + Math.sin(a) * 101 + 3} fontSize="8.5" textAnchor="middle" fill={d > 0 ? "#c0281c" : "#2b2118"} fontFamily="ui-sans-serif, system-ui" fontWeight="600">
                  {Math.abs(d)}
                </text>
              </g>
            );
          })}
          <text x="100" y="96" fontSize="15" textAnchor="middle" fill="#2b2118" fontFamily="Georgia, 'Times New Roman', serif" fontStyle="italic">
            VU
          </text>
          <text x="100" y="111" fontSize="6.5" textAnchor="middle" fill="#5a4630" fontFamily="ui-sans-serif, system-ui" letterSpacing="2">
            {label}
          </text>
          <g ref={needleRef} style={{ transformOrigin: "100px 148px", transform: "rotate(-48deg)" }}>
            <line x1="100" y1="148" x2="100" y2="52" stroke="#111" strokeWidth="1.4" />
            <line x1="100" y1="148" x2="100" y2="128" stroke="#111" strokeWidth="3" />
          </g>
        </svg>
        <div className="mixer-vu-glass" />
      </div>
    </div>
  );
}

/** Maps a linear peak to a VU needle angle with the face's scale. */
export function vuAngle(peak: number) {
  const t = (peak - 0.1) / (Math.pow(10, 3 / 20) - 0.1);
  return -48 + Math.min(1.08, Math.max(0, t)) * 96;
}
