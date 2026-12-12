# LLD — EasyDraw Low-Level Design

**Status:** Draft for review (Stage 1)
**Last updated:** 2026-12-12

Companion to `ARCHITECTURE.md`. Where architecture says *what* and *why*,
this document says *how* — types, state machines, math, and event flows.

---

## 1. Component tree — React shell vs imperative engine

```mermaid
graph TD
    App["App.tsx"]
    App --> TopBar["TopBar — doc name, doc list, export"]
    App --> Toolbar["Toolbar — tool buttons, undo/redo"]
    App --> EditorCanvas["EditorCanvas — the only React/engine bridge"]

    subgraph Engine["engine (imperative)"]
        VP["Viewport — viewTransform, resize, coord conversion"]
        TR["ToolRouter — active tool FSM"]
        ST["Store — doc, selection, ephemeral, history"]
        RL["RenderLoop — rAF, dirty flags"]
        SC["SceneCanvas"]
        OV["OverlayCanvas"]
    end

    EditorCanvas --> VP
    EditorCanvas --> TR
    EditorCanvas --> RL
    TR --> ST
    ST --> RL
    RL --> SC
    RL --> OV

    subgraph tools["/tools"]
        SelectTool
        PenTool
        RectTool
        EllipseTool
        LineTool
        TextTool
    end
    TR -.-> SelectTool
```

Boundary contract:

- `EditorCanvas` owns the DOM (two stacked `<canvas>` elements,
  `ResizeObserver`, event listeners) and forwards *normalized* events inward.
- Nothing inside `engine/` imports React.
- React reads engine state only through `store.subscribe()`.

---

## 2. Document model

```ts
type Id = string;              // nanoid-style, generated at creation

interface Doc {
  id: Id;
  name: string;
  schemaVersion: number;       // persistence migration key
  shapes: Map<Id, Shape>;      // entity storage — O(1) lookup by id
  order: Id[];                 // z-order, index 0 = back, last = front
  selection: Set<Id>;          // session state; persisted but not undoable
}

interface Style {
  stroke: string;              // css color
  strokeWidth: number;         // world units
  fill: string | null;
  opacity: number;             // 0..1
}

type Shape =
  | RectShape    // { type:'rect',    x, y, w, h }
  | EllipseShape // { type:'ellipse', cx, cy, rx, ry }
  | LineShape    // { type:'line',    x1, y1, x2, y2, head?: 'arrow' }
  | PathShape    // { type:'path',    points: Pt[], closed: boolean }
  | ImageShape   // { type:'image',   x, y, w, h, src }   — src = data: URL
  | TextShape;   // { type:'text',    x, y, text, fontFamily, fontSize }
//   every variant also carries { id, style } via a shared ShapeBase

interface Pt { x: number; y: number }   // world units, always
```

Design notes:

- **`order` array + `shapes` map** (not a tree): flat z-order covers our
  scope; layers-lite (S/C-level feature) maps onto the same structure with a
  `layerId` field later — no remodel needed.
- **`PathShape.points`** for pen strokes, polygons, stars, arrows — one
  primitive covers all polyline-ish shapes; `closed` distinguishes polygon
  from open stroke. Large paths may migrate to `Float64Array` in Stage 10
  (serialization boundary handles both).
- **Cached `Path2D`** lives on a side-table keyed by id (`pathCache: Map<Id,
  {path: Path2D, dirty: bool}>`), never inside `Shape` — keeps `Shape` plain
  serializable data.
- **Selection inside `Doc`** per the spec, but excluded from undo history and
  from equality-sensitive persistence diffs; it travels with autosave only
  for convenience.

---

## 3. Coordinate spaces & view transform

Three spaces, two conversions:

```
client px (event.clientX/Y)
   │  − boundingRect.left/top          (once, in EditorCanvas)
   ▼
element CSS px
   │  ÷ devicePixelRatio is NOT here — DPR applies only inside the canvas
   │  ctx transform; all engine math works in CSS px
   ▼
screen px  ──(view matrix M)⁻¹──►  world units
```

```ts
interface ViewTransform { tx: number; ty: number; scale: number }
// screen = world · scale + t        (M = translate(t) · scale(s))
// world  = (screen − t) / scale     (via M.inverse())
```

Implementation uses `DOMMatrix` / `DOMPoint` (`new DOMMatrix().translate(tx,
ty).scale(s)`), giving `transformPoint`/`inverse()` for free and matching
`ctx.setTransform(m)` directly.

**Zoom-to-cursor invariant.** Keep the world point `w` under cursor `p`
fixed across a scale change `s → s'`:

```
p = w·s + t   (before)
p = w·s' + t' (after)  ⇒  w = (p − t)/s

    t' = p − w·s'
```

Wheel handler: `s' = clamp(s · e^(−δy·k), MIN, MAX)`, then `t' = p − w·s'`.

**Rendering DPR:** `canvas.width = cssW · dpr`, and each frame begins
`ctx.setTransform(dpr·s, 0, 0, dpr·s, dpr·tx, dpr·ty)` — i.e. DPR folds into
the same matrix; world math never sees it.

---

## 4. Render loop

```mermaid
flowchart TD
    M["mutation or view change"] --> DF["sceneDirty = true"]
    G["gesture pointermove, preview change"] --> OF["overlayDirty = true"]
    DF --> RAF
    OF --> RAF
    subgraph RAF["requestAnimationFrame — single persistent loop"]
        C1{"sceneDirty?"} -->|yes| DS["drawScene — setTransform, iterate doc.order, cull, paint"]
        C2{"overlayDirty?"} -->|yes| DO["drawOverlay — selection chrome, marquee, previews"]
        DS --> CLR["clear flags"]
        DO --> CLR
    end
```

- `drawScene(ctx, doc, view, …, cull)`: computes visible world rect
  `worldRect(screenRect, M⁻¹)`, then the `CullIndex` (flat Shape[] +
  Float64Array bounds, invalidated on `doc` events) answers the
  intersect test over typed-array memory — 25ms → 4.3ms at 50k shapes
  (LEARNINGS §10).
- **Overlay is independent**: it can repaint at pointermove frequency without
  touching the scene bitmap. Scene repaint is the expensive path and is only
  dirtied by doc/view changes.
- Previews during a gesture are drawn by the overlay as *ghosts* (e.g. the
  dragged shape painted at its transient offset on the overlay, scene
  unchanged until commit). Alternative considered — mutating the doc live and
  undoing on cancel — rejected: it would dirty the scene every move and
  complicate undo.

---

## 5. Tool state machine

Common pattern per tool — states `idle → pressed → dragging → commit`, with
transitions driven by normalized pointer events:

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> pressed : pointerdown, capture, record p0
    pressed --> idle : pointerup within threshold, treated as click
    pressed --> dragging : dist over 3px in screen space
    dragging --> dragging : pointermove, update ephemeral preview
    dragging --> commit : pointerup
    pressed --> idle : pointercancel or Escape
    dragging --> idle : pointercancel or Escape, discard preview
    commit --> idle : dispatch command
```

Rules:

- **3px threshold in screen space** (zoom-independent feel); measured with
  `setPointerCapture` held so drags leaving the element still complete.
- **Grab offset in world space:** on move-select, store
  `grabOffset = shapePos − pointerWorld` once at `pressed`; during drag the
  preview position is `pointerWorld + grabOffset` — no drift, no corner snap.
- **Ephemeral state** for previews lives in the store's `ephemeral` slot
  (`{previewShapes?, marqueeRect?, transientOffset?}`), read by the overlay
  renderer, never by the scene renderer or persistence.
- **Direction-dependent marquee:** on every move, compare current vs anchor x:
  `dx ≥ 0` (left→right) → candidates = shapes **fully contained** in the
  rect; `dx < 0` (right→left) → candidates = shapes **intersecting** the
  rect. Committed to `doc.selection` on `pointerup`.
- `Escape` / `pointercancel` always returns to `idle` and clears ephemeral
  state — no half-committed geometry.

```ts
interface Tool {
  readonly id: ToolId;
  onPointerDown(e: EnginePointerEvent): void;
  onPointerMove(e: EnginePointerEvent): void;
  onPointerUp(e: EnginePointerEvent): void;
  onCancel(): void;              // Escape / pointercancel / tool switch
}
// EnginePointerEvent = { world: Pt, screen: Pt, shiftKey, altKey, button, … }
```

---

## 6. Hit testing

`hitTest(doc, worldPt, tol)` iterates `doc.order` **back-to-front**
(topmost first) and returns the first hit:

1. Cheap reject: `worldPt` outside shape bbox (inflated by `tol =
   HANDLE_PX/scale` so strokes stay clickable at any zoom).
2. Precise: `ctx.isPointInPath(path2d, x, y)` for fills;
   `isPointInStroke` for strokes/lines. The shared `pathCache` supplies the
   `Path2D`; a scratch 1×1 canvas context performs the tests so the display
   contexts stay untouched.

Selection-resize-handle hit test runs **before** shape hit test and lives in
screen space (handles are constant px).

---

## 7. Undo / redo

```ts
interface Command {
  readonly label: string;
  do(doc: Doc): void;
  undo(doc: Doc): void;
  merge?(prev: Command): Command | null; // optional coalescing
}

class History {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];
  dispatch(cmd: Command) {
    cmd.do(doc);
    const top = this.undoStack.at(-1);
    const merged = cmd.merge?.(top);
    if (merged) this.undoStack[this.undoStack.length-1] = merged;
    else        this.undoStack.push(cmd);
    this.redoStack.length = 0;      // new branch kills redo
    notify();
  }
  undo() { const c = this.undoStack.pop(); if (c) { c.undo(doc); this.redoStack.push(c); notify(); } }
  redo() { symmetric }
}
```

**Gesture coalescing.** A drag is one undo step — but we get this *for
free*: gestures mutate only ephemeral state, and the command (with the full
before→after delta) is created once at `pointerup`. `merge()` exists for the
remaining continuous cases (e.g. arrow-key nudges: consecutive nudges to the
same selection within N ms merge into one step).

**Redo-clear semantics:** any `dispatch` clears the redo stack — standard
linear-history behavior.

**Command vs memento — trade-off (decision: commands).**

| | Command (chosen) | Memento (rejected) |
|---|---|---|
| Memory | Stores only the delta (ids + before/after fields) | Full doc snapshot per step — heavy at 10k shapes |
| Inverse | Hand-written per op — must be exact, bugs = corrupt undo | Free (restore snapshot) — but blunt |
| Coalescing | Natural via `merge()` | Needs diffing |
| Complexity | N command classes | 1 mechanism |

Commands win on memory and coalescing; the cost (hand-verified inverses) is
bounded — our op set is small (add/delete/move/resize/style/z-order/text)
and each inverse is unit-testable (`do→undo` round-trip = identity).

**Selection and undo:** selection changes are not commands (undoing a click
would feel wrong); instead, commands adjust selection as a side effect (e.g.
`DeleteShapes` removes deleted ids from `doc.selection` in both directions).

---

## 8. Event-flow sequence diagrams

### 8.1 Draw rect

```mermaid
sequenceDiagram
    participant U as User
    participant EC as EditorCanvas
    participant VP as Viewport
    participant RT as RectTool
    participant ST as Store
    participant RL as RenderLoop

    U->>EC: pointerdown
    EC->>VP: normalize to screen, then world
    VP->>RT: onPointerDown(world, screen)
    RT->>RT: state=pressed, p0=world
    U->>EC: pointermove past 3px
    EC->>VP: normalize
    VP->>RT: onPointerMove
    RT->>ST: ephemeral.preview = Rect(p0 to cur)
    ST->>RL: overlayDirty
    RL-->>U: overlay repaints ghost rect
    U->>EC: pointerup
    VP->>RT: onPointerUp
    RT->>ST: dispatch(AddShapeCommand)
    ST->>ST: do() mutates doc.shapes and doc.order
    ST->>RL: sceneDirty, overlayDirty, clear preview
    RL-->>U: scene repaints with real rect
    ST-->>EC: notify, canUndo = true
```

### 8.2 Select + move shape

```mermaid
sequenceDiagram
    participant U as User
    participant EC as EditorCanvas
    participant VP as Viewport
    participant RT as SelectTool
    participant HIT as hitTest
    participant ST as Store
    participant RL as RenderLoop

    U->>EC: pointerdown on shape
    EC->>VP: normalize
    VP->>RT: onPointerDown
    RT->>HIT: hitTest(worldPt, tol)
    HIT-->>RT: shapeId (topmost)
    RT->>ST: setSelection({id}) - not a command
    RT->>RT: state=pressed, grab = shape.pos - world
    ST->>RL: overlayDirty, handles appear
    U->>EC: pointermove past 3px
    VP->>RT: onPointerMove
    RT->>ST: ephemeral.offset = (world + grab) - origPos
    ST->>RL: overlayDirty, ghost at new pos
    U->>EC: pointerup
    VP->>RT: onPointerUp
    RT->>ST: dispatch(MoveShapes with ids, dx, dy)
    ST->>RL: sceneDirty, repaint
```

### 8.3 Marquee select

```mermaid
sequenceDiagram
    participant U as User
    participant VP as Viewport
    participant RT as SelectTool
    participant HIT as hitTest
    participant ST as Store

    U->>VP: pointerdown on empty space
    VP->>RT: onPointerDown, hitTest = null
    RT->>RT: state=pressed, anchor=world
    U->>VP: pointermove past 3px
    VP->>RT: onPointerMove, state=marquee
    RT->>RT: rect = bbox(anchor, cur)
    RT->>RT: mode = contained if rightward, else intersecting
    RT->>HIT: candidates(doc, rect, mode)
    RT->>ST: ephemeral.marquee = {rect, candidates}
    Note over ST: overlay paints rubber band and candidate highlight
    U->>VP: pointerup
    VP->>RT: onPointerUp
    RT->>ST: setSelection(candidates)
```

### 8.4 Wheel zoom

```mermaid
sequenceDiagram
    participant U as User
    participant EC as EditorCanvas
    participant VP as Viewport
    participant ST as Store
    participant RL as RenderLoop

    U->>EC: wheel (cursor p, deltaY)
    EC->>VP: onWheel(p_screen, deltaY)
    VP->>VP: w = (p - t)/s
    VP->>VP: s' = clamp(s * exp(-deltaY * k))
    VP->>VP: t' = p - w*s' (zoom-to-cursor invariant)
    VP->>ST: setView({t', s'})
    ST->>RL: sceneDirty + overlayDirty
    RL-->>U: repaint - point under cursor stays put
```

---

## 9. Persistence

**IndexedDB** (raw promise-wrapped API in `engine/persist/db.ts` — no
wrapper lib; the surface is ~100 lines):

```
db: "easydraw" v1
├─ store "docs"  keyPath "id"
│    { id, name, schemaVersion, shapes: Shape[], order: Id[],
│      selection: Id[], updatedAt }
├─ store "meta"  keyPath "id"
│    { id, name, updatedAt, shapeCount }   ← doc list never loads image
│                                             data URLs through getAll
└─ store "kv"    out-of-line keys          ← currently just "lastDocId"
```

- **Shapes serialize as-is** — `Shape` is already plain data: no Maps, no
  DOM objects (side caches own Path2D/Image). `ImageShape.src` carries a
  data URL, which killed the planned `assets` blob store entirely —
  images serialize with the doc, no extra lifecycle.
- **Autosave:** the engine subscribes to `doc`+`selection` events → 800ms
  trailing debounce → `put` doc + meta. Flush on `beforeunload` +
  `visibilitychange→hidden`.
- **Multi-doc:** `store.loadDoc` swaps document contents **in place**
  (object identity survives — tools captured the reference), history
  stacks reset. Switching = flush pending save → `loadDoc`.
- **Ordering rule learned the hard way:** every doc lifecycle op must
  either flush or cancel the pending debounced save BEFORE touching IDB —
  a save firing between `deleteDoc` and the switch resurrected deleted
  meta; a save firing after the swap wrote the wrong doc. (LEARNINGS §11)
- **Versioning:** `SCHEMA_VERSION` constant on every record;
  `deserializeDoc` refuses unknown versions loudly. Migration table lands
  here when v2 exists.
- **Doc list UI** lives in the TopBar "Documents" menu (list / new /
  open / delete / JSON import); rename is the title field.

---

## 10. Interaction & shortcut map (final)

| Input | Action |
|-------|--------|
| `V` `B` `R` `O` `L` `T` | select · pen · rect · ellipse · line · text |
| `Cmd/Ctrl+Z` · `+Shift+Z` · `Ctrl+Y` | undo / redo |
| `Delete` / `Backspace` | delete selection |
| `Space`+drag or middle-drag | pan (grab/grabbing cursor) |
| Wheel | zoom to cursor · `+`/`-`/`0` zoom steps/reset · Fit button zoom-to-fit · wheel+ctrl = pinch |
| `Escape` | cancel gesture / clear selection / cancel polygon |
| `Shift`+click | toggle-select · arrows nudge (coalesced) or pan |
| `G` | snap-to-grid toggle (also `#` toolbar button) |
| `Enter` / dblclick | commit polygon · dblclick text → reopen editor |
| Drag & drop | import images/SVG at drop point |

Tool keys route through `engine.onToolRequest` → React state →
`setTool` — the toolbar's pressed state stays React-owned.
