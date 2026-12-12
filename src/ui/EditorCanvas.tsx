import { useEffect, useRef } from "react";
import type { ToolId } from "../engine/types";
import { Engine } from "../engine/engine";

interface Props {
  activeTool: ToolId;
  strokeColor: string;
  fillColor: string | null;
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
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    const scene = sceneRef.current;
    const overlay = overlayRef.current;
    if (!host || !scene || !overlay) return;

    const engine = new Engine(scene, overlay);
    engineRef.current = engine;

    const ro = new ResizeObserver(() => {
      const { width, height } = host.getBoundingClientRect();
      engine.resize(width, height);
    });
    ro.observe(host);

    return () => {
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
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

  return (
    <div ref={hostRef} className="canvas-host" data-tool={activeTool}>
      <canvas ref={sceneRef} className="scene" />
      <canvas ref={overlayRef} className="overlay" />
    </div>
  );
}
