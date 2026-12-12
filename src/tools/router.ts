/**
 * tools/router.ts — dispatches normalized pointer events to the active tool.
 * Switching tools cancels any in-progress gesture first — no half-committed
 * geometry can leak across tools (docs/LLD.md §5).
 */
import type { ToolId } from "../engine/types";
import type { EnginePointerEvent, Tool, ToolContext } from "./types";
import { SelectTool } from "./selectTool";
import { PenTool } from "./penTool";
import { RectTool } from "./rectTool";
import { EllipseTool } from "./ellipseTool";
import { LineTool } from "./lineTool";
import { TextTool } from "./textTool";

export class ToolRouter {
  private readonly tools: Map<ToolId, Tool>;
  private active: Tool;

  constructor(ctx: ToolContext, initial: ToolId = "select") {
    this.tools = new Map<ToolId, Tool>([
      ["select", new SelectTool(ctx)],
      ["pen", new PenTool(ctx)],
      ["rect", new RectTool(ctx)],
      ["ellipse", new EllipseTool(ctx)],
      ["line", new LineTool(ctx)],
      ["text", new TextTool(ctx)],
    ]);
    this.active = this.tools.get(initial)!;
  }

  setActive(id: ToolId): void {
    const next = this.tools.get(id);
    if (!next || next === this.active) return;
    this.active.onCancel();
    this.active = next;
  }

  onPointerDown(e: EnginePointerEvent): void {
    this.active.onPointerDown(e);
  }

  onPointerMove(e: EnginePointerEvent): void {
    this.active.onPointerMove(e);
  }

  onPointerUp(e: EnginePointerEvent): void {
    this.active.onPointerUp(e);
  }

  cancel(): void {
    this.active.onCancel();
  }
}
