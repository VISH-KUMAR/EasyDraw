/**
 * engine.ts — wires the pieces together: store + render loop + canvases +
 * input listeners. Instantiated once by EditorCanvas; owns everything
 * imperative. React talks to it only through this facade.
 *
 * Stage 3 scope: render a hardcoded doc; keyboard/wheel pan-zoom to prove
 * the view transform. Tools and pointer routing land in Stage 4.
 */
import { Store } from "./store";
import { PathCache } from "./model/pathCache";
import { RenderLoop } from "./render/renderLoop";
import { drawScene } from "./render/scene";
import { drawOverlay } from "./render/overlay";
import { buildDemoDoc } from "./demoDoc";

const PAN_STEP = 60; // screen px per arrow keypress (placeholder keys)
const ZOOM_STEP = 1.2; // multiplicative zoom per +/- keypress

export class Engine {
  private readonly store: Store;
  private readonly loop: RenderLoop;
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

    this.store = new Store(buildDemoDoc());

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
          this.cssW,
          this.cssH,
          this.dpr,
        ),
    );

    // Any store change → repaint both layers. Stage 4+ will distinguish
    // doc vs view vs ephemeral changes to dirty only what's needed.
    this.unsubStore = this.store.subscribe(() => {
      this.loop.markSceneDirty();
      this.loop.markOverlayDirty();
    });

    // Placeholder pan/zoom input until real interaction lands in Stage 8.
    window.addEventListener("keydown", this.onKeyDown);
    scene.addEventListener("wheel", this.onWheel, { passive: false });

    this.loop.start();
  }

  /** Called by EditorCanvas' ResizeObserver. Sizes both backing stores to
   *  CSS box × DPR — the "crisp on Retina" bit (docs/CONFIG.md aside:
   *  canvas.width/height are device pixels, CSS size stays 100%). */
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

  private onKeyDown = (e: KeyboardEvent): void => {
    // Don't hijack typing in the doc-name input.
    if (e.target instanceof HTMLInputElement) return;

    const { view } = this.store;
    const center = { x: this.cssW / 2, y: this.cssH / 2 };
    switch (e.key) {
      case "ArrowLeft":
        this.store.updateView((v) => v.panBy(PAN_STEP, 0));
        break;
      case "ArrowRight":
        this.store.updateView((v) => v.panBy(-PAN_STEP, 0));
        break;
      case "ArrowUp":
        this.store.updateView((v) => v.panBy(0, PAN_STEP));
        break;
      case "ArrowDown":
        this.store.updateView((v) => v.panBy(0, -PAN_STEP));
        break;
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

  /** Wheel zoom-to-cursor — early version of the Stage 8 interaction,
   *  included now because it's the fastest way to *feel* the transform. */
  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const rect = this.scene.getBoundingClientRect();
    const p = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const factor = Math.exp(-e.deltaY * 0.0015);
    this.store.updateView((v) => v.zoomAt(p, v.scale * factor));
  };

  destroy(): void {
    this.unsubStore();
    window.removeEventListener("keydown", this.onKeyDown);
    this.scene.removeEventListener("wheel", this.onWheel);
    this.loop.stop();
  }
}
