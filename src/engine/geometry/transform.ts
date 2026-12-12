/**
 * geometry/transform.ts — pure shape transforms returning NEW shape objects
 * (same id, new geometry). Commands swap objects in `doc.shapes`, which is
 * also how the PathCache auto-invalidates: it keys on object identity, so a
 * replaced shape simply misses the cache (docs/LEARNINGS.md, Stage 3).
 */
import type { BBox } from "./bbox";
import type { Pt, Shape } from "../types";
import { shapeBBox } from "../model/shapes";

export function translateShape(s: Shape, dx: number, dy: number): Shape {
  switch (s.type) {
    case "rect":
      return { ...s, x: s.x + dx, y: s.y + dy };
    case "ellipse":
      return { ...s, cx: s.cx + dx, cy: s.cy + dy };
    case "line":
      return { ...s, x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy };
    case "path":
      return { ...s, points: s.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
    case "text":
      return { ...s, x: s.x + dx, y: s.y + dy };
    case "image":
      return { ...s, x: s.x + dx, y: s.y + dy };
  }
}

/** Non-uniform scale about a fixed origin — used by anchored resize:
 *  `f(v) = origin + (v − origin) · s`. `sx`/`sy` may be 1 on the pinned
 *  axis for edge handles. */
export function scaleShape(
  s: Shape,
  origin: Pt,
  sx: number,
  sy: number,
): Shape {
  const fx = (v: number) => origin.x + (v - origin.x) * sx;
  const fy = (v: number) => origin.y + (v - origin.y) * sy;
  switch (s.type) {
    case "rect":
      return { ...s, x: fx(s.x), y: fy(s.y), w: s.w * sx, h: s.h * sy };
    case "ellipse":
      return { ...s, cx: fx(s.cx), cy: fy(s.cy), rx: s.rx * Math.abs(sx), ry: s.ry * Math.abs(sy) };
    case "line":
      return { ...s, x1: fx(s.x1), y1: fy(s.y1), x2: fx(s.x2), y2: fy(s.y2) };
    case "path":
      return { ...s, points: s.points.map((p) => ({ x: fx(p.x), y: fy(p.y) })) };
    case "text":
      // Font size scales with the box — that's what a user expects when
      // dragging a resize handle on text.
      return {
        ...s,
        x: fx(s.x),
        y: fy(s.y),
        w: s.w * Math.abs(sx),
        h: s.h * Math.abs(sy),
        fontSize: s.fontSize * Math.abs(sy),
      };
    case "image":
      return { ...s, x: fx(s.x), y: fy(s.y), w: s.w * sx, h: s.h * sy };
  }
}

/** Union bbox of a set of shapes — the selection rectangle. */
export function unionBBox(shapes: Iterable<Shape>): BBox | null {
  let out: BBox | null = null;
  for (const s of shapes) {
    const b = shapeBBox(s);
    out = out
      ? {
          minX: Math.min(out.minX, b.minX),
          minY: Math.min(out.minY, b.minY),
          maxX: Math.max(out.maxX, b.maxX),
          maxY: Math.max(out.maxY, b.maxY),
        }
      : { ...b };
  }
  return out;
}
