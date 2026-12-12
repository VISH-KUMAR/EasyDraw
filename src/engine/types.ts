/**
 * engine/types.ts — shared kernel types for the editor engine.
 *
 * Everything in `src/engine/` is framework-free TypeScript: no React imports
 * and no DOM globals (no DOMMatrix — we carry our own affine math) so the
 * whole engine runs in plain Node under Vitest. See docs/ARCHITECTURE.md §3
 * for the dependency rule `ui → tools → engine`.
 */

/** Identifiers for the drawing/select tools shown in the toolbar.
 *  One entry per tool state machine implemented in `src/tools/` (Stage 4+). */
export type ToolId =
  | "select"
  | "pen"
  | "rect"
  | "ellipse"
  | "line"
  | "polygon"
  | "star"
  | "arrow"
  | "text";

/** A point in *world* units — the coordinate space the document lives in.
 *  Screen/element pixels never enter the engine; conversion happens once at
 *  the viewport boundary (docs/LLD.md §3). */
export interface Pt {
  x: number;
  y: number;
}

/** Opaque entity id — generated at shape creation (docs/LLD.md §2). */
export type Id = string;

/** Paint attributes shared by all shapes. Widths are in *world* units —
 *  they scale with zoom, which is what a drawing editor wants. */
export interface Style {
  stroke: string;          // css color
  strokeWidth: number;     // world units
  fill: string | null;     // null = unfilled
  opacity: number;         // 0..1
}

export const DEFAULT_STYLE: Style = {
  stroke: "#1a1a1a",
  strokeWidth: 2,
  fill: null,
  opacity: 1,
};

// ---------------------------------------------------------------------------
// Shape — the discriminated union. `type` is the tag; always `switch` on it
// exhaustively (docs/LLD.md §2). New primitives in Stage 6 extend this union.
// ---------------------------------------------------------------------------

interface ShapeBase {
  id: Id;
  style: Style;
}

export interface RectShape extends ShapeBase {
  type: "rect";
  x: number;
  y: number;
  w: number; // may be negative mid-drag; normalized at commit
  h: number;
}

export interface EllipseShape extends ShapeBase {
  type: "ellipse";
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface LineShape extends ShapeBase {
  type: "line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  head?: "arrow"; // Stage 6
}

/** Polyline-ish shapes: pen strokes, polygons, stars. `closed` separates a
 *  fillable polygon from an open stroke (docs/LLD.md §2). */
export interface PathShape extends ShapeBase {
  type: "path";
  points: Pt[];
  closed: boolean;
}

/** Text is special: it has no Path2D representation — the renderer draws
 *  it with `fillText` and hit testing uses the stored measured box. `w`/`h`
 *  are measured at commit time and serialized with the shape so bboxes
 *  stay exact without needing a canvas context. */
export interface TextShape extends ShapeBase {
  type: "text";
  x: number;
  y: number; // top-left origin (textBaseline = "top")
  text: string;
  w: number;
  h: number;
  fontSize: number;   // world units — scales with zoom like shapes
  fontFamily: string;
}

/** Raster image (imported). `src` is a data: URL — bytes ride inside the
 *  shape so the doc stays serializable and undo/redo is pure data. The
 *  drawable HTMLImageElement lives in a side cache keyed by src (same
 *  pattern as PathCache — models stay plain data). */
export interface ImageShape extends ShapeBase {
  type: "image";
  x: number;
  y: number;
  w: number;
  h: number;
  src: string;
}

export type Shape =
  | RectShape
  | EllipseShape
  | LineShape
  | PathShape
  | TextShape
  | ImageShape;

// ---------------------------------------------------------------------------
// Doc — the single source of truth (docs/LLD.md §2)
// ---------------------------------------------------------------------------

export interface Doc {
  id: Id;
  name: string;
  schemaVersion: number;      // persistence migration key (Stage 11)
  shapes: Map<Id, Shape>;     // entity storage — O(1) lookup
  order: Id[];                // z-order; index 0 = back, last = front
  selection: Set<Id>;         // session state — not undoable
}

export const SCHEMA_VERSION = 1;
