import { bindDrag, createChange, definePrimitive, type ChangeDetails } from "@ui-sdk/core";

// A rotary knob built from UI SDK behaviors: role="slider", arrow keys, and a
// pointer drag (up or right turns it up). Agents can call setValue,
// increment and decrement on it by its accessible name.

type KnobReason = "drag" | "step-key" | "imperative";

type KnobOptions = {
  value?: number;
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  /** Text after the number for screen readers and agents, like "°" or " Hz". */
  unit?: string;
  onValueChange?: (value: number, details: ChangeDetails<KnobReason>) => void;
};

const KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"] as const;

function decimals(step: number) {
  const s = String(step);
  const i = s.indexOf(".");
  return i < 0 ? 0 : s.length - i - 1;
}

const knob = definePrimitive({
  name: "knob",
  options: {
    value: "number",
    defaultValue: "number",
    min: "number",
    max: "number",
    step: "number",
    unit: "string",
    onValueChange: "callback",
  },
  controlled: ["value"],
  state: (options: KnobOptions) => ({
    value: options.value ?? options.defaultValue ?? options.min ?? 0,
    min: options.min ?? 0,
    max: options.max ?? 100,
    step: options.step ?? 1,
    unit: options.unit ?? "",
    dragging: false,
  }),
  sync: (options) => ({
    ...(options.value === undefined ? {} : { value: options.value }),
    ...(options.min === undefined ? {} : { min: options.min }),
    ...(options.max === undefined ? {} : { max: options.max }),
    ...(options.step === undefined ? {} : { step: options.step }),
    ...(options.unit === undefined ? {} : { unit: options.unit }),
  }),
  api: (context) => {
    const change = createChange(context);
    const { store } = context;
    let stop: (() => void) | undefined;
    context.onDestroy(() => stop?.());

    const fit = (raw: number) => {
      const { min, max, step } = store.get();
      const snapped = Math.round((raw - min) / step) * step + min;
      const clamped = Math.min(max, Math.max(min, snapped));
      return Number(clamped.toFixed(decimals(step)));
    };
    const move = (raw: number, reason: KnobReason, event?: Event) => {
      const next = fit(raw);
      if (next === store.get().value) return false;
      return change("value", next, { reason, event });
    };

    return {
      setValue: (value: number) => move(Number(value), "imperative"),
      increment: () => move(store.get().value + store.get().step, "imperative"),
      decrement: () => move(store.get().value - store.get().step, "imperative"),
      keydown(event: KeyboardEvent) {
        const { value, step, min, max } = store.get();
        const big = Math.max(step, (max - min) / 10);
        const by: Record<string, number> = {
          ArrowUp: step,
          ArrowRight: step,
          ArrowDown: -step,
          ArrowLeft: -step,
          PageUp: big,
          PageDown: -big,
        };
        let next: number | undefined;
        if (event.key === "Home") next = min;
        else if (event.key === "End") next = max;
        else if (event.key in by) next = value + by[event.key]! * (event.shiftKey ? 10 : 1);
        if (next === undefined) return;
        event.preventDefault();
        move(next, "step-key", event);
      },
      pointerdown(event: PointerEvent, el: HTMLElement) {
        if (event.button !== 0) return;
        stop?.();
        el.focus({ preventScroll: true });
        const { min, max } = store.get();
        let raw = store.get().value;
        store.set({ dragging: true });
        stop = bindDrag(el, event, {
          threshold: 1,
          onMove: ({ movementX, movementY, event: e }) => {
            const span = (max - min) / (e.shiftKey ? 900 : 180);
            raw = Math.min(max, Math.max(min, raw + (movementX - movementY) * span));
            move(raw, "drag", e);
          },
          onEnd: () => {
            store.set({ dragging: false });
          },
        });
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "slider",
      focus: "tab-stop",
      keys: [...KEYS],
      attrs: (state) => ({
        tabindex: "0",
        "aria-valuenow": String(state.value),
        "aria-valuemin": String(state.min),
        "aria-valuemax": String(state.max),
        "aria-valuetext": `${state.value}${state.unit}`,
        "data-dragging": state.dragging ? "" : undefined,
        style: "touch-action:none",
      }),
      on: {
        keydown: (event, { api }) => api.keydown(event as KeyboardEvent),
        pointerdown: (event, { el, api }) => {
          if (el) api.pointerdown(event as PointerEvent, el);
        },
      },
    }),
  }),
  agent: { actions: ["setValue", "increment", "decrement"] },
});

export { knob, type KnobOptions, type KnobReason };
