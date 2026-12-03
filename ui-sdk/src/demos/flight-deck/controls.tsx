import { Button } from "@ui-sdk/react/button";
import {
  createSliderController,
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Toggle } from "@ui-sdk/react/toggle";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

type Source = { source?: string };

export function useAgentFlash() {
  const [on, setOn] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  const flash = useCallback((details?: Source) => {
    if (details?.source !== "agent") return;
    setOn((n) => n + 1);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOn(0), 1400);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [on > 0 ? `a${on % 2}` : undefined, flash] as const;
}

type LeverProps = {
  label: string;
  placard: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  marks: { value: number; label: string }[];
  variant: "throttle" | "flaps" | "trim" | "pitch" | "roll";
  orientation?: "vertical" | "horizontal";
};

export function Lever({ label, placard, value, min, max, step, format, onChange, marks, variant, orientation = "vertical" }: LeverProps) {
  const [agent, flash] = useAgentFlash();
  return (
    <div className={`fd-lever fd-lever--${variant} fd-lever--${orientation}`} data-agent={agent}>
      <Slider
        className="fd-lever-slider"
        orientation={orientation}
        value={value}
        min={min}
        max={max}
        step={step}
        largeStep={step * 5}
        format={format}
        onValueChange={(v, d) => {
          onChange(v as number);
          flash(d);
        }}
      >
        <div className="fd-lever-gate" aria-hidden="true">
          {marks.map((m) => (
            <span
              key={m.value}
              className="fd-lever-mark"
              data-active={Math.abs(m.value - value) < step / 2 || undefined}
              style={{ [orientation === "vertical" ? "bottom" : "left"]: `${((m.value - min) / (max - min)) * 100}%` }}
            >
              <i />
              <b>{m.label}</b>
            </span>
          ))}
        </div>
        <SliderControl className="fd-lever-control">
          <SliderTrack className="fd-lever-track">
            <SliderIndicator className="fd-lever-fill" />
            <SliderThumb className="fd-lever-thumb" aria-label={label}>
              <span className="fd-lever-knob" aria-hidden="true" />
            </SliderThumb>
          </SliderTrack>
        </SliderControl>
      </Slider>
      <div className="fd-placard">
        <span>{placard}</span>
        <output className="fd-placard-value">{format(value)}</output>
      </div>
    </div>
  );
}

type KnobProps = {
  label: string;
  caption: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  sweep?: number;
  dragRange?: number;
  lit: boolean;
  active: boolean;
};

export function Knob({ label, caption, value, min, max, step, format, onChange, sweep = 300, dragRange = 220, lit, active }: KnobProps) {
  const [agent, flash] = useAgentFlash();
  const [ctrl] = useState(() => createSliderController());
  const face = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; v: number } | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    const el = face.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dir = e.deltaY > 0 ? -1 : 1;
      ctrl.setValue(valueRef.current + dir * step * (e.shiftKey ? 10 : 1), { reason: "step-key", event: e });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [ctrl, step]);

  const frac = (value - min) / (max - min);
  const angle = sweep >= 360 ? frac * 360 : -sweep / 2 + frac * sweep;

  return (
    <div className="fd-knob" data-agent={agent} data-lit={lit || undefined}>
      <div className="fd-knob-lcd" data-active={active || undefined} aria-hidden="true">
        <span>{caption}</span>
        <b>{lit ? format(value) : ""}</b>
      </div>
      <Slider
        className="fd-knob-slider"
        value={value}
        min={min}
        max={max}
        step={step}
        largeStep={step * 10}
        format={format}
        controller={ctrl}
        onValueChange={(v, d) => {
          onChange(v as number);
          flash(d);
        }}
      >
        <div
          ref={face}
          className="fd-knob-body"
          aria-hidden="true"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, v: valueRef.current };
            ctrl.focus();
            e.preventDefault();
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const delta = (d.y - e.clientY + (e.clientX - d.x)) / dragRange;
            ctrl.setValue(d.v + delta * (max - min), { reason: "drag", event: e.nativeEvent });
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <div className="fd-knob-skirt" />
          <div className="fd-knob-cap" style={{ transform: `rotate(${angle}deg)` }}>
            <i className="fd-knob-pointer" />
          </div>
        </div>
        <SliderControl className="fd-sr">
          <SliderTrack>
            <SliderThumb aria-label={label} />
          </SliderTrack>
        </SliderControl>
      </Slider>
    </div>
  );
}

export function Rocker({ label, checked, onChange, tone = "white" }: { label: string; checked: boolean; onChange: (v: boolean) => void; tone?: "white" | "red" | "amber" }) {
  const [agent, flash] = useAgentFlash();
  return (
    <label className={`fd-rocker fd-rocker--${tone}`} data-agent={agent}>
      <Switch
        className="fd-rocker-switch"
        checked={checked}
        onCheckedChange={(v, d) => {
          onChange(v);
          flash(d);
        }}
      >
        <SwitchThumb className="fd-rocker-paddle" />
      </Switch>
      <span className="fd-rocker-label">{label}</span>
    </label>
  );
}

export function GearLever({ checked, onChange, lights }: { checked: boolean; onChange: (v: boolean) => void; lights: ReactNode }) {
  const [agent, flash] = useAgentFlash();
  return (
    <div className="fd-gear" data-agent={agent}>
      <div className="fd-gear-lights" aria-hidden="true">
        {lights}
      </div>
      <label className="fd-gear-label">
        <Switch
          className="fd-gear-switch"
          checked={checked}
          onCheckedChange={(v, d) => {
            onChange(v);
            flash(d);
          }}
        >
          <SwitchThumb className="fd-gear-handle">
            <span className="fd-gear-wheel" />
          </SwitchThumb>
        </Switch>
        <span className="fd-gear-text">Landing gear</span>
      </label>
      <div className="fd-gear-legend" aria-hidden="true">
        <span>UP</span>
        <span>DOWN</span>
      </div>
    </div>
  );
}

export function ModeKey({ label, text, pressed, onChange, disabled }: { label: string; text: string; pressed: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const [agent, flash] = useAgentFlash();
  return (
    <Toggle
      className="fd-key"
      data-agent={agent}
      aria-label={label}
      pressed={pressed}
      disabled={disabled}
      onPressedChange={(v, d) => {
        onChange(v);
        flash(d);
      }}
    >
      <i className="fd-key-led" aria-hidden="true" />
      <span aria-hidden="true">{text}</span>
    </Toggle>
  );
}

export function PanelButton({ label, children, onPress, tone }: { label: string; children: ReactNode; onPress: () => void; tone?: "red" }) {
  return (
    <Button className={`fd-button${tone ? ` fd-button--${tone}` : ""}`} aria-label={label} onClick={onPress}>
      {children}
    </Button>
  );
}
