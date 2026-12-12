/**
 * render/grid.ts — the snap-to-grid backdrop.
 *
 * Drawn as a repeating offscreen tile (`createPattern`) rather than
 * stroking hundreds of lines: one fillRect per frame no matter how many
 * cells are visible — the "prerendered offscreen grid" from docs/LLD.md.
 * The tile is cached per cell size, so it only regenerates when the
 * zoom-derived cell pitch changes.
 */
import type { ViewTransform } from "./viewTransform";

let tile: HTMLCanvasElement | null = null;
let tileCell = -1;

/** One grid cell: a hairline along the left + top edges → tiles into a
 *  seamless grid. Cell px are already scale*dpr-scaled. */
function gridTile(cell: number): HTMLCanvasElement | null {
  if (tile && tileCell === cell) return tile;
  tile = document.createElement("canvas");
  tile.width = tile.height = cell;
  const c = tile.getContext("2d");
  if (!c) return null;
  c.strokeStyle = "rgba(60, 64, 67, 0.18)";
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(0.5, 0);
  c.lineTo(0.5, cell);
  c.moveTo(0, 0.5);
  c.lineTo(cell, 0.5);
  c.stroke();
  tileCell = cell;
  return tile;
}

/** Fill the canvas with the world-aligned grid. Call between the
 *  background fill and the shape pass (it manages its own transform). */
export function drawGrid(
  ctx: CanvasRenderingContext2D,
  view: ViewTransform,
  gridSize: number,
  dpr: number,
): void {
  const cell = Math.round(gridSize * view.scale * dpr);
  if (cell < 6) return; // zoomed too far out — skip rather than smear gray
  const t = gridTile(cell);
  if (!t) return;
  const pattern = ctx.createPattern(t, "repeat");
  if (!pattern) return;

  // Phase-align to the world grid: (tx,ty)*dpr is the device-px offset of
  // world origin; mod cell folds it into one tile so the fill can start
  // one cell early and still cover the viewport.
  const ox = (view.tx * dpr) % cell;
  const oy = (view.ty * dpr) % cell;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, ox, oy);
  ctx.fillStyle = pattern;
  ctx.fillRect(
    -cell,
    -cell,
    ctx.canvas.width + cell,
    ctx.canvas.height + cell,
  );
  ctx.restore();
}
