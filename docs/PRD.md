# PRD — EasyDraw

**Status:** Draft for review (Stage 1)
**Last updated:** 2026-12-12

## 1. Product vision

A minimal, friendly canvas drawing editor in the spirit of **autodraw.com**:
an uncluttered UI, a big clean canvas, a slim left-hand toolbar, and no
visual noise. The user opens the app and draws immediately — no sign-up, no
setup, no mode dialogs.

This project has a dual goal:

- **Product:** a genuinely usable, well-engineered drawing editor.
- **Learning:** an exercise in building a canvas engine from scratch — document
  model, command-based undo, hit testing, render pipeline — with documented
  trade-offs kept in `docs/LEARNINGS.md`.

## 2. Target users & stories

Single local user. No accounts, no collaboration.

| ID | User story |
|----|-----------|
| US-1 | As a user, I can draw freehand strokes and primitive shapes with the mouse so that I can sketch an idea quickly. |
| US-2 | As a user, I can select shapes (click, shift-click, marquee) and move/resize/delete them so that I can refine my drawing. |
| US-3 | As a user, I can undo/redo any edit so that mistakes are cheap. |
| US-4 | As a user, I can zoom and pan the canvas so that I can work on details and large scenes. |
| US-5 | As a user, my work is autosaved and restored on reload so that I never lose progress. |
| US-6 | As a user, I can import SVG files and raster images onto the canvas. |
| US-7 | As a user, I can export my drawing as PNG/SVG/JSON so that I can use it elsewhere. |
| US-8 | As a user, I can manage multiple named documents so that I can keep separate drawings. |
| US-9 | As a user, keyboard shortcuts mirror the toolbar so I can work without reaching for the mouse. |

## 3. Feature list — MoSCoW

### Must have (core editor)

| # | Feature | Acceptance criteria |
|---|---------|--------------------|
| M1 | Freehand pen tool | Drag produces a smooth stroke; stroke simplifies on release (Douglas-Peucker); stroke persists and is selectable. |
| M2 | Rect / ellipse / line tools | Drag previews on overlay; release commits shape; shape is selectable/movable. |
| M3 | Click select + shift multi-select | Clicking topmost shape selects it; shift-click toggles membership; click empty space clears selection. |
| M4 | Move | Dragging a selected shape moves it with a live preview; release commits; drag under 3px is treated as a click. |
| M5 | Marquee select | Drag on empty space shows rubber band; **direction-dependent**: left→right selects fully-contained shapes, right→left selects intersecting; release commits selection. |
| M6 | Resize via handles | 8 handles on selection bbox; per-handle cursors; opposite corner/edge anchored; screen-space handle size (constant px at any zoom). |
| M7 | Delete | `Delete`/`Backspace` removes selection; undoable. |
| M8 | Undo/redo | Every mutation (add/move/resize/delete/z-order) is one undo step per gesture; `Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`, `Ctrl+Y`; toolbar buttons; redo stack cleared on new command. |
| M9 | Zoom & pan | Wheel zooms to cursor (clamped); space-drag or middle-button pans; zoom-to-fit button; canvas stays crisp at all zooms. |
| M10 | Autosave | Edits persist to IndexedDB (debounced); reload restores document; `beforeunload`/`visibilitychange` flush. |
| M11 | PNG export | Scene re-rendered at chosen scale to a fresh canvas — never upscaling the display bitmap; exported file opens correctly. |
| M12 | App shell | Left icon toolbar (select, pen, rect, ellipse, line, text, import, undo, redo), minimal top bar (doc name, export); canvas fills viewport and resizes via `ResizeObserver` with correct `devicePixelRatio` scaling. |

### Should have

| # | Feature | Acceptance criteria |
|---|---------|--------------------|
| S1 | Polygon tool | Click-click-click vertices; double-click or Enter closes; shape editable like others. |
| S2 | Star generator | Drag defines outer radius; produces a closed star path; parameters (points, inner ratio) fixed at sensible defaults. |
| S3 | Arrow tool | Drag produces a line with an arrowhead; resizable/movable like a line. |
| S4 | Text tool | Click places a DOM overlay input; commit writes text shape to canvas; double-click re-edits. |
| S5 | Multi-document | Doc-aware persistence from day one (records keyed by `docId`); document list UI (new/rename/delete/switch) delivered in a later stage; each doc has independent autosave. |
| S6 | SVG import | File input / drag-drop parses SVG → shapes/paths into our model or `Path2D`; fidelity limits documented. |
| S7 | Raster image import | PNG/JPEG drop → `createImageBitmap` → image shape at drop point in world coords, aspect preserved; undoable. |
| S8 | Snap-to-grid + grid layer | Toggleable; grid prerendered offscreen; snapping applies to draw/move/resize. |
| S9 | SVG export | Shape model serialized to a valid standalone `.svg`. |
| S10 | JSON save/load | Full document round-trips through a `.json` file with schema version. |
| S11 | Z-order ops | Bring forward/send backward via shortcuts; undoable. |

### Could have

- C1 Rotate handles on selection
- C2 Pinch-to-zoom on touchpads/tablets
- C3 Layers-lite panel (visibility toggles)
- C4 Shape grouping
- C5 Copy/paste/duplicate
- C6 Color/style picker beyond default palette *(partially delivered in Stage 6: MS Paint-style popover palette — 20 colors, Outline/Fill targets; custom color input still open)*

### Won't have (explicit out of scope)

- W1 Real-time collaboration, sharing, accounts, cloud sync
- W2 Raster painting (brushes, flood fill, filters, eraser-on-bitmap)
- W3 Mobile/touch-first UI (pointer events make basic touch work, but we don't design for it)
- W4 Animation/timeline features
- W5 Full SVG spec fidelity (filters, gradients, clip paths — best-effort import only)
- W6 Plugin system / extensibility API

## 4. Non-functional requirements

| # | Requirement | Target |
|---|------------|--------|
| NF1 | Interaction perf | 60fps during pan/drag/zoom at ~5k shapes; degrade gracefully beyond. |
| NF2 | Render correctness | Canvas is a pure function of `(document, viewTransform, ephemeral UI state)`; no state stored in pixels. |
| NF3 | Data safety | Autosave loses ≤ ~1s of work on crash; no corruption across schema versions (migrations). |
| NF4 | Code quality | TypeScript strict; all mutations via commands; pointer events only; testable logic unit-tested (Vitest). |
| NF5 | Reviewability | Small conventional commits per feature; docs updated each stage. |

## 5. Open questions carried into design

- Marquee direction rule is **resolved**: direction-dependent (AutoCAD-style). Visual cue: different rubber-band style per direction is a could-have polish item.
- Multi-document scope: persistence is doc-aware from day one; the doc-list UI is deliberately deferred. PRD treats S5 as a "should" split across stages.
- Selection persistence across reload: unspecified — default is to persist it harmlessly with the doc and clear on load if it feels wrong in testing.
