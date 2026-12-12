/**
 * seedDoc.ts — deterministic stress-test scenes for the Stage 10 perf
 * pass (replaces the Stage 3 demo doc, which tools made obsolete).
 *
 * A seeded LCG keeps every run identical — before/after numbers are
 * apples-to-apples. Shapes spread over a large world area so viewport
 * culling gets exercised (not everything lands on screen).
 */
import type { Shape, Style } from "./types";
import {
  rectShape,
  ellipseShape,
  lineShape,
  pathShape,
} from "./model/shapes";

const COLORS = ["#1a73e8", "#d93025", "#188038", "#e8710a", "#9334e6"];

/** Deterministic pseudo-random stream (LCG — same sequence every run). */
function makeRng(seed = 0x2f6e2b1): () => number {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

export function buildSeedShapes(count: number, area = 4000): Shape[] {
  const rnd = makeRng();
  const shapes: Shape[] = [];
  for (let i = 0; i < count; i++) {
    const x = rnd() * area;
    const y = rnd() * area;
    const style: Partial<Style> = {
      stroke: COLORS[i % COLORS.length]!,
      strokeWidth: 1 + rnd() * 3,
      fill: rnd() < 0.4 ? COLORS[(i + 2) % COLORS.length]! : null,
    };
    switch (i % 4) {
      case 0:
        shapes.push(rectShape(x, y, 20 + rnd() * 80, 20 + rnd() * 80, style));
        break;
      case 1:
        shapes.push(ellipseShape(x, y, 10 + rnd() * 40, 10 + rnd() * 40, style));
        break;
      case 2:
        shapes.push(lineShape(x, y, x + rnd() * 100, y + rnd() * 100, style));
        break;
      default: {
        const pts = Array.from({ length: 4 + Math.floor(rnd() * 4) }, () => ({
          x: x + rnd() * 60,
          y: y + rnd() * 60,
        }));
        shapes.push(pathShape(pts, rnd() < 0.5, style));
      }
    }
  }
  return shapes;
}
