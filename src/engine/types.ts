/**
 * engine/types.ts — shared kernel types for the editor engine.
 *
 * Everything in `src/engine/` is framework-free TypeScript: no React imports
 * allowed (see docs/ARCHITECTURE.md §3 for the dependency rule
 * `ui → tools → engine`). Types live here so both layers can share them.
 */

/** Identifiers for the drawing/select tools shown in the toolbar.
 *  One entry per tool state machine implemented in `src/tools/` (Stage 4+). */
export type ToolId =
  | "select"
  | "pen"
  | "rect"
  | "ellipse"
  | "line"
  | "text";

/** A point in *world* units — the coordinate space the document lives in.
 *  Screen/element pixels never enter the engine; conversion happens once at
 *  the viewport boundary (docs/LLD.md §3). */
export interface Pt {
  x: number;
  y: number;
}
