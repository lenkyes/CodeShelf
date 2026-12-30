import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Archive, Check, Database, Download, FolderOpen, Keyboard, RefreshCw, RotateCcw, Settings2,
  Trash2, Upload, X,
} from "lucide-react";
import { api, errorText, type AppInfo, type HotkeyStatus, type StoredFile, type UpdateInfo, type UpdateProgress } from "./api";
import { isDesktop } from "./desktop";
import type { Transfer } from "./useTransfer";

type Props = {
  version: string;
  hotkeys: HotkeyStatus | null;
  info: AppInfo | null;
  transfer: Transfer;
  onImport: () => void;
  onClose: () => void;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatWhen(ms: number): string {
  if (!ms) return "unknown time";
  const date = new Date(ms);
  return date.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function SettingsDialog({ version, hotkeys, info, transfer, onImport, onClose }: Props) {
  const [backups, setBackups] = useState<StoredFile[]>([]);
  const [busyBackup, setBusyBackup] = useState(false);
  const [checking, setChecking] = useState(false);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updateError, setUpdateError] = useState("");
  const [phase, setPhase] = useState<"idle" | "downloading" | "applying">("idle");
  const [progress, setProgress] = useState<UpdateProgress | null>(null);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const refreshBackups = useCallback(async () => {
    if (!isDesktop) return;
    try { setBackups(await api.listBackups()); } catch { /* the list is a convenience, not critical */ }
  }, []);

  useEffect(() => { void refreshBackups(); }, [refreshBackups]);

  useEffect(() => {
    if (!isDesktop) return;
    let active = true;
    let stop: (() => void) | undefined;
    void listen<UpdateProgress>("update-progress", ({ payload }) => { if (active) setProgress(payload); })
      .then((unlisten) => { if (active) stop = unlisten; else unlisten(); })
      .catch(() => undefined);
    return () => { active = false; stop?.(); };
  }, []);

  async function backupNow() {
    if (busyBackup) return;
    setBusyBackup(true);
    try {
      await transfer.backupNow();
      await refreshBackups();
    } finally {
      setBusyBackup(false);
    }
  }

  async function restore(file: StoredFile) {
    await transfer.restoreBackup(file);
    await refreshBackups();
  }

  async function remove(file: StoredFile) {
    await transfer.removeBackup(file);
    await refreshBackups();
  }

  async function checkForUpdates() {
    if (!isDesktop || checking) return;
    setChecking(true);
    setUpdateError("");
    try {
      setUpdate(await api.checkUpdate());
    } catch (error) {
      setUpdate(null);
      setUpdateError(errorText(error));
    } finally {
      setChecking(false);
    }
  }

  async function downloadAndInstall() {
    if (!update || !update.asset_url || phase !== "idle") return;
    setUpdateError("");
    setProgress({ received: 0, total: update.asset_size, done: false });
    setPhase("downloading");
    try {
      const path = await api.downloadUpdate(update.asset_url, update.asset_name, update.asset_size);
      setPhase("applying");
      await api.applyUpdate(path);
    } catch (error) {
      setUpdateError(errorText(error));
      setPhase("idle");
    }
  }

  const percent = progress && progress.total > 0 ? Math.min(100, Math.round((progress.received / progress.total) * 100)) : 0;

  return <div className="modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal-card settings-card" role="dialog" aria-modal="true" aria-label="Settings">
      <header className="modal-header">
        <div className="modal-title">
          <span className="modal-icon"><Settings2 size={16} /></span>
          <div><strong>Settings</strong><span className="modal-subtitle">CodeShelf v{version} · local library</span></div>
        </div>
        <button className="icon-button small" aria-label="Close settings" onClick={onClose}><X size={16} /></button>
      </header>

      <div className="modal-body settings-body">
        <section className="settings-section">
          <h3><Keyboard size={15} /> Keyboard shortcuts</h3>
          <ul className="shortcut-list">
            <li>
              <span className="shortcut-keys"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>Z</kbd></span>
              <span className="shortcut-copy">Open Quick Search from any app</span>
              <span className={hotkeys?.quick_search ? "shortcut-ok" : "shortcut-off"}>{hotkeys ? (hotkeys.quick_search ? "Active" : "Unavailable") : "Checking…"}</span>
            </li>
            <li>
              <span className="shortcut-keys"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>X</kbd></span>
              <span className="shortcut-copy">Open CodeShelf with a new snippet ready to type</span>
              <span className={hotkeys?.new_snippet ? "shortcut-ok" : "shortcut-off"}>{hotkeys ? (hotkeys.new_snippet ? "Active" : "Unavailable") : "Checking…"}</span>
            </li>
            <li>
              <span className="shortcut-keys"><kbd>Ctrl</kbd><kbd>N</kbd></span>
              <span className="shortcut-copy">New snippet in the main window</span>
              <span className="shortcut-hint">In app</span>
            </li>
            <li>
              <span className="shortcut-keys"><kbd>Ctrl</kbd><kbd>S</kbd></span>
              <span className="shortcut-copy">Save the snippet you are editing</span>
              <span className="shortcut-hint">In app</span>
            </li>
            <li>
              <span className="shortcut-keys"><kbd>Ctrl</kbd><kbd>F</kbd></span>
              <span className="shortcut-copy">Search the snippet list</span>
              <span className="shortcut-hint">In app</span>
            </li>
          </ul>
          {hotkeys && (!hotkeys.quick_search || !hotkeys.new_snippet) && <p className="modal-note">Windows could not register one of the global shortcuts — usually another app already uses it. CodeShelf keeps retrying every few seconds, and you can still use the tray menu.</p>}
        </section>

        <section className="settings-section">
          <h3><Database size={15} /> Backup &amp; transfer</h3>
          <div className="settings-actions">
            <button className="primary-button" onClick={() => { void backupNow(); }} disabled={busyBackup}><Database size={14} />{busyBackup ? "Backing up…" : "Back up now"}</button>
            <button className="secondary-button" onClick={() => { void transfer.exportLibrary(); }}><Download size={14} />Export library…</button>
            <button className="secondary-button" onClick={onImport}><Upload size={14} />Import library…</button>
            {info?.backup_folder && isDesktop && <button className="secondary-button" onClick={() => { void api.revealInFolder(info.backup_folder).catch(() => undefined); }}><FolderOpen size={14} />Open backup folder</button>}
          </div>
          <p className="modal-note">A backup is a complete JSON copy of your snippets, folders, tags and notes. To move to another computer, copy the backup file there and use <strong>Import library…</strong>.</p>
          <div className="backup-list">
            <div className="backup-list-head"><span>Saved backups</span><span>{backups.length}</span></div>
            {backups.length === 0 && <p className="backup-empty">No backups yet. “Back up now” saves your whole library in one click.</p>}
            {backups.map((file) => <div className="backup-row" key={file.path}>
              <span className="backup-icon"><Archive size={14} /></span>
              <span className="backup-copy"><strong>{file.name}</strong><em>{formatWhen(file.modified_ms)} · {formatBytes(file.bytes)}</em></span>
              <button className="tiny-text-button" onClick={() => { void restore(file); }}><RotateCcw size={12} />Restore</button>
              <button className="icon-button small" title="Delete backup" aria-label={`Delete ${file.name}`} onClick={() => { void remove(file); }}><Trash2 size={14} /></button>
            </div>)}
          </div>
        </section>

        <section className="settings-section">
          <h3><RefreshCw size={15} /> Updates</h3>
          <div className="update-row">
            <div className="update-current"><strong>CodeShelf v{version}</strong><span>{update?.available ? `v${update.latest} is available` : "Installed build"}</span></div>
            <button className="secondary-button" onClick={() => { void checkForUpdates(); }} disabled={checking || !isDesktop || phase !== "idle"}><RefreshCw size={14} className={checking ? "spin" : undefined} />{checking ? "Checking…" : "Check for updates"}</button>
          </div>
          {updateError && <p className="modal-warning">{updateError}</p>}
          {update && !update.available && !updateError && <p className="modal-ok"><Check size={14} />You are on the latest version (v{update.current}).</p>}
          {update && update.available && phase === "idle" && <>
            <div className="update-notes">
              <strong>What's new in v{update.latest}</strong>
              <p>{update.notes ? update.notes.slice(0, 1200) : "No release notes were provided."}</p>
            </div>
            <div className="settings-actions">
              <button className="primary-button" onClick={() => { void downloadAndInstall(); }}><Download size={14} />Download &amp; install v{update.latest}</button>
              {update.page_url && <button className="secondary-button" onClick={() => { void openUrl(update.page_url).catch(() => undefined); }}>View release</button>}
            </div>
            <p className="modal-note">CodeShelf downloads {update.asset_name || "the new build"}, replaces its own executable and restarts automatically.</p>
          </>}
          {phase !== "idle" && <div className="update-progress" role="status" aria-live="polite">
            <div className="update-progress-label">
              <span>{phase === "applying" ? "Installing and restarting…" : "Downloading update…"}</span>
              <span>{phase === "downloading" ? `${percent}%` : ""}</span>
            </div>
            <div className="progress-track"><div className="progress-fill" style={{ width: `${phase === "applying" ? 100 : percent}%` }} /></div>
          </div>}
        </section>

        <section className="settings-section settings-about">
          <h3>About this build</h3>
          <p className="modal-note">Executable: <code>{info?.exe_path || "—"}</code></p>
          <p className="modal-note">Your snippets are stored locally on this device. Nothing is uploaded; backups and exports are written where you choose.</p>
        </section>
      </div>

      <footer className="modal-footer">
        <span className="settings-footer-note">Ctrl+Shift+Z quick search · Ctrl+Shift+X new snippet</span>
        <button className="secondary-button" onClick={onClose}>Done</button>
      </footer>
    </section>
  </div>;
}
