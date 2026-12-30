import { useEffect } from "react";
import { FileJson, GitMerge, Replace, X } from "lucide-react";
import { librarySummary } from "./transfer";
import type { ImportPreview } from "./useTransfer";

type Props = {
  preview: ImportPreview;
  onMerge: () => void;
  onReplace: () => void;
  onCancel: () => void;
};

/** Confirmation step shown before anything is written to the library. */
export default function ImportPreviewDialog({ preview, onMerge, onReplace, onCancel }: Props) {
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const summary = librarySummary(preview.snippets);
  const exportedAt = preview.meta.exportedAt ? new Date(preview.meta.exportedAt) : null;
  const exportedLabel = exportedAt && !Number.isNaN(exportedAt.getTime())
    ? exportedAt.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : "unknown time";

  return <div className="modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-label="Import library">
      <header className="modal-header">
        <div className="modal-title"><span className="modal-icon"><FileJson size={16} /></span><div><strong>Import library</strong><span className="modal-subtitle">{preview.name}</span></div></div>
        <button className="icon-button small" aria-label="Close" onClick={onCancel}><X size={16} /></button>
      </header>
      <div className="modal-body">
        <div className="import-stats">
          <div><strong>{summary.count}</strong><span>{summary.count === 1 ? "snippet" : "snippets"}</span></div>
          <div><strong>{summary.folders}</strong><span>{summary.folders === 1 ? "folder" : "folders"}</span></div>
          <div><strong>{summary.tags}</strong><span>{summary.tags === 1 ? "tag" : "tags"}</span></div>
        </div>
        <p className="modal-note">
          Format <code>{preview.meta.format}</code> · version {preview.meta.version}
          {preview.meta.appVersion ? ` · made with CodeShelf ${preview.meta.appVersion}` : ""} · exported {exportedLabel}
        </p>
        {preview.skipped > 0 && <p className="modal-warning">Skipped {preview.skipped} {preview.skipped === 1 ? "row" : "rows"} that were not snippet-shaped.</p>}
        <div className="import-options">
          <button className="import-option" onClick={onMerge}>
            <span className="import-option-icon"><GitMerge size={16} /></span>
            <span><strong>Merge into my library</strong><em>Adds new snippets, updates ones that changed here, and keeps everything else.</em></span>
          </button>
          <button className="import-option" onClick={onReplace}>
            <span className="import-option-icon"><Replace size={16} /></span>
            <span><strong>Replace my library</strong><em>Drops the current snippets and uses exactly this file. You can back up first.</em></span>
          </button>
        </div>
      </div>
      <footer className="modal-footer">
        <button className="secondary-button" onClick={onCancel}>Cancel</button>
      </footer>
    </section>
  </div>;
}
