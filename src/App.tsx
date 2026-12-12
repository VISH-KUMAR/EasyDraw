import { useState } from "react";
import type { ToolId } from "./engine/types";
import TopBar from "./ui/TopBar";
import Toolbar from "./ui/Toolbar";
import EditorCanvas from "./ui/EditorCanvas";

/**
 * App — the React shell. It owns only *chrome* state (which tool is active,
 * the document name). The document model itself lives in the engine store
 * (Stage 3) and reaches React through store subscriptions, never through
 * props drilled downward — see docs/ARCHITECTURE.md §5.
 */
export default function App() {
  const [activeTool, setActiveTool] = useState<ToolId>("select");
  const [docName, setDocName] = useState("Untitled");

  return (
    <div className="app">
      <TopBar docName={docName} onRename={setDocName} />
      <div className="app-body">
        <Toolbar activeTool={activeTool} onToolChange={setActiveTool} />
        <EditorCanvas activeTool={activeTool} />
      </div>
    </div>
  );
}
