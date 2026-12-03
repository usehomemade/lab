# UI SDK lab

Four hardware consoles built with [UI SDK](https://ui-sdk.dev) that a live AI model plays: a drum machine, a lighting desk, a flight deck and a tape studio mixer. Each console runs as its own [Homemade](https://homemade.dev) service with its own public link; there is no home page. Every knob, fader and switch is a UI SDK control with an accessible name, so the model reads and moves them through UI SDK's agent bridge (`@ui-sdk/react/agent`), not by clicking pixels.

## Run it

One build serves all four consoles. `DEMO` picks the console a server shows at `/`:

```sh
npm ci
npm run build
DEMO=drum-machine PORT=3001 OPENAI_API_KEY=sk-... node server.mjs   # http://localhost:3001
```

| Console | `DEMO` | Port on Homemade |
| --- | --- | --- |
| Drum machine | `drum-machine` | 3001 |
| Lighting desk | `lighting-desk` | 3002 |
| Flight deck | `flight-deck` | 3003 |
| Tape studio mixer | `mixer` | 3004 |

For development, run `DEMO=drum-machine PORT=3001 node server.mjs` (the agent API) and `npm run dev` (Vite on port 5173, which proxies `/api` to 3001). Pick the console with `?demo=<id>`, for example http://localhost:5173/?demo=mixer, or set `VITE_DEMO=mixer` before `npm run dev`.

| Env var | What it does |
| --- | --- |
| `DEMO` | Required. Which console the server shows: `drum-machine`, `lighting-desk`, `flight-deck` or `mixer`. The server stops with a clear message when it is missing or unknown. |
| `OPENAI_API_KEY` | Needed for the agent. Without it the page still works and the agent panel says the agent is not set up. |
| `OPENAI_MODEL` | The model, `gpt-5.6-terra` by default. |
| `PORT` | The server's port, 3000 by default. |

The server writes the console's id into `index.html` as `<meta name="lab-demo" content="...">` and sets the page title. Only `/` serves the console; any other path that is not a built file returns 404. `/api/health` answers `{ ok, demo, agent, model }`.

## Fork on Homemade

Every console has a small "Fork on Homemade" card in the bottom right corner. Its link lives in one place, `FORK_URL` in `src/fork.ts`.

## How the agent plays

1. The page reads its controls with `agent.snapshot()` (labels, values, ranges, actions). The agent panel itself is left out with `data-agent-hidden`.
2. It sends the snapshot, the goal, the console's own instructions and the last moves to `POST /api/agent/step`.
3. `server.mjs` asks OpenAI's Responses API for a batch of moves as structured JSON: `{ thinking, done, actions: [{ ref, action, args, waitMs, say }] }`.
4. The page runs each move with `agent.act()`, waits `waitMs` so music lands in time, logs the `say` line, and repeats until the model is done, Stop is pressed, or 80 steps.

The server logs one line per model call (model, tokens, time) and never logs or returns the key.

## Files

- `src/lab.ts`: the contract each console exports (`meta` with title, blurb, accent, goal and instructions for the model).
- `src/demos/<id>/`: one folder per console, listed in `src/demos/registry.ts`. Keep titles in step with `server.mjs`.
- `src/shell/`: the console page, the agent panel and the Fork on Homemade card.
- `src/fork.ts`: the fork link.
- `src/agent/`: the UI SDK bridge and the agent loop.
- `server.mjs`: serves the console named by `DEMO` and the files in `dist/`, and runs `/api/agent/step` and `/api/health`. Node 22, no dependencies.
- `.homemade/config.jsonc`: how [Homemade](https://homemade.dev) installs and runs it: one install and build, then four public services, one per console (this folder is the project's root directory).
