import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack, SliderValue } from "@ui-sdk/react/slider";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import type { DemoMeta } from "../lab";

// An unlisted page at /bench with three plain controls, to test the agent loop
// without depending on a finished demo.
export const benchMeta: DemoMeta = {
  id: "bench",
  title: "Test bench",
  blurb: "Three plain controls for testing the agent loop.",
  accent: "#7dd3fc",
  agentGoal: "Set Tempo to 128 BPM, Swing to 30 percent, then turn the Metronome on.",
  agentInstructions: "Tempo is in beats per minute (60 to 180). Swing is a percentage (0 to 100). Metronome is a switch. Stop when all three match the goal.",
};

function BenchSlider({ label, min, max, value }: { label: string; min: number; max: number; value: number }) {
  return (
    <Field className="bench-row">
      <FieldLabel>{label}</FieldLabel>
      <Slider className="bench-slider" defaultValue={value} min={min} max={max}>
        <SliderControl className="bench-control">
          <SliderTrack className="bench-track">
            <SliderIndicator className="bench-fill" />
            <SliderThumb className="bench-thumb" />
          </SliderTrack>
        </SliderControl>
        <SliderValue className="bench-value" />
      </Slider>
    </Field>
  );
}

export function Bench() {
  return (
    <section className="bench" aria-label="Test bench">
      <BenchSlider label="Tempo" min={60} max={180} value={96} />
      <BenchSlider label="Swing" min={0} max={100} value={0} />
      <label className="bench-row bench-switch">
        Metronome
        <Switch className="bench-sw">
          <SwitchThumb className="bench-sw-thumb" />
        </Switch>
      </label>
    </section>
  );
}
