/**
 * tools/ellipseTool.ts — drag a diagonal bounding box, get the inscribed
 * ellipse: center = midpoint, radii = half the drag extents.
 */
import type { Pt, Shape } from "../engine/types";
import { ellipseShape } from "../engine/model/shapes";
import { DragShapeTool } from "./dragShapeTool";

export class EllipseTool extends DragShapeTool {
  protected makeShape(start: Pt, cur: Pt): Shape {
    return ellipseShape(
      (start.x + cur.x) / 2,
      (start.y + cur.y) / 2,
      Math.abs(cur.x - start.x) / 2,
      Math.abs(cur.y - start.y) / 2,
    );
  }
}
