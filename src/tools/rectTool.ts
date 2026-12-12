/**
 * tools/rectTool.ts — drag a diagonal, get a rect. Raw w/h can be negative
 * mid-drag (dragging up-left); `shapeBBox`/`shapeToPath2D` normalize it, so
 * no special-casing needed here or at commit.
 */
import type { Pt, Shape } from "../engine/types";
import { rectShape } from "../engine/model/shapes";
import { DragShapeTool } from "./dragShapeTool";

export class RectTool extends DragShapeTool {
  protected makeShape(start: Pt, cur: Pt): Shape {
    const ds = this.ctx.drawingStyle();
    return rectShape(start.x, start.y, cur.x - start.x, cur.y - start.y, {
      stroke: ds.stroke,
      strokeWidth: ds.strokeWidth,
      fill: ds.fill,
    });
  }
}
