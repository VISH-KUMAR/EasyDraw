/**
 * engine.ts — wires the pieces together: store + render loop + canvases +
 * tool router + input listeners. Instantiated once by EditorCanvas; owns
 * everything imperative. React talks to it only through this facade.
 *
 * The pointer pipeline, end to end (docs/LLD.md §5, §8):
 *   DOM pointer event
 *   → screen px (subtract canvas bounding rect — the ONLY place clientX
 *     is ever read)
 *   → world units (view.screenToWorld)
 *   → active tool's state machine
 *   → ephemeral preview (overlay) OR one command on commit (scene)
 */
import type { Pt, ToolId, Style } from "./types";
import { Store } from "./store";
import { AddShapeCommand } from "./commands/addShape";
import { DeleteShapesCommand } from "./commands/deleteShapes";
import { MoveShapesCommand, snapshotShapes } from "./commands/moveShapes";
import { UpdateShapesCommand } from "./commands/updateShapes";
import { createDoc } from "./model/shapes";
import { PathCache } from "./model/pathCache";
import { createHitTester, HIT_TOL_PX } from "./hit/hitTest";
import { RenderLoop } from "./render/renderLoop";
import { drawScene } from "./render/scene";
import { drawOverlay } from "./render/overlay";
import { ToolRouter } from "../tools/router";
import type { EnginePointerEvent, ToolContext } from "../tools/types";

const PAN_STEP = 60; // screen px per arrow keypress (placeholder until Stage 8)
const ZOOM_STEP = 1.2; // multiplicative zoom per +/- keypress

export class Engine {
  private readonly store: Store;
  private readonly loop: RenderLoop;
  private readonly router: ToolRouter;
  private readonly pathCache = new PathCache();
  private readonly sceneCtx: CanvasRenderingContext2D;
  private readonly overlayCtx: CanvasRenderingContext2D;
  private readonly unsubStore: () => void;

  private cssW = 0;
  private cssH = 0;
  private dpr = 1;

  constructor(
    private readonly scene: HTMLCanvasElement,
    private readonly overlay: HTMLCanvasElement,
  ) {
    const sctx = scene.getContext("2d");
    const octx = overlay.getContext("2d");
    if (!sctx || !octx) throw new Error("2d context unavailable");
    this.sceneCtx = sctx;
    this.overlayCtx = octx;

    this.store = new Store(createDoc("Untitled"));

    // The narrow seam tools are allowed to touch (docs/LLD.md §5):
    // direct read of doc/view, writes only via dispatch/ephemeral/selection.
    const hitTest = createHitTester(this.pathCache);
    const toolCtx: ToolContext = {
      doc: this.store.doc,
      view: this.store.view,
      commitShape: (shape) => this.store.dispatch(new AddShapeCommand(shape)),
      dispatch: (cmd) => this.store.dispatch(cmd),
      setSelection: (ids) => this.store.setSelection(ids),
      setPreview: (shape) => this.store.setPreview(shape),
      patchEphemeral: (patch) => this.store.patchEphemeral(patch),
      hitTest: (world) =>
        hitTest(this.store.doc, world, HIT_TOL_PX / this.store.view.scale),
      pxToWorld: (px) => px / this.store.view.scale,
      setCursor: (c) => {
        this.scene.style.cursor = c;
      },
      drawingStyle: () => ({ ...this.store.drawingStyle }),
      openTextEditor: (world, fontSize, onDone) =>
        this.openTextEditor(world, fontSize, onDone),
    };
    this.router = new ToolRouter(toolCtx);

    this.loop = new RenderLoop(
      () =>
        drawScene(
          this.sceneCtx,
          this.store.doc,
          this.store.view,
          this.pathCache,
          this.cssW,
          this.cssH,
          this.dpr,
        ),
      () =>
        drawOverlay(
          this.overlayCtx,
          this.store.doc,
          this.store.view,
          this.store.ephemeral,
          this.cssW,
          this.cssH,
          this.dpr,
        ),
    );

    // Dirty only what the event kind can affect (docs/LLD.md §4).
    this.unsubStore = this.store.subscribe((kind) => {
      if (kind === "doc" || kind === "view") this.loop.markSceneDirty();
      this.loop.markOverlayDirty();
    });

    scene.addEventListener("pointerdown", this.onPointerDown);
    scene.addEventListener("pointermove", this.onPointerMove);
    scene.addEventListener("pointerup", this.onPointerUp);
    scene.addEventListener("pointercancel", this.onPointerCancel);
    scene.addEventListener("dblclick", this.onDoubleClick);
    scene.addEventListener("wheel", this.onWheel, { passive: false });
    window.addEventListener("keydown", this.onKeyDown);

    // Dev debugging handle — lets the console/tests inspect the model.
    if (import.meta.env.DEV) {
      (window as unknown as { __engine: Engine }).__engine = this;
    }

    this.loop.start();
  }

  /** Read-only access for debugging/tests. */
  get debugStore(): Store {
    return this.store;
  }

  // -- history (undo/redo) — public facade for the toolbar ---------------

  undo(): void {
    this.store.undo();
  }

  redo(): void {
    this.store.redo();
  }

  get canUndo(): boolean {
    return this.store.canUndo;
  }

  get canRedo(): boolean {
    return this.store.canRedo;
  }

  /** Subscribe to history-availability changes. The stacks only move on
   *  dispatch/undo/redo — all of which already emit "doc" — so that's the
   *  trigger. Callers should sync once themselves after subscribing. */
  onHistoryChange(fn: () => void): () => void {
    return this.store.subscribe((kind) => {
      if (kind === "doc") fn();
    });
  }

  setTool(id: ToolId): void {
    this.router.setActive(id);
    // Tool switch resets inline cursor — the data-tool CSS attribute
    // (crosshair/text/etc.) applies once the inline style is gone.
    this.scene.style.cursor = "";
  }

  /** Called by EditorCanvas' ResizeObserver. Sizes both backing stores to
   *  CSS box × DPR — the "crisp on Retina" bit (canvas.width/height are
   *  device pixels; CSS size stays 100%). */
  resize(cssW: number, cssH: number): void {
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(cssW * this.dpr));
    const h = Math.max(1, Math.round(cssH * this.dpr));
    if (this.scene.width !== w) this.scene.width = w;
    if (this.scene.height !== h) this.scene.height = h;
    if (this.overlay.width !== w) this.overlay.width = w;
    if (this.overlay.height !== h) this.overlay.height = h;
    this.loop.markSceneDirty();
    this.loop.markOverlayDirty();
  }

  // -- pointer pipeline -----------------------------------------------------

  /** Normalize a DOM PointerEvent (or MouseEvent for dblclick) into the
   *  tool-facing event. The single conversion point for clientX → screen
   *  → world (docs/LLD.md §3). */
  private toEngineEvent(e: PointerEvent | MouseEvent): EnginePointerEvent {
    const rect = this.scene.getBoundingClientRect();
    const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    // getCoalescedEvents: the OS batches fast pointer moves; the pen wants
    // every sample or fast strokes become polygons instead of curves.
    const raw =
      "getCoalescedEvents" in e ? (e.getCoalescedEvents() ?? [e]) : [e];
    const samples = (raw.length > 0 ? raw : [e]).map((ev) =>
      this.store.view.screenToWorld({
        x: ev.clientX - rect.left,
        y: ev.clientY - rect.top,
      }),
    );
    return {
      world: this.store.view.screenToWorld(screen),
      screen,
      samples,
      button: e.button,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      pointerId: "pointerId" in e ? e.pointerId : 0,
    };
  }

  private onPointerDown = (e: PointerEvent): void => {
    // Capture on the scene canvas: drags that leave the element still
    // complete, and pointerup always arrives (docs/LLD.md §5).
    // Guarded: throws on synthetic/stale pointerIds (e.g. some test paths,
    // pointercancel races) — drawing must still work without capture.
    try {
      this.scene.setPointerCapture(e.pointerId);
    } catch {
      /* pointer is already gone or not a real pointer */
    }
    this.router.onPointerDown(this.toEngineEvent(e));
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.router.onPointerMove(this.toEngineEvent(e));
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.router.onPointerUp(this.toEngineEvent(e));
  };

  private onPointerCancel = (e: PointerEvent): void => {
    void e;
    this.router.cancel();
  };

  private onDoubleClick = (e: MouseEvent): void => {
    this.router.onDoubleClick(this.toEngineEvent(e));
  };

  // -- keys / wheel ---------------------------------------------------------

  private onKeyDown = (e: KeyboardEvent): void => {
    // Don't hijack typing in the doc-name input or the text tool's editor.
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    )
      return;

    // Tools get first shot at keys (polygon commits on Enter, etc.).
    this.router.onKeyDown(e);

    // Undo/redo — full UX (buttons, coalescing) lands in Stage 7.
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") {
      if (e.shiftKey) this.store.redo();
      else this.store.undo();
      e.preventDefault();
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === "y") {
      this.store.redo();
      e.preventDefault();
      return;
    }

    if (e.key === "Escape") {
      this.router.cancel();
      // Not in a gesture? Escape also clears the selection (autodraw-style).
      if (this.store.doc.selection.size > 0) this.store.setSelection([]);
      return;
    }

    if (e.key === "Delete" || e.key === "Backspace") {
      const sel = this.store.doc.selection;
      if (sel.size > 0) {
        this.store.dispatch(new DeleteShapesCommand(this.store.doc, sel));
        e.preventDefault();
      }
      return;
    }

    // Arrow keys: nudge the selection (commands merge → one undo step per
    // burst); pan only when nothing is selected (placeholder until Stage 8).
    const doc = this.store.doc;
    const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      e.key
    ];
    if (nudge) {
      if (doc.selection.size > 0) {
        const step = 1 / this.store.view.scale; // 1 screen px, world units
        this.store.dispatch(
          new MoveShapesCommand(
            [...doc.selection],
            nudge[0]! * step,
            nudge[1]! * step,
            snapshotShapes(doc, doc.selection),
          ),
        );
      } else {
        this.store.updateView((v) => v.panBy(-nudge[0]! * PAN_STEP, -nudge[1]! * PAN_STEP));
      }
      e.preventDefault();
      return;
    }

    const { view } = this.store;
    const center = { x: this.cssW / 2, y: this.cssH / 2 };
    switch (e.key) {
      case "+":
      case "=":
        this.store.updateView((v) => v.zoomAt(center, view.scale * ZOOM_STEP));
        break;
      case "-":
      case "_":
        this.store.updateView((v) => v.zoomAt(center, view.scale / ZOOM_STEP));
        break;
      case "0":
        this.store.updateView((v) => v.reset());
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const rect = this.scene.getBoundingClientRect();
    const p = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const factor = Math.exp(-e.deltaY * 0.0015);
    this.store.updateView((v) => v.zoomAt(p, v.scale * factor));
  };

  // -- drawing style --------------------------------------------------------

  /** Toolbar color changes: set the style for future shapes; if a
   *  selection exists, ALSO apply it to those shapes via a command
   *  (undoable). Matches the Figma-ish mental model. */
  setDrawingStyle(patch: Partial<Style>): void {
    this.store.setDrawingStyle(patch);
    const doc = this.store.doc;
    if (doc.selection.size > 0) {
      const before = snapshotShapes(doc, doc.selection);
      const after = new Map(before);
      for (const [id, s] of before) {
        after.set(id, { ...s, style: { ...s.style, ...patch } });
      }
      this.store.dispatch(new UpdateShapesCommand("Change style", before, after));
    }
  }

  // -- text editing (DOM overlay) -------------------------------------------

  private textEditorEl: HTMLTextAreaElement | null = null;

  /** Mount a textarea over the canvas at a world point; calls onDone once
   *  with the text or null (cancel). Enter commits, Escape cancels, blur
   *  commits — standard editor feel. Only one editor at a time. */
  private openTextEditor(
    world: Pt,
    fontSize: number,
    onDone: (text: string | null) => void,
  ): void {
    this.closeTextEditor(null);
    const host = this.scene.parentElement;
    if (!host) return;
    const pos = this.store.view.worldToScreen(world);
    const cssFontSize = fontSize * this.store.view.scale;

    const ta = document.createElement("textarea");
    ta.className = "text-editor";
    ta.rows = 1;
    ta.style.left = `${pos.x}px`;
    ta.style.top = `${pos.y}px`;
    ta.style.font = `${cssFontSize}px sans-serif`;
    host.appendChild(ta);
    this.textEditorEl = ta;
    ta.focus();

    let done = false;
    const finish = (text: string | null) => {
      if (done) return;
      done = true;
      this.closeTextEditor(null);
      onDone(text);
    };
    ta.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        finish(ta.value);
      } else if (ev.key === "Escape") {
        finish(null);
      }
      ev.stopPropagation();
    });
    ta.addEventListener("blur", () => finish(ta.value));
  }

  private closeTextEditor(result: string | null): void {
    void result;
    this.textEditorEl?.remove();
    this.textEditorEl = null;
  }

  destroy(): void {
    this.unsubStore();
    this.scene.removeEventListener("pointerdown", this.onPointerDown);
    this.scene.removeEventListener("pointermove", this.onPointerMove);
    this.scene.removeEventListener("pointerup", this.onPointerUp);
    this.scene.removeEventListener("pointercancel", this.onPointerCancel);
    this.scene.removeEventListener("dblclick", this.onDoubleClick);
    this.scene.removeEventListener("wheel", this.onWheel);
    window.removeEventListener("keydown", this.onKeyDown);
    this.closeTextEditor(null);
    this.loop.stop();
  }
}
