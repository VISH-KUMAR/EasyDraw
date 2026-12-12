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
import { createDoc, newId } from "./model/shapes";
import {
  saveDoc,
  saveMeta,
  loadDoc,
  listDocs,
  deleteDoc,
  kvGet,
  kvSet,
  docMeta,
  deserializeDoc,
} from "./persist/db";
import type { DocMeta } from "./persist/db";
import {
  docToPngBlob,
  docToSvgString,
  docToJsonString,
  jsonToDoc,
  downloadBlob,
  downloadText,
} from "./export/exportFiles";
import { PathCache } from "./model/pathCache";
import { ImageCache } from "./model/imageCache";
import { buildSeedShapes } from "./seedDoc";
import { fileToShapes } from "./import/importFiles";
import { AddShapesCommand } from "./commands/addShapes";
import { createHitTester, HIT_TOL_PX } from "./hit/hitTest";
import { RenderLoop } from "./render/renderLoop";
import { drawScene, scenePerf } from "./render/scene";
import { CullIndex } from "./render/cullIndex";
import { drawOverlay } from "./render/overlay";
import { unionBBox } from "./geometry/transform";
import { MIN_SCALE, MAX_SCALE } from "./render/viewTransform";
import { ToolRouter } from "../tools/router";
import type { EnginePointerEvent, ToolContext } from "../tools/types";

const PAN_STEP = 60; // screen px per arrow keypress
const ZOOM_STEP = 1.2; // multiplicative zoom per +/- keypress

/** Single-key tool shortcuts — letters match the toolbar tooltips. */
const TOOL_KEYS: Record<string, ToolId> = {
  v: "select",
  b: "pen",
  r: "rect",
  o: "ellipse",
  l: "line",
  t: "text",
};

export class Engine {
  private readonly store: Store;
  private readonly loop: RenderLoop;
  private readonly router: ToolRouter;
  private readonly pathCache = new PathCache();
  private readonly imageCache: ImageCache;
  private readonly cullIndex = new CullIndex();
  private readonly sceneCtx: CanvasRenderingContext2D;
  private readonly overlayCtx: CanvasRenderingContext2D;
  private readonly unsubStore: () => void;

  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  /** Held Space key → next pointerdown pans instead of using the tool. */
  private spaceHeld = false;
  /** Non-null while a pan drag is in progress (last clientX/Y). */
  private panLast: Pt | null = null;
  /** Debounce timer for autosave — doc edits coalesce into one IDB write. */
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly docListeners = new Set<() => void>();
  private readonly unsubAutosave: () => void;

  constructor(
    private readonly scene: HTMLCanvasElement,
    private readonly overlay: HTMLCanvasElement,
  ) {
    // alpha:false → the scene canvas is opaque (we fill it every frame);
    // the compositor skips alpha-blending the whole layer — free win.
    const sctx = scene.getContext("2d", { alpha: false });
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
      snap: (p) => this.snapPt(p),
      openTextEditor: (world, fontSize, onDone, opts) =>
        this.openTextEditor(world, fontSize, onDone, opts),
    };
    this.router = new ToolRouter(toolCtx);
    // Image decode is async — when an image finishes loading we need a
    // repaint, so the cache reports readiness back through the loop.
    this.imageCache = new ImageCache(() => this.loop.markSceneDirty());

    this.loop = new RenderLoop(
      () =>
        drawScene(
          this.sceneCtx,
          this.store.doc,
          this.store.view,
          this.pathCache,
          this.imageCache,
          this.cullIndex,
          this.cssW,
          this.cssH,
          this.dpr,
          { enabled: this.store.gridEnabled, size: this.store.gridSize },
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
      if (kind === "doc") this.cullIndex.invalidate();
      if (kind === "doc" || kind === "view") this.loop.markSceneDirty();
      this.loop.markOverlayDirty();
    });

    // Autosave rides doc+selection events (selection travels with
    // autosave per LLD §2); coalesced by a short debounce.
    this.unsubAutosave = this.store.subscribe((kind) => {
      if (kind === "doc" || kind === "selection") this.scheduleSave();
    });
    window.addEventListener("beforeunload", this.onFlush);
    document.addEventListener("visibilitychange", this.onFlush);

    scene.addEventListener("pointerdown", this.onPointerDown);
    scene.addEventListener("pointermove", this.onPointerMove);
    scene.addEventListener("pointerup", this.onPointerUp);
    scene.addEventListener("pointercancel", this.onPointerCancel);
    scene.addEventListener("dblclick", this.onDoubleClick);
    scene.addEventListener("wheel", this.onWheel, { passive: false });
    scene.addEventListener("dragover", this.onDragOver);
    scene.addEventListener("drop", this.onDrop);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);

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

  // -- persistence (Stage 11): autosave + multi-document -----------------

  /** Restore the last-open doc (or keep the fresh "Untitled" and persist
   *  it so it appears in the doc list). Called once from React after
   *  construction — IDB is async, the engine can't await in a ctor. */
  async init(): Promise<void> {
    try {
      const lastId = await kvGet<string>("lastDocId");
      const rec = lastId ? await loadDoc(lastId) : undefined;
      if (rec) {
        this.store.loadDoc(deserializeDoc(rec));
      } else {
        await this.persistNow();
      }
      await kvSet("lastDocId", this.store.doc.id);
    } catch (err) {
      // IDB unavailable (private mode, quota, disabled) — run in-memory.
      console.warn("[easydraw] persistence unavailable:", err);
    }
    this.notifyDocChange();
  }

  get docId(): string {
    return this.store.doc.id;
  }

  get docName(): string {
    return this.store.doc.name;
  }

  /** Fires when the CURRENT document changes (init restore, open, new,
   *  rename, JSON import) — App re-reads docName/list from us. */
  onDocChange(fn: () => void): () => void {
    this.docListeners.add(fn);
    return () => this.docListeners.delete(fn);
  }

  private notifyDocChange(): void {
    for (const fn of this.docListeners) fn();
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.persistNow(), 800);
  }

  private async persistNow(): Promise<void> {
    this.saveTimer = null;
    try {
      await Promise.all([saveDoc(this.store.doc), saveMeta(docMeta(this.store.doc))]);
    } catch (err) {
      console.warn("[easydraw] autosave failed:", err);
    }
  }

  private readonly onFlush = (): void => {
    // Page hiding/closing — IDB puts are async; fire-and-forget is the
    // best we can do here (the write usually lands before teardown).
    if (this.saveTimer || document.visibilityState === "hidden")
      void this.persistNow();
  };

  listDocs(): Promise<DocMeta[]> {
    return listDocs().then((ms) =>
      ms.sort((a, b) => b.updatedAt - a.updatedAt),
    );
  }

  /** Create a blank doc, switch to it, persist. */
  async newDocument(name = "Untitled"): Promise<void> {
    await this.persistNow(); // flush pending edits on the OUTGOING doc
    const doc = createDoc(name);
    this.store.loadDoc(doc);
    await this.persistNow();
    await kvSet("lastDocId", doc.id);
    this.notifyDocChange();
  }

  /** Swap in a stored record (no flush — callers decide). */
  private async switchToDoc(rec: Parameters<typeof deserializeDoc>[0]): Promise<void> {
    this.store.loadDoc(deserializeDoc(rec));
    await kvSet("lastDocId", this.store.doc.id);
    this.notifyDocChange();
  }

  async openDocument(id: string): Promise<boolean> {
    if (id === this.store.doc.id) return true;
    await this.persistNow(); // don't strand debounced edits on the old doc
    const rec = await loadDoc(id);
    if (!rec) return false;
    await this.switchToDoc(rec);
    return true;
  }

  /** Rename the current doc — meta + doc record share the debounced
   *  save, so typing in the name box doesn't write per keystroke. */
  renameDocument(name: string): void {
    this.store.doc.name = name;
    this.scheduleSave();
    this.notifyDocChange();
  }

  /** Delete a doc; deleting the current one switches to the most recent
   *  other doc or a fresh Untitled. The debounce timer is cancelled FIRST —
   *  a pending save firing mid-delete would resurrect the removed record. */
  async deleteDocument(id: string): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    await deleteDoc(id);
    if (id !== this.store.doc.id) return;
    const rest = await this.listDocs();
    if (rest.length > 0) {
      const rec = await loadDoc(rest[0]!.id);
      if (rec) {
        await this.switchToDoc(rec); // outgoing doc is gone — nothing to flush
        return;
      }
    }
    const doc = createDoc("Untitled");
    this.store.loadDoc(doc);
    await this.persistNow();
    await kvSet("lastDocId", doc.id);
    this.notifyDocChange();
  }

  /** Import a .json doc export as a NEW document (never overwrites —
   *  fresh id, so re-importing a doc's own export makes a copy). */
  async importJson(file: File): Promise<void> {
    await this.persistNow();
    const { doc } = jsonToDoc(await file.text());
    doc.id = newId();
    this.store.loadDoc(doc);
    await this.persistNow();
    await kvSet("lastDocId", doc.id);
    this.notifyDocChange();
  }

  // -- export (Stage 11) ----------------------------------------------------

  async exportPng(scale = 2): Promise<void> {
    const blob = await docToPngBlob(this.store.doc, scale);
    downloadBlob(`${this.docName}.png`, blob);
  }

  exportSvg(): void {
    downloadText(`${this.docName}.svg`, docToSvgString(this.store.doc), "image/svg+xml");
  }

  exportJson(): void {
    downloadText(`${this.docName}.json`, docToJsonString(this.store.doc));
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

  // -- view control (zoom controls / snap-to-grid) -------------------------

  /** Subscribe to pan/zoom changes — the zoom-% readout uses this. */
  onViewChange(fn: () => void): () => void {
    return this.store.subscribe((kind) => {
      if (kind === "view") fn();
    });
  }

  get zoomPercent(): number {
    return Math.round(this.store.view.scale * 100);
  }

  zoomIn(): void {
    this.zoomStep(ZOOM_STEP);
  }

  zoomOut(): void {
    this.zoomStep(1 / ZOOM_STEP);
  }

  private zoomStep(f: number): void {
    const center = { x: this.cssW / 2, y: this.cssH / 2 };
    this.store.updateView((v) => v.zoomAt(center, v.scale * f));
  }

  /** Frame every shape in the viewport with padding; empty doc → reset. */
  zoomToFit(): void {
    const shapes = [...this.store.doc.shapes.values()];
    this.store.updateView((v) => {
      if (shapes.length === 0 || this.cssW <= 0 || this.cssH <= 0) {
        v.reset();
        return;
      }
      const bb = unionBBox(shapes)!;
      const PAD = 40; // css px breathing room around the content
      const bw = Math.max(bb.maxX - bb.minX, 1);
      const bh = Math.max(bb.maxY - bb.minY, 1);
      const s = Math.min(
        MAX_SCALE,
        Math.max(
          MIN_SCALE,
          Math.min((this.cssW - 2 * PAD) / bw, (this.cssH - 2 * PAD) / bh),
        ),
      );
      const cx = (bb.minX + bb.maxX) / 2;
      const cy = (bb.minY + bb.maxY) / 2;
      v.scale = s;
      v.tx = this.cssW / 2 - cx * s;
      v.ty = this.cssH / 2 - cy * s;
    });
  }

  setGridEnabled(on: boolean): void {
    this.store.setGridEnabled(on);
  }

  get gridEnabled(): boolean {
    return this.store.gridEnabled;
  }

  // -- perf harness (Stage 10) ----------------------------------------------

  /** Frame stats for the dev HUD (fps EMA + paint durations), plus the
   *  scene pass split (cull vs draw vs drawn-count). */
  get stats() {
    return { ...this.loop.getStats(), ...scenePerf };
  }

  get shapeCount(): number {
    return this.store.doc.order.length;
  }

  /** `__engine.debugSeed(10000)` — fill the doc with N stress shapes. */
  debugSeed(count: number): void {
    this.store.debugSeed(buildSeedShapes(count));
  }

  /** World-point snap — rounds to grid multiples when the grid is on.
   *  Works for points AND deltas alike (rounding a delta quantizes it to
   *  grid steps, which is exactly the move/resize feel we want). */
  private snapPt(p: Pt): Pt {
    if (!this.store.gridEnabled) return p;
    const g = this.store.gridSize;
    return { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g };
  }

  /** Tool keys (v/b/r/o/l/t) can't call `setTool` directly — React owns
   *  the activeTool state (toolbar pressed-state). EditorCanvas assigns
   *  this callback so the request round-trips through App state. */
  onToolRequest: ((id: ToolId) => void) | null = null;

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
    // Pan modes outrank the active tool: held Space (Figma-style) or the
    // middle button (mouse-only). preventDefault kills middle-click
    // autoscroll. While panning the tool sees nothing — no gesture state.
    if (this.spaceHeld || e.button === 1) {
      e.preventDefault();
      this.panLast = { x: e.clientX, y: e.clientY };
      this.scene.style.cursor = "grabbing";
      try {
        this.scene.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic/stale pointer */
      }
      return;
    }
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
    if (this.panLast) {
      // clientX deltas — no rect math needed (it's relative motion).
      this.store.updateView((v) =>
        v.panBy(e.clientX - this.panLast!.x, e.clientY - this.panLast!.y),
      );
      this.panLast = { x: e.clientX, y: e.clientY };
      return;
    }
    this.router.onPointerMove(this.toEngineEvent(e));
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.panLast) {
      this.panLast = null;
      this.scene.style.cursor = this.spaceHeld ? "grab" : "";
      return;
    }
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

    // Space = temporary pan mode (released → back to the active tool).
    if (e.code === "Space") {
      this.spaceHeld = true;
      if (!this.panLast) this.scene.style.cursor = "grab";
      e.preventDefault(); // don't scroll the page
      return;
    }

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

    // Single-key shortcuts (no modifiers) — tool letters match the
    // toolbar tooltips; g toggles the snap grid.
    if (!mod && !e.altKey) {
      const tool = TOOL_KEYS[e.key.toLowerCase()];
      if (tool) {
        this.onToolRequest?.(tool);
        e.preventDefault();
        return;
      }
      if (e.key.toLowerCase() === "g") {
        this.store.setGridEnabled(!this.store.gridEnabled);
        e.preventDefault();
        return;
      }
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

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === "Space") {
      this.spaceHeld = false;
      if (!this.panLast) this.scene.style.cursor = "";
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const rect = this.scene.getBoundingClientRect();
    const p = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    // Trackpad pinch arrives as wheel+ctrlKey (browser convention); its
    // deltas run much hotter than scroll, so it needs a steeper factor.
    const k = e.ctrlKey ? 0.01 : 0.0015;
    const factor = Math.exp(-e.deltaY * k);
    this.store.updateView((v) => v.zoomAt(p, v.scale * factor));
  };

  // -- file import (Stage 9) -------------------------------------------------

  /** Import image/SVG files: raster → ImageShape, SVG → parsed shapes.
   *  `world` is the drop point (content centers on it); omitted → viewport
   *  center (file-picker path). Async — file reads + decode. */
  async importFiles(files: FileList | File[] | null, world?: Pt): Promise<void> {
    if (!files || files.length === 0) return;
    const at =
      world ??
      this.store.view.screenToWorld({ x: this.cssW / 2, y: this.cssH / 2 });
    for (const file of files) {
      try {
        const shapes = await fileToShapes(file, at);
        if (shapes.length === 1) {
          this.store.dispatch(new AddShapeCommand(shapes[0]!));
        } else if (shapes.length > 1) {
          this.store.dispatch(new AddShapesCommand(shapes));
        }
      } catch (err) {
        console.warn(`Import failed for ${file.name}:`, err);
      }
    }
  }

  private onDragOver = (e: DragEvent): void => {
    e.preventDefault(); // required — says "we accept drops here"
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  };

  private onDrop = (e: DragEvent): void => {
    e.preventDefault();
    const rect = this.scene.getBoundingClientRect();
    const world = this.store.view.screenToWorld({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
    void this.importFiles(e.dataTransfer?.files ?? null, world);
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
    opts?: { initial?: string; color?: string },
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
    if (opts?.color) ta.style.color = opts.color;
    if (opts?.initial) ta.value = opts.initial;
    host.appendChild(ta);
    this.textEditorEl = ta;
    ta.focus();
    if (opts?.initial) ta.select(); // editing: preselect for easy replace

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
    this.unsubAutosave();
    if (this.saveTimer) clearTimeout(this.saveTimer);
    window.removeEventListener("beforeunload", this.onFlush);
    document.removeEventListener("visibilitychange", this.onFlush);
    this.scene.removeEventListener("pointerdown", this.onPointerDown);
    this.scene.removeEventListener("pointermove", this.onPointerMove);
    this.scene.removeEventListener("pointerup", this.onPointerUp);
    this.scene.removeEventListener("pointercancel", this.onPointerCancel);
    this.scene.removeEventListener("dblclick", this.onDoubleClick);
    this.scene.removeEventListener("wheel", this.onWheel);
    this.scene.removeEventListener("dragover", this.onDragOver);
    this.scene.removeEventListener("drop", this.onDrop);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    this.closeTextEditor(null);
    this.loop.stop();
  }
}
