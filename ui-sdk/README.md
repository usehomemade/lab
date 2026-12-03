# UI SDK lab

Four hardware consoles built with [UI SDK](https://ui-sdk.dev) that a live AI model plays: a drum machine, a lighting desk, a flight deck and a tape studio mixer. Every knob, fader and switch is a UI SDK control with an accessible name, so the model reads and moves them through UI SDK's agent bridge (`@ui-sdk/react/agent`), not by clicking pixels.

## Run it

```sh
npm ci
npm run build
OPENAI_API_KEY=sk-... node server.mjs   # http://localhost:3000
```

For development, run `node server.mjs` (port 3000, the agent API) and `npm run dev` (Vite on port 5173, which proxies `/api` to 3000).

| Env var | What it does |
| --- | --- |
| `OPENAI_API_KEY` | Needed for the agent. Without it the pages still work and the agent panel says the agent is not set up. |
| `OPENAI_MODEL` | The model, `gpt-5.6-terra` by default. |
| `PORT` | The server's port, 3000 by default. |

## How the agent plays

1. The page reads its controls with `agent.snapshot()` (labels, values, ranges, actions). The agent panel itself is left out with `data-agent-hidden`.
2. It sends the snapshot, the goal, the console's own instructions and the last moves to `POST /api/agent/step`.
3. `server.mjs` asks OpenAI's Responses API for a batch of moves as structured JSON: `{ thinking, done, actions: [{ ref, action, args, waitMs, say }] }`.
4. The page runs each move with `agent.act()`, waits `waitMs` so music lands in time, logs the `say` line, and repeats until the model is done, Stop is pressed, or 80 steps.

The server logs one line per model call (model, tokens, time) and never logs or returns the key.

## Files

- `src/lab.ts`: the contract each console exports (`meta` with title, blurb, accent, goal and instructions for the model).
- `src/demos/<id>/`: one folder per console, listed in `src/demos/registry.ts`.
- `src/shell/`: the home page, the console page, the agent panel and the badge. `/bench` is an unlisted page with three plain controls for testing the agent loop.
- `src/agent/`: the UI SDK bridge and the agent loop.
- `server.mjs`: serves `dist/` and runs `/api/agent/step` and `/api/health`. Node 22, no dependencies.
- `.homemade/config.jsonc`: how [Homemade](https://homemade.dev) installs and runs it (this folder is the project's root directory).
