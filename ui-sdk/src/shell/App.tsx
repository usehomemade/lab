import { demos } from "../demos/registry";
import { Badge } from "./Badge";
import { Bench, benchMeta } from "./Bench";
import { DemoPage, LazyDemoPage } from "./DemoPage";
import { Home } from "./Home";
import { NotFound } from "./NotFound";
import { usePath } from "./router";

export function App() {
  const path = usePath().replace(/\/+$/, "") || "/";
  const id = path.slice(1);
  const demo = demos.find((d) => d.id === id);

  let page = <NotFound />;
  if (path === "/") page = <Home />;
  else if (demo) page = <LazyDemoPage key={demo.id} card={demo} />;
  else if (id === benchMeta.id) page = <DemoPage key="bench" meta={benchMeta} Component={Bench} />;

  return (
    <>
      {page}
      <Badge />
    </>
  );
}
