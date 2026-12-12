/**
 * tools/textTool.ts — click to place a DOM textarea overlay at the world
 * point; Enter/blur commits a TextShape; Escape cancels.
 *
 * The DOM input (not canvas rendering) is the right tool for text entry —
 * real IME/selection/clipboard support for free (docs/ARCHITECTURE.md §4).
 * The committed TextShape carries measured w/h so the rest of the engine
 * treats it as a normal rect-ish shape.
 */
import { textShape } from "../engine/model/shapes";
import type { EnginePointerEvent, Tool, ToolContext } from "./types";

export const TEXT_FONT_SIZE = 24; // world units
export const TEXT_FONT_FAMILY = "sans-serif";

export class TextTool implements Tool {
  constructor(private readonly ctx: ToolContext) {}

  onPointerDown(e: EnginePointerEvent): void {
    if (e.button !== 0) return;
    const world = this.ctx.snap(e.world);
    const ds = this.ctx.drawingStyle();
    this.ctx.openTextEditor(world, TEXT_FONT_SIZE, (text) => {
      if (text && text.trim().length > 0) {
        this.ctx.commitShape(
          textShape(world.x, world.y, text, TEXT_FONT_SIZE, TEXT_FONT_FAMILY, {
            stroke: ds.stroke,
          }),
        );
      }
    });
  }

  onPointerMove(_e: EnginePointerEvent): void {}
  onPointerUp(_e: EnginePointerEvent): void {}
  onCancel(): void {}
}
