import { useEffect, useState } from "react";
import type { ToolId } from "./engine/types";
import type { Engine } from "./engine/engine";
import TopBar from "./ui/TopBar";
import Toolbar from "./ui/Toolbar";
import EditorCanvas from "./ui/EditorCanvas";

/**
 * App — the React shell. It owns only *chrome* state (which tool is active,
 * the document name, the chosen colors, undo/redo availability). The
 * document model itself lives in the engine store and reaches React through
 * subscriptions — React mirrors, never owns (docs/ARCHITECTURE.md §5).
 */
export default function App() {
  const [activeTool, setActiveTool] = useState<ToolId>("select");
  const [docName, setDocName] = useState("Untitled");
  const [strokeColor, setStrokeColor] = useState("#1a1a1a");
  const [fillColor, setFillColor] = useState<string | null>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [gridEnabled, setGridEnabled] = useState(false);

  // Mirror undo/redo availability for the toolbar buttons. The engine
  // fires on every history mutation; we sync once on subscribe.
  useEffect(() => {
    if (!engine) {
      setCanUndo(false);
      setCanRedo(false);
      return;
    }
    const sync = () => {
      setCanUndo(engine.canUndo);
      setCanRedo(engine.canRedo);
    };
    sync();
    return engine.onHistoryChange(sync);
  }, [engine]);

  return (
    <div className="app">
      <TopBar docName={docName} onRename={setDocName} />
      <div className="app-body">
        <Toolbar
          activeTool={activeTool}
          onToolChange={setActiveTool}
          strokeColor={strokeColor}
          fillColor={fillColor}
          onStrokeChange={setStrokeColor}
          onFillChange={setFillColor}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={() => engine?.undo()}
          onRedo={() => engine?.redo()}
          gridEnabled={gridEnabled}
          onToggleGrid={setGridEnabled}
          onImport={() => {
            // Ephemeral file input — created per click so `change` always
            // fires (re-picking the same file included). The engine
            // handles the rest: raster → ImageShape, SVG → parsed shapes.
            const input = document.createElement("input");
            input.type = "file";
            input.accept = "image/*,.svg";
            input.multiple = true;
            input.onchange = () => void engine?.importFiles(input.files);
            input.click();
          }}
        />
        <EditorCanvas
          activeTool={activeTool}
          strokeColor={strokeColor}
          fillColor={fillColor}
          gridEnabled={gridEnabled}
          onEngineReady={setEngine}
        />
      </div>
    </div>
  );
}
