# EasyDraw

A minimal, friendly drawing editor in the spirit of autodraw.com — built
from scratch (no canvas library) with TypeScript, React, and the Canvas 2D
API. Developed in stages; see `EDITOR_APP_PROMPT.md` for the process.

## Docs

- [`docs/PRD.md`](docs/PRD.md) — requirements, user stories, MoSCoW scope
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — data flow, module boundaries, key trade-offs
- [`docs/LLD.md`](docs/LLD.md) — types, state machines, math, sequence diagrams
- [`docs/LEARNINGS.md`](docs/LEARNINGS.md) — per-stage decisions, lessons, interview notes
- [`docs/TASKS.md`](docs/TASKS.md) — stage-by-stage checklist (live status)
- [`docs/CONFIG.md`](docs/CONFIG.md) — tsconfig ×3 + vite.config explained line by line

## Status

Stage 3 (core engine) — Doc model, store, view transform, rAF/dirty-flag
render loop, path-cached scene renderer, overlay chrome. Demo shapes render;
arrow keys pan, wheel zooms, `+`/`-`/`0` zoom keys work.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + production build
npm test         # vitest
```
