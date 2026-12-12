/**
 * tools/selectTool.ts — Stage 5 will implement hit-test select, drag-move,
 * marquee, and resize handles. Stubbed now so the tool id exists and the
 * router can switch to it without crashing.
 */
import type { EnginePointerEvent, Tool, ToolContext } from "./types";

export class SelectTool implements Tool {
  constructor(private readonly ctx: ToolContext) {
    void this.ctx; // used in Stage 5
  }

  onPointerDown(_e: EnginePointerEvent): void {}
  onPointerMove(_e: EnginePointerEvent): void {}
  onPointerUp(_e: EnginePointerEvent): void {}
  onCancel(): void {}
}
