/**
 * tools/selectTool.ts — the most complex tool FSM (docs/LLD.md §5, §8.2-3).
 *
 * States: idle → pressed → moving | marquee | resizing → commit.
 *
 *  - click            → hit-test topmost shape; shift toggles membership
 *  - drag on shape    → move (world-space grab, 3px screen threshold,
 *                       ghost preview on overlay, one command on release)
 *  - drag on empty    → marquee; direction decides semantics:
 *                       left→right = contained, right→left = intersecting
 *  - drag on a handle → anchored resize (opposite corner/edge pinned)
 *  - hover            → cursor feedback (resize cursors per handle)
 */
import type { Id, Pt, Shape } from "../engine/types";
import type { BBox } from "../engine/geometry/bbox";
import { bboxContains, bboxIntersects } from "../engine/geometry/bbox";
import { rectShape, shapeBBox } from "../engine/model/shapes";
import { scaleShape, unionBBox } from "../engine/geometry/transform";
import {
  MoveShapesCommand,
  snapshotShapes,
} from "../engine/commands/moveShapes";
import { UpdateShapesCommand } from "../engine/commands/updateShapes";
import { DeleteShapesCommand } from "../engine/commands/deleteShapes";
import { measureText } from "../engine/model/textMetrics";
import type { EnginePointerEvent, Tool, ToolContext } from "./types";

const DRAG_THRESHOLD_PX = 3;
const HANDLE_HIT_PX = 7;

/** Handle indices around the selection bbox:
 *   0 NW   1 N   2 NE
 *   7 W          3 E
 *   6 SW   5 S   4 SE                                       */
const HANDLE_CURSORS = [
  "nwse-resize",
  "ns-resize",
  "nesw-resize",
  "ew-resize",
  "nwse-resize",
  "ns-resize",
  "nesw-resize",
  "ew-resize",
];

/** True for handles that move the bbox's min-X (west side), etc. */
const MOVES_MIN_X = new Set([0, 6, 7]);
const MOVES_MAX_X = new Set([2, 3, 4]);
const MOVES_MIN_Y = new Set([0, 1, 2]);
const MOVES_MAX_Y = new Set([4, 5, 6]);

type SelectState =
  | { mode: "idle" }
  | { mode: "pressed"; anchorWorld: Pt; anchorScreen: Pt; hitId: Id | null }
  | { mode: "moving"; anchor: Pt; before: Map<Id, Shape> }
  | {
      mode: "marquee";
      anchorWorld: Pt;
      anchorScreen: Pt;
      candidates: Set<Id>;
    }
  | { mode: "resizing"; handle: number; origBBox: BBox; before: Map<Id, Shape> };

export class SelectTool implements Tool {
  private state: SelectState = { mode: "idle" };

  constructor(private readonly ctx: ToolContext) {}

  // -- helpers --------------------------------------------------------------

  private selectedShapes(): Shape[] {
    const out: Shape[] = [];
    for (const id of this.ctx.doc.selection) {
      const s = this.ctx.doc.shapes.get(id);
      if (s) out.push(s);
    }
    return out;
  }

  private selBBoxWorld(): BBox | null {
    return unionBBox(this.selectedShapes());
  }

  /** Selection bbox projected to screen px — handles live in screen space
   *  (constant size at any zoom, docs/LLD.md §6). */
  private selBBoxScreen(): BBox | null {
    const w = this.selBBoxWorld();
    if (!w) return null;
    const tl = this.ctx.view.worldToScreen({ x: w.minX, y: w.minY });
    const br = this.ctx.view.worldToScreen({ x: w.maxX, y: w.maxY });
    return { minX: tl.x, minY: tl.y, maxX: br.x, maxY: br.y };
  }

  private hitHandle(bb: BBox, p: Pt): number {
    const cx = (bb.minX + bb.maxX) / 2;
    const cy = (bb.minY + bb.maxY) / 2;
    const spots: Pt[] = [
      { x: bb.minX, y: bb.minY }, // 0 NW
      { x: cx, y: bb.minY }, //      1 N
      { x: bb.maxX, y: bb.minY }, // 2 NE
      { x: bb.maxX, y: cy }, //      3 E
      { x: bb.maxX, y: bb.maxY }, // 4 SE
      { x: cx, y: bb.maxY }, //      5 S
      { x: bb.minX, y: bb.maxY }, // 6 SW
      { x: bb.minX, y: cy }, //      7 W
    ];
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i]!;
      if (Math.hypot(p.x - s.x, p.y - s.y) <= HANDLE_HIT_PX) return i;
    }
    return -1;
  }

  /** New bbox from dragging `handle` of `orig` to `cur` (world units). */
  private resizedBBox(orig: BBox, handle: number, cur: Pt): BBox {
    let { minX, minY, maxX, maxY } = orig;
    if (MOVES_MIN_X.has(handle)) minX = cur.x;
    if (MOVES_MAX_X.has(handle)) maxX = cur.x;
    if (MOVES_MIN_Y.has(handle)) minY = cur.y;
    if (MOVES_MAX_Y.has(handle)) maxY = cur.y;
    // Normalize — dragging past the anchor mirrors the shape (allowed).
    return {
      minX: Math.min(minX, maxX),
      minY: Math.min(minY, maxY),
      maxX: Math.max(minX, maxX),
      maxY: Math.max(minY, maxY),
    };
  }

  /** Anchor point + scale factors mapping origBBox → newBBox. The anchor
   *  is the corner/edge OPPOSITE the dragged handle — it stays put. */
  private resizeParams(
    orig: BBox,
    next: BBox,
    handle: number,
  ): { origin: Pt; sx: number; sy: number } {
    const origin = {
      x: MOVES_MIN_X.has(handle) ? orig.maxX : orig.minX,
      y: MOVES_MIN_Y.has(handle) ? orig.maxY : orig.minY,
    };
    const origW = orig.maxX - orig.minX;
    const origH = orig.maxY - orig.minY;
    const movesX = MOVES_MIN_X.has(handle) || MOVES_MAX_X.has(handle);
    const movesY = MOVES_MIN_Y.has(handle) || MOVES_MAX_Y.has(handle);
    return {
      origin,
      sx: movesX && origW !== 0 ? (next.maxX - next.minX) / origW : 1,
      sy: movesY && origH !== 0 ? (next.maxY - next.minY) / origH : 1,
    };
  }

  // -- events ---------------------------------------------------------------

  onPointerDown(e: EnginePointerEvent): void {
    if (e.button !== 0) return;
    const doc = this.ctx.doc;

    // 1. Handles first — they're screen-space and take priority over
    //    whatever shape is underneath.
    const bb = this.selBBoxScreen();
    if (bb) {
      const h = this.hitHandle(bb, e.screen);
      if (h >= 0) {
        this.state = {
          mode: "resizing",
          handle: h,
          origBBox: this.selBBoxWorld()!,
          before: snapshotShapes(doc, doc.selection),
        };
        return;
      }
    }

    // 2. Shape hit (topmost) — or empty space (marquee/clear candidate).
    const hitId = this.ctx.hitTest(e.world);
    if (hitId && !e.shiftKey && !doc.selection.has(hitId)) {
      this.ctx.setSelection([hitId]);
    }
    this.state = {
      mode: "pressed",
      anchorWorld: e.world,
      anchorScreen: e.screen,
      hitId,
    };
  }

  onPointerMove(e: EnginePointerEvent): void {
    const s = this.state;
    switch (s.mode) {
      case "idle":
        this.updateHoverCursor(e);
        break;

      case "pressed": {
        const dist = Math.hypot(
          e.screen.x - s.anchorScreen.x,
          e.screen.y - s.anchorScreen.y,
        );
        if (dist < DRAG_THRESHOLD_PX) break;
        this.state = s.hitId
          ? {
              mode: "moving",
              anchor: s.anchorWorld,
              before: snapshotShapes(this.ctx.doc, this.ctx.doc.selection),
            }
          : {
              mode: "marquee",
              anchorWorld: s.anchorWorld,
              anchorScreen: s.anchorScreen,
              candidates: new Set(),
            };
        this.onPointerMove(e); // process this event in the new state
        break;
      }

      case "moving": {
        // Snap the DELTA — movement quantizes to grid steps, so shapes
        // keep their off-grid alignment (grid snap, not grid magnet).
        this.ctx.patchEphemeral({
          moveOffset: this.ctx.snap({
            x: e.world.x - s.anchor.x,
            y: e.world.y - s.anchor.y,
          }),
        });
        break;
      }

      case "marquee": {
        const rect: BBox = {
          minX: Math.min(s.anchorWorld.x, e.world.x),
          minY: Math.min(s.anchorWorld.y, e.world.y),
          maxX: Math.max(s.anchorWorld.x, e.world.x),
          maxY: Math.max(s.anchorWorld.y, e.world.y),
        };
        // Direction-dependent (owner's choice): rightward = contained,
        // leftward = intersecting — AutoCAD-style.
        const contained = e.screen.x >= s.anchorScreen.x;
        const candidates = new Set<Id>();
        for (const id of this.ctx.doc.order) {
          const shape = this.ctx.doc.shapes.get(id);
          if (!shape) continue;
          const bb = shapeBBox(shape);
          if (contained ? bboxContains(rect, bb) : bboxIntersects(rect, bb)) {
            candidates.add(id);
          }
        }
        s.candidates = candidates;
        this.ctx.patchEphemeral({ marquee: { rect, candidateIds: candidates } });
        break;
      }

      case "resizing": {
        const nb = this.resizedBBox(s.origBBox, s.handle, this.ctx.snap(e.world));
        this.ctx.setPreview(
          rectShape(nb.minX, nb.minY, nb.maxX - nb.minX, nb.maxY - nb.minY, {
            stroke: "#1a73e8",
            strokeWidth: this.ctx.pxToWorld(1),
          }),
        );
        break;
      }
    }
  }

  onPointerUp(e: EnginePointerEvent): void {
    const s = this.state;
    this.state = { mode: "idle" };
    const doc = this.ctx.doc;

    switch (s.mode) {
      case "pressed": {
        if (s.hitId) {
          if (e.shiftKey) {
            const sel = new Set(doc.selection);
            if (sel.has(s.hitId)) sel.delete(s.hitId);
            else sel.add(s.hitId);
            this.ctx.setSelection(sel);
          } else if (doc.selection.size > 1 || !doc.selection.has(s.hitId)) {
            this.ctx.setSelection([s.hitId]);
          }
        } else if (!e.shiftKey) {
          this.ctx.setSelection([]);
        }
        break;
      }

      case "moving": {
        const d = this.ctx.snap({
          x: e.world.x - s.anchor.x,
          y: e.world.y - s.anchor.y,
        });
        if (d.x !== 0 || d.y !== 0) {
          this.ctx.dispatch(
            new MoveShapesCommand([...doc.selection], d.x, d.y, s.before),
          );
        }
        this.ctx.patchEphemeral({ moveOffset: null });
        break;
      }

      case "marquee": {
        this.ctx.setSelection(s.candidates);
        this.ctx.patchEphemeral({ marquee: null });
        break;
      }

      case "resizing": {
        const nb = this.resizedBBox(s.origBBox, s.handle, this.ctx.snap(e.world));
        const { origin, sx, sy } = this.resizeParams(s.origBBox, nb, s.handle);
        const after = new Map<Id, Shape>();
        for (const [id, shape] of s.before) {
          after.set(id, scaleShape(shape, origin, sx, sy));
        }
        this.ctx.dispatch(new UpdateShapesCommand("Resize", s.before, after));
        this.ctx.setPreview(null);
        break;
      }
    }
  }

  /** Double-click a TextShape → reopen the DOM editor seeded with its
   *  text. Commit goes through commands: empty text deletes the shape,
   *  otherwise a before/after UpdateShapesCommand carries the new text +
   *  re-measured box (undoable either way). */
  onDoubleClick(e: EnginePointerEvent): void {
    const hitId = this.ctx.hitTest(e.world);
    const shape = hitId ? this.ctx.doc.shapes.get(hitId) : null;
    if (!shape || shape.type !== "text") return;
    const orig = shape;
    this.ctx.openTextEditor(
      { x: orig.x, y: orig.y },
      orig.fontSize,
      (text) => {
        if (text === null) return; // Escape — leave the shape alone
        if (text.trim().length === 0) {
          this.ctx.dispatch(new DeleteShapesCommand(this.ctx.doc, [orig.id]));
          return;
        }
        const { w, h } = measureText(text, orig.fontSize, orig.fontFamily);
        const before = new Map([[orig.id, orig]]);
        const after = new Map([[orig.id, { ...orig, text, w, h }]]);
        this.ctx.dispatch(new UpdateShapesCommand("Edit text", before, after));
      },
      { initial: orig.text, color: orig.style.stroke },
    );
  }

  onCancel(): void {
    this.state = { mode: "idle" };
    this.ctx.patchEphemeral({ moveOffset: null, marquee: null });
    this.ctx.setPreview(null);
    // Clear the INLINE cursor — an inline style would override the
    // data-tool stylesheet (crosshair etc.) on the next tool. Empty
    // string hands cursor control back to CSS.
    this.ctx.setCursor("");
  }

  /** Idle-time cursor: resize cursor over handles, move over selection. */
  private updateHoverCursor(e: EnginePointerEvent): void {
    const bb = this.selBBoxScreen();
    if (bb) {
      const h = this.hitHandle(bb, e.screen);
      if (h >= 0) {
        this.ctx.setCursor(HANDLE_CURSORS[h]!);
        return;
      }
      const inside =
        e.screen.x >= bb.minX &&
        e.screen.x <= bb.maxX &&
        e.screen.y >= bb.minY &&
        e.screen.y <= bb.maxY;
      this.ctx.setCursor(inside ? "move" : "default");
      return;
    }
    this.ctx.setCursor("default");
  }
}
