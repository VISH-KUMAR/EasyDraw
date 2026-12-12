import { describe, expect, it } from "vitest";
import {
  bboxContains,
  bboxFromPoints,
  bboxInflate,
  bboxIntersects,
} from "./bbox";

describe("bbox", () => {
  const a = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  const inside = { minX: 2, minY: 2, maxX: 8, maxY: 8 };
  const touching = { minX: 8, minY: 2, maxX: 20, maxY: 8 };
  const outside = { minX: 50, minY: 50, maxX: 60, maxY: 60 };

  it("bboxFromPoints finds extremes", () => {
    const b = bboxFromPoints([
      { x: 5, y: -3 },
      { x: -2, y: 9 },
      { x: 1, y: 1 },
    ]);
    expect(b).toEqual({ minX: -2, minY: -3, maxX: 5, maxY: 9 });
  });

  it("intersects detects overlap and separation", () => {
    expect(bboxIntersects(a, inside)).toBe(true);
    expect(bboxIntersects(a, touching)).toBe(true);
    expect(bboxIntersects(a, outside)).toBe(false);
  });

  it("contains requires full enclosure", () => {
    expect(bboxContains(a, inside)).toBe(true);
    expect(bboxContains(a, touching)).toBe(false);
  });

  it("inflate grows all sides", () => {
    expect(bboxInflate(a, 5)).toEqual({ minX: -5, minY: -5, maxX: 15, maxY: 15 });
  });
});
