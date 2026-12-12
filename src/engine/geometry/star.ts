/**
 * geometry/star.ts — n-pointed star polygon generation.
 * Alternates outer/inner radius vertices around the center, starting at
 * the drag's angular direction so the star "points where you dragged".
 */
import type { Pt } from "../types";

export function starPoints(
  center: Pt,
  outerRadius: number,
  rotation: number,
  points = 5,
  innerRatio = 0.5,
): Pt[] {
  const out: Pt[] = [];
  const innerRadius = outerRadius * innerRatio;
  const step = Math.PI / points; // outer+inner = 2·points vertices total
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = rotation + i * step;
    out.push({
      x: center.x + Math.cos(angle) * r,
      y: center.y + Math.sin(angle) * r,
    });
  }
  return out;
}
