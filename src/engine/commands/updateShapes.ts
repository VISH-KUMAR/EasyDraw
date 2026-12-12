/**
 * commands/updateShapes.ts — generic before/after geometry replacement
 * (resize, later style edits). The command stores whole shape objects so
 * undo is an exact restore — works for any geometry change.
 */
import type { Doc, Id, Shape } from "../types";
import type { Command } from "./command";

export class UpdateShapesCommand implements Command {
  readonly label: string;

  constructor(
    label: string,
    private readonly before: Map<Id, Shape>,
    private readonly after: Map<Id, Shape>,
  ) {
    this.label = label;
  }

  do(doc: Doc): void {
    for (const [id, s] of this.after) doc.shapes.set(id, s);
  }

  undo(doc: Doc): void {
    for (const [id, s] of this.before) doc.shapes.set(id, s);
  }
}
