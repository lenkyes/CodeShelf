import { useEffect } from "react";
import { FileJson, GitMerge, Replace, X } from "lucide-react";
import { librarySummary } from "./transfer";
import { useI18n } from "./i18n";
import type { ImportPreview } from "./useTransfer";

type Props = {
  preview: ImportPreview;
  onMerge: () => void;
  onReplace: () => void;
  onCancel: () => void;
};

/** Confirmation step shown before anything is written to the library. */
export default function ImportPreviewDialog({ preview, onMerge, onReplace, onCancel }: Props) {
  const { lang, t } = useI18n();

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const summary = librarySummary(preview.snippets);
  const locale = lang === "zh-CN" ? "zh-CN" : undefined;
  const exportedAt = preview.meta.exportedAt ? new Date(preview.meta.exportedAt) : null;
  const exportedLabel = exportedAt && !Number.isNaN(exportedAt.getTime())
    ? exportedAt.toLocaleString(locale, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : t("settings.unknownTime");

  const metaParts = [
    t("import.meta", { format: preview.meta.format, version: preview.meta.version }),
    preview.meta.appVersion ? t("import.madeWith", { version: preview.meta.appVersion }) : "",
    t("import.exportedAt", { when: exportedLabel }),
  ].filter(Boolean);

  return <div className="modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-label={t("import.title")}>
      <header className="modal-header">
        <div className="modal-title"><span className="modal-icon"><FileJson size={16} /></span><div><strong>{t("import.title")}</strong><span className="modal-subtitle">{preview.name}</span></div></div>
        <button className="icon-button small" aria-label={t("import.close")} onClick={onCancel}><X size={16} /></button>
      </header>
      <div className="modal-body">
        <div className="import-stats">
          <div><strong>{summary.count}</strong><span>{t(summary.count === 1 ? "import.countSnippetsOne" : "import.countSnippetsMany", { count: summary.count })}</span></div>
          <div><strong>{summary.folders}</strong><span>{t(summary.folders === 1 ? "import.countFoldersOne" : "import.countFoldersMany", { count: summary.folders })}</span></div>
          <div><strong>{summary.tags}</strong><span>{t(summary.tags === 1 ? "import.countTagsOne" : "import.countTagsMany", { count: summary.tags })}</span></div>
        </div>
        <p className="modal-note">{metaParts.join(" · ")}</p>
        {preview.skipped > 0 && <p className="modal-warning">{t("import.skipped", { count: preview.skipped })}</p>}
        <div className="import-options">
          <button className="import-option" onClick={onMerge}>
            <span className="import-option-icon"><GitMerge size={16} /></span>
            <span><strong>{t("import.merge")}</strong><em>{t("import.mergeHint")}</em></span>
          </button>
          <button className="import-option" onClick={onReplace}>
            <span className="import-option-icon"><Replace size={16} /></span>
            <span><strong>{t("import.replace")}</strong><em>{t("import.replaceHint")}</em></span>
          </button>
        </div>
      </div>
      <footer className="modal-footer">
        <button className="secondary-button" onClick={onCancel}>{t("import.cancel")}</button>
      </footer>
    </section>
  </div>;
}
