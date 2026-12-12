/**
 * tools/dragShapeTool.ts — shared state machine for the "press at A, drag
 * to B, commit on release" tools (rect, ellipse, line).
 *
 * FSM (docs/LLD.md §5): pressed → dragging once the pointer moves past a
 * 3 *screen-px* threshold — zoom-independent feel; clicks that don't
 * cross the threshold commit nothing.
 */
import type { Pt, Shape } from "../engine/types";
import type { EnginePointerEvent, Tool, ToolContext } from "./types";

const DRAG_THRESHOLD_PX = 3;

export abstract class DragShapeTool implements Tool {
  private startWorld: Pt | null = null;
  private startScreen: Pt | null = null;
  private dragging = false;

  constructor(protected readonly ctx: ToolContext) {}

  /** Build the shape from the anchor and current points (world space). */
  protected abstract makeShape(start: Pt, cur: Pt): Shape;

  onPointerDown(e: EnginePointerEvent): void {
    if (e.button !== 0) return;
    this.startWorld = this.ctx.snap(e.world);
    this.startScreen = e.screen;
    this.dragging = false;
  }

  onPointerMove(e: EnginePointerEvent): void {
    if (!this.startWorld || !this.startScreen) return;
    // Threshold measured in screen space so it feels identical at any zoom.
    if (!this.dragging) {
      const distPx = Math.hypot(
        e.screen.x - this.startScreen.x,
        e.screen.y - this.startScreen.y,
      );
      if (distPx < DRAG_THRESHOLD_PX) return;
      this.dragging = true;
    }
    this.ctx.setPreview(this.makeShape(this.startWorld, this.ctx.snap(e.world)));
  }

  onPointerUp(e: EnginePointerEvent): void {
    if (!this.startWorld) return;
    if (this.dragging) {
      this.ctx.commitShape(
        this.makeShape(this.startWorld, this.ctx.snap(e.world)),
      );
    }
    this.reset();
  }

  onCancel(): void {
    this.reset();
  }

  private reset(): void {
    this.startWorld = null;
    this.startScreen = null;
    this.dragging = false;
    this.ctx.setPreview(null);
  }
}
