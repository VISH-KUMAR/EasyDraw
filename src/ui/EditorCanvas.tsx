import { useEffect, useRef } from "react";
import type { ToolId } from "../engine/types";

interface Props {
  activeTool: ToolId;
}

/**
 * EditorCanvas — the ONLY component that bridges React and the imperative
 * engine (docs/ARCHITECTURE.md §5).
 *
 * Stage 2 responsibilities:
 *  - mount the two stacked canvases (scene + overlay)
 *  - keep their backing stores sized to CSS size × devicePixelRatio
 *    via ResizeObserver, so rendering stays crisp on Retina displays
 *  - forward pointer events inward (Stage 3/4 will route them into
 *    the viewport/tool FSM — for now they just mark the seam)
 *
 * Key detail: `canvas.width/height` are *device pixels*; CSS size stays
 * `100%`. We scale the 2D context by DPR so all drawing code can think in
 * CSS pixels — this is also where the view transform will fold in later
 * (ctx.setTransform(dpr·s, 0, 0, dpr·s, dpr·tx, dpr·ty)).
 */
export default function EditorCanvas({ activeTool }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    const scene = sceneRef.current;
    const overlay = overlayRef.current;
    if (!host || !scene || !overlay) return;

    const sceneCtx = scene.getContext("2d");
    const overlayCtx = overlay.getContext("2d");
    if (!sceneCtx || !overlayCtx) return;

    /** Recompute backing-store size from layout size and DPR.
     *  Setting canvas.width/height also resets the context transform,
     *  so the DPR scale is reapplied right after. */
    const resize = () => {
      const { width: cssW, height: cssH } = host.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;

      for (const [canvas, ctx] of [
        [scene, sceneCtx],
        [overlay, overlayCtx],
      ] as const) {
        const w = Math.max(1, Math.round(cssW * dpr));
        const h = Math.max(1, Math.round(cssH * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        // DPR fold-in: drawing code stays in CSS px (world math in Stage 3
        // adds the view transform on top of this).
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      // Placeholder paint until the Stage 3 render loop lands: white scene
      // + a subtle dot grid so DPR crispness is visibly verifiable.
      paintPlaceholder(sceneCtx, cssW, cssH);
      overlayCtx.clearRect(0, 0, cssW, cssH);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    return () => ro.disconnect();
  }, []);

  // Tool switching will re-key engine state in Stage 4; keep the prop live
  // so the wiring point is obvious.
  void activeTool;

  return (
    <div
      ref={hostRef}
      className="canvas-host"
      data-tool={activeTool}
      // Stage 4: pointerdown/move/up + setPointerCapture forward into the
      // tool FSM here — the only place clientX is ever read.
    >
      <canvas ref={sceneRef} className="scene" />
      <canvas ref={overlayRef} className="overlay" />
    </div>
  );
}

/** Temporary placeholder: white fill + light dot grid (1 CSS-px dots).
 *  Replaced by drawScene(ctx, doc, view) in Stage 3. */
function paintPlaceholder(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "#e8e8e8";
  const spacing = 24;
  for (let x = spacing; x < w; x += spacing) {
    for (let y = spacing; y < h; y += spacing) {
      ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
    }
  }
}
