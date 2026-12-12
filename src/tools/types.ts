/**
 * tools/types.ts — the tool contract (docs/LLD.md §5).
 *
 * Tools implement a small state machine (`idle → pressed → dragging →
 * commit`). They receive *normalized* pointer events — `clientX` has already
 * been converted to screen and world coordinates by the engine boundary.
 * Tools never touch the scene canvas during a gesture: they update the
 * ephemeral preview (overlay) and dispatch ONE command on commit.
 */
import type { Pt, Shape } from "../engine/types";

export interface EnginePointerEvent {
  /** Position in world units (post-view-transform). */
  world: Pt;
  /** Position in element CSS px (pre-view-transform). */
  screen: Pt;
  /** For pen: all world-space samples since the last event
   *  (`getCoalescedEvents()`), including the current point. Other tools
   *  get a single-element array. */
  samples: Pt[];
  button: number;
  shiftKey: boolean;
  altKey: boolean;
  pointerId: number;
}

/** Services the engine hands to tools. Deliberately narrow — tools can't
 *  reach the doc, the history, or React; they can only preview and commit. */
export interface ToolContext {
  /** Commit a finished shape via command (one undo step). */
  commitShape(shape: Shape): void;
  /** Set the gesture preview shape (null clears). Overlay-only. */
  setPreview(shape: Shape | null): void;
  /** Convert screen px → world units (for zoom-stable thresholds). */
  pxToWorld(px: number): number;
}

export interface Tool {
  onPointerDown(e: EnginePointerEvent): void;
  onPointerMove(e: EnginePointerEvent): void;
  onPointerUp(e: EnginePointerEvent): void;
  /** Escape / pointercancel / tool-switch: drop any in-progress gesture. */
  onCancel(): void;
}
