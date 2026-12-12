/**
 * render/overlay.ts — selection chrome and gesture previews on the overlay
 * canvas. Repaints independently of the scene (own dirty flag), so it may
 * redraw on every pointermove during gestures (docs/LLD.md §4).
 *
 * Chrome is drawn in *screen space* (constant pixel sizes): a 1px dashed
 * outline should look identical at any zoom — unlike shape strokes, which
 * live in world units.
 */
import type { Doc } from "../types";
import type { ViewTransform } from "./viewTransform";
import { shapeBBox } from "../model/shapes";

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  doc: Doc,
  view: ViewTransform,
  cssW: number,
  cssH: number,
  dpr: number,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  if (doc.selection.size === 0) return;

  // Screen space only: scale = dpr, no view matrix.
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
