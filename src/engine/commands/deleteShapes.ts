/**
 * commands/deleteShapes.ts — remove shapes from shapes/order/selection.
 * Undo restores entries at their original z-indices — deleting and undoing
 * must not silently move things to the front.
 */
import type { Doc, Id, Shape } from "../types";
import type { Command } from "./command";

export class DeleteShapesCommand implements Command {
  readonly label = "Delete";

  /** id → shape, and id → original index in doc.order. */
  private readonly removed = new Map<Id, { shape: Shape; index: number }>();
  private readonly prevSelection: Set<Id>;

  constructor(doc: Doc, ids: Iterable<Id>) {
    for (const id of ids) {
      const shape = doc.shapes.get(id);
      const index = doc.order.indexOf(id);
      if (shape && index >= 0) this.removed.set(id, { shape, index });
    }
    this.prevSelection = new Set(doc.selection);
  }

  do(doc: Doc): void {
    for (const id of this.removed.keys()) {
      doc.shapes.delete(id);
      doc.selection.delete(id);
    }
    doc.order = doc.order.filter((id) => !this.removed.has(id));
  }

  undo(doc: Doc): void {
    // Reinsert at original indices, ascending — preserves z-order.
    const entries = [...this.removed.entries()].sort(
      (a, b) => a[1].index - b[1].index,
    );
    for (const [id, { shape, index }] of entries) {
      doc.shapes.set(id, shape);
      doc.order.splice(Math.min(index, doc.order.length), 0, id);
    }
    doc.selection = new Set(this.prevSelection);
  }
}
