/**
 * tools/types.ts — the tool contract (docs/LLD.md §5).
 *
 * Tools implement a small state machine (`idle → pressed → dragging →
 * commit`). They receive *normalized* pointer events — `clientX` has already
 * been converted to screen and world coordinates by the engine boundary.
 * Tools never touch the scene canvas during a gesture: they update
 * ephemeral state (overlay) and dispatch ONE command on commit.
 */
import type { Command } from "../engine/commands/command";
import type { Doc, Id, Pt, Shape, Style } from "../engine/types";
import type { Ephemeral } from "../engine/store";
import type { ViewTransform } from "../engine/render/viewTransform";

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

/** Services the engine hands to tools. Read access to doc/view is direct
 *  (tools must read geometry); *writes* go only through the methods — tools
 *  can't mutate the document except via commands. */
export interface ToolContext {
  /** Read-only access to the document (hit testing, selection reads). */
  readonly doc: Doc;
  /** Read-only access to the view transform (space conversions). */
  readonly view: ViewTransform;

  /** Commit a finished shape via command (one undo step). */
  commitShape(shape: Shape): void;
  /** Dispatch any command — move/resize/delete commit paths. */
  dispatch(cmd: Command): void;
  /** Selection is session state, not a command (docs/LLD.md §7). */
  setSelection(ids: Iterable<Id>): void;
  /** Set the gesture preview shape (null clears). Overlay-only. */
  setPreview(shape: Shape | null): void;
  /** Merge ephemeral gesture state (moveOffset, marquee). Overlay-only. */
  patchEphemeral(patch: Partial<Ephemeral>): void;
  /** Topmost shape under a world point, or null (bbox → Path2D test). */
  hitTest(world: Pt): Id | null;
  /** Convert screen px → world units (for zoom-stable thresholds). */
  pxToWorld(px: number): number;
  /** Set the canvas CSS cursor (select tool uses it for handles/hover). */
  setCursor(cursor: string): void;
  /** The "current drawing style" — stroke/fill chosen in the toolbar. */
  drawingStyle(): Style;
  /** Snap a world point to the grid when snap-to-grid is on; identity
   *  when off. Tools apply it to geometry commit points (draw anchors,
   *  polygon vertices, move deltas, resize endpoints) — not to hit tests
   *  or cursors. Pen strokes deliberately don't snap. */
  snap(p: Pt): Pt;
  /** Open the DOM text editor at a world point; calls back with the
   *  entered text, or null on cancel. Only one editor exists at a time.
   *  `initial`/`color` seed it for editing an existing TextShape. */
  openTextEditor(
    world: Pt,
    fontSize: number,
    onDone: (text: string | null) => void,
    opts?: { initial?: string; color?: string },
  ): void;
}

export interface Tool {
  onPointerDown(e: EnginePointerEvent): void;
  onPointerMove(e: EnginePointerEvent): void;
  onPointerUp(e: EnginePointerEvent): void;
  /** Escape / pointercancel / tool-switch: drop any in-progress gesture. */
  onCancel(): void;
  /** Optional: polygon closes on double-click. */
  onDoubleClick?(e: EnginePointerEvent): void;
  /** Optional: polygon commits on Enter, etc. */
  onKeyDown?(e: KeyboardEvent): void;
}
