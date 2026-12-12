import type { ComponentType, SVGProps } from "react";
import type { ToolId } from "../engine/types";
import {
  SelectIcon,
  PenIcon,
  RectIcon,
  EllipseIcon,
  LineIcon,
  TextIcon,
  ImportIcon,
  UndoIcon,
  RedoIcon,
} from "./icons";

interface Props {
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
}

/** Drawing/select tools, top to bottom — matches the shortcut map in
 *  docs/LLD.md §10 (V, B, R, O, L, T). */
const TOOLS: {
  id: ToolId;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
    { id: "select", label: "Select (V)", icon: SelectIcon },
    { id: "pen", label: "Pen (B)", icon: PenIcon },
    { id: "rect", label: "Rectangle (R)", icon: RectIcon },
    { id: "ellipse", label: "Ellipse (O)", icon: EllipseIcon },
    { id: "line", label: "Line (L)", icon: LineIcon },
    { id: "text", label: "Text (T)", icon: TextIcon },
  ];

/**
 * Toolbar — the slim left rail. Undo/redo are disabled until the command
 * history exists (Stage 7); Import until Stage 9. They render now so the
 * rail's layout is stable from the start.
 */
export default function Toolbar({ activeTool, onToolChange }: Props) {
  return (
    <nav className="toolbar" aria-label="Drawing tools">
      {TOOLS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          className={`tool-btn${activeTool === id ? " active" : ""}`}
          title={label}
          aria-pressed={activeTool === id}
          onClick={() => onToolChange(id)}
        >
          <Icon />
        </button>
      ))}

      <div className="divider" />

      <button className="tool-btn" title="Import image/SVG (Stage 9)" disabled>
        <ImportIcon />
      </button>

      <div className="divider" />

      <button className="tool-btn" title="Undo (Stage 7)" disabled>
        <UndoIcon />
      </button>
      <button className="tool-btn" title="Redo (Stage 7)" disabled>
        <RedoIcon />
      </button>
    </nav>
  );
}
