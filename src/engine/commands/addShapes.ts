/**
 * commands/addShapes.ts — append MANY shapes as ONE undo step (SVG import
 * produces a group of shapes; undoing must remove them together).
 * Mirrors AddShapeCommand's semantics: new shapes are selected.
 */
import type { Doc, Shape } from "../types";
import type { Command } from "./command";

export class AddShapesCommand implements Command {
  readonly label = "Add shapes";

  constructor(private readonly shapes: Shape[]) {}

  do(doc: Doc): void {
    for (const s of this.shapes) {
      doc.shapes.set(s.id, s);
      doc.order.push(s.id);
    }
    doc.selection = new Set(this.shapes.map((s) => s.id));
  }

  undo(doc: Doc): void {
    const ids = new Set(this.shapes.map((s) => s.id));
    doc.order = doc.order.filter((id) => !ids.has(id));
    for (const id of ids) doc.shapes.delete(id);
    for (const id of ids) doc.selection.delete(id);
  }
}
