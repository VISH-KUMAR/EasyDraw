# LEARNINGS.md — EasyDraw

Revision artifact for the project. Appended at the end of **every stage**:
what was built, key decisions (and rejected alternatives), bugs that taught
something, interview-relevant concepts, and open questions carried forward.

Format per entry:

```
## Stage N — <name> (date)
**Built:** …
**Decisions:** <chosen> over <rejected> because …
**Bugs/lessons:** …
**Interview concepts:** …
**Open questions:** …
```

---

## Stage 1 — Design documentation (2026-12-12)

**Built:** `PRD.md`, `ARCHITECTURE.md`, `LLD.md`. No code — the prompt's whole
point is that design precedes scaffolding.

**Decisions:**
- **Direction-dependent marquee** (L→R contained, R→L intersecting,
  AutoCAD-style) over a fixed mode — pro UX, costs one `dx` sign check.
- **Multi-document as "should"**: persistence keyed by `docId` from day one
  (cheap), doc-list UI deferred (expensive part avoided early). Designing the
  seam early vs. front-loading the feature.
- **Command pattern over memento** for undo — memory + coalescing win;
  cost is hand-verified inverses, mitigated by round-trip unit tests.
- **Canvas 2D scene + canvas overlay** (not SVG DOM, not DOM overlay) — see
  ARCHITECTURE.md §4.
- **Gesture previews via ephemeral state** on the overlay rather than live
  doc mutation — keeps the scene clean and makes a drag = exactly one
  command for free.

**Bugs/lessons:** none yet.

**Interview concepts:** unidirectional data flow; entity-store pattern
(`Map` + `order` array); affine transform math (zoom-to-cursor invariant
`t' = p − w·s'`); undo design trade-offs; dirty-flag render scheduling;
MVC-vs-command-based mutation control.

**Open questions:** selection persistence across reload (flagged in PRD §5);
whether nudge-coalescing window should be time-based or gesture-based —
revisit at Stage 7.

---

## Stage 2 — Scaffolding + base UI (2026-12-12)

**Built:** Vite + React 19 + TS strict (with `noUncheckedIndexedAccess`).
Autodraw-style shell: slim left icon toolbar (6 tools + import/undo/redo
stubs), minimal top bar (editable doc name, Export stub), `EditorCanvas`
mounting stacked scene/overlay canvases that resize via `ResizeObserver`
with `devicePixelRatio` scaling. Placeholder dot-grid paint until the
render loop lands in Stage 3.

**Decisions:**
- **Manual scaffold over `create-vite`** — deterministic in a non-empty
  repo, and we control the tsconfig (project references +
  `noUncheckedIndexedAccess`, which matters for the `Id`-indexed maps
  coming in Stage 3).
- **Inline SVG icons** over an icon library — 9 tiny stroke icons,
  `currentColor`, zero dependency.
- **React 19 gotcha hit early:** no global `JSX` namespace — icon
  components typed as `ComponentType<SVGProps<SVGSVGElement>>`.
- Overlay canvas is `pointer-events: none` — paint-only; all events land
  on the scene canvas. One event path, no split handling.

**Bugs/lessons:**
- `canvas.width/height` are *device* pixels; CSS keeps `100%`. Setting
  them resets the ctx transform, so the DPR scale is reapplied every
  resize — easy to forget and produce a blurry canvas.
- npm audit flagged vitest's `tinypool`/`@vitest/mocker` (dev-only);
  bumped to vitest 5.x — worth keeping audit-clean from day one.

**Interview concepts:** DPR-aware canvas sizing (backing store vs CSS
box), ResizeObserver over window.resize, React↔imperative boundary
(canvas owned by refs/effects, React only owns chrome state).

**Open questions:** none new.

---

## Stage 3 — Core engine (2026-12-12)

**Built:** `Doc` model + `Shape` discriminated union (rect/ellipse/line/path),
`Store` with subscribe/notify, `ViewTransform` (pan, `zoomAt` with the
`t' = p − w·s'` invariant), `RenderLoop` (rAF + per-layer dirty flags),
`drawScene` with real bbox viewport culling, `drawOverlay` with screen-space
selection chrome, `PathCache`, and a hardcoded `demoDoc`. Vitest coverage on
the transform math and bbox ops.

**Decisions:**
- **Hand-rolled affine over DOMMatrix** (deviates from LLD §3): DOMMatrix
  doesn't exist in Node, and keeping `engine/` DOM-free means the zoom
  invariant is unit-testable — exactly the math most likely to silently
  break. `ctx.setTransform(a,b,c,d,e,f)` takes the same six numbers anyway.
- **PathCache keyed by shape *reference***: replacement-style updates
  invalidate automatically; in-place mutation (Stage 7 commands) calls
  `invalidate(id)` explicitly. Keeps `Shape` serializable.
- **One `emit()` for everything** for now; doc/view/ephemeral notification
  splitting deferred until profiling shows it matters.
- **Selection chrome in screen space** (constant 1px dash at any zoom) while
  shape strokes stay in world units (scale with zoom) — two spaces, two
  different intents, both correct.

**Bugs/lessons:**
- npm 10.2.3's arborist crashes (`edgesOut` null) resolving vitest's peer
  set; fixed by upgrading npm to 10.9.4. Also learned vitest 5 needs
  Node ≥20.12 (`crypto.hash`) — pinned vitest 4.1.12 for Node 20.10.
- React 19: no global JSX namespace (hit in Stage 2, worth repeating —
  type icon components explicitly).

**Interview concepts:** entity-store (`Map` + `order[]`) vs nested tree;
affine transforms and the zoom-to-cursor derivation; dirty-flag scheduling
vs immediate repaint; dependency direction (DOM-free engine = testable
engine); cache invalidation by reference identity.

**Open questions:** arrow keys currently pan (placeholder) — they become
nudge in Stage 5; pan moves to space-drag/middle-button in Stage 8.

---

## Stage 4 — Drawing tools v1 (2026-12-12)

**Built:** `Tool` interface + `ToolRouter`; shared `DragShapeTool` FSM
(threshold in *screen* px via stored start-screen point); pen pipeline
(coalesced samples → 2px decimation → DP simplify → commit); rect/ellipse/
line tools; `Command` + `AddShapeCommand` + `store.dispatch` landed early
(spec said "commit via command"); undo/redo keyboard shortcuts already live;
per-tool cursors; event-kind-aware dirty flags.

**Decisions:**
- **Commands now, not Stage 7**: the spec's Stage 4 line says "commit via
  command", so `dispatch`/stacks exist already; Stage 7 becomes mostly UI
  (buttons, coalescing, coverage) instead of a refactor.
- **`ToolContext` as the tool seam**: tools can `commitShape`/`setPreview`/
  `pxToWorld` and nothing else — they can't reach doc, history, or React.
  Narrow seams make tools trivially reviewable.
- **`getCoalescedEvents()` matters**: the OS batches rapid pointermoves;
  without it, fast strokes get few samples and look polygonal.
- **Thresholds in screen px, geometry in world**: `pxToWorld` converts —
  same feel at any zoom, and zoomed-in drawing captures more detail
  (deliberate, not a bug).
- **DP epsilon tied to zoom** (1 screen px): simplification is proportional
  to what you can see, so deep-zoom strokes keep their detail.

**Bugs/lessons:**
- `noUnusedParameters` forced the `_e` convention in stubs; decided to keep
  constructor `ctx` + `void` marker rather than remove — stays consistent
  with real tools' shape.
- Duplicate-comment slip during refactor — keep an eye on edit-target
  uniqueness when a comment repeats in a file.

**Interview concepts:** finite state machines for UI gestures; event
coalescing (why `pointermove` ≠ 1:1 with mouse moves); Douglas-Peucker
(iterative-stack version vs naive recursion); command-vs-memento (now with
real code); narrow capability interfaces (ToolContext).

**Open questions:** arrow-key conflict still pending (pan placeholder vs
nudge) — resolves when select tool lands.

---

## Stage 5 — Selection & manipulation (2026-12-12)

**Built:** `hitTest` (bbox → `isPointInPath`/`isPointInStroke` on a scratch
ctx, topmost-first, 6px tolerance); `translateShape`/`scaleShape` (replace-
object transforms); `MoveShapesCommand` (mergeable), `UpdateShapesCommand`
(resize), `DeleteShapesCommand` (z-index-preserving undo); the full
`SelectTool` FSM — click/shift select, drag-move ghosts, direction-
dependent marquee, 8-handle anchored resize, hover cursors; arrow-key
nudge with command merging.

**Decisions:**
- **Replace-object mutations**: commands store before/after shape objects
  and swap them in `doc.shapes`. The PathCache keys on object identity, so
  invalidation is automatic — no `invalidate()` calls to forget.
- **Ghost-preview move** (overlay draws shapes at transient offset, scene
  untouched) — scene repaints stay zero during drags. Original + ghost
  visible simultaneously; reads as "where it lands".
- **Handles & hit regions in screen space**; resize math in world space.
  Handles checked *before* shape hit-test (chrome beats content).
- **Mirroring allowed on resize** — dragging past the anchor flips the
  shape (signed scale factors; ellipse radii take `abs`).
- **Marquee direction compares screen-x**, not world — feels right even
  while panning mid-gesture.
- **Delete undo preserves z-indices**: `DeleteShapesCommand` records
  `order` indices and splices them back — naive append would promote
  restored shapes to the front.
- **Nudge coalescing**: `MoveShapesCommand.merge` combines same-id-set
  moves within 800ms → arrow bursts = one undo step.

**Bugs/lessons:**
- `isPointInStroke` needs `lineWidth` set on the *scratch* context —
  tolerance floor `max(strokeWidth, tol*2)` keeps 1px lines clickable.
- Reordering pointerdown checks matters: handle → shape → empty. Testing
  shape first would steal resizes near edges.
- **The 2× canvas bug (found live):** `canvas.width`/`height` HTML
  attributes are *presentation styles* — we set them to cssSize×dpr and
  never declared a CSS size, so on Retina the canvas DISPLAYED at 2× the
  host box. Pointer math (displayed space) vs render math (backing space)
  diverged → shapes landed at 2× the cursor offset. Fix: `width/height:
  100%` on `.canvas-host canvas`. Symptom only shows on dpr≠1 — classic
  "works on my non-Retina machine" class of bug.
- **Cursor stuck after Select:** `canvas.style.cursor` (inline, for handle
  cursors) silently overrides the `data-tool` stylesheet — and `onCancel`
  wrote `"default"` on every switch. Fix: clear the inline style (`""`)
  on tool switch; never write a "default" value that masks CSS. Two cursor
  systems (imperative vs declarative) need an explicit hand-off point.

**Interview concepts:** discriminated-union state machines (tagged state
objects > boolean soup); hit-testing strategy (broad-phase bbox +
narrow-phase vector test); command merge/coalescing design; coordinate-
space separation for chrome vs content; why z-order needs an explicit
`order` array not Map insertion order assumptions.

**Open questions:** nudge merge window (800ms) is a magic number — may
tune when real usage lands; rotate still unscoped (could-have).

---

## Stage 6 — More primitives + colors (2026-12-12)

**Built:** polygon (click vertices, Enter/dblclick closes, dedup), star
generator (drag = radius+rotation), arrow (`LineShape.head = "arrow"`),
text tool (DOM textarea overlay → `TextShape` w/ measured w/h), and the
color system — `drawingStyle` + MS Paint-style color picker (one button
with overlapping Color1/Color2 squares → popover palette, Outline/Fill
target toggle) + selection restyle via `UpdateShapesCommand`. New
optional tool hooks: `onDoubleClick`, `onKeyDown`.

**Decisions:**
- **Text shape stores measured w/h** — `shapeBBox`, hit-test, culling and
  serialization treat text as rect-ish; no Path2D needed and no context
  dependency in geometry code. Font scales on resize (`fontSize · |sy|`).
- **Arrowhead as same-path subpath + fill-with-stroke**: the line's open
  subpath fills to zero area (invisible), the triangle fills — one Path2D
  serves both stroke and fill, no split-path machinery.
- **DOM textarea for text input** — real IME/selection/clipboard for free;
  sized in screen px (`fontSize·scale`) so it matches the world-size text.
- **drawingStyle lives in the store, colors in React state**: React mirrors
  "what's picked"; the engine decides apply-to-selection vs next-shape.
- **Guard window keydown for textarea too** — typing "e" into the text
  editor must not hit tool shortcuts. (Caught while wiring Enter-commit.)

**Bugs/lessons:**
- Tool-switch race in tests: React's `useEffect` defers `setTool` — any
  automation must await after clicking tool buttons. (Not an app bug, but
  explains flaky-feeling manual testing too.)
- Star/arrow/polygon verified via `__engine` debug handle + synthetic
  events — dispatching pointer events is a decent smoke test, keep it.

**Interview concepts:** why DOM overlay for text (capability vs painting);
Path2D subpath fill trick; measured-vs-approximate metrics trade-off;
command-based style mutation (everything undoable); FSM with multi-event
commit triggers (click vs dblclick vs Enter).

**Open questions:** double-click text *editing* still lands Stage 8; no
font-family picker yet (sans-serif only); swatch set is fixed — custom
color input is a could-have.

---

## Stage 7 — Undo/redo UX (2026-12-12)

**Built:** the command stacks existed since Stage 4 — this stage was the
wiring: `Engine.undo/redo/canUndo/canRedo/onHistoryChange` facade, an
`onEngineReady` bridge prop on EditorCanvas so the shell can reach the
engine, App mirrors `canUndo/canRedo` via store "doc" events, and the
toolbar stubs became real buttons. Plus `store.test.ts` — 8 history tests
(round-trips, redo-branch kill, z-index-preserving delete undo, merge
coalescing in/out of window, cross-id non-merge).

**Decisions:**
- **History availability rides the "doc" event kind** — stacks only move
  on dispatch/undo/redo, all of which already emit "doc". No new event
  kind needed; subscribers just re-check `canUndo/canRedo`.
- **Engine reaches React via `onEngineReady`, not context/ref-forwarding**
  — EditorCanvas stays the single bridge component; App stores the engine
  handle and calls facade methods. Keeps the "React mirrors, never owns"
  rule while letting buttons act.
- **Tested merge via `Date.now` spy, not fake timers** —
  `vi.useFakeTimers()` hangs vitest 4's runner internals; spying on the
  one clock the command reads is precise and harmless.

**Interview concepts:** the whole stage is the "command pattern pays off
later" argument — undo landed in Stage 4 as a seam, and Stage 7 was ~30
lines of UI. Also good: undoable-vs-session state (selection is in Doc
but deliberately NOT a command), and merge-window trade-offs (sliding
800ms: a burst = one step, a pause starts a new step).

**Open questions:** no undo-step cap yet (unbounded stacks — fine until
huge docs); style changes don't merge (each color pick = one undo step —
could coalesce same-ids style changes later).

---

## Stage 8 — Interaction polish (2026-12-12)

**Built:** Space-drag + middle-button pan (engine-level intercept before
the router, grab→grabbing), pinch zoom (wheel+ctrlKey = trackpad pinch,
hotter factor), bottom-right zoom controls (−/%/+/Fit) with live readout,
`zoomToFit` (union-bbox → clamped scale + centered translate), snap-to-grid
toggle (toolbar `#` button → `store.gridEnabled` → offscreen-tile grid
backdrop + `ctx.snap` seam in tools), and dblclick text edit (select tool
→ seeded editor → UpdateShapesCommand; empty text deletes).

**Decisions:**
- **Pan is an engine intercept, not a tool** — Space/middle-button bypass
  the router entirely so it works identically over every tool and can't
  corrupt a tool's FSM. Pan deltas use clientX (relative motion → no
  rect math).
- **`ctx.snap` is a service, applied at commit points only** — draw
  anchors, polygon vertices, text origin, resize endpoints snap the POINT;
  move snaps the DELTA (quantized motion keeps off-grid alignment —
  "grid snap", not "grid magnet"); hit tests and cursors never snap.
- **Grid = pattern tile, not line loop** — one fillRect per frame at any
  canvas size; tile cached per cell pitch (regenerates only on zoom).
  `position:fixed` taught us to fear scroll-container clipping; here the
  phase is `tx*dpr % cell`, world-aligned by construction.
- **fit = unionBBox → scale = min(availW/bw, availH/bh) clamped** — same
  culling bbox reused; nothing new to maintain.

**Bugs/lessons:**
- Batch-edit collision: two overlapping `old_string` edits in selectTool
  left `dx,dy` referenced after being renamed — always re-read the hunk
  after a failed edit in a series.

**Interview concepts:** "how do you pan in a canvas editor" (pointer
capture + view transform, not scroll); ctrlKey-wheel = pinch (cheap
trackpad support — real touch pinch needs two-pointer distance math);
pattern vs immediate-mode drawing cost model; where snapping belongs in
the pipeline (commit points, not input pipeline — else hover/aiming
feels dead).

**Open questions:** no "snap to shapes/alignment guides" (smart guides
are a could-have); grid density collapse at very low zoom is a blunt
skip (<6px cells); no multi-touch pinch for real touchscreens yet.

---

## Stage 9 — Import SVG & images (2026-12-12)

**Built:** `ImageShape` (data-URL src inside the shape → serializable,
undoable, persistence-ready) + `ImageCache` (PathCache pattern: models
stay plain data, DOM objects live in side caches, `onReady` repaints);
`engine/import/importFiles.ts` (FileReader → image, DOMParser → SVG walk
with composed `transform` matrices + inherited fill/stroke); drag-drop +
toolbar file-picker entry points; `AddShapesCommand` (plural) so SVG
imports undo as one step.

**Decisions:**
- **Flatten `<path>` to polylines, don't carry `d` strings** — adding a
  raw-path shape variant would have forced every downstream system
  (bbox, scale/translate, hit test, serialization) to special-case it.
  `getPointAtLength` sampling (~1.5u step, ≤2000 pts/subpath) keeps the
  model closed under transforms for free. Fidelity cost: curves are
  dense polygons — invisible in practice.
- **data: URL over blob: URL** — blob URLs die with the page session;
  data URLs serialize into IndexedDB unchanged (Stage 11 gets persistence
  for free). Memory cost noted.
- **Transform composition hand-rolled** — a 6-field affine multiply (~20
  lines) covering matrix/translate/scale/rotate; getCTM() returns null
  on detached nodes so DOM shortcuts weren't available anyway.
- **Paint inheritance mirrors SVG** — fill/stroke/stroke-width inherit
  down the tree (SVG default: black fill, no stroke); `none` → null.
- **Circle/ellipse stay EllipseShape when the transform is axis-aligned**
  (b,c == 0) — rotated ones flatten to paths; keeps resizable radii in
  the common case.

**Interview concepts:** the model-extension trade-off (new variant vs
flattening — choose the option that keeps invariants cheap); File vs
Blob vs dataURL for assets; detached-DOM parsing (`DOMParser` +
`createElementNS` probes work without attachment); import = "one undo
step" (composite command).

**Open questions:** pasted-from-clipboard images (paste event) not yet;
SVG `<use>`/symbols, CSS styles, text, gradients ignored (see
docs/IMPORT.md); big-SVG perf (2000pt/subpath cap) unmeasured.

## Stage 10 — Optimization pass

**What was built:** `RenderLoop` instrumentation (fps EMA + scene/overlay
paint ms), `store.debugSeed(n)` + `seedDoc.ts` (deterministic mulberry32,
in-place doc mutation so tool references survive), dev-only FPS HUD, and
`engine.stats` exposure. `drawScene` split into two passes (cull → draw)
so `scenePerf` attributes cost.

**Measured (Electron preview, pan loop, median of 8 frames):**

| shapes | before | after CullIndex | cull | draw | drawn |
|--------|--------|-----------------|------|------|-------|
| 5k     | 1.7ms  | 0.7ms           | 0.4  | 0.1  | ~12   |
| 10k    | 2.5ms  | 0.8ms           | 0.8  | 0    | ~0*   |
| 50k    | 25.1ms | 4.3ms           | 4.3  | 0    | ~0*   |
| 50k all-visible (zoomToFit) | — | ~180ms | 3.4** | ~46 | ~29k |

*pans drifted the viewport off-content — the honest signal: cost is in
the scan, not the paint. **per-frame after warm; first frame post-seed
rebuilds (~29ms one-time).

**Decisions:**
- **Diagnose before optimizing.** First guess (memoize `shapeBBox` in a
  WeakMap) changed *nothing* — 21.4ms → the two-pass split then showed
  cull=25ms / draw=0ms. The cost was 50k×(`Map.get` + `WeakMap.get` +
  per-shape object spread), ~0.5µs of hash lookups each. Kept the WeakMap
  anyway (free, helps hit-test/marquee), but it wasn't the fix.
- **Flat `CullIndex` over rbush.** Mirroring `order×shapes` into `Shape[]`
  + `Float64Array` bounds (rebuilt lazily on `doc` events) turns the
  per-frame scan into typed-array memory — 25ms → 4.3ms, inside the 16.6ms
  budget. A tree index is O(log n) on paper but pays insert/remove churn
  on every replace-object transform + a dependency for a case already
  inside budget. Revisit past ~200k shapes.
- **`willReadFrequently` NOT applied** — the canvases never call
  `getImageData` (hit-test uses Path2D predicates on a 1×1 scratch ctx,
  which doesn't benefit). Applying it anyway would have been cargo cult.
- **NOT optimized (documented, per checklist):**
  - *30k shapes simultaneously visible* (~46ms frame) — intrinsic Canvas2D
    rasterization cost. Levers if ever needed: batch same-style opaque
    shapes into one `Path2D` (exact for opaque styles — paint order among
    identical colors is unobservable), subpixel-shape skipping at extreme
    zoom-out, or a prerendered tile cache blitted on pan (invalidation
    complexity is why it stayed out).
  - *Typed-array point storage* — `points: number[]` inside shapes;
    changing the model for ~ms gains at 50k paths wasn't justified.
  - *Offscreen render* — grid already uses a cached tile; scene canvas
    itself repaints into the same-sized buffer each dirty frame.

**Interview concepts:** measure-then-optimize discipline (the WeakMap
guess vs the two-pass attribution — classic); flat arrays beat hash maps
in hot loops (data-oriented design); "invalidate lazily on event" as the
whole cache-consistency strategy; knowing when O(n) beats O(log n)
(constant factor + mutation churn dominate at n=50k).

**Open questions:** does `fps` EMA mean anything in a throttled headless
preview (reported 60-62fps while sceneMs was 180ms — the rAF clock lies
under virtualization); tile-cache payoff at very large dense docs.

## Stage 11 — Persistence & export

**What was built:** `engine/persist/db.ts` (raw IndexedDB, three stores:
`docs` full records, `meta` lightweight list entries, `kv` for
`lastDocId`), debounced autosave on doc/selection events +
beforeunload/visibilitychange flush, `store.loadDoc` (in-place doc swap —
identity survives because tools captured the reference; history stacks
die with the old doc), multi-doc engine API + TopBar menus, and
`export/exportFiles.ts` (PNG via offscreen `drawScene` at chosen scale,
SVG serialization, JSON save/load).

**Decisions:**
- **`loadDoc` mutates in place, never replaces** — tools closed over
  `store.doc` at construction; swapping the object would orphan them.
  Same trick as `debugSeed`. Selection and ephemeral state ride along.
- **Separate `meta` store** — the doc list renders without loading
  megabytes of image data-URLs; `getAll` on `docs` would.
- **Serialization boundary is `serializeDoc`/`deserializeDoc`** — Map/Set
  ↔ arrays, `schemaVersion` checked on read (throws on unknown —
  migration code lands here when the schema changes).
- **PNG export reuses `drawScene`** with fresh PathCache/ImageCache and
  `dpr = scale` — export can't diverge from on-screen rendering because
  it IS on-screen rendering. Images awaited via a bounded ensure-loop.
- **Arrowhead math extracted to `arrowHeadTriangle`** — SVG export and
  `shapeToPath2D` share one geometry source (same "don't let export
  diverge" principle).
- **JSON import gets a fresh id** — re-importing a doc's own export
  makes a copy, never overwrites.

**Two races found by testing, both fixed:**
- *Switch-during-debounce*: draw → switch doc inside the 800ms window →
  the pending save fired on the NEW doc; the old doc's last edits were
  stranded. Fix: `persistNow()` before every doc swap
  (open/new/importJson).
- *Delete-resurrection*: a scheduled save could fire between
  `deleteDoc()` and the switch, re-putting the deleted doc's meta.
  Fix: cancel the timer first; `switchToDoc` doesn't flush (the outgoing
  doc no longer exists).
- General lesson: **a debounced writer and lifecycle operations
  (switch/delete) must agree on ordering** — either flush-then-act or
  cancel-then-act; "let the debounce sort it out" silently loses data.

**Interview concepts:** in-place swap vs object replacement (aliasing as
an architectural constraint); dual-write stores for cheap listing;
serialize-at-the-edge (Map/Set are internal, arrays are the wire form);
"export = render" reuse vs parallel exporter (choose reuse for
fidelity); async-race hygiene with debounced persistence.

**Open questions:** schema migrations when `schemaVersion` bumps;
autosave of very large docs (write amplification — every debounced save
rewrites the whole record); conflict strategy if the app is open in two
tabs (last-writer-wins, currently unhandled).

## Stage 12 — Wrap-up

**What was done:** audited every doc against the code and fixed the drift.
Two classes of rot showed up, handled differently:

- **Stale plans** — LLD §9 still described the pre-implementation schema
  (`docs`/`docData`/`assets` stores, `assetId` indirection). Rewrote to
  the as-built reality (data-URL `src` inside `ImageShape` made a whole
  asset store unnecessary). Same for ARCHITECTURE §7 and the module map.
- **Doc-over-code lies** — toolbar tooltips advertised `(V)`/`(B)`/`(T)`
  hotkeys and the shortcut map promised `G` for grid; nothing handled
  them. Fixed the *code*, not the doc: `TOOL_KEYS` map →
  `engine.onToolRequest` → React state (pressed-state stays React-owned),
  plus `g` toggling the grid with `onViewChange` mirroring it back to
  the toolbar. Verified live.

**Closing retrospective (what actually mattered):**
- The **command seam from Stage 4** paid off repeatedly: undo/redo was
  nearly free in Stage 7, imports became "one undo step" by adding a
  plural command, and every mutation audit in Stage 7 was a 5-minute
  grep because there was exactly one mutation path.
- **Side caches for DOM objects** (PathCache, ImageCache, textMetrics)
  kept `Shape` plain data — which is what made persistence a
  serialization problem of ~30 lines instead of a design problem.
- **In-place doc replacement** (`loadDoc`, `debugSeed`) — object identity
  as a first-class constraint, because tools close over `store.doc`.
- **Measure before optimizing** — the Stage 10 WeakMap guess fixed
  nothing; splitting the pass to attribute cull-vs-draw found the real
  cost (hash lookups) and the honest fix was a flat typed array.
- **Debounced writers + lifecycle ops need an ordering contract** — the
  two Stage 11 races (stranded edits, resurrected meta) are the same
  bug shape: the timer and the swap disagreed about who owns the moment.
- **Docs drift the moment code ships** — this stage existed precisely
  because "docs as deliverable" and "docs as truth" diverge the moment
  implementation makes a better decision than the plan did. The healthy
  pattern: code wins, docs catch up, LEARNINGS records why the plan
  changed.
