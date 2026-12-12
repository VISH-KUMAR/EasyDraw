/**
 * src/tools — one file per tool, each implementing the Tool interface
 * (onPointerDown/onPointerMove/onPointerUp/onCancel — docs/LLD.md §5).
 * `router.ts` owns the active-tool dispatch; `types.ts` defines the seam.
 */
export { ToolRouter } from "./router";
export type { EnginePointerEvent, Tool, ToolContext } from "./types";
