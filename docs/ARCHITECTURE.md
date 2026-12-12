# Architecture — EasyDraw

**Status:** Draft for review (Stage 1)
**Last updated:** 2026-12-12

## 1. Guiding principles

1. **The document model is the single source of truth.** The canvas is a pure
   function of `(document, viewTransform, ephemeralUiState)`. Nothing is
   stored in pixels; hit shapes can always be rebuilt from the model.
2. **All document mutations go through commands.** Commands are the undo
   system, and later the persistence/collab seam. UI code never mutates `Doc`
   directly.
3. **Pointer events only.** `pointerdown/move/up/cancel` +
   `setPointerCapture`. All coordinates flow through the view matrix —
   `clientX` math never appears outside the viewport adapter.
4. **Imperative engine inside a React shell.** React owns chrome (toolbar,
   dialogs, menus); the engine owns canvases and the frame loop. They meet at
   a narrow, well-defined boundary.
5. **Performance-conscious from day one** — layered canvases, dirty flags,
   world-space math — without premature optimization.

## 2. Unidirectional data flow

```mermaid
flowchart LR
    subgraph Input
        E["DOM events — pointer, wheel, keys"]
    end
    subgraph Engine["/engine (imperative, no React)"]
        T["Tool — state machine"]
        C["Command bus — do/undo stacks"]
        D["Document — single source of truth"]
        R["Renderer — scene + overlay"]
    end
    subgraph Shell["React shell (/ui)"]
        TB["Toolbar, panels, dialogs"]
    end

    E --> T
    T -->|"commit → dispatch"| C
    C -->|"mutate"| D
    D -->|"dirty flag"| R
    R -->|"rAF repaint"| Canvas["Canvas 2D layers"]
    D -->|"subscribe / notify"| TB
    C -->|"canUndo / canRedo"| TB
    TB -->|"tool switch · commands"| T
```

Rules of the flow:

- Events go **down** (input → tool → command → document → renderer).
- UI state comes **up** only via store subscriptions (`canUndo`, active tool,
  selection count for toolbar enable/disable).
- Tools never draw to the scene canvas during a gesture — they update
  *ephemeral preview state* on the overlay, then dispatch one command on
  commit.

## 3. Module boundaries

```
src/
  engine/            # framework-free TypeScript — no React imports allowed
    model/           # Doc, Shape union, ids, factories, (de)serialization
    commands/        # Command interface, concrete commands, history stacks
    geometry/        # Vec/mat helpers, bbox, Douglas-Peucker, hit-test math
    render/          # ViewTransform, scene renderer, overlay renderer, rAF loop
    hit/             # hitTest: bbox filter → Path2D isPointInPath/Stroke
    persist/         # IndexedDB autosave, schema versioning, migrations
    store.ts         # doc + selection + ephemeral state; subscribe/notify
  tools/             # Tool interface + one file per tool (select, pen, rect…)
  ui/                # React: App, Toolbar, TopBar, dialogs, EditorCanvas
    EditorCanvas.tsx # the ONLY component that bridges React ↔ engine
  assets/            # imported-image blob store handles
docs/
```

Dependency rule: `ui → tools → engine`. `engine` imports nothing from `ui`
or `tools` (it is unit-testable in plain Node/Vitest). `tools` depend on
engine types only.

## 4. Why Canvas 2D for the scene (and not SVG DOM)

| Concern | SVG DOM | Canvas 2D (chosen) |
|---------|---------|--------------------|
| 5k–50k shapes | One DOM node per shape → layout/style churn, hit-test cost | One bitmap; redraw cost scales with paint complexity, controllable via culling |
| Hit testing | Free via `pointer-events` | Must build (bbox + `Path2D` + `isPointInPath`) — acceptable, and it's the point of the exercise |
| Export | Trivial serialization | PNG trivial (`toDataURL`); SVG export needs our own serializer (planned) |
| Accessibility | Real DOM nodes | Lost — accepted trade-off for a drawing tool |
| Zoom/pan | DOM transform per node | One `setTransform` per frame — cheap and uniform |

**Overlay for chrome.** Selection handles, marquee rectangle, and drag
previews live on a **second stacked canvas**, not the DOM. Rationale: they
redraw every pointermove during gestures, and a canvas repaint of a few dozen
strokes is cheaper and simpler than syncing absolutely-positioned DOM nodes
through React's render cycle at 60Hz. The only DOM-over-canvas element is the
text-edit input (Stage 6), where a real `<textarea>` is the right tool.

## 5. The React ↔ engine boundary

`EditorCanvas` is the sole bridge:

- **Mounts** the two `<canvas>` elements and the `Engine` instance.
- **Forwards** pointer/wheel events into `engine.handlePointer*` (after DPR
  and bounding-rect normalization — the last place `clientX` is seen).
- **Subscribes** to the store for the few things React needs (active tool,
  `canUndo/canRedo`, doc name) — kept thin so React re-renders stay rare.
- **Owns** `ResizeObserver` + `devicePixelRatio` sizing; engine only hears
  "canvas is now `w×h` CSS px".

React state *mirrors* the model; it never owns it.

## 6. Command seam

```ts
interface Command {
  readonly label: string;        // for tooltips / future undo menu
  do(doc: Doc): void;            // mutate
  undo(doc: Doc): void;          // exact inverse
  merge?(prev: Command): boolean // optional coalescing (see LLD §7)
}
```

The store owns `undoStack`/`redoStack`. `dispatch(cmd)` runs `cmd.do`,
pushes it, and clears redo. All Stage 4+ mutations (add, move, resize,
delete, z-order, text edit, image place) become commands. Selection changes
are deliberately **not** commands (see LLD §7 trade-off note).

## 7. Persistence seam

- Debounced autosave (~500ms after last mutation) → IndexedDB.
- Records are **keyed by `docId`** from day one so multi-document (PRD S5)
  is additive, not a refactor: `docs` store = metadata list, `docData`
  store = serialized scene per doc.
- `schemaVersion` on every record + ordered `migrate()` steps.
- Flush on `beforeunload` and `visibilitychange(hidden)`.

## 8. Rendering strategy

- **Scene canvas:** repaints only when `sceneDirty` (doc or view changed).
  Iterates `doc.order` back→front, applies view transform once, viewport
  culls by world-space visible rect.
- **Overlay canvas:** repaints on `overlayDirty` — set freely during gestures
  (every pointermove is fine). Draws selection chrome, marquee rect, previews.
- **`Path2D` caching:** each shape builds its `Path2D` lazily and reuses it
  for paint *and* hit-test — one geometry source, no drift.
- No WebGL, no canvas library. If profiling (Stage 10) shows need: spatial
  index (rbush), typed-array point buffers, offscreen grid prerender —
  applied only where measurements justify.

## 9. Testing strategy

Vitest for engine logic: geometry math, Douglas-Peucker, command do/undo
round-trips, hit-test bboxes, serializer round-trips, migrations. Tools and
renderer are exercised manually per stage verification steps (canvas pixel
testing is out of scope).
