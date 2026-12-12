import { describe, expect, it } from "vitest";
import { ViewTransform, MAX_SCALE, MIN_SCALE } from "./viewTransform";

describe("ViewTransform", () => {
  it("screenToWorld inverts worldToScreen", () => {
    const v = new ViewTransform();
    v.tx = 120;
    v.ty = -45;
    v.scale = 2.5;
    const w = { x: 77.3, y: -12.8 };
    const rt = v.screenToWorld(v.worldToScreen(w));
    expect(rt.x).toBeCloseTo(w.x, 10);
    expect(rt.y).toBeCloseTo(w.y, 10);
  });

  it("zoomAt keeps the world point under the cursor fixed", () => {
    const v = new ViewTransform();
    v.tx = 30;
    v.ty = 60;
    v.scale = 1.5;
    const cursor = { x: 400, y: 300 };
    const before = v.screenToWorld(cursor);

    v.zoomAt(cursor, 3);
    const after = v.worldToScreen(before);

    // The world point under the cursor must project back to the cursor.
    expect(after.x).toBeCloseTo(cursor.x, 10);
    expect(after.y).toBeCloseTo(cursor.y, 10);
    expect(v.scale).toBe(3);
  });

  it("zoomAt clamps scale", () => {
    const v = new ViewTransform();
    v.zoomAt({ x: 0, y: 0 }, 1000);
    expect(v.scale).toBe(MAX_SCALE);
    v.zoomAt({ x: 0, y: 0 }, 0.0001);
    expect(v.scale).toBe(MIN_SCALE);
  });

  it("panBy translates in screen space", () => {
    const v = new ViewTransform();
    v.panBy(10, -5);
    expect(v.tx).toBe(10);
    expect(v.ty).toBe(-5);
  });
});
