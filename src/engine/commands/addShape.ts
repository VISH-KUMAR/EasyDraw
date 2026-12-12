/**
 * commands/addShape.ts — appends a shape to the document (frontmost).
 * Selecting the new shape on `do` is deliberate: it's the feedback loop
 * that tells you the draw committed, and it exercises the overlay chrome.
 */
import type { Doc, Shape } from "../types";
import type { Command } from "./command";

export class AddShapeCommand implements Command {
  readonly label = "Add shape";

  constructor(private readonly shape: Shape) {}

  do(doc: Doc): void {
    doc.shapes.set(this.shape.id, this.shape);
    doc.order.push(this.shape.id);
    doc.selection = new Set([this.shape.id]);
  }

  undo(doc: Doc): void {
    doc.order = doc.order.filter((id) => id !== this.shape.id);
    doc.shapes.delete(this.shape.id);
    doc.selection.delete(this.shape.id);
  }
}
