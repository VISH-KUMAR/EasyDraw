import { describe, expect, it } from "vitest";
import { simplifyDouglasPeucker } from "./simplify";
import type { Pt } from "../types";

describe("simplifyDouglasPeucker", () => {
  it("keeps endpoints of a near-straight line, drops the middle", () => {
    const pts: Pt[] = [
      { x: 0, y: 0 },
      { x: 5, y: 0.2 }, // wobble below epsilon
      { x: 10, y: 0 },
    ];
    expect(simplifyDouglasPeucker(pts, 0.5)).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);
  });

  it("keeps points that bend beyond epsilon", () => {
    const pts: Pt[] = [
      { x: 0, y: 0 },
      { x: 5, y: 5 }, // a real corner
      { x: 10, y: 0 },
    ];
    expect(simplifyDouglasPeucker(pts, 0.5)).toHaveLength(3);
  });

  it("returns inputs unchanged for ≤2 points", () => {
    const pts: Pt[] = [{ x: 1, y: 1 }];
    expect(simplifyDouglasPeucker(pts, 1)).toEqual(pts);
  });

  it("handles collinear duplicate points (degenerate segment)", () => {
    const pts: Pt[] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ];
    expect(simplifyDouglasPeucker(pts, 0.5)).toHaveLength(2);
  });

  it("never increases point count", () => {
    const pts: Pt[] = Array.from({ length: 200 }, (_, i) => ({
      x: i,
      y: Math.sin(i / 10) * 0.1,
    }));
    const out = simplifyDouglasPeucker(pts, 0.5);
    expect(out.length).toBeLessThan(pts.length);
    expect(out[0]).toEqual(pts[0]);
    expect(out[out.length - 1]).toEqual(pts[pts.length - 1]);
  });
});
