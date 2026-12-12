import { describe, expect, it } from "vitest";
import { starPoints } from "./star";

describe("starPoints", () => {
  it("produces 2n alternating vertices", () => {
    const pts = starPoints({ x: 0, y: 0 }, 10, 0, 5, 0.5);
    expect(pts).toHaveLength(10);
  });

  it("first vertex sits at the rotation angle", () => {
    const pts = starPoints({ x: 0, y: 0 }, 10, 0);
    expect(pts[0]!.x).toBeCloseTo(10);
    expect(pts[0]!.y).toBeCloseTo(0);
  });

  it("alternates outer and inner radii", () => {
    const pts = starPoints({ x: 0, y: 0 }, 10, 0, 5, 0.5);
    const r0 = Math.hypot(pts[0]!.x, pts[0]!.y);
    const r1 = Math.hypot(pts[1]!.x, pts[1]!.y);
    expect(r0).toBeCloseTo(10);
    expect(r1).toBeCloseTo(5);
  });
});
