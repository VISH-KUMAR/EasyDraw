/**
 * render/cullIndex.ts — flat derived structure for viewport culling
 * (Stage 10).
 *
 * Measured problem: the per-frame cull scan cost ~25ms at 50k shapes —
 * not bbox math (cached) but 50k Map.get + 50k WeakMap.get hash lookups.
 * Fix: mirror `doc.order × doc.shapes` into a flat Shape[] + Float64Array
 * of bounds, rebuilt lazily when the doc changes. The per-frame scan then
 * touches typed arrays only — V8-friendly linear memory, zero lookups.
 *
 * Why not rbush: a tree query is O(log n + k) but the index must be
 * maintained on every mutation (replace-object transforms = remove+insert
 * churn), plus a dependency. The linear typed-array scan already lands
 * inside the frame budget at 50k; revisit if docs get much bigger.
 */
import type { Doc, Shape } from "../types";
import type { BBox } from "../geometry/bbox";
import { shapeBBox } from "../model/shapes";

export class CullIndex {
  private shapes: Shape[] = [];
  /** [minX, minY, maxX, maxY] × n, parallel to `shapes`. */
  private bounds = new Float64Array(0);
  private stale = true;

  /** Called on every "doc" store event — next query rebuilds. */
  invalidate(): void {
    this.stale = true;
  }

  private rebuild(doc: Doc): void {
    if (this.bounds.length < doc.order.length * 4) {
      this.bounds = new Float64Array(doc.order.length * 4);
    }
    let i = 0;
    for (const id of doc.order) {
      const s = doc.shapes.get(id);
      if (!s) continue;
      this.shapes[i] = s;
      const bb = shapeBBox(s);
      const o = i * 4;
      this.bounds[o] = bb.minX;
      this.bounds[o + 1] = bb.minY;
      this.bounds[o + 2] = bb.maxX;
      this.bounds[o + 3] = bb.maxY;
      i++;
    }
    this.shapes.length = i;
    this.stale = false;
  }

  /** Visible shapes in z-order (also the draw list — pass 2 iterates it
   *  directly, so the second Map.get pass is gone too). */
  query(doc: Doc, vis: BBox): Shape[] {
    if (this.stale) this.rebuild(doc);
    const out: Shape[] = [];
    const sh = this.shapes;
    const b = this.bounds;
    for (let i = 0; i < sh.length; i++) {
      const s = sh[i]!;
      const pad = s.style.strokeWidth; // stroke pokes past the bbox
      const o = i * 4;
      if (
        b[o + 2]! >= vis.minX - pad &&
        b[o]! <= vis.maxX + pad &&
        b[o + 3]! >= vis.minY - pad &&
        b[o + 1]! <= vis.maxY + pad
      )
        out.push(s);
    }
    return out;
  }
}
