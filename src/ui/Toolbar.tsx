import { useEffect, useRef, useState } from "react";
import type { ComponentType, SVGProps } from "react";
import type { ToolId } from "../engine/types";
import {
  SelectIcon,
  PenIcon,
  RectIcon,
  EllipseIcon,
  LineIcon,
  PolygonIcon,
  StarIcon,
  ArrowIcon,
  TextIcon,
  GridIcon,
  ImportIcon,
  UndoIcon,
  RedoIcon,
} from "./icons";

interface Props {
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  strokeColor: string;
  fillColor: string | null;
  onStrokeChange: (color: string) => void;
  onFillChange: (color: string | null) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  gridEnabled: boolean;
  onToggleGrid: (on: boolean) => void;
  onImport: () => void;
}

/** Drawing/select tools, top to bottom — matches the shortcut map in
 *  docs/LLD.md §10. */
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
  { id: "polygon", label: "Polygon", icon: PolygonIcon },
  { id: "star", label: "Star", icon: StarIcon },
  { id: "arrow", label: "Arrow", icon: ArrowIcon },
  { id: "text", label: "Text (T)", icon: TextIcon },
];

/** Classic MS Paint palette — two rows of ten. */
const PALETTE = [
  "#000000",
  "#7f7f7f",
  "#880015",
  "#ed1c24",
  "#ff7f27",
  "#fff200",
  "#22b14c",
  "#00a2e8",
  "#3f48cc",
  "#a349a4",
  "#ffffff",
  "#c3c3c3",
  "#b97a57",
  "#ffaec9",
  "#ffc90e",
  "#efe4b0",
  "#b5e61d",
  "#99d9ea",
  "#7092be",
  "#c8bfe7",
];

/**
 * MS Paint-style color control: one button shows the Color 1 / Color 2
 * overlapping squares (stroke over fill); clicking opens a popover with a
 * target toggle ("Outline"/"Fill") and the palette grid.
 *
 * Picking a color sets the drawing style for future shapes AND repaints
 * the current selection (the engine decides which — it owns selection).
 * React only mirrors "what's chosen" here.
 */
function ColorPicker({
  stroke,
  fill,
  onStroke,
  onFill,
}: {
  stroke: string;
  fill: string | null;
  onStroke: (c: string) => void;
  onFill: (c: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<"stroke" | "fill">("stroke");
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const pick = (c: string | null) => (target === "stroke" ? onStroke(c ?? "#000000") : onFill(c));

  const toggle = () => {
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setPos({ x: r.right + 10, y: Math.min(r.top, window.innerHeight - 160) });
    }
    setOpen((o) => !o);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="tool-wrap">
      <button
        ref={btnRef}
        className="tool-btn color-btn"
        title="Colors"
        aria-expanded={open}
        onClick={toggle}
      >
        <span className="cb-pair" aria-hidden>
          <span
            className={`cb cb-back${fill === null ? " none" : ""}`}
            style={fill ? { background: fill } : undefined}
          />
          <span className="cb cb-front" style={{ background: stroke }} />
        </span>
      </button>
      {open && (
        <>
          <div className="pop-backdrop" onPointerDown={() => setOpen(false)} />
          <div
            className="color-pop"
            role="dialog"
            aria-label="Colors"
            style={{ left: pos.x, top: pos.y }}
          >
            <div className="color-targets">
              <button
                className={`color-target${target === "stroke" ? " active" : ""}`}
                onClick={() => setTarget("stroke")}
              >
                <span className="cb" style={{ background: stroke }} />
                Outline
              </button>
              <button
                className={`color-target${target === "fill" ? " active" : ""}`}
                onClick={() => setTarget("fill")}
              >
                <span
                  className={`cb${fill === null ? " none" : ""}`}
                  style={fill ? { background: fill } : undefined}
                />
                Fill
              </button>
            </div>
            <div className="color-grid">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  className="swatch"
                  style={{ background: c }}
                  title={c}
                  onClick={() => pick(c)}
                />
              ))}
              <button
                className="swatch none"
                title="No fill"
                disabled={target === "stroke"}
                onClick={() => pick(null)}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Toolbar — the slim left rail: tools, the MS Paint-style color picker,
 * then the import/undo/redo stubs.
 */
export default function Toolbar({
  activeTool,
  onToolChange,
  strokeColor,
  fillColor,
  onStrokeChange,
  onFillChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  gridEnabled,
  onToggleGrid,
  onImport,
}: Props) {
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

      <button
        className={`tool-btn${gridEnabled ? " active" : ""}`}
        title="Snap to grid"
        aria-pressed={gridEnabled}
        onClick={() => onToggleGrid(!gridEnabled)}
      >
        <GridIcon />
      </button>

      <div className="divider" />

      <ColorPicker
        stroke={strokeColor}
        fill={fillColor}
        onStroke={onStrokeChange}
        onFill={onFillChange}
      />

      <div className="divider" />

      <button className="tool-btn" title="Import image/SVG" onClick={onImport}>
        <ImportIcon />
      </button>

      <div className="divider" />

      <button
        className="tool-btn"
        title="Undo (⌘Z)"
        disabled={!canUndo}
        onClick={onUndo}
      >
        <UndoIcon />
      </button>
      <button
        className="tool-btn"
        title="Redo (⌘⇧Z)"
        disabled={!canRedo}
        onClick={onRedo}
      >
        <RedoIcon />
      </button>
    </nav>
  );
}
