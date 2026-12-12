/**
 * tools/starTool.ts — drag from center to an outer vertex. The star
 * rotates with the drag direction; point count and inner ratio are fixed
 * defaults (PRD S2: "sensible defaults").
 */
import type { Pt, Shape } from "../engine/types";
import { pathShape } from "../engine/model/shapes";
import { starPoints } from "../engine/geometry/star";
import { DragShapeTool } from "./dragShapeTool";

const STAR_POINTS = 5;
const INNER_RATIO = 0.45;

export class StarTool extends DragShapeTool {
  protected makeShape(start: Pt, cur: Pt): Shape {
    const r = Math.hypot(cur.x - start.x, cur.y - start.y);
    const rotation = Math.atan2(cur.y - start.y, cur.x - start.x);
    const ds = this.ctx.drawingStyle();
    return pathShape(starPoints(start, r, rotation, STAR_POINTS, INNER_RATIO), true, {
      stroke: ds.stroke,
      strokeWidth: ds.strokeWidth,
      fill: ds.fill,
    });
  }
}
