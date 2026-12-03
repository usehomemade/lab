import { createAgent } from "@ui-sdk/react/agent";

// One bridge for the whole app, created before the first render so it hears every
// control as it mounts. Steps on anything marked data-agent-confirm are refused:
// nothing in the lab needs a person's approval, so a marked control stays the person's.
export const agent = createAgent({ allow: (step) => !step.confirm });

// Handy in the browser console: window.agent.snapshot()
Object.assign(window, { agent });
