interface Props {
  docName: string;
  onRename: (name: string) => void;
}

/**
 * TopBar — minimal chrome: editable document name on the left,
 * Export on the right. Export is a stub until Stage 11 (persistence
 * & export); it stays visible so the shell layout doesn't shift later.
 */
export default function TopBar({ docName, onRename }: Props) {
  return (
    <header className="topbar">
      <input
        className="doc-name"
        value={docName}
        onChange={(e) => onRename(e.target.value)}
        aria-label="Document name"
        spellCheck={false}
      />
      <div className="spacer" />
      <button
        className="export-btn"
        title="Export (coming in Stage 11)"
        onClick={() => alert("Export arrives in Stage 11 — PNG/SVG/JSON")}
      >
        Export
      </button>
    </header>
  );
}
