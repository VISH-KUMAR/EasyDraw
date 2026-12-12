/**
 * model/shapes.ts — shape factories, per-shape bbox, and Shape → Path2D
 * conversion. One geometry source (`toPath2D`) feeds both painting and
 * hit testing so the two can never drift (docs/LLD.md §6).
 */
import type {
  Doc,
  EllipseShape,
  Id,
  ImageShape,
  LineShape,
  PathShape,
  Pt,
  RectShape,
  Shape,
  Style,
  TextShape,
} from "../types";
import { measureText } from "./textMetrics";
import { DEFAULT_STYLE, SCHEMA_VERSION } from "../types";
import type { BBox } from "../geometry/bbox";
import { bboxFromPoints } from "../geometry/bbox";

let counter = 0;
/** Simple unique-enough id for a local single-user app. Prefixed for
 *  readability in devtools; collision-safe via counter + random suffix. */
export function newId(): Id {
  return `s${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createDoc(name = "Untitled"): Doc {
  return {
    id: newId(),
    name,
    schemaVersion: SCHEMA_VERSION,
    shapes: new Map(),
    order: [],
    selection: new Set(),
  };
}

/** Append a shape to the document, in front of everything else.
 *  Construction/seeding only — user-facing mutations go through
 *  AddShapeCommand so they're undoable (docs/LLD.md §7). */
export function addShape(doc: Doc, shape: Shape): void {
  doc.shapes.set(shape.id, shape);
  doc.order.push(shape.id);
}

export function rectShape(
  x: number,
  y: number,
  w: number,
  h: number,
  style: Partial<Style> = {},
): RectShape {
  return { id: newId(), type: "rect", x, y, w, h, style: { ...DEFAULT_STYLE, ...style } };
}

export function ellipseShape(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  style: Partial<Style> = {},
): EllipseShape {
  return { id: newId(), type: "ellipse", cx, cy, rx, ry, style: { ...DEFAULT_STYLE, ...style } };
}

export function lineShape(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  style: Partial<Style> = {},
  head?: "arrow",
): LineShape {
  return { id: newId(), type: "line", x1, y1, x2, y2, head, style: { ...DEFAULT_STYLE, ...style } };
}

export function pathShape(
  points: Pt[],
  closed: boolean,
  style: Partial<Style> = {},
): PathShape {
  return { id: newId(), type: "path", points, closed, style: { ...DEFAULT_STYLE, ...style } };
}

/** Text shape — w/h measured NOW (DOM) and baked into the shape, so
 *  shapeBBox/hitTest/serialization never need a canvas context. */
export function imageShape(
  x: number,
  y: number,
  w: number,
  h: number,
  src: string,
  style: Partial<Style> = {},
): ImageShape {
  return { id: newId(), type: "image", x, y, w, h, src, style: { ...DEFAULT_STYLE, ...style } };
}

export function textShape(
  x: number,
  y: number,
  text: string,
  fontSize: number,
  fontFamily: string,
  style: Partial<Style> = {},
): TextShape {
  const { w, h } = measureText(text, fontSize, fontFamily);
  return {
    id: newId(),
    type: "text",
    x,
    y,
    text,
    w,
    h,
    fontSize,
    fontFamily,
    style: { ...DEFAULT_STYLE, ...style },
  };
}

// ---------------------------------------------------------------------------
// Geometry: bbox per shape variant
// ---------------------------------------------------------------------------

/** Identity-keyed bbox memo (Stage 10): recomputing per-frame costs
 *  ~20ms at 50k shapes — a path shape's bbox iterates all its points.
 *  WeakMap is the right structure: transforms always REPLACE shape
 *  objects (new identity → auto-invalidate) and evicted entries GC
 *  themselves. Callers must never mutate the returned BBox. */
const bboxCache = new WeakMap<Shape, BBox>();

export function shapeBBox(shape: Shape): BBox {
  const hit = bboxCache.get(shape);
  if (hit) return hit;
  const bb = computeShapeBBox(shape);
  bboxCache.set(shape, bb);
  return bb;
}

function computeShapeBBox(shape: Shape): BBox {
  switch (shape.type) {
    case "rect": {
      // w/h may be negative mid-drag; normalize here rather than
      // forbidding it — preview correctness for free.
      const minX = Math.min(shape.x, shape.x + shape.w);
      const maxX = Math.max(shape.x, shape.x + shape.w);
      const minY = Math.min(shape.y, shape.y + shape.h);
      const maxY = Math.max(shape.y, shape.y + shape.h);
      return { minX, minY, maxX, maxY };
    }
    case "ellipse":
      return {
        minX: shape.cx - shape.rx,
        minY: shape.cy - shape.ry,
        maxX: shape.cx + shape.rx,
        maxY: shape.cy + shape.ry,
      };
    case "line":
      return bboxFromPoints([
        { x: shape.x1, y: shape.y1 },
        { x: shape.x2, y: shape.y2 },
      ]);
    case "path":
      return bboxFromPoints(shape.points);
    case "text":
      // w/h are measured and stored on the shape — exact box.
      return {
        minX: shape.x,
        minY: shape.y,
        maxX: shape.x + shape.w,
        maxY: shape.y + shape.h,
      };
    case "image":
      return {
        minX: shape.x,
        minY: shape.y,
        maxX: shape.x + shape.w,
        maxY: shape.y + shape.h,
      };
  }
}

// ---------------------------------------------------------------------------
// Shape → Path2D. Path2D is a DOM type — this file is the ONE place the
// engine touches it, kept out of the pure-math modules so they stay
// Node-testable. Rendering and hit testing share this geometry.
// ---------------------------------------------------------------------------

export function shapeToPath2D(shape: Shape): Path2D {
  const p = new Path2D();
  switch (shape.type) {
    case "rect": {
      // Path2D.rect can't express negative w/h → normalize.
      const x = Math.min(shape.x, shape.x + shape.w);
      const y = Math.min(shape.y, shape.y + shape.h);
      const w = Math.abs(shape.w);
      const h = Math.abs(shape.h);
      p.rect(x, y, w, h);
      break;
    }
    case "ellipse":
      p.ellipse(shape.cx, shape.cy, shape.rx, shape.ry, 0, 0, Math.PI * 2);
      break;
    case "line": {
      p.moveTo(shape.x1, shape.y1);
      p.lineTo(shape.x2, shape.y2);
      if (shape.head === "arrow") {
        // Arrowhead: filled triangle appended to the same path. The
        // renderer fills line+arrow paths with the stroke color — the
        // open line subpath fills to zero area (invisible), only the
        // triangle shows. One Path2D, no split paths needed.
        const tri = arrowHeadTriangle(shape);
        if (tri) {
          p.moveTo(tri[0].x, tri[0].y);
          p.lineTo(tri[1].x, tri[1].y);
          p.lineTo(tri[2].x, tri[2].y);
          p.closePath();
        }
      }
      break;
    }
    case "path": {
      const [first, ...rest] = shape.points;
      if (!first) break;
      p.moveTo(first.x, first.y);
      for (const pt of rest) p.lineTo(pt.x, pt.y);
      if (shape.closed) p.closePath();
      break;
    }
    case "text":
      // No Path2D representation — the renderer uses fillText and the
      // hit tester uses the stored box. Empty path is a safe fallback.
      break;
    case "image":
      // Hit test = the image's own rect (the renderer draws, not strokes,
      // this path — the image itself is the pixel content).
      p.rect(shape.x, shape.y, shape.w, shape.h);
      break;
  }
  return p;
}

/** Arrowhead triangle for a `head === "arrow"` line, in world units —
 *  [tip, wing1, wing2]. Shared by `shapeToPath2D` and the SVG exporter
 *  so both draw identical geometry. Null for zero-length lines. */
export function arrowHeadTriangle(shape: LineShape): [Pt, Pt, Pt] | null {
  const dx = shape.x2 - shape.x1;
  const dy = shape.y2 - shape.y1;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  const ux = dx / len;
  const uy = dy / len;
  const headLen = Math.max(5 * shape.style.strokeWidth, 6);
  const headWid = headLen * 0.65;
  const bx = shape.x2 - ux * headLen; // base center
  const by = shape.y2 - uy * headLen;
  const px = -uy; // perpendicular unit
  const py = ux;
  return [
    { x: shape.x2, y: shape.y2 },
    { x: bx + (px * headWid) / 2, y: by + (py * headWid) / 2 },
    { x: bx - (px * headWid) / 2, y: by - (py * headWid) / 2 },
  ];
}
