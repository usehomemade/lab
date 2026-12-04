import { Button } from "@ui-sdk/react/button";
import { type ComponentType, useEffect, useState } from "react";
import type { demos, DemoModule } from "../demos/registry";
import type { DemoMeta } from "../lab";
import { type RunStatus, useAgentRun } from "../agent/useAgentRun";
import { AgentPanel } from "./AgentPanel";
import { SharePlate } from "./SharePlate";

/** What the rail's little display says for each agent state. */
const lcdText: Record<RunStatus, string> = {
  idle: "Ready",
  thinking: "Thinking",
  playing: "Playing",
  done: "Done",
  stopped: "Stopped",
  limit: "Step limit",
  error: "Error",
};

const wide = () => window.matchMedia("(min-width: 900px)").matches;

export function DemoPage({ meta, Component }: { meta: DemoMeta; Component: ComponentType }) {
  // Desktop starts with the panel docked open; phones start with the sheet lowered.
  const [open, setOpen] = useState(wide);
  const run = useAgentRun(meta);
  const { state, maxSteps } = run;
  const lcd = state.configured === false && state.status === "idle" ? "Offline" : lcdText[state.status];

  useEffect(() => {
    document.title = meta.title;
  }, [meta.title]);

  return (
    <div className="demo-layout" data-panel={open ? "open" : "closed"} style={{ "--accent": meta.accent } as React.CSSProperties}>
      <header className="rail" data-agent-hidden>
        <span className="rail-screw" aria-hidden="true" />
        <span className="rail-power" aria-hidden="true" />
        <div className="rail-plate">
          <span className="rail-maker">UI SDK Lab</span>
          <h1 className="rail-title">{meta.title}</h1>
        </div>
        <p className="rail-blurb">{meta.blurb}</p>
        <SharePlate title={meta.title} />
        {/* A mirror of the agent panel's status; the panel itself announces it. */}
        <div className="rail-lcd" data-status={state.status} aria-hidden="true">
          <span className="rail-lcd-led" />
          <span className="rail-lcd-label">Agent</span>
          <span className="rail-lcd-state">{lcd}</span>
          <span className="rail-lcd-turn">
            {String(state.turn).padStart(2, "0")}
            <small>/{maxSteps}</small>
          </span>
        </div>
        <span className="rail-screw" aria-hidden="true" />
      </header>
      <main className="demo-stage">
        <Component />
      </main>
      <AgentPanel meta={meta} run={run} open={open} onOpenChange={setOpen} />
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
  // No loading screen: the server preloads this console's code with the page, so
  // the gap is a blink of empty desk. Only a failure gets words.
  if (!failed) return <div className="demo-loading" aria-busy="true" />;
  return (
    <div className="demo-loading" style={{ "--accent": card.accent } as React.CSSProperties} role="alert">
      <p>{card.title} could not load. Check your connection and reload the page.</p>
      <Button className="btn btn-quiet" onClick={() => window.location.reload()}>
        Reload
      </Button>
    </div>
  );
}
