import { useState } from "react";
import type { ToolId } from "./engine/types";
import TopBar from "./ui/TopBar";
import Toolbar from "./ui/Toolbar";
import EditorCanvas from "./ui/EditorCanvas";

/**
 * App — the React shell. It owns only *chrome* state (which tool is active,
 * the document name, the chosen colors). The document model itself lives
 * in the engine store and reaches React through subscriptions — React
 * mirrors, never owns (docs/ARCHITECTURE.md §5).
 */
export default function App() {
  const [activeTool, setActiveTool] = useState<ToolId>("select");
  const [docName, setDocName] = useState("Untitled");
  const [strokeColor, setStrokeColor] = useState("#1a1a1a");
  const [fillColor, setFillColor] = useState<string | null>(null);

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
        />
        <EditorCanvas
          activeTool={activeTool}
          strokeColor={strokeColor}
          fillColor={fillColor}
        />
      </div>
    </div>
  );
}
