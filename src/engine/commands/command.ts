/**
 * commands/command.ts — the Command contract (docs/LLD.md §7).
 *
 * Every document mutation is a Command: a pair of inverse operations over
 * the plain-data Doc. Chosen over memento snapshots because deltas are
 * cheap and gestures coalesce naturally — the trade-off is that `undo`
 * must be hand-verified exact (unit-testable via do→undo round-trips).
 */
import type { Doc } from "../types";

export interface Command {
  readonly label: string;
  do(doc: Doc): void;
  undo(doc: Doc): void;
  /** Optional coalescing: return a merged replacement for the stack top,
   *  or null to push as a separate step. Stage 7 uses this for nudges. */
  merge?(prev: Command): Command | null;
}
