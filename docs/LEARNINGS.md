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
