/**
 * render/overlay.ts — selection chrome and gesture previews on the overlay
 * canvas. Repaints independently of the scene (own dirty flag), so it may
 * redraw on every pointermove during gestures (docs/LLD.md §4).
 *
 * Two coordinate spaces on one canvas:
 *  - preview shapes  → world space (they scale with zoom like real shapes)
 *  - selection chrome → screen space (1px dash should look identical at
 *    any zoom — constant pixel size is the intent)
 */
import type { Doc } from "../types";
import type { Ephemeral } from "../store";
import type { ViewTransform } from "./viewTransform";
import { shapeBBox, shapeToPath2D } from "../model/shapes";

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

  // --- gesture preview (world space) -------------------------------------
  // Preview Path2D is built fresh each frame — it changes every move, so
  // the PathCache would only add bookkeeping.
  const preview = ephemeral.previewShape;
  if (preview) {
    view.applyTo(ctx, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const path = shapeToPath2D(preview);
    const st = preview.style;
    ctx.globalAlpha = 0.85;
    if (st.fill) {
      ctx.fillStyle = st.fill;
      ctx.fill(path);
    }
    ctx.strokeStyle = st.stroke;
    ctx.lineWidth = st.strokeWidth;
    ctx.stroke(path);
    ctx.globalAlpha = 1;
  }

  // --- selection chrome (screen space) ------------------------------------
  if (doc.selection.size === 0) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.strokeStyle = "#1a73e8";
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 4]);

  for (const id of doc.selection) {
    const shape = doc.shapes.get(id);
    if (!shape) continue;
    const bb = shapeBBox(shape);
    // bbox is in world units → project corners to screen for the chrome.
    const tl = view.worldToScreen({ x: bb.minX, y: bb.minY });
    const br = view.worldToScreen({ x: bb.maxX, y: bb.maxY });
    ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    void cssW;
    void cssH;
  }
  ctx.setLineDash([]);
}
