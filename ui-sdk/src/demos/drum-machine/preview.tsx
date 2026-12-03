import { createAgent } from "@ui-sdk/react/agent";
import { createRoot } from "react-dom/client";
import Demo from "./index";

const agent = createAgent();
(window as unknown as { drumMachineAgent: typeof agent }).drumMachineAgent = agent;

createRoot(document.getElementById("root")!).render(<Demo />);
