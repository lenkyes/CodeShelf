import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Archive, ArrowDownUp, Braces, Check, ChevronDown, ChevronRight, Clock3,
  Code2, Copy, Download, FileCode2, FileJson, Folder, FolderPlus,
  Heart, HelpCircle, Import, Library, ListFilter, LockKeyhole, MoreHorizontal,
  Pencil, Plus, Search, Settings2, Sparkles, Tag, Trash2, X
} from "lucide-react";
import hljs from "highlight.js/lib/common";
import "highlight.js/styles/github-dark.css";
import { isDesktop, listenInWindow } from "./desktop";
import { dateLabel, languageClass, makeNewSnippet, readLibrary, STORE_KEY, type Snippet } from "./library";
import QuickSearchWindow from "./QuickSearchWindow";
import "./App.css";

type Filter = "all" | "favorites" | "recent" | "untagged" | string;

function LibraryApp() {
  const [snippets, setSnippets] = useState<Snippet[]>(readLibrary);
  const [selectedId, setSelectedId] = useState<string | null>("react-state");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Snippet | null>(null);
  const [pane, setPane] = useState<"code" | "notes">("code");
  const [toast, setToast] = useState("");
  const [hotkeyAvailable, setHotkeyAvailable] = useState<boolean | null>(null);
  const [quickSearchSelection, setQuickSearchSelection] = useState<{ id: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const snippetListRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  useEffect(() => { localStorage.setItem(STORE_KEY, JSON.stringify(snippets)); }, [snippets]);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n") { event.preventDefault(); startNew(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") { event.preventDefault(); searchRef.current?.focus(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s" && editing) { event.preventDefault(); saveDraft(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (!isDesktop) return;
    void invoke<boolean>("global_hotkey_available").then(setHotkeyAvailable).catch(() => setHotkeyAvailable(false));
    return listenInWindow<string>("main", "open-snippet", (id) => {
      setFilter("all");
      setQuery("");
      setEditing(false);
      setPane("code");
      setSelectedId(id);
      setQuickSearchSelection({ id });
    });
  }, []);
  useEffect(() => {
    if (!quickSearchSelection) return;
    snippetListRef.current?.querySelector(".snippet-card.selected")?.scrollIntoView({ block: "nearest" });
    detailRef.current?.scrollTo({ top: 0 });
  }, [quickSearchSelection]);
  const folders = useMemo(() => Array.from(new Set(snippets.map((item) => item.folder).filter(Boolean))).sort(), [snippets]);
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
  const titleForFilter = filter === "all" ? "All Snippets" : filter === "favorites" ? "Favorites" : filter === "recent" ? "Recently Updated" : filter === "untagged" ? "Untagged" : filter.startsWith("folder:") ? filter.slice(7) : "# " + filter.slice(4);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2200);
  }
  function startNew() {
    const item = makeNewSnippet();
    setDraft(item); setSelectedId(item.id); setEditing(true); setPane("code");
  }
  function startEdit() {
    if (!selected) return;
    setDraft({ ...selected, tags: [...selected.tags] }); setEditing(true);
  }
  function saveDraft() {
    if (!draft) return;
    const clean = { ...draft, title: draft.title.trim() || "Untitled snippet", updatedAt: new Date().toISOString() };
    setSnippets((items) => items.some((item) => item.id === clean.id) ? items.map((item) => item.id === clean.id ? clean : item) : [clean, ...items]);
    setSelectedId(clean.id); setDraft(null); setEditing(false); notify("Snippet saved");
  }
  function cancelEdit() {
    setSelectedId(snippets.some((item) => item.id === draft?.id) ? draft?.id || selectedId : snippets[0]?.id || null);
    setDraft(null); setEditing(false);
  }
  async function copyCode(item: Snippet) {
    try {
      await navigator.clipboard.writeText(item.code);
      setSnippets((items) => items.map((entry) => entry.id === item.id ? { ...entry, useCount: entry.useCount + 1 } : entry));
      notify("Code copied to clipboard");
    } catch { notify("Clipboard access was unavailable"); }
  }
  function toggleFavorite(item: Snippet) { setSnippets((items) => items.map((entry) => entry.id === item.id ? { ...entry, favorite: !entry.favorite } : entry)); }
  function deleteSelected() {
    if (!selected || !window.confirm("Delete “" + selected.title + "”?")) return;
    setSnippets((items) => items.filter((item) => item.id !== selected.id)); setSelectedId(null); setEditing(false); setDraft(null); notify("Snippet deleted");
  }
  function exportLibrary() {
    const blob = new Blob([JSON.stringify({ format: "codeshelf-library", version: 1, snippets }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "codeshelf-library.json"; link.click(); URL.revokeObjectURL(url); notify("Library exported");
  }
  function importLibrary(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result)); const rows = Array.isArray(data) ? data : data.snippets;
        if (!Array.isArray(rows)) throw new Error("No snippets array");
        const normalized = rows.filter((item) => item && typeof item.title === "string").map((item) => ({ ...makeNewSnippet(), ...item, id: typeof item.id === "string" ? item.id : crypto.randomUUID(), tags: Array.isArray(item.tags) ? item.tags.map(String) : [], folder: typeof item.folder === "string" ? item.folder : "Imported", code: typeof item.code === "string" ? item.code : "", notes: typeof item.notes === "string" ? item.notes : "" })) as Snippet[];
        if (!normalized.length) throw new Error("No valid snippets");
        setSnippets((items) => { const byId = new Map(items.map((item) => [item.id, item])); normalized.forEach((item) => byId.set(item.id, item)); return Array.from(byId.values()); });
        notify("Imported " + normalized.length + " snippet" + (normalized.length === 1 ? "" : "s"));
      } catch { notify("That file could not be imported"); }
    };
    reader.readAsText(file);
  }
  function setDraftValue<K extends keyof Snippet>(key: K, value: Snippet[K]) { setDraft((item) => item ? { ...item, [key]: value } : item); }
  function onEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Tab") return;
    event.preventDefault(); const el = event.currentTarget; const start = el.selectionStart; const end = el.selectionEnd;
    setDraftValue("code", el.value.slice(0, start) + "  " + el.value.slice(end)); requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = start + 2; });
  }
  function highlighted(code: string, language: string) {
    try { const lang = languageClass(language); if (lang === "plaintext") return code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); return hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : hljs.highlightAuto(code).value; } catch { return code; }
  }
  function selectFilter(next: Filter) { setFilter(next); setQuery(""); setSelectedId(null); setEditing(false); }
  function selectSnippet(item: Snippet) { setSelectedId(item.id); setEditing(false); setPane("code"); }

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand-lockup"><div className="brand-mark"><Braces size={18} strokeWidth={2.5} /></div><span className="brand-name">CodeShelf</span><span className="brand-divider" /><span className="brand-library">PERSONAL LIBRARY</span></div>
      <div className="topbar-center"><span className="sync-dot" /> Saved on this device</div>
      <div className="topbar-actions">
        {draft && !editing && <button className="secondary-button" onClick={() => { setSelectedId(draft.id); setEditing(true); setPane("code"); }}>Resume edit</button>}
        {isDesktop && <button className="topbar-quick-search" title={hotkeyAvailable === false ? "Windows could not register Ctrl+Shift+Z. Click here to open Quick Search." : "Open Quick Search (Ctrl+Shift+Z)"} onClick={() => { void invoke("show_quick_search").catch(() => notify("Quick Search could not open")); }}>
          <Search size={14} /><span>Quick Search</span>{hotkeyAvailable === false ? <span className="hotkey-warning">Hotkey unavailable</span> : <kbd>Ctrl+Shift+Z</kbd>}
        </button>}
        <button className="icon-button subtle" title="Preferences"><Settings2 size={17} /></button><button className="avatar" title="Local profile">L</button></div>
    </header>
    <div className="workspace">
      <aside className="sidebar"><div className="sidebar-scroll">
        <div className="sidebar-heading"><span>LIBRARY</span><button className="tiny-icon" title="Add folder" onClick={() => { const value = window.prompt("New folder name"); if (value && value.trim()) { setFilter("folder:" + value.trim()); notify("Folder “" + value.trim() + "” is ready"); } }}><FolderPlus size={15} /></button></div>
        <nav className="nav-group">
          <button className={'nav-item ' + (filter === "all" ? "active" : "")} onClick={() => selectFilter("all")}><Library size={16} /><span>All Snippets</span><span className="count">{snippets.length}</span></button>
          <button className={'nav-item ' + (filter === "favorites" ? "active" : "")} onClick={() => selectFilter("favorites")}><Heart size={16} /><span>Favorites</span><span className="count">{snippets.filter((item) => item.favorite).length}</span></button>
          <button className={'nav-item ' + (filter === "recent" ? "active" : "")} onClick={() => selectFilter("recent")}><Clock3 size={16} /><span>Recently Updated</span></button>
          <button className={'nav-item ' + (filter === "untagged" ? "active" : "")} onClick={() => selectFilter("untagged")}><Archive size={16} /><span>Untagged</span></button>
        </nav>
        <div className="sidebar-heading section-spaced"><span>FOLDERS</span><span className="section-count">{folders.length}</span></div>
        <nav className="nav-group folder-group">{folders.map((folder) => <button key={folder} className={'nav-item ' + (filter === "folder:" + folder ? "active" : "")} onClick={() => { setFilter("folder:" + folder); setSelectedId(null); }}><Folder size={15} /><span>{folder}</span><span className="count">{snippets.filter((item) => item.folder === folder).length}</span></button>)}</nav>
        <div className="sidebar-heading section-spaced"><span>TAGS</span><button className="tiny-icon" title="Browse tags"><ListFilter size={14} /></button></div>
        <nav className="tag-list">{tags.slice(0, 12).map((tag) => <button key={tag} className={'tag-nav ' + (filter === "tag:" + tag ? "selected" : "")} onClick={() => selectFilter("tag:" + tag)}><span className="tag-dot" />{tag}<span className="tag-count">{snippets.filter((item) => item.tags.includes(tag)).length}</span></button>)}</nav>
        <div className="sidebar-card"><div className="sidebar-card-icon"><LockKeyhole size={15} /></div><div><strong>Private by default</strong><p>Your library stays on this device.</p></div></div>
      </div><div className="sidebar-bottom"><button className="bottom-action" onClick={() => importRef.current?.click()}><Import size={15} />Import library</button><button className="bottom-action" onClick={exportLibrary}><Download size={15} />Export library</button><input ref={importRef} type="file" accept=".json,application/json" hidden onChange={(event) => { importLibrary(event.target.files?.[0]); event.currentTarget.value = ""; }} /><div className="sidebar-version"><span className="version-indicator" />Local storage · v0.1</div></div></aside>
      <section className="snippet-column"><div className="list-header"><div className="list-heading-row"><div><div className="eyebrow">YOUR COLLECTION</div><h1>{titleForFilter}</h1></div><button className="primary-button" onClick={startNew}><Plus size={16} />New snippet</button></div><div className="search-box"><Search size={16} /><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search snippets..." /><kbd>Ctrl+F</kbd></div><div className="list-meta"><span>{visible.length} {visible.length === 1 ? "snippet" : "snippets"}</span><button className="sort-button"><ArrowDownUp size={13} /> Recent <ChevronDown size={13} /></button></div></div>
        <div className="snippet-list" ref={snippetListRef}>{visible.map((item) => <button key={item.id} className={'snippet-card ' + (selectedId === item.id ? "selected" : "")} onClick={() => selectSnippet(item)}><div className="snippet-card-top"><span className={'language-icon lang-' + languageClass(item.language)}><FileCode2 size={14} /></span><span className="snippet-language">{item.language}</span>{item.favorite && <Heart className="favorite-mini" size={13} fill="currentColor" />}<span className="card-date">{dateLabel(item.updatedAt)}</span></div><div className="snippet-card-title">{item.title}</div><div className="snippet-card-description">{item.description || "No description added"}</div><pre className="snippet-preview"><code>{item.code.split("\n").slice(0, 3).join("\n")}</code></pre><div className="snippet-card-bottom"><span className="folder-label"><Folder size={12} />{item.folder}</span><span className="card-tags">{item.tags.slice(0, 2).map((tag) => <span key={tag}>#{tag}</span>)}</span></div></button>)}{visible.length === 0 && <div className="empty-list"><div className="empty-icon"><Search size={21} /></div><strong>No snippets found</strong><span>Try another search or create a new snippet.</span><button className="text-button" onClick={startNew}><Plus size={14} />Create snippet</button></div>}</div><div className="list-footer"><span><Sparkles size={13} />Stay organized, stay in flow</span><button className="help-button" title="Keyboard shortcuts" onClick={() => notify("Ctrl+N new · Ctrl+F search here · Ctrl+S save · Ctrl+Shift+Z Quick Search")}><HelpCircle size={15} /></button></div>
      </section>
      <main className="detail-panel">{current ? <><div className="detail-toolbar"><div className="breadcrumb"><span>{editing ? (snippets.some((item) => item.id === current.id) ? "EDITING" : "NEW SNIPPET") : current.folder.toUpperCase()}</span><ChevronRight size={13} /><span>{current.language.toUpperCase()}</span></div><div className="toolbar-actions">{editing ? <><button className="secondary-button" onClick={cancelEdit}><X size={14} />Cancel</button><button className="primary-button save-button" onClick={saveDraft}><Check size={15} />Save</button></> : <><button className={'icon-button ' + (current.favorite ? "is-favorite" : "")} title="Favorite" onClick={() => toggleFavorite(current)}><Heart size={17} fill={current.favorite ? "currentColor" : "none"} /></button><button className="secondary-button" onClick={startEdit}><Pencil size={14} />Edit</button><button className="primary-button copy-button" onClick={() => copyCode(current)}><Copy size={14} />Copy code</button><button className="icon-button" title="Delete snippet" onClick={deleteSelected}><Trash2 size={16} /></button></>}</div></div>
        <div className="detail-scroll" ref={detailRef}><div className="snippet-title-area">{editing ? <input className="title-input" value={current.title} onChange={(event) => setDraftValue("title", event.target.value)} placeholder="Snippet title" /> : <h2>{current.title}</h2>}{editing ? <textarea className="description-input" rows={2} value={current.description} onChange={(event) => setDraftValue("description", event.target.value)} placeholder="Add a short description..." /> : <p className="detail-description">{current.description || "Add a description to make this snippet easier to find."}</p>}<div className="metadata-row">{editing ? <><label className="field-chip"><Folder size={13} /><select value={current.folder} onChange={(event) => setDraftValue("folder", event.target.value)}>{Array.from(new Set([...folders, current.folder, "Inbox"])).map((folder) => <option key={folder}>{folder}</option>)}</select><ChevronDown size={12} /></label><label className="field-chip language-field"><Code2 size={13} /><input value={current.language} onChange={(event) => setDraftValue("language", event.target.value)} placeholder="language" /></label><label className="field-chip tags-field"><Tag size={13} /><input value={current.tags.join(", ")} onChange={(event) => setDraftValue("tags", event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean))} placeholder="tag, another tag" /></label></> : <><span className="meta-pill"><Folder size={13} />{current.folder}</span><span className="meta-pill"><Code2 size={13} />{current.language}</span>{current.tags.map((tag) => <button key={tag} className="meta-tag" onClick={() => selectFilter("tag:" + tag)}>#{tag}</button>)}<button className="add-tag-button" onClick={startEdit}><Plus size={13} /><span>Add tag</span></button></>}</div></div>
          <div className="editor-card"><div className="editor-header"><div className="editor-tabs"><button className={'editor-tab ' + (pane === "code" ? "active" : "")} onClick={() => setPane("code")}><Braces size={14} />Code</button><button className={'editor-tab ' + (pane === "notes" ? "active" : "")} onClick={() => setPane("notes")}><FileJson size={14} />Notes</button></div><div className="editor-tools"><span className="editor-language"><span className="language-dot" />{pane === "code" ? current.language : "Markdown"}</span><span className="tool-divider" />{!editing && <button className="editor-copy" onClick={() => pane === "code" ? copyCode(current) : navigator.clipboard.writeText(current.notes).then(() => notify("Notes copied"))}><Copy size={13} />Copy</button>}<button className="icon-button small" title="More actions" onClick={() => notify("Used " + current.useCount + " times")}><MoreHorizontal size={16} /></button></div></div>{pane === "code" ? editing ? <textarea className="code-input" spellCheck={false} value={current.code} onChange={(event) => setDraftValue("code", event.target.value)} onKeyDown={onEditorKeyDown} placeholder="Write or paste your code here..." /> : <div className="code-view"><div className="line-numbers">{(current.code || " ").split("\n").map((_, index) => <span key={index}>{index + 1}</span>)}</div><pre><code className="hljs" dangerouslySetInnerHTML={{ __html: highlighted(current.code, current.language) }} /></pre></div> : editing ? <textarea className="notes-input" spellCheck={false} value={current.notes} onChange={(event) => setDraftValue("notes", event.target.value)} placeholder="Write Markdown notes for this snippet..." /> : <div className="notes-view"><pre>{current.notes || "No notes yet. Select Edit to add notes."}</pre></div>}<div className="editor-footer"><span>{pane === "code" ? current.code.split("\n").length + " lines" : "Markdown notes"}</span><span>{pane === "code" ? current.code.length + " characters" : current.notes.length + " characters"}</span></div></div>
          <div className="detail-bottom"><div className="usage-card"><div className="usage-icon"><Copy size={15} /></div><div><strong>Used {current.useCount} times</strong><p>Last edited {dateLabel(current.updatedAt).toLowerCase()}</p></div></div><div className="detail-shortcut"><kbd>Ctrl</kbd><span>+</span><kbd>Shift</kbd><span>+</span><kbd>C</kbd><span className="shortcut-label">Quick copy</span></div></div></div></> : <div className="welcome-state"><div className="welcome-mark"><Braces size={28} /></div><span className="eyebrow">YOUR PERSONAL SNIPPET LIBRARY</span><h2>Make room for<br /><em>good ideas.</em></h2><p>Choose a snippet from your collection, or add a new one to get started.</p><button className="primary-button" onClick={startNew}><Plus size={16} />Create your first snippet</button><div className="welcome-hint"><kbd>Ctrl</kbd><span>+</span><kbd>N</kbd><span>to create a snippet</span></div></div>}<div className="detail-status"><span><span className="status-dot" />All changes saved</span><span>LOCAL LIBRARY <span className="status-separator">·</span> {snippets.length} ITEMS</span></div></main>
    </div>{toast && <div className="toast"><Check size={15} />{toast}</div>}
  </div>;
}
function App() {
  const isQuickSearch = new URLSearchParams(window.location.search).get("window") === "quick-search";
  return isQuickSearch ? <QuickSearchWindow /> : <LibraryApp />;
}

export default App;

