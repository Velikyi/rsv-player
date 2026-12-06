# AGENTS.md — RSV Player

This file is loaded by both Codex and OpenCode. Read it before changing anything.
It is the shared contract so two agents can work on this repo without conflicting.

## What this project is

macOS Electron + local HTTP server for live broadcast graphics playout. Two outputs:
GFX (key/fill) and VB/STK (sponsor media). Native C++ helper drives Blackmagic DeckLink.
See `README.md` and `docs/state-actions.md`.

## Multi-agent rules (Codex and OpenCode)

1. **Claim the work lock before editing.**
   ```sh
   npm run agent:claim -- "short task description"
   ```
   If it reports an active claim, stop and ask the user — do not use `--force`.
   Release when done or when handing off:
   ```sh
   npm run agent:release
   ```
   The lock is local (`.agents/`, gitignored), same machine, both agents.

2. **Never commit or revert the other agent's work.** Run `git status` first.
   If there are uncommitted changes you did not make, leave them alone and say so.

3. **Use a branch and keep commits small.**
   `codex/<topic>` or `opencode/<topic>`. Commit only the files for your task.

4. **Do not run two app instances.** The server binds `127.0.0.1:3100`; a second
   instance fails or reads stale state. Stop any running app before tests or smoke runs.

5. **Before committing:**
   ```sh
   npm test          # must stay green
   npm run check     # syntax check
   ```

6. **Say what you touched** in the commit body (files + intent), so the other agent
   can rebase/merge without guessing.

## Project data — never in git

| What | Where |
| --- | --- |
| App state (`project.json`) | `~/Library/Application Support/html-player/project.json` |
| Media library (transcoded) | `.local/media/` (launch cwd is the repo) |
| Templates and fonts | `public/templates/` |
| Public/app assets | `public/assets/`, `assets/` |
| Raw source media | `media/` |
| Build output / caches | `node_modules/`, `native/bin/`, `artifacts/`, `tmp/` |

These are user data. Never delete, never commit, never rewrite them during a code task.
Move data between Macs with:
```sh
npm run data:export -- --out /path/rsv-data.tar
npm run data:import -- --file /path/rsv-data.tar
```
See `docs/deployment.md`.

## Commands

| Command | Purpose |
| --- | --- |
| `npm start` | Electron host (native + server) |
| `npm run dev` | Browser-only server on `:3100` |
| `npm test` | Node test suite (no network, no hardware) |
| `npm run check` | Parse every `.cjs`/`.js` |
| `npm run doctor` | Environment: node, ffmpeg, helper, DeckLink, port, data schema |
| `npm run build:native` | Compile the DeckLink helper |
| `npm run data:export` / `data:import` | Project data transfer |
| `npm run release` | Publish a GitHub source release |
| `npm run update` | Git or release update |
| `npm run agent:claim` / `agent:release` / `agent:status` | Work lock |

## Architecture map

- `src/server.cjs` — HTTP, SSE, command endpoint, persistence, media routes.
- `src/state.cjs` — domain core: one `command(state, input)` switch. Read
  `docs/state-actions.md` before adding actions.
- `src/unified-rundown.cjs`, `src/sponsor.cjs`, `src/outputs.cjs` — rundown migration,
  sponsor scheduler, output validation.
- `src/hardware.cjs`, `src/frame.cjs` — DeckLink child processes and offscreen frames.
- `src/media/` — content-addressed library, ffmpeg transcode, range streaming.
- `public/` — vanilla JS UI, no build step. `public/media-player/engine.js` is the
  sponsor compositor; `public/template-api.js` is the template lifecycle.
- `native/decklink.cpp` — SDI helper. Built on target; `native/bin/` is not committed.
- `scripts/` smoke tests; `test/` unit tests (`node --test`).

## Conventions

- CommonJS (`require`), no new dependencies without asking.
- Keep the existing compact style; do not reformat `src/state.cjs` wholesale.
- New domain behavior gets a test under `test/`.
- UI stays dependency-free and works from `public/` without a bundler.
- Errors are `Error` with a user-facing message; the HTTP layer returns `400 { error }`.
- Anything touching on-air state must keep `sync()`, `revision`, and persistence intact.

## Verification expectations

A change is done when `npm test` and `npm run check` pass, and `npm run doctor` shows no
new failures. Hardware/SDI cannot be verified on this machine unless a device is attached —
say so instead of claiming it works.
