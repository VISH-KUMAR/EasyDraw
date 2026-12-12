/**
 * tools/polygonTool.ts — click-click-click vertices; double-click or Enter
 * closes the polygon; Escape cancels.
 *
 * FSM is looser than the drag tools: each pointerdown appends a vertex,
 * pointermove draws the open path + a live edge to the cursor. A second
 * click's pointerdown fires before dblclick, so the last vertex is a
 * duplicate — commit() dedupes it.
 */
import type { Pt, Shape } from "../engine/types";
import { pathShape } from "../engine/model/shapes";
import type { EnginePointerEvent, Tool, ToolContext } from "./types";

const VERTEX_DEDUP_PX = 2;

export class PolygonTool implements Tool {
  private points: Pt[] = [];

  constructor(private readonly ctx: ToolContext) {}

  onPointerDown(e: EnginePointerEvent): void {
    if (e.button !== 0) return;
    this.points.push(this.ctx.snap(e.world));
  }

  onPointerMove(e: EnginePointerEvent): void {
    if (this.points.length === 0) return;
    // Open path + rubber edge to the cursor.
    this.ctx.setPreview(this.preview(this.ctx.snap(e.world)));
  }

  onPointerUp(_e: EnginePointerEvent): void {
    // Vertices commit on pointerdown — nothing to do on release.
  }

  onDoubleClick(_e: EnginePointerEvent): void {
    this.commit();
  }

  onKeyDown(e: KeyboardEvent): void {
    if (e.key === "Enter") this.commit();
  }

  onCancel(): void {
    this.points = [];
    this.ctx.setPreview(null);
  }

  private preview(cursor: Pt): Shape {
    const ds = this.ctx.drawingStyle();
    return pathShape([...this.points, cursor], false, {
      stroke: ds.stroke,
      strokeWidth: ds.strokeWidth,
      fill: ds.fill,
    });
  }

  private commit(): void {
    // Drop the duplicate vertex the dblclick's second pointerdown added.
    const dedup = this.ctx.pxToWorld(VERTEX_DEDUP_PX);
    while (
      this.points.length > 1 &&
      Math.hypot(
        this.points[this.points.length - 1]!.x - this.points[this.points.length - 2]!.x,
        this.points[this.points.length - 1]!.y - this.points[this.points.length - 2]!.y,
      ) < dedup
    ) {
      this.points.pop();
    }

    if (this.points.length >= 3) {
      const ds = this.ctx.drawingStyle();
      this.ctx.commitShape(
        pathShape([...this.points], true, {
          stroke: ds.stroke,
          strokeWidth: ds.strokeWidth,
          fill: ds.fill,
        }),
      );
    }
    this.onCancel();
  }
}
