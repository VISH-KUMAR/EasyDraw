/**
 * hit/hitTest.ts — point → shape resolution (docs/LLD.md §6).
 *
 * Two-phase per shape, iterating `doc.order` back-to-front (topmost wins):
 *   1. cheap reject — inflated bbox miss ⇒ skip
 *   2. precise — isPointInPath for filled shapes, isPointInStroke always
 *
 * The Path2D comes from the shared PathCache — same geometry that painted
 * the pixel, so hit-testing can never disagree with rendering.
 *
 * `isPointInPath/Stroke(path, x, y)` takes coordinates in *untransformed*
 * user space — we pass world units directly, and set `lineWidth` on the
 * scratch context to the shape's world stroke width.
 */
import type { Doc, Id, Pt } from "../types";
import type { PathCache } from "../model/pathCache";
import { shapeBBox } from "../model/shapes";
import { bboxInflate } from "../geometry/bbox";

/** Click tolerance in screen px — converted to world units by the caller. */
export const HIT_TOL_PX = 6;

/** Returns a bound tester holding one scratch 1×1 context — keeps the
 *  display contexts' state untouched. */
export function createHitTester(pathCache: PathCache) {
  const scratch = document.createElement("canvas").getContext("2d");
  if (!scratch) throw new Error("2d context unavailable for hit testing");

  return function hitTest(doc: Doc, pt: Pt, tolWorld: number): Id | null {
    for (let i = doc.order.length - 1; i >= 0; i--) {
      const id = doc.order[i]!;
      const shape = doc.shapes.get(id);
      if (!shape) continue;

      const bb = bboxInflate(shapeBBox(shape), tolWorld);
      if (pt.x < bb.minX || pt.x > bb.maxX || pt.y < bb.minY || pt.y > bb.maxY)
        continue;

      // Text: the stored measured box IS the precise test — no Path2D.
      if (shape.type === "text") return id;

      const path = pathCache.get(shape);
      const st = shape.style;
      if (st.fill && scratch.isPointInPath(path, pt.x, pt.y)) return id;
      // Thin strokes get tolerance floor so 1px lines stay clickable.
      scratch.lineWidth = Math.max(st.strokeWidth, tolWorld * 2);
      if (scratch.isPointInStroke(path, pt.x, pt.y)) return id;
    }
    return null;
  };
}
