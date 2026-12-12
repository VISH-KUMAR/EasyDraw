/**
 * store.test.ts — history mechanics: dispatch → undo → redo round-trips,
 * merge coalescing, and the redo-branch-kill rule. The Store is DOM-free,
 * so the whole undo system is testable in Node (that's why commands
 * operate on plain Doc data — docs/LLD.md §7).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { Store } from "./store";
import { createDoc, rectShape } from "./model/shapes";
import { AddShapeCommand } from "./commands/addShape";
import { DeleteShapesCommand } from "./commands/deleteShapes";
import { MoveShapesCommand, snapshotShapes } from "./commands/moveShapes";
import { UpdateShapesCommand } from "./commands/updateShapes";

const setup = () => new Store(createDoc("t"));

describe("history", () => {
  it("add → undo → redo round-trips", () => {
    const s = setup();
    const rect = rectShape(0, 0, 10, 10);
    s.dispatch(new AddShapeCommand(rect));
    expect(s.doc.shapes.size).toBe(1);
    expect(s.canUndo).toBe(true);

    s.undo();
    expect(s.doc.shapes.size).toBe(0);
    expect(s.doc.order).toHaveLength(0);
    expect(s.canUndo).toBe(false);
    expect(s.canRedo).toBe(true);

    s.redo();
    expect(s.doc.shapes.get(rect.id)).toBe(rect);
    expect(s.canRedo).toBe(false);
  });

  it("new dispatch kills the redo branch", () => {
    const s = setup();
    s.dispatch(new AddShapeCommand(rectShape(0, 0, 5, 5)));
    s.undo();
    expect(s.canRedo).toBe(true);
    s.dispatch(new AddShapeCommand(rectShape(20, 20, 5, 5)));
    expect(s.canRedo).toBe(false);
  });

  it("delete undo restores z-index and selection", () => {
    const s = setup();
    const a = rectShape(0, 0, 5, 5);
    const b = rectShape(10, 10, 5, 5);
    s.dispatch(new AddShapeCommand(a));
    s.dispatch(new AddShapeCommand(b));
    s.setSelection([a.id, b.id]);

    s.dispatch(new DeleteShapesCommand(s.doc, [a.id, b.id]));
    expect(s.doc.order).toHaveLength(0);
    expect(s.doc.selection.size).toBe(0);

    s.undo();
    expect(s.doc.order).toEqual([a.id, b.id]); // original z-order, not appended
    expect([...s.doc.selection].sort()).toEqual([a.id, b.id].sort());
  });

  it("move undo restores the exact original object", () => {
    const s = setup();
    const rect = rectShape(1, 2, 10, 10);
    s.dispatch(new AddShapeCommand(rect));
    s.dispatch(
      new MoveShapesCommand([rect.id], 5, 7, snapshotShapes(s.doc, [rect.id])),
    );
    s.undo();
    expect(s.doc.shapes.get(rect.id)).toBe(rect); // identity, not just equal
  });

  it("style change undoes to the old style", () => {
    const s = setup();
    const rect = rectShape(0, 0, 5, 5);
    s.dispatch(new AddShapeCommand(rect));
    const before = snapshotShapes(s.doc, [rect.id]);
    const after = new Map(before);
    after.set(rect.id, { ...rect, style: { ...rect.style, stroke: "#ff0000" } });
    s.dispatch(new UpdateShapesCommand("Change style", before, after));
    expect(s.doc.shapes.get(rect.id)?.style.stroke).toBe("#ff0000");
    s.undo();
    expect(s.doc.shapes.get(rect.id)?.style.stroke).toBe(rect.style.stroke);
  });
});

describe("merge coalescing", () => {
  // MoveShapesCommand stamps `at = Date.now()` at construction — a Date.now
  // spy controls the merge window precisely. (vi.useFakeTimers hangs
  // vitest's runner internals; a targeted spy doesn't.)
  const nowSpy = vi.spyOn(Date, "now");
  let fakeNow = 1000;
  nowSpy.mockImplementation(() => fakeNow);
  afterEach(() => {
    fakeNow = 1000;
  });

  it("consecutive moves on the same ids collapse to one step", () => {
    const s = setup();
    const rect = rectShape(0, 0, 10, 10);
    s.dispatch(new AddShapeCommand(rect));

    for (let i = 0; i < 5; i++) {
      fakeNow += 100; // within the 800ms window
      s.dispatch(
        new MoveShapesCommand([rect.id], 1, 0, snapshotShapes(s.doc, [rect.id])),
      );
    }
    // One undo should revert all 5 nudges.
    s.undo();
    const shape = s.doc.shapes.get(rect.id);
    expect(shape && shape.type === "rect" && shape.x).toBe(0);
    expect(s.canRedo).toBe(true);
    expect(s.canUndo).toBe(true); // the Add is still on the stack
  });

  it("moves outside the merge window stay separate", () => {
    const s = setup();
    const rect = rectShape(0, 0, 10, 10);
    s.dispatch(new AddShapeCommand(rect));
    s.dispatch(
      new MoveShapesCommand([rect.id], 1, 0, snapshotShapes(s.doc, [rect.id])),
    );
    fakeNow += 5000; // past the window
    s.dispatch(
      new MoveShapesCommand([rect.id], 1, 0, snapshotShapes(s.doc, [rect.id])),
    );
    s.undo(); // undoes only the second nudge
    const shape = s.doc.shapes.get(rect.id);
    expect(shape && shape.type === "rect" && shape.x).toBe(1);
  });

  it("moves on different id sets don't merge", () => {
    const s = setup();
    const a = rectShape(0, 0, 5, 5);
    const b = rectShape(20, 20, 5, 5);
    s.dispatch(new AddShapeCommand(a));
    s.dispatch(new AddShapeCommand(b));
    s.dispatch(
      new MoveShapesCommand([a.id], 1, 0, snapshotShapes(s.doc, [a.id])),
    );
    s.dispatch(
      new MoveShapesCommand([b.id], 1, 0, snapshotShapes(s.doc, [b.id])),
    );
    s.undo(); // undoes only b's move
    const sa = s.doc.shapes.get(a.id);
    const sb = s.doc.shapes.get(b.id);
    expect(sa && sa.type === "rect" && sa.x).toBe(1);
    expect(sb && sb.type === "rect" && sb.x).toBe(20);
  });
});
