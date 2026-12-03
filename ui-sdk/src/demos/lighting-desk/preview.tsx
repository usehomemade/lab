import { createRoot } from "react-dom/client";
import { createAgent } from "@ui-sdk/react/agent";
import Demo from "./index";

// Preview only: renders the demo alone and exposes the agent bridge as window.agent.
const agent = createAgent();
(window as unknown as { agent: typeof agent }).agent = agent;

createRoot(document.getElementById("root")!).render(<Demo />);
