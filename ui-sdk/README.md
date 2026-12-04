# UI SDK lab

Hardware consoles built with [UI SDK](https://ui-sdk.dev) that a live AI model plays: a drum machine, a lighting desk, a flight deck and a tape studio mixer, plus the drum machine again as a 3D model you can orbit and zoom. On [Homemade](https://homemade.dev) one service runs: the 3D drum machine, on port 3000, with a public link. The other consoles are in the code and run locally with `DEMO`. There is no home page. Every knob, fader and switch is a UI SDK control with an accessible name, so the model reads and moves them through UI SDK's agent bridge (`@ui-sdk/react/agent`), not by clicking pixels.

## Run it

One build serves every console. `DEMO` picks the console a server shows at `/`:

```sh
npm ci
npm run build
DEMO=drum-machine-3d PORT=3000 OPENAI_API_KEY=sk-... node server.mjs   # http://localhost:3000
```

| Console | `DEMO` | On Homemade |
| --- | --- | --- |
| Drum machine 3D | `drum-machine-3d` | Port 3000, public |
| Drum machine | `drum-machine` | Local only |
| Lighting desk | `lighting-desk` | Local only |
| Flight deck | `flight-deck` | Local only |
| Tape studio mixer | `mixer` | Local only |

For development, run `DEMO=drum-machine-3d PORT=3000 node server.mjs` (the agent API) and `npm run dev` (Vite on port 5173, which proxies `/api` to 3000). Pick the console with `?demo=<id>`, for example http://localhost:5173/?demo=mixer, or set `VITE_DEMO=mixer` before `npm run dev`.

| Env var | What it does |
| --- | --- |
| `DEMO` | Required. Which console the server shows: `drum-machine`, `lighting-desk`, `flight-deck`, `mixer` or `drum-machine-3d`. The server stops with a clear message when it is missing or unknown. |
| `OPENAI_API_KEY` | Needed for the agent. Without it the page still works and the agent panel says the agent is not set up. |
| `OPENAI_MODEL` | The model, `gpt-5.6-terra` by default. |
| `PORT` | The server's port, 3000 by default. |

The server writes the console's id into `index.html` as `<meta name="lab-demo" content="...">` and sets the page title. Only `/` serves the console; any other path that is not a built file returns 404. `/api/health` answers `{ ok, demo, agent, model, uptime }` (uptime in seconds).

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
- `.homemade/config.jsonc`: how [Homemade](https://homemade.dev) installs and runs it: one install and build, then one public service, the 3D drum machine on port 3000 (this folder is the project's root directory).
