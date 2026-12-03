import { useCallback, useEffect, useRef, useState } from "react";
import type { DemoMeta } from "../lab";
import { MAX_STEPS, type LogEntry, runAgent } from "./loop";

export type RunStatus = "idle" | "thinking" | "playing" | "done" | "stopped" | "limit" | "error";

export type AgentRunState = {
  status: RunStatus;
  turn: number;
  moves: number;
  thinking: string;
  log: LogEntry[];
  error?: string;
  /** false when the server says it has no OpenAI key; undefined until it answers */
  configured?: boolean;
};

const initial: AgentRunState = { status: "idle", turn: 0, moves: 0, thinking: "", log: [] };

export const AGENT_NOT_SET_UP = "The agent is not set up on this server.";

export function useAgentRun(meta: DemoMeta) {
  const [state, setState] = useState<AgentRunState>(initial);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { agent?: boolean } | null) => {
        if (live && data) setState((s) => ({ ...s, configured: Boolean(data.agent) }));
      })
      .catch(() => {});
    return () => {
      live = false;
      controller.current?.abort();
    };
  }, []);

  const start = useCallback(
    async (goal: string) => {
      controller.current?.abort();
      const run = new AbortController();
      controller.current = run;
      setState((s) => ({ ...initial, configured: s.configured, status: "thinking" }));
      const end = await runAgent({
        meta,
        goal,
        signal: run.signal,
        onEvent: (event) => {
          if (controller.current !== run) return;
          setState((s) => {
            switch (event.type) {
              case "turn":
                return { ...s, turn: event.turn };
              case "phase":
                return { ...s, status: event.phase };
              case "thinking":
                return { ...s, thinking: event.text };
              case "move":
                return { ...s, moves: s.moves + (event.entry.kind === "move" ? 1 : 0), log: [event.entry, ...s.log].slice(0, 200) };
            }
          });
        },
      });
      if (controller.current !== run) return;
      controller.current = null;
      setState((s) => ({
        ...s,
        status: end.reason,
        error: end.message,
        configured: end.message === AGENT_NOT_SET_UP ? false : s.configured,
      }));
    },
    [meta],
  );

  const stop = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setState((s) => (s.status === "thinking" || s.status === "playing" ? { ...s, status: "stopped" } : s));
  }, []);

  return { state, start, stop, maxSteps: MAX_STEPS };
}
