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
