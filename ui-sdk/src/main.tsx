import { createRoot } from "react-dom/client";
import { demos } from "./demos/registry";

createRoot(document.getElementById("root")!).render(
  <ul>{demos.map((d) => <li key={d.meta.id}>{d.meta.title}</li>)}</ul>
);
