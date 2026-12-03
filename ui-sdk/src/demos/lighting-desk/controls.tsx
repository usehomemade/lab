"use client";

import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from "@ui-sdk/react/slider";
import { createParts } from "@ui-sdk/react/primitive";
import type { ChangeDetails } from "@ui-sdk/core";
import type { CSSProperties, ReactNode } from "react";
import { knob, type KnobReason } from "./knob";
import s from "./lighting-desk.module.css";

const { Root: KnobRoot } = createParts(knob, { root: "div" });

export type Touch = number | undefined;
/** Marks a control that the agent just moved; alternates so the glow can replay. */
export const touchAttr = (t: Touch) => (t ? (t % 2 ? "a" : "b") : undefined);

const SWEEP = 270;

type KnobProps = {
  label: string;
  short: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  display?: string;
  size?: "lg" | "md" | "sm";
  hue?: boolean;
  bipolar?: boolean;
  ring?: string;
  touch?: Touch;
  onChange: (value: number, details: ChangeDetails<KnobReason>) => void;
};

export function Knob({ label, short, value, min, max, step = 1, unit = "", display, size = "md", hue, bipolar, ring, touch, onChange }: KnobProps) {
  const t = (value - min) / (max - min);
  const angle = -SWEEP / 2 + t * SWEEP;
  const r = 44;
  const arc = (a0: number, a1: number) => {
    const p = (a: number) => {
      const rad = ((a - 90) * Math.PI) / 180;
      return [50 + r * Math.cos(rad), 50 + r * Math.sin(rad)] as const;
    };
    const [x0, y0] = p(a0);
    const [x1, y1] = p(a1);
    const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
    const sweep = a1 > a0 ? 1 : 0;
    return `M ${x0} ${y0} A ${r} ${r} 0 ${large} ${sweep} ${x1} ${y1}`;
  };
  const zero = bipolar ? 0 : -SWEEP / 2;
  const ticks = size === "lg" ? 41 : 25;
  return (
    <div className={s.knobWrap} data-size={size} data-touch={touchAttr(touch)}>
      <KnobRoot
        aria-label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        unit={unit}
        onValueChange={onChange}
        className={s.knob}
        style={{ "--angle": `${angle}deg`, "--ring": ring ?? "var(--ld-led)" } as CSSProperties}
      >
        {hue && <div className={s.hueRing} aria-hidden="true" />}
        <svg className={s.knobScale} viewBox="0 0 100 100" aria-hidden="true">
          {!hue && (
            <>
              <path className={s.arcBase} d={arc(-SWEEP / 2, SWEEP / 2)} />
              {Math.abs(angle - zero) > 0.5 && (
                <path className={s.arcValue} d={angle > zero ? arc(zero, angle) : arc(angle, zero)} />
              )}
            </>
          )}
          {Array.from({ length: ticks }, (_, i) => {
            const a = -SWEEP / 2 + (i / (ticks - 1)) * SWEEP;
            const rad = ((a - 90) * Math.PI) / 180;
            const major = i % (size === "lg" ? 10 : 6) === 0 || i === ticks - 1;
            const r0 = 49.5;
            const r1 = major ? 46.5 : 47.6;
            return (
              <line
                key={i}
                className={major ? s.tickMajor : s.tick}
                x1={50 + r0 * Math.cos(rad)}
                y1={50 + r0 * Math.sin(rad)}
                x2={50 + r1 * Math.cos(rad)}
                y2={50 + r1 * Math.sin(rad)}
              />
            );
          })}
        </svg>
        <div className={s.knobBody} aria-hidden="true">
          <div className={s.knobKnurl} />
          <div className={s.knobCap} />
          <div className={s.knobPointer} />
        </div>
      </KnobRoot>
      <span className={s.knobLabel} aria-hidden="true">{short}</span>
      <span className={s.knobValue} aria-hidden="true">{display ?? `${value}${unit}`}</span>
    </div>
  );
}

type FaderProps = {
  label: string;
  value: number;
  tone?: "white" | "red" | "amber" | "blue";
  touch?: Touch;
  meterRef?: (el: HTMLDivElement | null) => void;
  onChange: (value: number, source: string | undefined) => void;
  children?: ReactNode;
};

const SCALE = [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0];

export function Fader({ label, value, tone = "white", touch, meterRef, onChange, children }: FaderProps) {
  return (
    <div className={s.fader} data-tone={tone} data-touch={touchAttr(touch)}>
      {meterRef && (
        <div className={s.ledMeter} ref={meterRef} aria-hidden="true">
          <i />
        </div>
      )}
      <Slider
        orientation="vertical"
        value={value}
        min={0}
        max={100}
        step={1}
        format={{ style: "unit", unit: "percent" }}
        thumbAlignment="edge"
        onValueChange={(v, details) => onChange(Array.isArray(v) ? v[0]! : v, details.source)}
        className={s.faderSlider}
      >
        <SliderControl className={s.faderControl}>
          <div className={s.faderScale} aria-hidden="true">
            {SCALE.map((n) => (
              <span key={n} data-major={n % 50 === 0 ? "" : undefined}>
                {n % 50 === 0 ? n / 10 : ""}
              </span>
            ))}
          </div>
          <SliderTrack className={s.faderTrack}>
            <SliderIndicator className={s.faderFill} />
            <SliderThumb aria-label={label} className={s.faderCap}>
              <span className={s.capGrip} aria-hidden="true" />
            </SliderThumb>
          </SliderTrack>
        </SliderControl>
      </Slider>
      {children}
    </div>
  );
}
