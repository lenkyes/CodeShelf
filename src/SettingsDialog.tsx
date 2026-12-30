import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Archive, Check, Database, Download, FolderOpen, Keyboard, KeyRound, Languages, RefreshCw,
  RotateCcw, Settings2, ShieldCheck, Trash2, Upload, X,
} from "lucide-react";
import { api, errorText, GITHUB_TOKEN_KEY, securityErrorText, updateErrorText, type AppInfo, type HotkeyStatus, type SecurityStatus, type StoredFile, type UpdateInfo, type UpdateProgress } from "./api";
import { isDesktop } from "./desktop";
import { useI18n } from "./i18n";
import type { Transfer } from "./useTransfer";

type Props = {
  version: string;
  hotkeys: HotkeyStatus | null;
  info: AppInfo | null;
  transfer: Transfer;
  onImport: () => void;
  onClose: () => void;
  security: SecurityStatus | null;
  onSecurityEnable: (code: string, hint: string) => Promise<SecurityStatus>;
  onSecurityChange: (current: string, next: string, hint: string) => Promise<SecurityStatus>;
  onSecurityDisable: (code: string) => Promise<SecurityStatus>;
  onLockNow: () => Promise<void>;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function SettingsDialog({ version, hotkeys, info, transfer, onImport, onClose, security, onSecurityEnable, onSecurityChange, onSecurityDisable, onLockNow }: Props) {
  const { lang, setLang, t } = useI18n();
  const [backups, setBackups] = useState<StoredFile[]>([]);
  const [busyBackup, setBusyBackup] = useState(false);
  const [checking, setChecking] = useState(false);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updateError, setUpdateError] = useState("");
  const [phase, setPhase] = useState<"idle" | "downloading" | "applying">("idle");
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [token, setToken] = useState(() => {
    try { return localStorage.getItem(GITHUB_TOKEN_KEY) ?? ""; } catch { return ""; }
  });
  const [savedToken, setSavedToken] = useState(() => {
    try { return Boolean(localStorage.getItem(GITHUB_TOKEN_KEY)); } catch { return false; }
  });
  const [secForm, setSecForm] = useState<"none" | "enable" | "change" | "disable">("none");
  const [secCurrent, setSecCurrent] = useState("");
  const [secNext, setSecNext] = useState("");
  const [secConfirm, setSecConfirm] = useState("");
  const [secHint, setSecHint] = useState("");
  const [secBusy, setSecBusy] = useState(false);
  const [secMessage, setSecMessage] = useState("");
  const [secError, setSecError] = useState("");

  function openSecForm(mode: "enable" | "change" | "disable") {
    setSecForm(mode);
    setSecCurrent(""); setSecNext(""); setSecConfirm(""); setSecHint("");
    setSecMessage(""); setSecError("");
  }

  async function submitSecurity() {
    setSecError("");
    if (secForm === "enable" || secForm === "change") {
      if (secNext.trim().length < 4) { setSecError(t("security.err.length")); return; }
      if (secNext !== secConfirm) { setSecError(t("security.err.mismatch")); return; }
    }
    setSecBusy(true);
    try {
      if (secForm === "enable") await onSecurityEnable(secNext, secHint);
      else if (secForm === "change") await onSecurityChange(secCurrent, secNext, secHint);
      else if (secForm === "disable") await onSecurityDisable(secCurrent);
      setSecMessage(secForm === "disable" ? t("security.disabled") : t("security.saved"));
      setSecForm("none");
      setSecCurrent(""); setSecNext(""); setSecConfirm(""); setSecHint("");
    } catch (error) {
      setSecError(securityErrorText(errorText(error), t));
    } finally {
      setSecBusy(false);
    }
  }

  const formatWhen = useCallback((ms: number): string => {
    if (!ms) return t("settings.unknownTime");
    const date = new Date(ms);
    return date.toLocaleString(lang === "zh-CN" ? "zh-CN" : undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }, [lang, t]);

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

  // Keep the Rust side in sync with the token that is stored on this device.
  useEffect(() => {
    if (!isDesktop) return;
    void invoke("set_github_token", { token }).catch(() => undefined);
  }, [token]);

  async function saveToken() {
    const clean = token.trim();
    setToken(clean);
    try {
      if (clean) localStorage.setItem(GITHUB_TOKEN_KEY, clean);
      else localStorage.removeItem(GITHUB_TOKEN_KEY);
    } catch { /* storage may be unavailable */ }
    setSavedToken(clean.length > 0);
    if (isDesktop) await invoke("set_github_token", { token: clean }).catch(() => undefined);
    setUpdate(null);
    setUpdateError("");
    await checkForUpdates();
  }

  async function clearToken() {
    setToken("");
    try { localStorage.removeItem(GITHUB_TOKEN_KEY); } catch { /* storage may be unavailable */ }
    setSavedToken(false);
    if (isDesktop) await invoke("set_github_token", { token: "" }).catch(() => undefined);
    setUpdate(null);
    setUpdateError("");
  }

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
      setUpdateError(updateErrorText(errorText(error), t));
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
      const path = await api.downloadUpdate(update.asset_url, update.asset_id, update.asset_name, update.asset_size);
      setPhase("applying");
      await api.applyUpdate(path);
    } catch (error) {
      setUpdateError(updateErrorText(errorText(error), t));
      setPhase("idle");
    }
  }

  const percent = progress && progress.total > 0 ? Math.min(100, Math.round((progress.received / progress.total) * 100)) : 0;

  return <div className="modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal-card settings-card" role="dialog" aria-modal="true" aria-label={t("settings.title")}>
      <header className="modal-header">
        <div className="modal-title">
          <span className="modal-icon"><Settings2 size={16} /></span>
          <div><strong>{t("settings.title")}</strong><span className="modal-subtitle">{t("settings.subtitle", { version })}</span></div>
        </div>
        <button className="icon-button small" aria-label={t("settings.close")} onClick={onClose}><X size={16} /></button>
      </header>

      <div className="modal-body settings-body">
        <section className="settings-section">
          <h3><Languages size={15} /> {t("settings.language")}</h3>
          <div className="language-switch" role="group" aria-label={t("settings.language")}>
            <button className={"language-option" + (lang === "zh-CN" ? " active" : "")} aria-pressed={lang === "zh-CN"} onClick={() => setLang("zh-CN")}>简体中文</button>
            <button className={"language-option" + (lang === "en" ? " active" : "")} aria-pressed={lang === "en"} onClick={() => setLang("en")}>English</button>
          </div>
          <p className="modal-note">{t("settings.languageNote")}</p>
        </section>

        <section className="settings-section">
          <h3><ShieldCheck size={15} /> {t("security.title")}</h3>
          {!security?.protected ? <>
            <p className="modal-note">{t("security.note")}</p>
            {secForm !== "enable" ? <div className="settings-actions security-actions">
              <button className="primary-button" onClick={() => openSecForm("enable")}><ShieldCheck size={14} />{t("security.set")}</button>
            </div> : <div className="security-form">
              <label className="security-field"><span>{t("security.newLabel")}</span>
                <input type="password" autoComplete="new-password" spellCheck={false} value={secNext} onChange={(event) => setSecNext(event.target.value)} placeholder={t("security.codePlaceholder")} /></label>
              <label className="security-field"><span>{t("security.confirmLabel")}</span>
                <input type="password" autoComplete="new-password" spellCheck={false} value={secConfirm} onChange={(event) => setSecConfirm(event.target.value)} placeholder={t("security.codePlaceholder")} /></label>
              <label className="security-field"><span>{t("security.hintLabel")}</span>
                <input type="text" autoComplete="off" spellCheck={false} value={secHint} onChange={(event) => setSecHint(event.target.value)} placeholder={t("security.hintPlaceholder")} /></label>
              {secError && <p className="modal-warning">{secError}</p>}
              <div className="settings-actions"><button className="primary-button" disabled={secBusy} onClick={() => { void submitSecurity(); }}>{t("security.save")}</button><button className="secondary-button" onClick={() => openSecForm("enable")}>{t("security.cancel")}</button></div>
            </div>}
          </> : <>
            <p className="modal-ok"><Check size={14} />{t("security.enabled")} · {security.hint ? t("security.hintShown", { hint: security.hint }) : t("security.noHint")}</p>
            <p className="modal-note">{t("security.encryptedNote")}</p>
            {secMessage && <p className="modal-ok"><Check size={14} />{secMessage}</p>}
            {secForm === "none" && <div className="settings-actions security-actions">
              <button className="secondary-button" onClick={() => openSecForm("change")}>{t("security.change")}</button>
              <button className="secondary-button" onClick={() => openSecForm("disable")}>{t("security.remove")}</button>
              <button className="primary-button" onClick={() => { void onLockNow(); }}>{t("security.lockNow")}</button>
            </div>}
            {secForm === "change" && <div className="security-form">
              <label className="security-field"><span>{t("security.currentLabel")}</span>
                <input type="password" autoComplete="current-password" spellCheck={false} value={secCurrent} onChange={(event) => setSecCurrent(event.target.value)} /></label>
              <label className="security-field"><span>{t("security.newLabel")}</span>
                <input type="password" autoComplete="new-password" spellCheck={false} value={secNext} onChange={(event) => setSecNext(event.target.value)} placeholder={t("security.codePlaceholder")} /></label>
              <label className="security-field"><span>{t("security.confirmLabel")}</span>
                <input type="password" autoComplete="new-password" spellCheck={false} value={secConfirm} onChange={(event) => setSecConfirm(event.target.value)} placeholder={t("security.codePlaceholder")} /></label>
              <label className="security-field"><span>{t("security.hintLabel")}</span>
                <input type="text" autoComplete="off" spellCheck={false} value={secHint} onChange={(event) => setSecHint(event.target.value)} placeholder={t("security.hintPlaceholder")} /></label>
              {secError && <p className="modal-warning">{secError}</p>}
              <div className="settings-actions"><button className="primary-button" disabled={secBusy} onClick={() => { void submitSecurity(); }}>{t("security.save")}</button><button className="secondary-button" onClick={() => openSecForm("change")}>{t("security.cancel")}</button></div>
            </div>}
            {secForm === "disable" && <div className="security-form">
              <label className="security-field"><span>{t("security.removePrompt")}</span>
                <input type="password" autoComplete="current-password" spellCheck={false} value={secCurrent} onChange={(event) => setSecCurrent(event.target.value)} /></label>
              {secError && <p className="modal-warning">{secError}</p>}
              <div className="settings-actions"><button className="primary-button" disabled={secBusy} onClick={() => { void submitSecurity(); }}>{t("security.removeConfirm")}</button><button className="secondary-button" onClick={() => openSecForm("disable")}>{t("security.cancel")}</button></div>
            </div>}
          </>}
        </section>

        <section className="settings-section">
          <h3><Keyboard size={15} /> {t("settings.shortcuts")}</h3>
          <ul className="shortcut-list">
            <li>
              <span className="shortcut-keys"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>Z</kbd></span>
              <span className="shortcut-copy">{t("shortcut.quickSearch")}</span>
              <span className={hotkeys?.quick_search ? "shortcut-ok" : "shortcut-off"}>{hotkeys ? (hotkeys.quick_search ? t("shortcut.active") : t("shortcut.unavailable")) : t("shortcut.checking")}</span>
            </li>
            <li>
              <span className="shortcut-keys"><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>X</kbd></span>
              <span className="shortcut-copy">{t("shortcut.newSnippet")}</span>
              <span className={hotkeys?.new_snippet ? "shortcut-ok" : "shortcut-off"}>{hotkeys ? (hotkeys.new_snippet ? t("shortcut.active") : t("shortcut.unavailable")) : t("shortcut.checking")}</span>
            </li>
            <li>
              <span className="shortcut-keys"><kbd>Ctrl</kbd><kbd>N</kbd></span>
              <span className="shortcut-copy">{t("shortcut.newInApp")}</span>
              <span className="shortcut-hint">{t("shortcut.inApp")}</span>
            </li>
            <li>
              <span className="shortcut-keys"><kbd>Ctrl</kbd><kbd>S</kbd></span>
              <span className="shortcut-copy">{t("shortcut.save")}</span>
              <span className="shortcut-hint">{t("shortcut.inApp")}</span>
            </li>
            <li>
              <span className="shortcut-keys"><kbd>Ctrl</kbd><kbd>F</kbd></span>
              <span className="shortcut-copy">{t("shortcut.searchList")}</span>
              <span className="shortcut-hint">{t("shortcut.inApp")}</span>
            </li>
          </ul>
          {hotkeys && (!hotkeys.quick_search || !hotkeys.new_snippet) && <p className="modal-note">{t("settings.hotkeyNote")}</p>}
        </section>

        <section className="settings-section">
          <h3><Database size={15} /> {t("settings.data")}</h3>
          <div className="settings-actions">
            <button className="primary-button" onClick={() => { void backupNow(); }} disabled={busyBackup}><Database size={14} />{busyBackup ? t("settings.backupBusy") : t("settings.backupNow")}</button>
            <button className="secondary-button" onClick={() => { void transfer.exportLibrary(); }}><Download size={14} />{t("settings.export")}</button>
            <button className="secondary-button" onClick={onImport}><Upload size={14} />{t("settings.import")}</button>
            {info?.backup_folder && isDesktop && <button className="secondary-button" onClick={() => { void api.revealInFolder(info.backup_folder).catch(() => undefined); }}><FolderOpen size={14} />{t("settings.openBackupFolder")}</button>}
          </div>
          <p className="modal-note">{t("settings.dataNote")}</p>
          <div className="backup-list">
            <div className="backup-list-head"><span>{t("settings.savedBackups")}</span><span>{backups.length}</span></div>
            {backups.length === 0 && <p className="backup-empty">{t("settings.noBackups")}</p>}
            {backups.map((file) => <div className="backup-row" key={file.path}>
              <span className="backup-icon"><Archive size={14} /></span>
              <span className="backup-copy"><strong>{file.name}</strong><em>{formatWhen(file.modified_ms)} · {formatBytes(file.bytes)}</em></span>
              <button className="tiny-text-button" onClick={() => { void restore(file); }}><RotateCcw size={12} />{t("settings.restore")}</button>
              <button className="icon-button small" title={t("settings.deleteBackup", { name: file.name })} aria-label={t("settings.deleteBackup", { name: file.name })} onClick={() => { void remove(file); }}><Trash2 size={14} /></button>
            </div>)}
          </div>
        </section>

        <section className="settings-section">
          <h3><RefreshCw size={15} /> {t("settings.updates")}</h3>
          <div className="update-row">
            <div className="update-current"><strong>CodeShelf v{version}</strong><span>{update?.available ? t("settings.updateAvailable", { version: update.latest }) : t("settings.installedBuild")}</span></div>
            <button className="secondary-button" onClick={() => { void checkForUpdates(); }} disabled={checking || !isDesktop || phase !== "idle"}><RefreshCw size={14} className={checking ? "spin" : undefined} />{checking ? t("settings.checking") : t("settings.checkUpdates")}</button>
          </div>
          {updateError && <p className="modal-warning">{updateError}</p>}
          <div className="token-box">
            <label className="token-label" htmlFor="cs-github-token"><KeyRound size={13} />{t("settings.tokenLabel")}</label>
            <div className="token-row">
              <input
                id="cs-github-token"
                className="token-input"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder={t("settings.tokenPlaceholder")}
              />
              <button className="secondary-button" onClick={() => { void saveToken(); }} disabled={checking || !isDesktop || phase !== "idle"}><KeyRound size={14} />{t("settings.tokenSave")}</button>
              {savedToken && <button className="token-clear" onClick={() => { void clearToken(); }}>{t("settings.tokenClear")}</button>}
            </div>
            <p className="modal-note">{savedToken ? t("settings.tokenSaved") + " · " : ""}{t("settings.tokenNote")}</p>
          </div>
          {update && !update.available && !updateError && <p className="modal-ok"><Check size={14} />{t("settings.latest", { version: update.current })}</p>}
          {update && update.available && phase === "idle" && <>
            <div className="update-notes">
              <strong>{t("settings.whatsNew", { version: update.latest })}</strong>
              <p>{update.notes ? update.notes.slice(0, 1200) : t("settings.noNotes")}</p>
            </div>
            <div className="settings-actions">
              <button className="primary-button" onClick={() => { void downloadAndInstall(); }}><Download size={14} />{t("settings.downloadInstall", { version: update.latest })}</button>
              {update.page_url && <button className="secondary-button" onClick={() => { void openUrl(update.page_url).catch(() => undefined); }}>{t("settings.viewRelease")}</button>}
            </div>
            <p className="modal-note">{t("settings.updateNote", { name: update.asset_name || t("settings.defaultAsset") })}</p>
          </>}
          {phase !== "idle" && <div className="update-progress" role="status" aria-live="polite">
            <div className="update-progress-label">
              <span>{phase === "applying" ? t("settings.applying") : t("settings.downloading")}</span>
              <span>{phase === "downloading" ? `${percent}%` : ""}</span>
            </div>
            <div className="progress-track"><div className="progress-fill" style={{ width: `${phase === "applying" ? 100 : percent}%` }} /></div>
          </div>}
        </section>

        <section className="settings-section settings-about">
          <h3>{t("settings.about")}</h3>
          <p className="modal-note">{t("settings.exe", { path: info?.exe_path || "—" })}</p>
          <p className="modal-note">{t("settings.aboutNote")}</p>
        </section>
      </div>

      <footer className="modal-footer">
        <span className="settings-footer-note">{t("settings.footer")}</span>
        <button className="secondary-button" onClick={onClose}>{t("settings.done")}</button>
      </footer>
    </section>
  </div>;
}
