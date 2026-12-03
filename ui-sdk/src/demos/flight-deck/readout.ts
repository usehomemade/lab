import { definePrimitive } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";

type ReadoutOptions = { value?: string };

const readout = definePrimitive({
  name: "readout",
  options: { value: "string" },
  state: (options: ReadoutOptions) => ({ value: options.value ?? "" }),
  api: (context) => {
    context.onOptions((options) => {
      const value = options.value ?? "";
      if (value !== context.store.get().value) context.store.set({ value });
    });
    return {};
  },
  slots: (slot) => ({
    root: slot({ attrs: () => ({ role: "group" }) }),
  }),
  agent: { actions: [] },
});

const parts = createParts(readout, { root: "div" });

export const Readout = parts.Root;
