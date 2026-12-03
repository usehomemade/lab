import { demos } from "../demos/registry";
import { Badge } from "./Badge";
import { Bench, benchMeta } from "./Bench";
import { DemoPage } from "./DemoPage";
import { Home } from "./Home";
import { NotFound } from "./NotFound";
import { usePath } from "./router";

export function App() {
  const path = usePath().replace(/\/+$/, "") || "/";
  const id = path.slice(1);
  const demo = demos.find((d) => d.meta.id === id);

  let page = <NotFound />;
  if (path === "/") page = <Home />;
  else if (demo) page = <DemoPage key={demo.meta.id} meta={demo.meta} Component={demo.Component} />;
  else if (id === benchMeta.id) page = <DemoPage key="bench" meta={benchMeta} Component={Bench} />;

  return (
    <>
      {page}
      <Badge />
    </>
  );
}
