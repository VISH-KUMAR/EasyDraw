/**
 * render/renderLoop.ts — the rAF + dirty-flag scheduler (docs/LLD.md §4).
 *
 * Mutations only *mark* a layer dirty; the single persistent rAF loop does
 * the actual painting once per frame. This decouples "how often things
 * change" from "how often we paint" — the key to keeping gestures at 60fps.
 *
 * Two independent flags: scene repaints are expensive (whole doc), overlay
 * repaints are cheap (chrome) — a marquee drag should never repaint the doc.
 *
 * Stage 10: also the perf probe — paint durations + an fps EMA, exposed
 * via getStats() for the dev HUD (no third-party profiling needed).
 */
export interface FrameStats {
  /** Exponentially-smoothed frames/sec (0.9/0.1 EMA). */
  fps: number;
  /** Duration of the last scene paint, ms. */
  sceneMs: number;
  /** Duration of the last overlay paint, ms. */
  overlayMs: number;
}

export class RenderLoop {
  private sceneDirty = true;
  private overlayDirty = true;
  private rafId: number | null = null;
  private lastT = 0;
  private readonly stats: FrameStats = { fps: 0, sceneMs: 0, overlayMs: 0 };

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

  getStats(): FrameStats {
    return this.stats;
  }

  start(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      const t = performance.now();
      if (this.lastT) {
        const inst = 1000 / Math.max(t - this.lastT, 0.01);
        this.stats.fps = this.stats.fps * 0.9 + inst * 0.1;
      }
      this.lastT = t;
      if (this.sceneDirty) {
        this.sceneDirty = false;
        const t0 = performance.now();
        this.paintScene();
        this.stats.sceneMs = performance.now() - t0;
      }
      if (this.overlayDirty) {
        this.overlayDirty = false;
        const t0 = performance.now();
        this.paintOverlay();
        this.stats.overlayMs = performance.now() - t0;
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
