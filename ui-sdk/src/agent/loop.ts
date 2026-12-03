import type { AgentComponent } from "@ui-sdk/react/agent";
import type { DemoMeta } from "../lab";
import { agent } from "./bridge";

export const MAX_STEPS = 80;
const MAX_WAIT_MS = 4000;

export type ModelAction = { ref: string; action: string; args: unknown[]; waitMs: number; say: string };
export type ModelTurn = { thinking: string; done: boolean; actions: ModelAction[]; model?: string; ms?: number };

export type LogEntry = { id: number; turn: number; text: string; kind: "move" | "miss" | "note" };

export type RunEvent =
  | { type: "turn"; turn: number }
  | { type: "thinking"; text: string }
  | { type: "move"; entry: LogEntry }
  | { type: "phase"; phase: "thinking" | "playing" };

export type RunEnd = { reason: "done" | "stopped" | "limit" | "error"; message?: string };

/** An error the panel can show as it is. */
export class PlainError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

type Move = { turn: number; say: string; ok: boolean; error?: string };

let nextId = 1;

/** The snapshot the model reads: on-page controls only, without dev-only fields. */
export function readControls(): AgentComponent[] {
  return agent
    .snapshot()
    .filter((entry) => !entry.offPage)
    .map((entry) => {
      const { source: _source, ...rest } = entry;
      return rest as AgentComponent;
    });
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted || ms <= 0) return resolve();
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
  });
}

function formatValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "on" : "off";
  if (typeof value === "number") return String(Math.round(value * 100) / 100);
  if (Array.isArray(value)) return value.map(formatValue).join(", ");
  if (value === null || value === undefined) return "nothing";
  return String(value);
}

/** A plain line from what the bridge says changed, when the model sent none. */
function describe(action: ModelAction, changes: { label?: string; component: string; key: string; value: unknown }[] | undefined) {
  const change = changes?.[0];
  if (change) return `Set ${change.label ?? change.component} to ${formatValue(change.value)}`;
  if (action.action === "press") return `Pressed ${action.args[0] ?? action.ref}`;
  return `${action.action} on ${action.ref}`;
}

async function askModel(body: unknown, signal: AbortSignal): Promise<ModelTurn> {
  let res: Response;
  try {
    res = await fetch("/api/agent/step", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new PlainError("Can't reach the agent server. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => null)) as (ModelTurn & { error?: string; message?: string }) | null;
  if (!res.ok || !data) {
    if (data?.error === "not_configured") throw new PlainError("The agent is not set up on this server.", "not_configured");
    throw new PlainError(data?.message ?? `The agent server answered ${res.status}.`);
  }
  if (!Array.isArray(data.actions)) throw new PlainError("The model sent an answer the panel could not read.");
  return data;
}

/**
 * Plays the page: read the controls, ask the model for a batch of moves, apply them
 * with the UI SDK bridge in time, and repeat until the model is done, Stop is
 * pressed (signal) or MAX_STEPS turns have run.
 */
export async function runAgent(options: {
  meta: DemoMeta;
  goal: string;
  signal: AbortSignal;
  onEvent: (event: RunEvent) => void;
}): Promise<RunEnd> {
  const { meta, goal, signal, onEvent } = options;
  const moves: Move[] = [];
  const personChanges: { label?: string; value: unknown }[] = [];
  const stopWatching = agent.subscribe((change) => {
    if (change.source === "agent") return;
    personChanges.push({ label: change.label, value: change.value });
  });

  try {
    for (let turn = 1; turn <= MAX_STEPS; turn++) {
      if (signal.aborted) return { reason: "stopped" };
      onEvent({ type: "turn", turn });
      onEvent({ type: "phase", phase: "thinking" });

      const controls = readControls();
      if (!controls.length) throw new PlainError("This console has no controls the agent can see yet.");

      let reply: ModelTurn;
      try {
        reply = await askModel(
          {
            id: meta.id,
            title: meta.title,
            goal,
            instructions: meta.agentInstructions,
            turn,
            history: moves.slice(-24),
            personChanges: personChanges.splice(0),
            snapshot: controls,
          },
          signal,
        );
      } catch (error) {
        if (signal.aborted) return { reason: "stopped" };
        throw error;
      }

      if (reply.thinking) onEvent({ type: "thinking", text: reply.thinking });
      onEvent({ type: "phase", phase: "playing" });

      for (const action of reply.actions) {
        if (signal.aborted) return { reason: "stopped" };
        const step = { ref: String(action.ref), action: String(action.action), args: Array.isArray(action.args) ? action.args : [] };
        let entry: LogEntry;
        try {
          const result = await agent.act({ steps: [step] }, { signal });
          if (result.ok) {
            const text = action.say?.trim() || describe(action, result.steps[0]?.changes);
            moves.push({ turn, say: text, ok: true });
            entry = { id: nextId++, turn, text, kind: "move" };
          } else {
            const message = result.error?.message ?? "The control refused the move.";
            moves.push({ turn, say: action.say, ok: false, error: message });
            entry = { id: nextId++, turn, text: `Missed: ${action.say || step.ref}. ${message}`, kind: "miss" };
          }
        } catch (error) {
          if (signal.aborted) return { reason: "stopped" };
          const message = error instanceof Error ? error.message : String(error);
          moves.push({ turn, say: action.say, ok: false, error: message });
          entry = { id: nextId++, turn, text: `Missed: ${action.say || step.ref}. ${message}`, kind: "miss" };
        }
        onEvent({ type: "move", entry });
        await sleep(Math.min(MAX_WAIT_MS, Math.max(0, Number(action.waitMs) || 0)), signal);
      }

      if (reply.done) return { reason: "done" };
      if (!reply.actions.length) await sleep(800, signal);
    }
    return { reason: "limit" };
  } catch (error) {
    if (signal.aborted) return { reason: "stopped" };
    const message = error instanceof Error ? error.message : String(error);
    return { reason: "error", message };
  } finally {
    stopWatching();
  }
}
