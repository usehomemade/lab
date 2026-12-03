import { createSliderController, Slider, SliderControl, SliderThumb, SliderTrack } from "@ui-sdk/react/slider";
import { type CSSProperties, type PointerEvent, useRef, useState } from "react";
import { useAgentFlash } from "./use-agent-flash";

type KnobProps = {
  name: string;
  caption: string;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
  size?: "sm" | "md" | "lg";
  bipolar?: boolean;
};

export function Knob({ name, caption, min, max, step = 1, defaultValue, format, onChange, size = "md", bipolar }: KnobProps) {
  const [value, setValue] = useState(defaultValue);
  const [controller] = useState(() => createSliderController<number>());
  const ref = useRef<HTMLDivElement>(null);
  const flash = useAgentFlash(ref);
  const drag = useRef<{ y: number; value: number } | null>(null);

  const percent = (value - min) / (max - min);
  const origin = bipolar ? 0.5 : 0;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { y: event.clientY, value: controller.getValue() };
    ref.current?.setAttribute("data-turning", "");
    controller.focus();
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    const travel = event.shiftKey ? 900 : 220;
    const next = start.value + ((start.y - event.clientY) / travel) * (max - min);
    controller.setValue(Math.min(max, Math.max(min, next)));
  };
  const onPointerUp = () => {
    drag.current = null;
    ref.current?.removeAttribute("data-turning");
  };

  return (
    <div
      ref={ref}
      className="dm-knob"
      data-size={size}
      style={
        {
          "--rot": `${-135 + percent * 270}deg`,
          "--from": `${225 + Math.min(percent, origin) * 270}deg`,
          "--len": `${Math.abs(percent - origin) * 270}deg`,
        } as CSSProperties
      }
    >
      <div
        className="dm-knob-hit"
        onPointerDownCapture={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => controller.setValue(defaultValue)}
      >
        <Slider
          value={value}
          min={min}
          max={max}
          step={step}
          largeStep={step * 10}
          orientation="vertical"
          format={format}
          controller={controller}
          onValueChange={(next, details) => {
            setValue(next);
            onChange(next);
            if (details.source === "agent") flash();
          }}
          className="dm-knob-slider"
        >
          <SliderControl className="dm-knob-control">
            <span className="dm-knob-ring" aria-hidden="true" />
            <span className="dm-knob-arc" aria-hidden="true" />
            <span className="dm-knob-body" aria-hidden="true">
              <span className="dm-knob-cap">
                <span className="dm-knob-pointer" />
              </span>
            </span>
            <SliderTrack className="dm-knob-track">
              <SliderThumb aria-label={name} className="dm-knob-thumb" />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </div>
      <span className="dm-knob-label" aria-hidden="true">
        <span className="dm-knob-caption">{caption}</span>
        <span className="dm-knob-value">{format(value)}</span>
      </span>
    </div>
  );
}
