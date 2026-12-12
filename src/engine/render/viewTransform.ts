/**
 * render/viewTransform.ts — world ↔ screen conversion (docs/LLD.md §3).
 *
 *   screen = world · scale + t          (translate-then-scale)
 *   world  = (screen − t) / scale
 *
 * Deviation from LLD (noted in LEARNINGS): the doc says DOMMatrix, but we
 * implement the affine by hand — two multiplications and a divide. Rationale:
 * DOMMatrix doesn't exist in Node, and keeping the engine DOM-free means
 * Vitest can exercise this code (the zoom invariant is exactly the kind of
 * math that silently breaks).
 */
import type { Pt } from "../types";

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 16;

export class ViewTransform {
  tx = 0;
  ty = 0;
  scale = 1;

  worldToScreen(p: Pt): Pt {
    return { x: p.x * this.scale + this.tx, y: p.y * this.scale + this.ty };
  }

  screenToWorld(p: Pt): Pt {
    return {
      x: (p.x - this.tx) / this.scale,
      y: (p.y - this.ty) / this.scale,
    };
  }

  /** Pan by a *screen-space* delta. */
  panBy(dx: number, dy: number): void {
    this.tx += dx;
    this.ty += dy;
  }

  /** Zoom keeping the world point under `screenPt` fixed — the
   *  zoom-to-cursor invariant `t' = p − w·s'` (docs/LLD.md §3). */
  zoomAt(screenPt: Pt, nextScale: number): void {
    const s2 = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
    if (s2 === this.scale) return;
    const w = this.screenToWorld(screenPt);
    this.tx = screenPt.x - w.x * s2;
    this.ty = screenPt.y - w.y * s2;
    this.scale = s2;
  }

  /** Fold view + devicePixelRatio into a ctx transform:
   *   ctx-space = dpr · (world·s + t)
   *  After this, all drawing happens in world units. */
  applyTo(ctx: CanvasRenderingContext2D, dpr: number): void {
    const s = this.scale * dpr;
    ctx.setTransform(s, 0, 0, s, this.tx * dpr, this.ty * dpr);
  }

  reset(): void {
    this.tx = 0;
    this.ty = 0;
    this.scale = 1;
  }
}
