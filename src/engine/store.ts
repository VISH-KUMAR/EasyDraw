/**
 * store.ts — the engine's in-memory state container with subscribe/notify.
 *
 * Holds the document, the view transform, ephemeral gesture state, and the
 * command history. Every doc mutation flows through `dispatch(cmd)` —
 * commands are our undo system and later the persistence/collab seam
 * (docs/ARCHITECTURE.md §6).
 *
 * Notifications carry a `StoreEvent` kind so subscribers dirty only the
 * layers actually affected (docs/LLD.md §4).
 */
import type { Doc, Shape } from "./types";
import type { Command } from "./commands/command";
import { ViewTransform } from "./render/viewTransform";

export type StoreEvent = "doc" | "view" | "overlay" | "selection";
export type Listener = (e: StoreEvent) => void;

/** Transient state for in-progress gestures — lives outside the document,
 *  is never serialized, and only ever repaints the overlay. */
export interface Ephemeral {
  previewShape: Shape | null;
}

export class Store {
  readonly doc: Doc;
  readonly view = new ViewTransform();
  readonly ephemeral: Ephemeral = { previewShape: null };

  private readonly listeners = new Set<Listener>();
  private readonly undoStack: Command[] = [];
  private readonly redoStack: Command[] = [];

  constructor(doc: Doc) {
    this.doc = doc;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: StoreEvent): void {
    for (const fn of this.listeners) fn(e);
  }

  // -- commands ------------------------------------------------------------

  /** The one and only way document mutations happen (docs/LLD.md §7):
   *  run the command, push it on the undo stack, kill the redo branch. */
  dispatch(cmd: Command): void {
    cmd.do(this.doc);
    this.undoStack.push(cmd);
    this.redoStack.length = 0;
    this.emit("doc");
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): void {
    const cmd = this.undoStack.pop();
    if (!cmd) return;
    cmd.undo(this.doc);
    this.redoStack.push(cmd);
    this.emit("doc");
  }

  redo(): void {
    const cmd = this.redoStack.pop();
    if (!cmd) return;
    cmd.do(this.doc);
    this.undoStack.push(cmd);
    this.emit("doc");
  }

  // -- view ----------------------------------------------------------------

  updateView(mutate: (v: ViewTransform) => void): void {
    mutate(this.view);
    this.emit("view");
  }

  // -- selection (session state, deliberately NOT a command — LLD §7) ------

  setSelection(ids: Iterable<string>): void {
    this.doc.selection = new Set(ids);
    this.emit("selection");
  }

  // -- ephemeral gesture state ---------------------------------------------

  /** Set/replace the gesture preview shape (or null to clear). Overlay
   *  only — the scene bitmap is untouched until the command commits. */
  setPreview(shape: Shape | null): void {
    this.ephemeral.previewShape = shape;
    this.emit("overlay");
  }
}
