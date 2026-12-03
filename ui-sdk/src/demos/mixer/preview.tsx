import { createRoot } from "react-dom/client";
import { createAgent } from "@ui-sdk/react/agent";
import Demo from "./index";

const agent = createAgent({ allow: () => true });
(window as unknown as { agent: typeof agent }).agent = agent;

createRoot(document.getElementById("root")!).render(<Demo />);
