/**
 * tools/textTool.ts — Stage 6 will implement DOM-overlay text input.
 * Stubbed now so the tool id exists.
 */
import type { EnginePointerEvent, Tool, ToolContext } from "./types";

export class TextTool implements Tool {
  constructor(private readonly ctx: ToolContext) {
    void this.ctx; // used in Stage 6
  }

  onPointerDown(_e: EnginePointerEvent): void {}
  onPointerMove(_e: EnginePointerEvent): void {}
  onPointerUp(_e: EnginePointerEvent): void {}
  onCancel(): void {}
}
