import { Button } from "@ui-sdk/react/button";
import { type ComponentType, useEffect, useState } from "react";
import type { demos, DemoModule } from "../demos/registry";
import type { DemoMeta } from "../lab";
import { AgentPanel } from "./AgentPanel";
import { linkClick } from "./router";

const wide = () => window.matchMedia("(min-width: 900px)").matches;

export function DemoPage({ meta, Component }: { meta: DemoMeta; Component: ComponentType }) {
  // Desktop starts with the panel docked open; phones start with the sheet lowered.
  const [open, setOpen] = useState(wide);

  useEffect(() => {
    document.title = `${meta.title} · UI SDK lab`;
  }, [meta.title]);

  return (
    <div className="demo-layout" data-panel={open ? "open" : "closed"} style={{ "--accent": meta.accent } as React.CSSProperties}>
      <header className="topbar" data-agent-hidden>
        <Button className="btn btn-quiet back" render={<a href="/" onClick={linkClick} />}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M13 8H4M7.5 4.5 4 8l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Lab</span>
        </Button>
        <span className="topbar-rule" aria-hidden="true" />
        <h1 className="topbar-title">{meta.title}</h1>
      </header>
      <main className="demo-stage">
        <Component />
      </main>
      <AgentPanel meta={meta} open={open} onOpenChange={setOpen} />
    </div>
  );
}

type Card = (typeof demos)[number];
const loaded = new Map<string, DemoModule>();

/** A console page whose code loads when it opens. */
export function LazyDemoPage({ card }: { card: Card }) {
  const [mod, setMod] = useState<DemoModule | undefined>(() => loaded.get(card.id));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (mod) return;
    let live = true;
    card
      .load()
      .then((m) => {
        loaded.set(card.id, m);
        if (live) setMod(m);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [card, mod]);

  if (mod) return <DemoPage meta={mod.meta} Component={mod.default} />;
  return (
    <div className="demo-loading" style={{ "--accent": card.accent } as React.CSSProperties} role="status">
      <span className="demo-loading-led" aria-hidden="true" />
      <p>{failed ? `${card.title} could not load. Check your connection and reload the page.` : `Powering up the ${card.title.toLowerCase()}`}</p>
      {failed && (
        <Button className="btn btn-quiet" onClick={() => window.location.reload()}>
          Reload
        </Button>
      )}
    </div>
  );
}
