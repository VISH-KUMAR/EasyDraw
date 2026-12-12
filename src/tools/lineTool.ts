/**
 * tools/lineTool.ts — press at one endpoint, release at the other.
 */
import type { Pt, Shape } from "../engine/types";
import { lineShape } from "../engine/model/shapes";
import { DragShapeTool } from "./dragShapeTool";

export class LineTool extends DragShapeTool {
  protected makeShape(start: Pt, cur: Pt): Shape {
    const ds = this.ctx.drawingStyle();
    return lineShape(start.x, start.y, cur.x, cur.y, {
      stroke: ds.stroke,
      strokeWidth: ds.strokeWidth,
    });
  }
}
