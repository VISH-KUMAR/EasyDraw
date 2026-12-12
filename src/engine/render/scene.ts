/**
 * render/scene.ts — paints the document onto the scene canvas.
 *
 * Pure function of (doc, view, canvas size): no state, no side tables —
 * the PathCache is passed in. Called only when `sceneDirty` is set
 * (docs/LLD.md §4).
 */
import type { Doc } from "../types";
import type { ViewTransform } from "./viewTransform";
import type { PathCache } from "../model/pathCache";
import type { ImageCache } from "../model/imageCache";
import { shapeBBox } from "../model/shapes";
import { bboxIntersects } from "../geometry/bbox";
import type { BBox } from "../geometry/bbox";
import { drawGrid } from "./grid";

/** World-space rect currently visible — used to cull offscreen shapes. */
function visibleWorldRect(
  view: ViewTransform,
  cssW: number,
  cssH: number,
): BBox {
  const tl = view.screenToWorld({ x: 0, y: 0 });
  const br = view.screenToWorld({ x: cssW, y: cssH });
  return { minX: tl.x, minY: tl.y, maxX: br.x, maxY: br.y };
}

export function drawScene(
  ctx: CanvasRenderingContext2D,
  doc: Doc,
  view: ViewTransform,
  cache: PathCache,
  imageCache: ImageCache,
  cssW: number,
  cssH: number,
  dpr: number,
  grid: { enabled: boolean; size: number } = { enabled: false, size: 20 },
): void {
  // Clear + background in *device* pixels — identity transform.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  // Grid sits under everything: world-aligned, drawn once as a pattern.
  if (grid.enabled) drawGrid(ctx, view, grid.size, dpr);

  view.applyTo(ctx, dpr);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const visible = visibleWorldRect(view, cssW, cssH);

  for (const id of doc.order) {
    const shape = doc.shapes.get(id);
    if (!shape) continue;

    // Viewport culling (LLD §4): skip shapes entirely offscreen.
    // Stroke width can poke past the bbox; inflate by it before testing.
    const pad = shape.style.strokeWidth;
    const bb = shapeBBox(shape);
    if (!bboxIntersects(bb, { ...visible, minX: visible.minX - pad, minY: visible.minY - pad, maxX: visible.maxX + pad, maxY: visible.maxY + pad })) continue;

    const st = shape.style;
    ctx.globalAlpha = st.opacity;

    // Text bypasses the Path2D pipeline entirely.
    if (shape.type === "text") {
      ctx.font = `${shape.fontSize}px ${shape.fontFamily}`;
      ctx.textBaseline = "top";
      ctx.fillStyle = st.stroke;
      ctx.fillText(shape.text, shape.x, shape.y);
      continue;
    }

    // Raster images: pixels from the ImageCache (null while decoding —
    // skip this frame, the cache's onReady repaints us).
    if (shape.type === "image") {
      const img = imageCache.get(shape.src);
      if (img) ctx.drawImage(img, shape.x, shape.y, shape.w, shape.h);
      continue;
    }

    const path = cache.get(shape);
    if (st.fill) {
      ctx.fillStyle = st.fill;
      ctx.fill(path);
    } else if (shape.type === "line" && shape.head === "arrow") {
      // Arrowhead trick: the triangle subpath fills with the STROKE color;
      // the open line subpath fills to zero area so nothing shows.
      ctx.fillStyle = st.stroke;
      ctx.fill(path);
    }
    if (st.strokeWidth > 0) {
      ctx.strokeStyle = st.stroke;
      ctx.lineWidth = st.strokeWidth;
      ctx.stroke(path);
    }
  }
  ctx.globalAlpha = 1;
}
