import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Archive, ArrowDownUp, Braces, Check, ChevronDown, ChevronRight, Clock3,
  Code2, Copy, Database, Download, FileCode2, FileJson, Folder, FolderPlus,
  Heart, HelpCircle, Import, Languages, Library, ListFilter, LockKeyhole, MoreHorizontal,
  Pencil, Plus, Search, Settings2, Sparkles, Tag, Trash2, WrapText, X
} from "lucide-react";
import hljs from "highlight.js/lib/common";
import "highlight.js/styles/github-dark.css";
import { isDesktop, listenInWindow } from "./desktop";
import { dateLabel, languageClass, makeNewSnippet, readLibrary, STORE_KEY, type Snippet } from "./library";
import { api, GITHUB_TOKEN_KEY, type AppInfo, type HotkeyStatus, type SecurityStatus, type UnlockOutcome } from "./api";
import { mergeLibrary, replaceLibrary } from "./transfer";
import { useTransfer } from "./useTransfer";
import { useI18n } from "./i18n";
import SettingsDialog from "./SettingsDialog";
import ImportPreviewDialog from "./ImportPreview";
import QuickSearchWindow from "./QuickSearchWindow";
import LockScreen from "./LockScreen";
import "./App.css";

type Filter = "all" | "favorites" | "recent" | "untagged" | string;

const WRAP_KEY = "codeshelf.wrap";
const FOLDERS_KEY = "codeshelf.folders.v1";

function LibraryApp() {
  const { lang, setLang, t } = useI18n();
  const [snippets, setSnippets] = useState<Snippet[]>(() => (isDesktop ? [] : readLibrary()));
  const snippetsRef = useRef(snippets);
  snippetsRef.current = snippets;
  const [selectedId, setSelectedId] = useState<string | null>(() => (isDesktop ? null : readLibrary()[0]?.id ?? null));
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Snippet | null>(null);
  const [pane, setPane] = useState<"code" | "notes">("code");
  const [toast, setToast] = useState("");
  const [hotkeys, setHotkeys] = useState<HotkeyStatus | null>(null);
  const [version, setVersion] = useState("0.1.5");
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [extraFolders, setExtraFolders] = useState<string[]>(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(FOLDERS_KEY) || "[]");
      return Array.isArray(raw) ? raw.filter((name): name is string => typeof name === "string" && name.trim().length > 0) : [];
    } catch { return []; }
  });
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderError, setFolderError] = useState("");
  const [ready, setReady] = useState(!isDesktop);
  const [locked, setLocked] = useState(false);
  const [vaulted, setVaulted] = useState(false);
  const [security, setSecurity] = useState<SecurityStatus | null>(null);
  const [wrap, setWrap] = useState<boolean>(() => {
    try { return localStorage.getItem(WRAP_KEY) !== "off"; } catch { return true; }
  });
  const [quickSearchSelection, setQuickSearchSelection] = useState<{ id: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const snippetListRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const focusTitle = useRef(false);
  const startNewRef = useRef<() => void>(() => undefined);

  // Folders the user created from the sidebar (they exist even while empty).
  useEffect(() => {
    try { localStorage.setItem(FOLDERS_KEY, JSON.stringify(extraFolders)); } catch { /* storage may be unavailable */ }
  }, [extraFolders]);

  // Plain libraries live in localStorage; protected ones are written to the
  // encrypted Rust vault ("vault.json") whenever they change.
  useEffect(() => {
    if (!ready) return;
    if (vaulted) {
      if (locked) return;
      const timer = window.setTimeout(() => {
        void api.vaultSave(JSON.stringify(snippets)).catch(() => undefined);
      }, 250);
      return () => window.clearTimeout(timer);
    }
    try { localStorage.setItem(STORE_KEY, JSON.stringify(snippets)); } catch { /* storage may be unavailable */ }
  }, [snippets, vaulted, ready, locked]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n") { event.preventDefault(); startNew(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") { event.preventDefault(); searchRef.current?.focus(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && editing) { event.preventDefault(); saveDraft(); }
      // Quick copy: Ctrl+Shift+C copies the code of the snippet on screen.
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "c") {
        if (editing || settingsOpen || folderDialogOpen || transfer.preview) return;
        if (current) { event.preventDefault(); void copyCode(current); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Desktop wiring: window-ready handshake, hotkey status, tray/window events.
  useEffect(() => {
    if (!isDesktop) return;
    let active = true;
    void invoke("window_ready").catch(() => undefined);
    // Hand a previously stored GitHub token to the Rust side right away.
    try {
      const storedToken = localStorage.getItem(GITHUB_TOKEN_KEY);
      if (storedToken) void invoke("set_github_token", { token: storedToken }).catch(() => undefined);
    } catch { /* storage may be unavailable */ }
    void api.hotkeyStatus().then((status) => { if (active) setHotkeys(status); }).catch(() => undefined);
    void api.appInfo().then((info) => { if (active) { setAppInfo(info); setVersion(info.version); } }).catch(() => undefined);
    const offHotkeys = listenInWindow<HotkeyStatus>("main", "hotkeys-changed", (status) => setHotkeys(status));
    const offNew = listenInWindow<unknown>("main", "new-snippet", () => {
      void invoke<boolean>("take_pending_new_snippet")
        .then((pending) => { if (pending) startNewRef.current(); })
        .catch(() => undefined);
    });
    const offOpen = listenInWindow<string>("main", "open-snippet", (id) => {
      setFilter("all");
      setQuery("");
      setEditing(false);
      setPane("code");
      setSelectedId(id);
      setQuickSearchSelection({ id });
    });
    // A hotkey pressed while the webview was still booting leaves a pending request.
    void invoke<boolean>("take_pending_new_snippet")
      .then((pending) => { if (pending && active) startNewRef.current(); })
      .catch(() => undefined);
    return () => { active = false; offHotkeys(); offNew(); offOpen(); };
  }, []);

  useEffect(() => {
    if (!quickSearchSelection) return;
    snippetListRef.current?.querySelector(".snippet-card.selected")?.scrollIntoView({ block: "nearest" });
    detailRef.current?.scrollTo({ top: 0 });
  }, [quickSearchSelection]);

  // Security-code bootstrap: show the lock screen or load the library.
  useEffect(() => {
    if (!isDesktop) return;
    let active = true;
    const offLocked = listenInWindow("main", "security-locked", () => {
      setLocked(true);
      setSnippets([]);
      setEditing(false);
      setDraft(null);
      setSecurity((prev) => (prev ? { ...prev, unlocked: false } : prev));
    });
    (async () => {
      try {
        const status = await api.securityStatus();
        if (!active) return;
        setSecurity(status);
        if (status.protected) {
          setVaulted(true);
          if (status.unlocked) {
            try {
              const parsed: unknown = JSON.parse(await api.vaultLoad());
              const rows = Array.isArray(parsed) ? (parsed as Snippet[]) : [];
              if (active) { setSnippets(rows); setSelectedId(rows[0]?.id ?? null); }
            } catch { if (active) setSnippets([]); }
          } else {
            setLocked(true);
          }
        } else {
          const local = readLibrary();
          setSnippets(local);
          setSelectedId(local[0]?.id ?? null);
        }
      } catch {
        if (active) setSnippets(readLibrary());
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => { active = false; offLocked(); };
  }, []);

  // When a new snippet is created (button, Ctrl+N or Ctrl+Shift+X) put the caret
  // in the title field so the content can be typed right away.
  useEffect(() => {
    if (!editing || !draft || !focusTitle.current) return;
    focusTitle.current = false;
    const input = titleRef.current;
    input?.focus();
    input?.select();
  }, [editing, draft]);

  const folders = useMemo(() => Array.from(new Set([...snippets.map((item) => item.folder), ...extraFolders].filter(Boolean))).sort(), [snippets, extraFolders]);
  const tags = useMemo(() => Array.from(new Set(snippets.flatMap((item) => item.tags))).sort(), [snippets]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return snippets.filter((item) => {
      const matchesFilter = filter === "all" || (filter === "favorites" && item.favorite) || (filter === "recent" && Date.now() - new Date(item.updatedAt).getTime() < 7 * 86400000) || (filter === "untagged" && item.tags.length === 0) || (filter.startsWith("folder:") && item.folder === filter.slice(7)) || (filter.startsWith("tag:") && item.tags.includes(filter.slice(4)));
      const haystack = (item.title + " " + item.description + " " + item.code + " " + item.notes + " " + item.tags.join(" ") + " " + item.language + " " + item.folder).toLowerCase();
      return matchesFilter && (!needle || haystack.includes(needle));
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [snippets, filter, query]);
  const selected = snippets.find((item) => item.id === selectedId) || null;
  const current = editing && draft ? draft : selected;
  const titleForFilter = filter === "all" ? t("sidebar.all") : filter === "favorites" ? t("sidebar.favorites") : filter === "recent" ? t("sidebar.recent") : filter === "untagged" ? t("sidebar.untagged") : filter.startsWith("folder:") ? filter.slice(7) : "# " + filter.slice(4);

  const transfer = useTransfer({
    version,
    getSnippets: () => snippetsRef.current,
    apply: applyImported,
    notify,
    t,
  });

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }
  function startNew() {
    const item = makeNewSnippet();
    if (filter.startsWith("folder:")) item.folder = filter.slice(7);
    setDraft(item);
    setSelectedId(item.id);
    setEditing(true);
    setPane("code");
    focusTitle.current = true;
  }
  startNewRef.current = startNew;

  function openFolderDialog() {
    setFolderName("");
    setFolderError("");
    setFolderDialogOpen(true);
  }
  function closeFolderDialog() {
    setFolderDialogOpen(false);
    setFolderName("");
    setFolderError("");
  }
  function createFolder() {
    const name = folderName.trim();
    if (!name) { setFolderError(t("folder.err.empty")); return; }
    if (name.length > 40) { setFolderError(t("folder.err.long")); return; }
    const existing = folders.find((folder) => folder.toLowerCase() === name.toLowerCase());
    const canonical = existing ?? name;
    if (!existing) setExtraFolders((list) => [...list, name]);
    setFolderDialogOpen(false);
    setFolderName("");
    setFolderError("");
    setFilter("folder:" + canonical);
    setQuery("");
    setSelectedId(null);
    setEditing(false);
    notify(t("sidebar.folderReady", { name: canonical }));
  }

  function startEdit() {
    if (!selected) return;
    setDraft({ ...selected, tags: [...selected.tags] });
    setEditing(true);
  }
  function saveDraft() {
    if (!draft) return;
    const clean = { ...draft, title: draft.title.trim() || "Untitled snippet", updatedAt: new Date().toISOString() };
    setSnippets((items) => items.some((item) => item.id === clean.id) ? items.map((item) => item.id === clean.id ? clean : item) : [clean, ...items]);
    setSelectedId(clean.id);
    setDraft(null);
    setEditing(false);
    notify(t("detail.saved"));
  }
  function cancelEdit() {
    setSelectedId(snippets.some((item) => item.id === draft?.id) ? draft?.id || selectedId : snippets[0]?.id || null);
    setDraft(null);
    setEditing(false);
  }
  function applyImported(incoming: Snippet[], mode: "merge" | "replace"): string {
    if (mode === "replace") {
      const next = replaceLibrary(incoming);
      setSnippets(next);
      setSelectedId(next[0]?.id ?? null);
      setEditing(false);
      setDraft(null);
      setFilter("all");
      setQuery("");
      return t("transfer.replacedCount", { count: next.length });
    }
    const outcome = mergeLibrary(snippetsRef.current, incoming);
    setSnippets(outcome.snippets);
    const parts = [t("transfer.importedCount", { count: outcome.added })];
    if (outcome.updated) parts.push(t("transfer.updatedCount", { count: outcome.updated }));
    if (outcome.skipped) parts.push(t("transfer.skippedCount", { count: outcome.skipped }));
    return parts.join(" · ");
  }
  async function copyCode(item: Snippet) {
    try {
      await navigator.clipboard.writeText(item.code);
      setSnippets((items) => items.map((entry) => entry.id === item.id ? { ...entry, useCount: entry.useCount + 1 } : entry));
      notify(t("toast.copied"));
    } catch { notify(t("toast.clipboardUnavailable")); }
  }
  function toggleFavorite(item: Snippet) { setSnippets((items) => items.map((entry) => entry.id === item.id ? { ...entry, favorite: !entry.favorite } : entry)); }
  function deleteSelected() {
    if (!selected || !window.confirm(t("detail.deleteConfirm", { title: selected.title }))) return;
    setSnippets((items) => items.filter((item) => item.id !== selected.id));
    setSelectedId(null);
    setEditing(false);
    setDraft(null);
    notify(t("detail.deleted"));
  }
  function onImportClick() {
    if (isDesktop) void transfer.pickImport();
    else importRef.current?.click();
  }
  function toggleWrap() {
    setWrap((value) => {
      const next = !value;
      try { localStorage.setItem(WRAP_KEY, next ? "on" : "off"); } catch { /* storage may be unavailable */ }
      return next;
    });
  }
  function setDraftValue<K extends keyof Snippet>(key: K, value: Snippet[K]) { setDraft((item) => item ? { ...item, [key]: value } : item); }
  function onEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Tab") return;
    event.preventDefault();
    const el = event.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    setDraftValue("code", el.value.slice(0, start) + "  " + el.value.slice(end));
    requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = start + 2; });
  }
  function highlighted(code: string, language: string) {
    try {
      const langClass = languageClass(language);
      if (langClass === "plaintext") return code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return hljs.getLanguage(langClass) ? hljs.highlight(code, { language: langClass }).value : hljs.highlightAuto(code).value;
    } catch { return code; }
  }
  function selectFilter(next: Filter) { setFilter(next); setQuery(""); setSelectedId(null); setEditing(false); }
  function selectSnippet(item: Snippet) { setSelectedId(item.id); setEditing(false); setPane("code"); }

  async function submitUnlock(code: string): Promise<UnlockOutcome> {
    try {
      const outcome = await api.securityUnlock(code);
      setSecurity(outcome.status);
      if (outcome.ok) {
        try {
          const parsed: unknown = JSON.parse(await api.vaultLoad());
          const rows = Array.isArray(parsed) ? (parsed as Snippet[]) : [];
          setSnippets(rows);
          setSelectedId(rows[0]?.id ?? null);
        } catch {
          setSnippets([]);
        }
        setLocked(false);
      }
      return outcome;
    } catch {
      const fallback: SecurityStatus = security ?? { protected: true, unlocked: false, hint: "", failures: 0, attempts_left: 0, locked_until_ms: 0 };
      return { ok: false, status: fallback };
    }
  }
  async function enableSecurity(code: string, hint: string): Promise<SecurityStatus> {
    const status = await api.securityEnable(code, hint, JSON.stringify(snippetsRef.current));
    try { localStorage.removeItem(STORE_KEY); } catch { /* storage may be unavailable */ }
    setSecurity(status);
    setVaulted(true);
    setLocked(false);
    return status;
  }
  async function changeSecurity(current: string, next: string, hint: string): Promise<SecurityStatus> {
    const status = await api.securityChange(current, next, hint, JSON.stringify(snippetsRef.current));
    setSecurity(status);
    return status;
  }
  async function disableSecurity(code: string): Promise<SecurityStatus> {
    const status = await api.securityDisable(code);
    setSecurity(status);
    setVaulted(false);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(snippetsRef.current)); } catch { /* storage may be unavailable */ }
    return status;
  }
  async function lockNow(): Promise<void> {
    try { setSecurity(await api.securityLock()); } catch { /* the locked event still arrives */ }
  }

  const quickSearchReady = hotkeys?.quick_search !== false;

  if (!ready) return <div className="boot-splash"><div className="boot-mark"><Braces size={24} /></div><span>CodeShelf</span></div>;
  if (locked && security?.protected) return <LockScreen version={version} status={security} onSubmit={submitUnlock} />;

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand-lockup"><div className="brand-mark"><Braces size={18} strokeWidth={2.5} /></div><span className="brand-name">CodeShelf</span><span className="brand-divider" /><span className="brand-library">{t("brand.library")}</span></div>
      <div className="topbar-center"><span className="sync-dot" /> {t("top.saved")}</div>
      <div className="topbar-actions">
        {draft && !editing && <button className="secondary-button" onClick={() => { setSelectedId(draft.id); setEditing(true); setPane("code"); }}>{t("top.resumeEdit")}</button>}
        {isDesktop && <button className="topbar-quick-search" title={quickSearchReady ? t("top.quickSearchTitle") : t("top.quickSearchTitleOff")} onClick={() => { void invoke("show_quick_search").catch(() => notify(t("top.quickSearchFailed"))); }}>
          <Search size={14} /><span>{t("top.quickSearch")}</span>{quickSearchReady ? <kbd>Ctrl+Shift+Z</kbd> : <span className="hotkey-warning">{t("top.hotkeyUnavailable")}</span>}
        </button>}
        <button className="icon-button subtle" title={t("top.languageTitle")} aria-label={t("top.languageTitle")} onClick={() => setLang(lang === "zh-CN" ? "en" : "zh-CN")}><Languages size={17} /></button>
        <button className="icon-button subtle" title={t("top.settingsTitle")} onClick={() => setSettingsOpen(true)}><Settings2 size={17} /></button><button className="avatar" title={t("top.profile")}>L</button></div>
    </header>
    <div className="workspace">
      <aside className="sidebar"><div className="sidebar-scroll">
        <div className="sidebar-heading"><span>{t("sidebar.library")}</span><button className="tiny-icon" title={t("sidebar.addFolder")} aria-label={t("sidebar.addFolder")} onClick={openFolderDialog}><FolderPlus size={15} /></button></div>
        <nav className="nav-group">
          <button className={'nav-item ' + (filter === "all" ? "active" : "")} onClick={() => selectFilter("all")}><Library size={16} /><span>{t("sidebar.all")}</span><span className="count">{snippets.length}</span></button>
          <button className={'nav-item ' + (filter === "favorites" ? "active" : "")} onClick={() => selectFilter("favorites")}><Heart size={16} /><span>{t("sidebar.favorites")}</span><span className="count">{snippets.filter((item) => item.favorite).length}</span></button>
          <button className={'nav-item ' + (filter === "recent" ? "active" : "")} onClick={() => selectFilter("recent")}><Clock3 size={16} /><span>{t("sidebar.recent")}</span></button>
          <button className={'nav-item ' + (filter === "untagged" ? "active" : "")} onClick={() => selectFilter("untagged")}><Archive size={16} /><span>{t("sidebar.untagged")}</span></button>
        </nav>
        <div className="sidebar-heading section-spaced"><span>{t("sidebar.folders")}</span><span className="section-count">{folders.length}</span></div>
        <nav className="nav-group folder-group">{folders.map((folder) => <button key={folder} className={'nav-item ' + (filter === "folder:" + folder ? "active" : "")} onClick={() => { setFilter("folder:" + folder); setSelectedId(null); }}><Folder size={15} /><span>{folder}</span><span className="count">{snippets.filter((item) => item.folder === folder).length}</span></button>)}</nav>
        <div className="sidebar-heading section-spaced"><span>{t("sidebar.tags")}</span><button className="tiny-icon" title={t("sidebar.browseTags")}><ListFilter size={14} /></button></div>
        <nav className="tag-list">{tags.slice(0, 12).map((tag) => <button key={tag} className={'tag-nav ' + (filter === "tag:" + tag ? "selected" : "")} onClick={() => selectFilter("tag:" + tag)}><span className="tag-dot" />{tag}<span className="tag-count">{snippets.filter((item) => item.tags.includes(tag)).length}</span></button>)}</nav>
        <div className="sidebar-card"><div className="sidebar-card-icon"><LockKeyhole size={15} /></div><div><strong>{t("sidebar.privateTitle")}</strong><p>{t("sidebar.privateBody")}</p></div></div>
      </div><div className="sidebar-bottom">
        <button className="bottom-action" onClick={() => { void transfer.backupNow(); }}><Database size={15} />{t("sidebar.backupNow")}</button>
        <button className="bottom-action" onClick={onImportClick}><Import size={15} />{t("sidebar.import")}</button>
        <button className="bottom-action" onClick={() => { void transfer.exportLibrary(); }}><Download size={15} />{t("sidebar.export")}</button>
        <input ref={importRef} type="file" accept=".json,application/json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) transfer.importFile(file); event.currentTarget.value = ""; }} />
        <div className="sidebar-version"><span className="version-indicator" />{t("sidebar.version", { version })}</div>
      </div></aside>
      <section className="snippet-column"><div className="list-header"><div className="list-heading-row"><div><div className="eyebrow">{t("list.eyebrow")}</div><h1>{titleForFilter}</h1></div><button className="primary-button" onClick={startNew}><Plus size={16} />{t("list.newSnippet")}</button></div><div className="search-box"><Search size={16} /><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("list.searchPlaceholder")} /><kbd>Ctrl+F</kbd></div><div className="list-meta"><span>{t(visible.length === 1 ? "list.countOne" : "list.countMany", { count: visible.length })}</span><button className="sort-button"><ArrowDownUp size={13} /> {t("list.sortRecent")} <ChevronDown size={13} /></button></div></div>
        <div className="snippet-list" ref={snippetListRef}>{visible.map((item) => <button key={item.id} className={'snippet-card ' + (selectedId === item.id ? "selected" : "")} onClick={() => selectSnippet(item)}><div className="snippet-card-top"><span className={'language-icon lang-' + languageClass(item.language)}><FileCode2 size={14} /></span><span className="snippet-language">{item.language}</span>{item.favorite && <Heart className="favorite-mini" size={13} fill="currentColor" />}<span className="card-date">{dateLabel(item.updatedAt, lang)}</span></div><div className="snippet-card-title">{item.title}</div><div className="snippet-card-description">{item.description || t("list.noDescription")}</div><pre className="snippet-preview"><code>{item.code.split("\n").slice(0, 3).join("\n")}</code></pre><div className="snippet-card-bottom"><span className="folder-label"><Folder size={12} />{item.folder}</span><span className="card-tags">{item.tags.slice(0, 2).map((tag) => <span key={tag}>#{tag}</span>)}</span></div></button>)}{visible.length === 0 && <div className="empty-list"><div className="empty-icon"><Search size={21} /></div><strong>{t("list.emptyTitle")}</strong><span>{t("list.emptyHint")}</span><button className="text-button" onClick={startNew}><Plus size={14} />{t("list.createSnippet")}</button></div>}</div><div className="list-footer"><span><Sparkles size={13} />{t("list.footer")}</span><button className="help-button" title={t("list.helpTitle")} onClick={() => setSettingsOpen(true)}><HelpCircle size={15} /></button></div>
      </section>
      <main className="detail-panel">{current ? <><div className="detail-toolbar"><div className="breadcrumb"><span>{editing ? (snippets.some((item) => item.id === current.id) ? t("detail.editing") : t("detail.newSnippet")) : current.folder.toUpperCase()}</span><ChevronRight size={13} /><span>{current.language.toUpperCase()}</span></div><div className="toolbar-actions">{editing ? <><button className="secondary-button" onClick={cancelEdit}><X size={14} />{t("detail.cancel")}</button><button className="primary-button save-button" onClick={saveDraft}><Check size={15} />{t("detail.save")}</button></> : <><button className={'icon-button ' + (current.favorite ? "is-favorite" : "")} title={t("detail.favorite")} onClick={() => toggleFavorite(current)}><Heart size={17} fill={current.favorite ? "currentColor" : "none"} /></button><button className="secondary-button" onClick={startEdit}><Pencil size={14} />{t("detail.edit")}</button><button className="primary-button copy-button" onClick={() => copyCode(current)}><Copy size={14} />{t("detail.copyCode")}</button><button className="icon-button" title={t("detail.delete")} onClick={deleteSelected}><Trash2 size={16} /></button></>}</div></div>
        <div className="detail-scroll" ref={detailRef}><div className="snippet-title-area">{editing ? <input ref={titleRef} className="title-input" value={current.title} onChange={(event) => setDraftValue("title", event.target.value)} placeholder={t("detail.titlePlaceholder")} /> : <h2>{current.title}</h2>}{editing ? <textarea className="description-input" rows={2} value={current.description} onChange={(event) => setDraftValue("description", event.target.value)} placeholder={t("detail.descPlaceholder")} /> : <p className="detail-description">{current.description || t("detail.descEmpty")}</p>}<div className="metadata-row">{editing ? <><label className="field-chip"><Folder size={13} /><select value={current.folder} onChange={(event) => setDraftValue("folder", event.target.value)}>{Array.from(new Set([...folders, current.folder, "Inbox"])).map((folder) => <option key={folder}>{folder}</option>)}</select><ChevronDown size={12} /></label><label className="field-chip language-field"><Code2 size={13} /><input value={current.language} onChange={(event) => setDraftValue("language", event.target.value)} placeholder={t("detail.languagePlaceholder")} /></label><label className="field-chip tags-field"><Tag size={13} /><input value={current.tags.join(", ")} onChange={(event) => setDraftValue("tags", event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean))} placeholder={t("detail.tagsPlaceholder")} /></label></> : <><span className="meta-pill"><Folder size={13} />{current.folder}</span><span className="meta-pill"><Code2 size={13} />{current.language}</span>{current.tags.map((tag) => <button key={tag} className="meta-tag" onClick={() => selectFilter("tag:" + tag)}>#{tag}</button>)}<button className="add-tag-button" onClick={startEdit}><Plus size={13} /><span>{t("detail.addTag")}</span></button></>}</div></div>
          <div className="editor-card"><div className="editor-header"><div className="editor-tabs"><button className={'editor-tab ' + (pane === "code" ? "active" : "")} onClick={() => setPane("code")}><Braces size={14} />{t("detail.code")}</button><button className={'editor-tab ' + (pane === "notes" ? "active" : "")} onClick={() => setPane("notes")}><FileJson size={14} />{t("detail.notes")}</button></div><div className="editor-tools"><span className="editor-language"><span className="language-dot" />{pane === "code" ? current.language : t("detail.markdown")}</span><span className="tool-divider" />{pane === "code" && !editing && <button className={'editor-tool-toggle' + (wrap ? " active" : "")} title={wrap ? t("detail.wrapOn") : t("detail.wrapOff")} onClick={toggleWrap}><WrapText size={13} /><span>{t("detail.wrap")}</span></button>}{!editing && <button className="editor-copy" onClick={() => pane === "code" ? copyCode(current) : navigator.clipboard.writeText(current.notes).then(() => notify(t("toast.notesCopied")))}><Copy size={13} />{t("detail.copy")}</button>}<button className="icon-button small" title={t("detail.moreActions")} onClick={() => notify(t("toast.usedTimes", { count: current.useCount }))}><MoreHorizontal size={16} /></button></div></div>{pane === "code" ? editing ? <textarea className="code-input" spellCheck={false} value={current.code} onChange={(event) => setDraftValue("code", event.target.value)} onKeyDown={onEditorKeyDown} placeholder={t("detail.codePlaceholder")} /> : <div className={'code-view' + (wrap ? " is-wrapped" : "")}><div className="line-numbers">{(current.code || " ").split("\n").map((_, index) => <span key={index}>{index + 1}</span>)}</div><pre><code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted(current.code, current.language) }} /></pre></div> : editing ? <textarea className="notes-input" spellCheck={false} value={current.notes} onChange={(event) => setDraftValue("notes", event.target.value)} placeholder={t("detail.notesPlaceholder")} /> : <div className="notes-view"><pre>{current.notes || t("detail.notesEmpty")}</pre></div>}<div className="editor-footer"><span>{pane === "code" ? t("detail.lines", { count: current.code.split("\n").length }) : t("detail.markdownNotes")}</span><span>{t("detail.characters", { count: pane === "code" ? current.code.length : current.notes.length })}</span></div></div>
          <div className="detail-bottom"><div className="usage-card"><div className="usage-icon"><Copy size={15} /></div><div><strong>{t("detail.usedTimes", { count: current.useCount })}</strong><p>{t("detail.lastEdited", { when: dateLabel(current.updatedAt, lang).toLowerCase() })}</p></div></div><div className="detail-shortcut" title={t("detail.quickCopyTitle")}><kbd>Ctrl</kbd><span>+</span><kbd>Shift</kbd><span>+</span><kbd>C</kbd><span className="shortcut-label">{t("detail.quickCopy")}</span></div></div></div></> : <div className="welcome-state"><div className="welcome-mark"><Braces size={28} /></div><span className="eyebrow">{t("welcome.eyebrow")}</span><h2>{t("welcome.title1")}<br /><em>{t("welcome.title2")}</em></h2><p>{t("welcome.body")}</p><button className="primary-button" onClick={startNew}><Plus size={16} />{t("welcome.cta")}</button><div className="welcome-hint"><kbd>Ctrl</kbd><span>+</span><kbd>N</kbd><span>{t("welcome.hintToCreate")}</span></div></div>}<div className="detail-status"><span><span className="status-dot" />{t("detail.allSaved")}</span><span>{t("detail.localLibrary")} <span className="status-separator">·</span> {t("detail.items", { count: snippets.length })}</span></div></main>
    </div>
    {toast && <div className="toast"><Check size={15} />{toast}</div>}
    {settingsOpen && <SettingsDialog version={version} hotkeys={hotkeys} info={appInfo} transfer={transfer} onImport={onImportClick} onClose={() => setSettingsOpen(false)} security={security} onSecurityEnable={enableSecurity} onSecurityChange={changeSecurity} onSecurityDisable={disableSecurity} onLockNow={lockNow} />}
    {transfer.preview && <ImportPreviewDialog preview={transfer.preview} onMerge={() => transfer.confirmImport("merge")} onReplace={() => transfer.confirmImport("replace")} onCancel={transfer.cancelImport} />}
    {folderDialogOpen && <div className="modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeFolderDialog(); }}>
      <section className="modal-card folder-card" role="dialog" aria-modal="true" aria-label={t("folder.title")} onKeyDown={(event) => { if (event.key === "Escape") closeFolderDialog(); }}>
        <header className="modal-header">
          <div className="modal-title"><span className="modal-icon"><FolderPlus size={16} /></span><div><strong>{t("folder.title")}</strong><span className="modal-subtitle">{t("folder.subtitle")}</span></div></div>
          <button className="icon-button small" aria-label={t("folder.cancel")} onClick={closeFolderDialog}><X size={16} /></button>
        </header>
        <form className="modal-body" onSubmit={(event) => { event.preventDefault(); createFolder(); }}>
          <input className="folder-input" autoFocus value={folderName} onChange={(event) => { setFolderName(event.target.value); setFolderError(""); }} placeholder={t("folder.placeholder")} aria-label={t("folder.placeholder")} maxLength={60} />
          {folderError && <p className="modal-warning">{folderError}</p>}
          <p className="modal-note">{t("folder.note")}</p>
        </form>
        <footer className="modal-footer">
          <button className="secondary-button" onClick={closeFolderDialog}>{t("folder.cancel")}</button>
          <button className="primary-button" onClick={createFolder}><Check size={14} />{t("folder.create")}</button>
        </footer>
      </section>
    </div>}
  </div>;
}

function App() {
  const isQuickSearch = new URLSearchParams(window.location.search).get("window") === "quick-search";
  return isQuickSearch ? <QuickSearchWindow /> : <LibraryApp />;
}

export default App;
