/**
 * model/pathCache.ts — Shape.id → Path2D memoization.
 *
 * Building a Path2D every frame for every shape is wasteful; building it
 * once and reusing it for paint AND hit testing is the plan
 * (docs/ARCHITECTURE.md §8). The cache keeps shapes themselves plain
 * serializable data — no Path2D field on Shape (docs/LLD.md §2).
 *
 * Invalidation strategy: the entry stores the shape *object reference* it
 * was built from. If a mutation swaps the shape object, the reference
 * mismatches → rebuild. For in-place mutation (commands in Stage 7),
 * callers must `invalidate(id)` explicitly.
 */
import type { Id, Shape } from "../types";
import { shapeToPath2D } from "./shapes";

export class PathCache {
  private cache = new Map<Id, { shape: Shape; path: Path2D }>();

  get(shape: Shape): Path2D {
    const hit = this.cache.get(shape.id);
    if (hit && hit.shape === shape) return hit.path;
    const path = shapeToPath2D(shape);
    this.cache.set(shape.id, { shape, path });
    return path;
  }

  invalidate(id: Id): void {
    this.cache.delete(id);
  }

  clear(): void {
    this.cache.clear();
  }
}
