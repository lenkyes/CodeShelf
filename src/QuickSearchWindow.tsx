import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Braces, FileCode2, Folder, Heart, Search, X } from "lucide-react";
import { isDesktop, listenInWindow } from "./desktop";
import { languageClass, readLibrary, STORE_KEY, type Snippet } from "./library";
import { indexSnippets, searchSnippets } from "./search";
import type { HotkeyStatus, SecurityStatus } from "./api";
import { useI18n } from "./i18n";

export default function QuickSearchWindow() {
  const { t } = useI18n();
  const [snippets, setSnippets] = useState(readLibrary);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [error, setError] = useState("");
  const [hotkeyAvailable, setHotkeyAvailable] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLUListElement>(null);
  const opening = useRef(false);

  const index = useMemo(() => indexSnippets(snippets), [snippets]);
  const { results, total } = useMemo(() => searchSnippets(index, query), [index, query]);
  const selectedIndex = Math.min(activeIndex, Math.max(0, results.length - 1));

  useEffect(() => {
    const input = inputRef.current;
    const focusInput = () => input?.focus({ preventScroll: true });
    const loadSnippets = async () => {
      if (isDesktop) {
        try {
          const status = await invoke<SecurityStatus>("security_status");
          if (status.protected) {
            const parsed: unknown = JSON.parse(await invoke<string>("vault_load"));
            setSnippets(Array.isArray(parsed) ? (parsed as Snippet[]) : []);
            return;
          }
        } catch { /* fall back to localStorage */ }
      }
      setSnippets(readLibrary());
    };
    const refresh = () => { void loadSnippets(); };
    const resetPanel = () => {
      refresh();
      setQuery("");
      setActiveIndex(0);
      setError("");
      resultsRef.current?.scrollTo({ top: 0 });
      focusInput();
    };
    const onFocus = () => {
      // Every activation starts from a clean panel. Doing this on the window
      // focus event means a hotkey press still works even if the Tauri
      // "quick-search-open" event was missed while the webview was busy.
      resetPanel();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORE_KEY || event.key === null) refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") resetPanel();
    };
    let focusFrame = 0;
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    focusInput();
    if (isDesktop) {
      void invoke("window_ready").catch(() => undefined);
      void invoke<HotkeyStatus>("hotkey_status")
        .then((status) => setHotkeyAvailable(status.quick_search))
        .catch(() => undefined);
    }
    const unlisten = isDesktop ? listenInWindow("quick-search", "quick-search-open", () => {
      resetPanel();
      window.cancelAnimationFrame(focusFrame);
      focusFrame = window.requestAnimationFrame(focusInput);
    }) : undefined;
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      window.cancelAnimationFrame(focusFrame);
      unlisten?.();
    };
  }, []);

  function moveSelection(offset: number) {
    if (results.length === 0) return;
    const nextIndex = (selectedIndex + offset + results.length) % results.length;
    setActiveIndex(nextIndex);
    resultsRef.current?.children[nextIndex]?.scrollIntoView({ block: "nearest" });
  }

  function dismiss() {
    if (isDesktop) void invoke("hide_quick_search").catch(() => setError(t("qs.errorClose")));
  }

  async function openResult(snippet: Snippet) {
    if (!isDesktop || opening.current) return;
    opening.current = true;
    try {
      await invoke("open_snippet", { id: snippet.id });
    } catch {
      setError(t("qs.errorOpen"));
      inputRef.current?.focus({ preventScroll: true });
    } finally {
      opening.current = false;
    }
  }

  function onSearchKeys(event: KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
    } else if (event.target === inputRef.current && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        moveSelection(event.key === "ArrowDown" ? 1 : -1);
      } else if (event.key === "Enter" && results[selectedIndex]) {
        event.preventDefault();
        void openResult(results[selectedIndex]);
      }
    }
  }

  const hasQuery = query.trim().length > 0;
  const resultLabel = total > results.length
    ? t("qs.countLimited", { shown: results.length, total })
    : t(total === 1 ? "qs.countOne" : "qs.countMany", { count: total });

  return <section className="quick-search-panel" role="dialog" aria-label={t("qs.label")} onKeyDown={onSearchKeys}>
    <header className="quick-search-heading">
      <div className="quick-search-brand"><span className="quick-search-mark"><Braces size={16} /></span><strong>{t("qs.title")}</strong></div>
      <button className="quick-search-close" aria-label={t("qs.closeTitle")} title={t("qs.closeTitle")} onClick={dismiss}><X size={17} /></button>
    </header>
    <div className="quick-search-input-wrap">
      <Search size={20} aria-hidden="true" />
      <input
        ref={inputRef}
        role="combobox"
        aria-label={t("qs.inputLabel")}
        aria-autocomplete="list"
        aria-expanded={results.length > 0}
        aria-controls="quick-search-results"
        aria-activedescendant={results.length ? `quick-search-option-${selectedIndex}` : undefined}
        placeholder={t("qs.placeholder")}
        value={query}
        autoFocus
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
          setError("");
          resultsRef.current?.scrollTo({ top: 0 });
        }}
      />
      {hotkeyAvailable && <kbd>Ctrl+Shift+Z</kbd>}
    </div>
    <div className="quick-search-section-label">
      <span>{hasQuery ? t("qs.results") : t("qs.recent")}</span>
      {hasQuery && <span role="status" aria-live="polite">{resultLabel}</span>}
    </div>
    <ul className="quick-search-results" ref={resultsRef} id="quick-search-results" role="listbox" aria-label={t("qs.results")} hidden={results.length === 0}>
      {results.map((item, rowIndex) => <li
        key={item.id}
        id={`quick-search-option-${rowIndex}`}
        role="option"
        aria-selected={rowIndex === selectedIndex}
        className="quick-search-result"
        onMouseMove={() => setActiveIndex(rowIndex)}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => { void openResult(item); }}
      >
        <span className={`quick-search-language lang-${languageClass(item.language)}`}><FileCode2 size={15} aria-hidden="true" /></span>
        <span className="quick-search-result-copy">
          <span className="quick-search-result-title"><strong>{item.title}</strong>{item.favorite && <Heart size={12} fill="currentColor" aria-label={t("qs.favorite")} />}</span>
          <span className="quick-search-result-meta">{item.description || item.code.trim().split(/\r?\n/, 1)[0] || item.tags.join(", ") || t("qs.noDescription")}</span>
        </span>
        <span className="quick-search-result-side"><span>{item.language}</span>{item.folder && <span><Folder size={12} aria-hidden="true" /><span>{item.folder}</span></span>}</span>
      </li>)}
    </ul>
    {results.length === 0 && <div className="quick-search-empty">
      <Search size={21} aria-hidden="true" />
      <strong>{hasQuery ? t("qs.noMatch") : t("qs.noSnippets")}</strong>
      <span>{hasQuery ? t("qs.noMatchHint") : t("qs.noSnippetsHint")}</span>
    </div>}
    <footer className="quick-search-footer">
      {error ? <span className="quick-search-error" role="alert">{error}</span> : <>
        <span><kbd>↑</kbd><kbd>↓</kbd> {t("qs.navigate")}</span>
        <span><kbd>Enter</kbd> {t("qs.openIn")}</span>
        <span><kbd>Esc</kbd> {t("qs.closeHint")}</span>
        <span className="quick-search-new">Ctrl+Shift+X {t("qs.newSnippetHint")}</span>
      </>}
    </footer>
  </section>;
}
