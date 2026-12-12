/**
 * tools/penTool.ts — freehand strokes.
 *
 * Pipeline (docs, Stage 4):
 *   coalesced pointer samples          (getCoalescedEvents — we don't drop
 *   → min-distance decimation           the fast swipes the OS merged)
 *   → live PathShape preview (overlay)
 *   → Douglas-Peucker simplify on commit → AddShapeCommand
 *
 * Distances are computed in screen px and converted via pxToWorld so the
 * feel stays identical at any zoom — zoomed-in drawing captures more
 * world-space detail, which is what you want.
 */
import type { Pt, Shape } from "../engine/types";
import { pathShape } from "../engine/model/shapes";
import { simplifyDouglasPeucker } from "../engine/geometry/simplify";
import type { EnginePointerEvent, Tool, ToolContext } from "./types";

const MIN_SAMPLE_PX = 2; // decimation: ignore moves smaller than this
const SIMPLIFY_EPS_PX = 1; // DP tolerance, screen px → world units

export class PenTool implements Tool {
  private points: Pt[] | null = null;
  private minDistWorld = 0;

  constructor(private readonly ctx: ToolContext) {}

  onPointerDown(e: EnginePointerEvent): void {
    if (e.button !== 0) return;
    this.points = [e.world];
    this.minDistWorld = this.ctx.pxToWorld(MIN_SAMPLE_PX);
  }

  onPointerMove(e: EnginePointerEvent): void {
    if (!this.points) return;
    const last = this.points[this.points.length - 1]!;
    for (const p of e.samples) {
      if (Math.hypot(p.x - last.x, p.y - last.y) >= this.minDistWorld) {
        this.points.push(p);
      }
    }
    this.ctx.setPreview(this.preview());
  }

  onPointerUp(e: EnginePointerEvent): void {
    if (!this.points) return;
    // Final point in case pointerup lands beyond the decimation radius.
    this.points.push(e.world);
    const eps = this.ctx.pxToWorld(SIMPLIFY_EPS_PX);
    const simplified = simplifyDouglasPeucker(this.points, eps);
    if (simplified.length >= 2) {
      const ds = this.ctx.drawingStyle();
      this.ctx.commitShape(
        pathShape(simplified, false, {
          stroke: ds.stroke,
          strokeWidth: ds.strokeWidth,
        }),
      );
    }
    this.reset();
  }

  onCancel(): void {
    this.reset();
  }

  private preview(): Shape {
    const ds = this.ctx.drawingStyle();
    return pathShape(this.points ?? [], false, {
      stroke: ds.stroke,
      strokeWidth: ds.strokeWidth,
    });
  }

  private reset(): void {
    this.points = null;
    this.ctx.setPreview(null);
  }
}
