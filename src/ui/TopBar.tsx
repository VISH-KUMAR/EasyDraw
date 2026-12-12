import { useRef, useState } from "react";
import type { DocMeta } from "../engine/persist/db";

interface Props {
  docName: string;
  currentDocId: string | null;
  docs: DocMeta[];
  onRename: (name: string) => void;
  onOpenDoc: (id: string) => void;
  onNewDoc: () => void;
  onDeleteDoc: (id: string) => void;
  onImportJson: (file: File) => void;
  onExportPng: (scale: number) => void;
  onExportSvg: () => void;
  onExportJson: () => void;
}

type Menu = "docs" | "export" | null;

/**
 * TopBar — document chrome: name field (renames the current doc), a
 * Documents menu (list/new/delete/JSON-open) and the Export menu
 * (PNG at 1×/2×/4×, SVG, JSON). All real work lives on the engine —
 * this component just forwards clicks (docs/ARCHITECTURE.md §5).
 */
export default function TopBar({
  docName,
  currentDocId,
  docs,
  onRename,
  onOpenDoc,
  onNewDoc,
  onDeleteDoc,
  onImportJson,
  onExportPng,
  onExportSvg,
  onExportJson,
}: Props) {
  const [menu, setMenu] = useState<Menu>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const docsBtn = useRef<HTMLButtonElement>(null);
  const exportBtn = useRef<HTMLButtonElement>(null);

  const toggle = (m: Menu) => {
    if (menu === m) {
      setMenu(null);
      return;
    }
    const btn = m === "docs" ? docsBtn.current : exportBtn.current;
    const r = btn!.getBoundingClientRect();
    setPos({ x: r.left, y: r.bottom + 4 });
    setMenu(m);
  };

  const pickJson = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) onImportJson(f);
    };
    input.click();
  };

  return (
    <header className="topbar">
      <button ref={docsBtn} className="topbar-btn" onClick={() => toggle("docs")}>
        Documents ▾
      </button>
      <input
        className="doc-name"
        value={docName}
        onChange={(e) => onRename(e.target.value)}
        aria-label="Document name"
        spellCheck={false}
      />
      <div className="spacer" />
      <button ref={exportBtn} className="topbar-btn" onClick={() => toggle("export")}>
        Export ▾
      </button>

      {menu && <div className="pop-backdrop" onClick={() => setMenu(null)} />}

      {menu === "docs" && (
        <div className="menu-pop" style={{ left: pos.x, top: pos.y }} role="menu">
          {docs.map((d) => (
            <div
              key={d.id}
              className={`menu-row ${d.id === currentDocId ? "current" : ""}`}
            >
              <button
                className="menu-item doc-item"
                title={new Date(d.updatedAt).toLocaleString()}
                onClick={() => {
                  onOpenDoc(d.id);
                  setMenu(null);
                }}
              >
                <span className="doc-item-name">{d.name}</span>
                <span className="doc-item-count">{d.shapeCount}</span>
              </button>
              <button
                className="menu-icon"
                title="Delete document"
                onClick={() => {
                  if (confirm(`Delete “${d.name}”?`)) onDeleteDoc(d.id);
                }}
              >
                ×
              </button>
            </div>
          ))}
          {docs.length === 0 && <div className="menu-empty">No documents</div>}
          <div className="menu-sep" />
          <button
            className="menu-item"
            onClick={() => {
              onNewDoc();
              setMenu(null);
            }}
          >
            + New document
          </button>
          <button
            className="menu-item"
            onClick={() => {
              pickJson();
              setMenu(null);
            }}
          >
            Open JSON…
          </button>
        </div>
      )}

      {menu === "export" && (
        <div className="menu-pop" style={{ left: pos.x, top: pos.y }} role="menu">
          {[1, 2, 4].map((s) => (
            <button
              key={s}
              className="menu-item"
              onClick={() => {
                onExportPng(s);
                setMenu(null);
              }}
            >
              PNG {s}×
            </button>
          ))}
          <button
            className="menu-item"
            onClick={() => {
              onExportSvg();
              setMenu(null);
            }}
          >
            SVG
          </button>
          <button
            className="menu-item"
            onClick={() => {
              onExportJson();
              setMenu(null);
            }}
          >
            JSON
          </button>
        </div>
      )}
    </header>
  );
}
