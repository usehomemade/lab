import { Button } from "@ui-sdk/react/button";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Textarea } from "@ui-sdk/react/textarea";
import { Toggle } from "@ui-sdk/react/toggle";
import { useEffect, useRef, useState } from "react";
import { AGENT_NOT_SET_UP, type RunStatus, type useAgentRun } from "../agent/useAgentRun";
import type { DemoMeta } from "../lab";

const statusText: Record<RunStatus, string> = {
  idle: "Ready to play",
  thinking: "Thinking",
  playing: "Playing",
  done: "Finished the goal",
  stopped: "Stopped",
  limit: "Stopped after the step limit",
  error: "Stopped by an error",
};

function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M5 3.2v9.6c0 .5.5.8.9.5l7.3-4.8a.6.6 0 0 0 0-1L5.9 2.7c-.4-.3-.9 0-.9.5Z" fill="currentColor" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor" />
    </svg>
  );
}

type Run = ReturnType<typeof useAgentRun>;

export function AgentPanel({ meta, run, open, onOpenChange }: { meta: DemoMeta; run: Run; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { state, start, stop, maxSteps } = run;
  const [goal, setGoal] = useState(meta.agentGoal);
  const running = state.status === "thinking" || state.status === "playing";
  const notSetUp = state.configured === false;
  const latest = state.log[0];
  const ref = useRef<HTMLElement>(null);

  // Phones: the fork card rests above the lowered sheet, so it needs the sheet's height.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty("--agent-sheet-h", `${el.offsetHeight}px`));
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--agent-sheet-h");
    };
  }, []);
  const play = () => {
    if (running || !goal.trim()) return;
    // A real click: consoles listen for this to unlock their audio in the same gesture.
    window.dispatchEvent(new Event("lab:user-gesture"));
    void start(goal.trim());
  };

  const summary = notSetUp
    ? AGENT_NOT_SET_UP
    : running
      ? state.status === "thinking"
        ? state.thinking || "Reading the console"
        : (latest?.text ?? "Playing")
      : (latest?.text ?? statusText[state.status]);

  return (
    <aside ref={ref} className="agent" data-agent-hidden data-open={open || undefined} data-status={state.status} aria-label="AI agent">
      <div className="agent-head">
        <span className="agent-led" aria-hidden="true" />
        <div className="agent-head-text">
          <h2>Agent</h2>
          <p className="agent-summary" aria-live="polite">
            {open ? (notSetUp && state.status === "idle" ? "Not set up" : statusText[state.status]) : summary}
          </p>
        </div>
        <span className="agent-count" title="Model turns used">
          <span className="agent-count-n">{state.turn}</span>
          <span className="agent-count-of">/{maxSteps}</span>
        </span>
        <Button
          className="btn agent-quick"
          data-running={running || undefined}
          aria-label={running ? "Stop the agent" : "Let the agent play"}
          disabled={!running && notSetUp}
          onClick={running ? stop : play}
        >
          {running ? <StopIcon /> : <PlayIcon />}
        </Button>
        <Toggle className="agent-toggle" pressed={open} onPressedChange={(next) => onOpenChange(next)} aria-label="Show agent panel">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Toggle>
      </div>

      <div className="agent-body" hidden={!open}>
        <div className="agent-scope" aria-hidden="true">
          {Array.from({ length: 32 }, (_, i) => (
            <span key={i} style={{ "--i": i } as React.CSSProperties} />
          ))}
        </div>

        <Field className="agent-goal">
          <FieldLabel>Goal</FieldLabel>
          <Textarea
            autoResize
            value={goal}
            onValueChange={(value) => setGoal(value)}
            disabled={running}
            rows={3}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) play();
            }}
          />
        </Field>

        <div className="agent-buttons">
          <Button className="btn btn-play" onClick={play} disabled={running || notSetUp || !goal.trim()}>
            <PlayIcon />
            Let the agent play
          </Button>
          <Button className="btn btn-stop" onClick={stop} disabled={!running}>
            <StopIcon />
            Stop
          </Button>
        </div>

        {notSetUp && (
          <p className="agent-note" role="status">
            {AGENT_NOT_SET_UP}
          </p>
        )}
        {state.status === "error" && state.error && state.error !== AGENT_NOT_SET_UP && (
          <p className="agent-error" role="alert">
            {state.error}
          </p>
        )}

        <div className="agent-mind" data-active={state.status === "thinking" || undefined}>
          <span className="agent-mind-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <p>{state.thinking || (running ? "Reading the console" : "The agent's thinking shows up here.")}</p>
        </div>

        <div className="agent-meta">
          <span>
            Step <strong>{state.turn}</strong> of {maxSteps}
          </span>
          <span>
            <strong>{state.moves}</strong> {state.moves === 1 ? "move" : "moves"}
          </span>
          <span className="agent-state">{statusText[state.status]}</span>
        </div>

        <div className="agent-printer">
          <span className="agent-printer-slot" aria-hidden="true" />
          <ol className="agent-log" aria-label="Moves, newest first">
            {state.log.length === 0 && <li className="agent-log-empty">Moves print here as the agent plays.</li>}
            {state.log.map((entry) => (
              <li key={entry.id} data-kind={entry.kind}>
                <span className="agent-log-turn">{entry.turn}</span>
                <span className="agent-log-text">{entry.text}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </aside>
  );
}
