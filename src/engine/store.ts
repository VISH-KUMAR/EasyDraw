/**
 * store.ts — the engine's in-memory state container with subscribe/notify.
 *
 * Holds the document and the view transform. Stage 7 adds `dispatch(cmd)`
 * (the command bus) here — every doc mutation will flow through it. For now,
 * mutations are direct calls that end in `emit()`.
 *
 * React mirrors a tiny slice of this state via `subscribe` — it never owns
 * the model (docs/ARCHITECTURE.md §2, §5).
 */
import type { Doc } from "./types";
import { ViewTransform } from "./render/viewTransform";

export type Listener = () => void;

export class Store {
  readonly doc: Doc;
  readonly view = new ViewTransform();

  private readonly listeners = new Set<Listener>();

  constructor(doc: Doc) {
    this.doc = doc;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Every mutation path ends here. Stage 7 will split this into
   *  doc-changed vs view-changed notifications so layers dirty minimally. */
  protected emit(): void {
    for (const fn of this.listeners) fn();
  }

  /** Mutate the view then notify. Keeping this a method (not public field
   *  writes) is what lets us hook "view changed → repaint" in one place. */
  updateView(mutate: (v: ViewTransform) => void): void {
    mutate(this.view);
    this.emit();
  }

  /** Selection is session state, not a command (docs/LLD.md §7) —
   *  a direct store method, still notified so chrome repaints. */
  setSelection(ids: Iterable<string>): void {
    this.doc.selection = new Set(ids);
    this.emit();
  }
}
