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
import type { Doc, Id, Pt, Shape, Style } from "./types";
import { DEFAULT_STYLE } from "./types";
import type { Command } from "./commands/command";
import type { BBox } from "./geometry/bbox";
import { ViewTransform } from "./render/viewTransform";

export type StoreEvent = "doc" | "view" | "overlay" | "selection";
export type Listener = (e: StoreEvent) => void;

/** Transient state for in-progress gestures — lives outside the document,
 *  is never serialized, and only ever repaints the overlay. */
export interface Ephemeral {
  /** Single-shape drag preview (rect/ellipse/line/pen draw, resize ghost). */
  previewShape: Shape | null;
  /** World-space delta while dragging a selection — overlay draws ghosts. */
  moveOffset: Pt | null;
  /** Rubber-band marquee: world rect + live candidate set. */
  marquee: { rect: BBox; candidateIds: Set<Id> } | null;
}

export class Store {
  readonly doc: Doc;
  readonly view = new ViewTransform();
  /** Style applied to newly drawn shapes — the "current color" the toolbar
   *  swatches edit. Also applied to the selection via commands (undoable). */
  drawingStyle = { ...DEFAULT_STYLE };
  /** Snap-to-grid toggle (view state, not doc): the scene renders a world
   *  grid and tools snap commit points via `ctx.snap` while it's on. */
  gridEnabled = false;
  /** World-units spacing between grid lines. */
  gridSize = 20;
  readonly ephemeral: Ephemeral = {
    previewShape: null,
    moveOffset: null,
    marquee: null,
  };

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
   *  run the command, push it on the undo stack, kill the redo branch.
   *  `merge()` lets consecutive ops (e.g. arrow-key nudges) collapse into
   *  one undo step. */
  dispatch(cmd: Command): void {
    cmd.do(this.doc);
    const top = this.undoStack[this.undoStack.length - 1];
    const merged = top ? cmd.merge?.(top) : null;
    if (merged) this.undoStack[this.undoStack.length - 1] = merged;
    else this.undoStack.push(cmd);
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

  /** Grid on/off — emits "view" so the scene repaints with/without the
   *  grid backdrop. */
  setGridEnabled(on: boolean): void {
    if (this.gridEnabled === on) return;
    this.gridEnabled = on;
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
    this.patchEphemeral({ previewShape: shape });
  }

  /** Merge partial ephemeral state — gestures update their slice without
   *  knowing about each other. Overlay-only repaint. */
  patchEphemeral(patch: Partial<Ephemeral>): void {
    Object.assign(this.ephemeral, patch);
    this.emit("overlay");
  }

  /** Update the "current drawing style" (no repaint needed — it only
   *  affects future shapes; applying to a selection goes through a
   *  command in Engine.setDrawingStyle). */
  setDrawingStyle(patch: Partial<Style>): void {
    this.drawingStyle = { ...this.drawingStyle, ...patch };
  }

  /** Dev/stress hook (Stage 10): replace the doc's contents IN PLACE —
   *  the doc object identity must survive because tools captured the
   *  reference at construction. Bypasses commands on purpose: this is a
   *  perf harness, not a user action. */
  debugSeed(shapes: Shape[]): void {
    this.doc.shapes.clear();
    this.doc.order.length = 0;
    this.doc.selection.clear();
    for (const s of shapes) {
      this.doc.shapes.set(s.id, s);
      this.doc.order.push(s.id);
    }
    this.emit("doc");
  }

  /** Swap in a different document IN PLACE (Stage 11): the doc object's
   *  identity must survive because tools captured the reference at
   *  construction. New doc = new history — both stacks die here. */
  loadDoc(source: Doc): void {
    this.doc.id = source.id;
    this.doc.name = source.name;
    this.doc.schemaVersion = source.schemaVersion;
    this.doc.shapes = new Map(source.shapes);
    this.doc.order = [...source.order];
    this.doc.selection = new Set(source.selection);
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.ephemeral.previewShape = null;
    this.ephemeral.moveOffset = null;
    this.ephemeral.marquee = null;
    this.emit("doc");
  }
}
