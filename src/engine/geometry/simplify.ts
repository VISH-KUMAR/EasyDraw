/**
 * geometry/simplify.ts — Ramer–Douglas–Peucker polyline simplification.
 *
 * The pen tool captures raw pointer samples (possibly hundreds); this
 * reduces them to the smallest polyline within `epsilon` world units of
 * the original — fewer points = faster paint + cleaner Path2D.
 *
 * Algorithm: keep endpoints; find the point furthest from the chord; if
 * further than epsilon, split there and recurse on both halves. Iterative
 * stack version — recursion on a 10k-point stroke could blow the call stack.
 */
import type { Pt } from "../types";

/** Perpendicular distance from `p` to the line through `a`–`b`. */
function perpendicularDistance(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    // Degenerate segment: a == b, distance is just |p − a|.
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  // |cross product| / |ab| — the textbook formula.
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / Math.sqrt(lenSq);
}

export function simplifyDouglasPeucker(points: Pt[], epsilon: number): Pt[] {
  if (points.length <= 2) return points.slice();

  // kept[i] — endpoint-inclusive markers for the classic algorithm.
  const kept = new Array<boolean>(points.length).fill(false);
  kept[0] = true;
  kept[points.length - 1] = true;

  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    if (last <= first + 1) continue;

    let maxDist = 0;
    let maxIdx = -1;
    const a = points[first]!;
    const b = points[last]!;
    for (let i = first + 1; i < last; i++) {
      const d = perpendicularDistance(points[i]!, a, b);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxIdx !== -1 && maxDist > epsilon) {
      kept[maxIdx] = true;
      stack.push([first, maxIdx], [maxIdx, last]);
    }
  }

  return points.filter((_, i) => kept[i]);
}
