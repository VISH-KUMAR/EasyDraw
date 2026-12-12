/**
 * render/renderLoop.ts — the rAF + dirty-flag scheduler (docs/LLD.md §4).
 *
 * Mutations only *mark* a layer dirty; the single persistent rAF loop does
 * the actual painting once per frame. This decouples "how often things
 * change" from "how often we paint" — the key to keeping gestures at 60fps.
 *
 * Two independent flags: scene repaints are expensive (whole doc), overlay
 * repaints are cheap (chrome) — a marquee drag should never repaint the doc.
 */
export class RenderLoop {
  private sceneDirty = true;
  private overlayDirty = true;
  private rafId: number | null = null;

  constructor(
    private readonly paintScene: () => void,
    private readonly paintOverlay: () => void,
  ) {}

  markSceneDirty(): void {
    this.sceneDirty = true;
  }

  markOverlayDirty(): void {
    this.overlayDirty = true;
  }

  start(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      if (this.sceneDirty) {
        this.sceneDirty = false;
        this.paintScene();
      }
      if (this.overlayDirty) {
        this.overlayDirty = false;
        this.paintOverlay();
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }
}
