import { demos } from "../demos/registry";
import { ForkBanner } from "./ForkBanner";
import { LazyDemoPage } from "./DemoPage";
import { NotFound } from "./NotFound";

/**
 * Which console this page shows. The server writes it into index.html as
 * <meta name="lab-demo">. In local development (npm run dev), ?demo=<id> or
 * VITE_DEMO picks it instead.
 */
function demoId() {
  const fromServer = document.querySelector<HTMLMetaElement>('meta[name="lab-demo"]')?.content;
  if (fromServer) return fromServer;
  if (import.meta.env.DEV) return new URLSearchParams(window.location.search).get("demo") ?? import.meta.env.VITE_DEMO;
  return undefined;
}

export function App() {
  const id = demoId();
  const demo = demos.find((d) => d.id === id);

  return (
    <>
      {demo ? <LazyDemoPage card={demo} /> : <NotFound />}
      <ForkBanner />
    </>
  );
}
