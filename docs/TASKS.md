# TASKS — EasyDraw stage checklist

One checkbox per deliverable from the stage plan (`EDITOR_APP_PROMPT.md`).
Ticked = implemented & verified. Legend: `[x]` done · `[~]` in progress · `[ ]` pending.

---

## Stage 1 — Design documentation

- [x] `docs/PRD.md` — user stories, MoSCoW features, acceptance criteria, out-of-scope
- [x] `docs/ARCHITECTURE.md` — data flow, module boundaries, canvas-vs-SVG decision
- [x] `docs/LLD.md` — doc model, coords math, render loop, tool FSM, undo, sequence diagrams, persistence
- [x] `docs/LEARNINGS.md` seeded
- [x] Decisions locked: direction-dependent marquee; `docId`-keyed persistence (multi-doc later); command-based undo
- [x] Reviewed & approved by owner

## Stage 2 — Scaffolding + base UI

- [x] Vite + React + TS strict (`noUncheckedIndexedAccess`), Vitest
- [x] Folder structure per ARCHITECTURE.md (`src/engine`, `src/tools`, `src/ui`)
- [x] Top bar: editable doc name, Export stub
- [x] Left icon toolbar: select, pen, rect, ellipse, line, text + import/undo/redo stubs
- [x] `EditorCanvas`: stacked scene/overlay canvases, ResizeObserver + DPR scaling
- [x] `.gitignore`
- [x] Verify: app runs, toolbar toggles, canvas crisp on Retina

## Stage 3 — Core engine (no tools yet)

- [x] `Doc` model (`shapes` map + `order` + `selection`) + Shape discriminated union
- [x] In-memory store with subscribe/notify
- [x] `ViewTransform` {tx, ty, scale} + `screenToWorld`/`worldToScreen` (hand-rolled affine — no DOMMatrix; keeps engine Node-testable)
- [x] Render loop: rAF + dirty flags; `drawScene` iterates `doc.order`
- [x] Overlay canvas wired (independent dirty flag; selection chrome demo)
- [x] Viewport culling (real bbox test, not just a stub)
- [x] Path2D cache per shape (identity-keyed, explicit invalidate for in-place mutation)
- [x] Unit tests: zoom-to-cursor invariant, screen↔world roundtrip, bbox ops (8 tests)
- [x] Verify: hardcoded demo shapes render; pan/zoom placeholder keys work

## Stage 4 — Drawing tools v1

- [x] Tool interface `{onPointerDown, onPointerMove, onPointerUp, onCancel}` + router
- [x] Tool state machine (idle → pressed → dragging → commit, 3px threshold, pointer capture)
- [x] Pen: coalesced events → min-distance decimation → polyline → Douglas-Peucker on commit
- [x] Rect / ellipse / line tools: overlay drag-preview, commit via command
- [x] Command seam early: `Command` interface + `dispatch` + `AddShapeCommand` (stacks exist; undo keys work; UI in Stage 7)
- [x] Store event kinds (`doc`/`view`/`overlay`/`selection`) → minimal layer dirtying
- [x] Verify: draw each shape; persists across re-render

## Stage 5 — Selection & manipulation

- [x] Click-select: hit-test (bbox → `isPointInPath/Stroke` via PathCache, topmost-first, 6px tolerance)
- [x] Shift-click multi-select (toggle on click)
- [x] Drag-move: world-space grab offset + threshold; overlay ghost preview
- [x] Marquee: direction-dependent (L→R contained, R→L intersecting) + candidate highlight
- [x] 8 resize handles: screen-size, per-handle cursors, opposite-corner/edge anchored, mirror allowed
- [x] Delete/Backspace removes selection (undoable, preserves z-indices on undo)
- [x] Arrow keys nudge selection (commands merge into one undo step); Escape cancels + clears
- [x] Verify: select/move/resize/multi-select/marquee/delete feel right

## Stage 6 — More primitives + colors

- [x] Polygon tool (click vertices, double-click/Enter closes, vertex dedup)
- [x] Star generator (drag = radius + rotation; closed PathShape)
- [x] Arrow (line + head; head fills via stroke-color subpath trick)
- [x] Text tool (DOM textarea overlay → `TextShape` with measured w/h; renders via fillText; bbox hit test)
- [x] Color system: `store.drawingStyle` + stroke/fill swatches; applies to selection via `UpdateShapesCommand` (undoable)
- [x] Verify: each draws/selects/moves/resizes (live-tested in browser)

## Stage 7 — Undo/redo

- [x] `Command` interface + undo/redo stacks in store
- [x] All mutations routed through commands (grepped: only commands touch doc.shapes/order)
- [x] Gesture = one undo step (ephemeral preview → single command at commit)
- [x] `merge()` coalescing for nudges/continuous ops (800ms sliding window)
- [x] Shortcuts: Cmd/Ctrl+Z, +Shift+Z, Ctrl+Y; toolbar buttons enabled; redo cleared on new command
- [x] Verify: every Stage 4–6 op undoes/redoes (8 history unit tests + live button check)

## Stage 8 — Interaction polish

- [x] Space-drag / middle-button pan (grab→grabbing cursor, tool-agnostic)
- [x] Wheel zoom-to-cursor (clamped 0.1–16), zoom-to-fit button + −/%/+ controls
- [x] Pinch zoom (trackpad pinch = wheel+ctrlKey convention, hotter factor)
- [x] Snap-to-grid toggle + prerendered offscreen grid (pattern tile, world-aligned)
- [x] Double-click text edit (seeded editor → UpdateShapesCommand; empty deletes); Escape cancels; pointercancel handled
- [x] Verify: full interaction matrix (live-tested: pan delta, snap, zoom, fit, edit)

## Stage 9 — Import SVG & images

- [x] Image: file input / drag-drop → data-URL `ImageShape` (aspect kept, centers on drop point, world coords)
- [x] SVG: DOMParser → shapes; paths flatten via `getPointAtLength`; transforms/attrs inherited; `docs/IMPORT.md` records fidelity limits
- [x] `AddShapesCommand` — multi-shape import = one undo step
- [x] Verify: real SVG (rect/circle/path+transform) + PNG imported, selectable/movable/undoable — tested live

## Stage 10 — Optimization pass

- [x] Measure: render time at 5k/10k/50k shapes + on-screen FPS meter — `debugSeed(n)`, `scenePerf` split into cull/draw, dev HUD
- [x] Apply where justified: flat `CullIndex` (Shape[] + Float64Array bounds, rebuilt on doc events) — 50k cull 25ms → 4.3ms; `shapeBBox` WeakMap memo kept (cheap); `willReadFrequently`/typed-array points/rbush evaluated and rejected — see LEARNINGS
- [x] Record before/after numbers; document what was NOT optimized — LEARNINGS Stage 10 table + "NOT optimized" list

## Stage 11 — Persistence & export

- [x] Debounced autosave → IndexedDB (docs + meta + kv stores); restore on load via `lastDocId`; `beforeunload`/`visibilitychange` flush; flush-before-doc-switch
- [x] Multi-document: TopBar "Documents" menu (list/new/open/delete) + rename via title field; delete-current switches to most recent
- [x] Export PNG (offscreen `drawScene` at 1×/2×/4× over union bbox), SVG serialization, JSON save/load (import = new doc, fresh id)
- [x] Verify: reload restores drawn shapes; PNG blob 3.2KB + valid SVG viewBox + JSON round-trip; delete-while-save-pending race tested live

## Stage 12 — Wrap-up

- [x] Update all docs to match reality — LLD §9/§10 + ImageShape, ARCHITECTURE §5/§7/§8 + module map, README status
- [x] Final `LEARNINGS.md` pass — Stage 12 entry + closing retrospective
- [x] Bonus fix found in audit: toolbar hotkeys V/B/R/O/L/T + G grid toggle actually wired (were advertised but dead)
- [ ] Demo script for interviewers
