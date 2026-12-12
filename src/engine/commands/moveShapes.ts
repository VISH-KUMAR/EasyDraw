/**
 * commands/moveShapes.ts — translate a set of shapes by (dx, dy).
 *
 * `before` is a snapshot of the shapes at gesture start — `do` writes the
 * translated copies, `undo` restores the originals (exact inverse).
 *
 * `merge()` coalesces consecutive moves on the same id set — that's how
 * arrow-key nudges collapse into one undo step: each nudge merges into the
 * previous command within a short window (docs/LLD.md §7).
 */
import type { Doc, Id, Shape } from "../types";
import type { Command } from "./command";
import { translateShape } from "../geometry/transform";

const MERGE_WINDOW_MS = 800;

export function snapshotShapes(doc: Doc, ids: Iterable<Id>): Map<Id, Shape> {
  const map = new Map<Id, Shape>();
  for (const id of ids) {
    const s = doc.shapes.get(id);
    if (s) map.set(id, s);
  }
  return map;
}

export class MoveShapesCommand implements Command {
  readonly label = "Move";
  private readonly at = Date.now();

  constructor(
    private readonly ids: Id[],
    private readonly dx: number,
    private readonly dy: number,
    private readonly before: Map<Id, Shape>,
  ) {}

  do(doc: Doc): void {
    for (const id of this.ids) {
      const orig = this.before.get(id);
      if (orig) doc.shapes.set(id, translateShape(orig, this.dx, this.dy));
    }
  }

  undo(doc: Doc): void {
    for (const [id, orig] of this.before) doc.shapes.set(id, orig);
  }

  merge(prev: Command): Command | null {
    if (!(prev instanceof MoveShapesCommand)) return null;
    if (prev.ids.join() !== this.ids.join()) return null;
    if (this.at - prev.at > MERGE_WINDOW_MS) return null;
    return new MoveShapesCommand(
      this.ids,
      prev.dx + this.dx,
      prev.dy + this.dy,
      prev.before,
    );
  }
}
