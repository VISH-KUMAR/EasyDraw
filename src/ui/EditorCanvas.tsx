import { useEffect, useRef, useState } from "react";
import type { ToolId } from "../engine/types";
import { Engine } from "../engine/engine";

interface Props {
  activeTool: ToolId;
  strokeColor: string;
  fillColor: string | null;
  gridEnabled: boolean;
  /** Called once with the engine after mount (and null on unmount) so the
   *  shell can reach engine methods (undo/redo, …). Pass a stable callback
   *  (e.g. a setState setter) — it's captured by the mount effect. */
  onEngineReady?: (engine: Engine | null) => void;
  /** Single-key tool shortcuts arrive inside the engine; the request is
   *  forwarded here so React state stays the source of truth. */
  onToolRequest?: (tool: ToolId) => void;
}

/**
 * EditorCanvas — the ONLY component that bridges React and the imperative
 * engine (docs/ARCHITECTURE.md §5).
 *
 * React's job: mount the two canvases, watch their size, hand the engine
 * resize events. The engine owns contexts, the render loop, input
 * listeners, and all painting. `clientX` math appears only inside engine
 * event handlers — never here beyond handing the raw event over.
 */
export default function EditorCanvas({
  activeTool,
  strokeColor,
  fillColor,
  gridEnabled,
  onEngineReady,
  onToolRequest,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const onToolRequestRef = useRef(onToolRequest);
  onToolRequestRef.current = onToolRequest;
  // Zoom readout in the corner controls — mirrors engine view state.
  const [zoomPct, setZoomPct] = useState(100);

  useEffect(() => {
    const host = hostRef.current;
    const scene = sceneRef.current;
    const overlay = overlayRef.current;
    if (!host || !scene || !overlay) return;

    const engine = new Engine(scene, overlay);
    engineRef.current = engine;
    engine.onToolRequest = (id) => onToolRequestRef.current?.(id);
    onEngineReady?.(engine);

    const ro = new ResizeObserver(() => {
      const { width, height } = host.getBoundingClientRect();
      engine.resize(width, height);
    });
    ro.observe(host);

    const syncZoom = () => setZoomPct(engine.zoomPercent);
    syncZoom();
    const unsubView = engine.onViewChange(syncZoom);

    return () => {
      unsubView();
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
      onEngineReady?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-once: the
    // engine is created once; onEngineReady is expected to be stable.
  }, []);

  // Tool switching: React owns the *which tool* chrome state; the engine
  // owns what it means. Switching cancels any in-progress gesture (router).
  useEffect(() => {
    engineRef.current?.setTool(activeTool);
  }, [activeTool]);

  // Color changes: new drawing style + applied to selection if one exists.
  useEffect(() => {
    engineRef.current?.setDrawingStyle({
      stroke: strokeColor,
      fill: fillColor,
    });
  }, [strokeColor, fillColor]);

  // Snap-to-grid toggle.
  useEffect(() => {
    engineRef.current?.setGridEnabled(gridEnabled);
  }, [gridEnabled]);

  return (
    <div ref={hostRef} className="canvas-host" data-tool={activeTool}>
      <canvas ref={sceneRef} className="scene" />
      <canvas ref={overlayRef} className="overlay" />
      <div className="zoom-controls">
        <button
          title="Zoom out (-)"
          onClick={() => engineRef.current?.zoomOut()}
        >
          −
        </button>
        <span className="zoom-pct">{zoomPct}%</span>
        <button title="Zoom in (+)" onClick={() => engineRef.current?.zoomIn()}>
          +
        </button>
        <button
          title="Zoom to fit"
          onClick={() => engineRef.current?.zoomToFit()}
        >
          Fit
        </button>
      </div>
      {import.meta.env.DEV && <PerfHud engineRef={engineRef} />}
    </div>
  );
}

/** Dev-only perf readout (Stage 10): fps + paint durations + shape count,
 *  refreshed on a 500ms interval — NOT every frame (the meter itself must
 *  not become the workload). */
function PerfHud({ engineRef }: { engineRef: React.RefObject<Engine | null> }) {
  const [line, setLine] = useState("");
  useEffect(() => {
    const id = setInterval(() => {
      const e = engineRef.current;
      if (!e) return;
      const s = e.stats;
      setLine(
        `${Math.round(s.fps)}fps · scene ${s.sceneMs.toFixed(1)}ms · ${e.shapeCount.toLocaleString()} shapes`,
      );
    }, 500);
    return () => clearInterval(id);
  }, [engineRef]);
  return <div className="perf-hud">{line}</div>;
}
