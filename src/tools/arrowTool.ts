/**
 * tools/arrowTool.ts — drag a line, get an arrowhead at the release end.
 * The head geometry lives in shapeToPath2D (one Path2D for line+head).
 */
import type { Pt, Shape } from "../engine/types";
import { lineShape } from "../engine/model/shapes";
import { DragShapeTool } from "./dragShapeTool";

export class ArrowTool extends DragShapeTool {
  protected makeShape(start: Pt, cur: Pt): Shape {
    const ds = this.ctx.drawingStyle();
    return lineShape(
      start.x,
      start.y,
      cur.x,
      cur.y,
      { stroke: ds.stroke, strokeWidth: ds.strokeWidth },
      "arrow",
    );
  }
}
