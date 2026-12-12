/**
 * render/overlay.ts — selection chrome and gesture previews on the overlay
 * canvas. Repaints independently of the scene (own dirty flag), so it may
 * redraw on every pointermove during gestures (docs/LLD.md §4).
 *
 * Coordinate spaces on one canvas:
 *  - preview/ghost shapes → world space (scale with zoom like real shapes)
 *  - selection chrome, handles, rubber band → screen space (constant px)
 */
import type { Doc, Shape } from "../types";
import type { Ephemeral } from "../store";
import type { ViewTransform } from "./viewTransform";
import type { BBox } from "../geometry/bbox";
import { shapeBBox, shapeToPath2D } from "../model/shapes";
import { unionBBox } from "../geometry/transform";

const ACCENT = "#1a73e8";
const HANDLE_PX = 7;

function strokeShape(
  ctx: CanvasRenderingContext2D,
  shape: Shape,
  alpha = 1,
): void {
  const path = shapeToPath2D(shape);
  const st = shape.style;
  ctx.globalAlpha = alpha;
  if (st.fill) {
    ctx.fillStyle = st.fill;
    ctx.fill(path);
  }
  ctx.strokeStyle = st.stroke;
  ctx.lineWidth = st.strokeWidth;
  ctx.stroke(path);
  ctx.globalAlpha = 1;
}

/** 8 handle squares (screen space) on a selection bbox. */
function drawHandles(ctx: CanvasRenderingContext2D, bb: BBox): void {
  const cx = (bb.minX + bb.maxX) / 2;
  const cy = (bb.minY + bb.maxY) / 2;
  const spots: [number, number][] = [
    [bb.minX, bb.minY],
    [cx, bb.minY],
    [bb.maxX, bb.minY],
    [bb.maxX, cy],
    [bb.maxX, bb.maxY],
    [cx, bb.maxY],
    [bb.minX, bb.maxY],
    [bb.minX, cy],
  ];
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  for (const [x, y] of spots) {
    ctx.fillRect(x - HANDLE_PX / 2, y - HANDLE_PX / 2, HANDLE_PX, HANDLE_PX);
    ctx.strokeRect(x - HANDLE_PX / 2, y - HANDLE_PX / 2, HANDLE_PX, HANDLE_PX);
  }
}

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  doc: Doc,
  view: ViewTransform,
  ephemeral: Ephemeral,
  cssW: number,
  cssH: number,
  dpr: number,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  void cssW;
  void cssH;

  const selShapes: Shape[] = [];
  for (const id of doc.selection) {
    const s = doc.shapes.get(id);
    if (s) selShapes.push(s);
  }

  // ---- world-space pass ----------------------------------------------------
  view.applyTo(ctx, dpr);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Move ghosts: selected shapes drawn at their transient offset (scene
  // bitmap still shows the originals — ghost = "where it will land").
  if (ephemeral.moveOffset && selShapes.length > 0) {
    const { x, y } = ephemeral.moveOffset;
    ctx.translate(x, y);
    for (const s of selShapes) strokeShape(ctx, s, 0.85);
    ctx.translate(-x, -y);
  }

  // Single-shape previews (draw tools ghost, resize ghost).
  if (ephemeral.previewShape) {
    strokeShape(ctx, ephemeral.previewShape, 0.85);
  }

  // ---- screen-space pass ---------------------------------------------------
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Marquee rubber band + candidate highlight.
  if (ephemeral.marquee) {
    const { rect, candidateIds } = ephemeral.marquee;
    const tl = view.worldToScreen({ x: rect.minX, y: rect.minY });
    const br = view.worldToScreen({ x: rect.maxX, y: rect.maxY });
    ctx.fillStyle = "rgba(26, 115, 232, 0.08)";
    ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    ctx.setLineDash([]);
    // Thin accent underlay on would-be-selected shapes' bboxes.
    ctx.strokeStyle = "rgba(26, 115, 232, 0.45)";
    for (const id of candidateIds) {
      const s = doc.shapes.get(id);
      if (!s) continue;
      const bb = shapeBBox(s);
      const p1 = view.worldToScreen({ x: bb.minX, y: bb.minY });
      const p2 = view.worldToScreen({ x: bb.maxX, y: bb.maxY });
      ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    }
  }

  // Selection chrome: dashed bbox + handles. While a move-ghost is active
  // the chrome follows the offset so it tracks the ghost, not the original.
  if (selShapes.length > 0) {
    const off = ephemeral.moveOffset ?? { x: 0, y: 0 };
    let bb = unionBBox(selShapes);
    if (bb) {
      const tl = view.worldToScreen({ x: bb.minX + off.x, y: bb.minY + off.y });
      const br = view.worldToScreen({ x: bb.maxX + off.x, y: bb.maxY + off.y });
      const sbb: BBox = { minX: tl.x, minY: tl.y, maxX: br.x, maxY: br.y };
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(sbb.minX, sbb.minY, sbb.maxX - sbb.minX, sbb.maxY - sbb.minY);
      ctx.setLineDash([]);
      drawHandles(ctx, sbb);
    }
  }
}
