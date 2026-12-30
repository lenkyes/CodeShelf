import { useCallback, useMemo, useRef, useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { isDesktop } from "./desktop";
import { api, errorText, type StoredFile } from "./api";
import {
  buildLibraryFile,
  parseLibraryFile,
  type LibraryMeta,
} from "./transfer";
import type { Snippet } from "./library";

export type ImportPreview = {
  name: string;
  snippets: Snippet[];
  skipped: number;
  meta: LibraryMeta;
};

export type Transfer = {
  preview: ImportPreview | null;
  lastBackup: StoredFile | null;
  exportLibrary: () => Promise<void>;
  /** Desktop: opens the native file picker. Web: lets the caller open its <input type=file>. */
  pickImport: () => Promise<boolean>;
  importFile: (file: File) => void;
  importText: (text: string, name: string) => void;
  backupNow: () => Promise<StoredFile | null>;
  restoreBackup: (file: StoredFile) => Promise<void>;
  removeBackup: (file: StoredFile) => Promise<void>;
  confirmImport: (mode: "merge" | "replace") => void;
  cancelImport: () => void;
};

type TransferOptions = {
  version: string;
  /** Reads the library as it is right now (not as it was when the hook rendered). */
  getSnippets: () => Snippet[];
  /** Applies an import and returns the toast message. */
  apply: (incoming: Snippet[], mode: "merge" | "replace") => string;
  notify: (message: string) => void;
};

function stamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function downloadInBrowser(contents: string, fileName: string) {
  const blob = new Blob([contents], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

const JSON_FILTER = [{ name: "CodeShelf library (JSON)", extensions: ["json"] }];

/**
 * Import / export / backup flows shared by the sidebar shortcuts and the
 * settings dialog. The heavy lifting (file IO, JSON validation, merging) lives
 * in transfer.ts and in the Rust commands, so this hook only coordinates UI.
 */
export function useTransfer(options: TransferOptions): Transfer {
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [lastBackup, setLastBackup] = useState<StoredFile | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const currentPayload = useCallback(() => {
    const { getSnippets, version } = optionsRef.current;
    return buildLibraryFile(getSnippets(), version);
  }, []);

  const exportLibrary = useCallback(async () => {
    const { notify, getSnippets } = optionsRef.current;
    const payload = currentPayload();
    const count = getSnippets().length;
    if (!isDesktop) {
      downloadInBrowser(payload, `codeshelf-library-${stamp()}.json`);
      notify(`Exported ${count} snippets`);
      return;
    }
    try {
      const target = await save({ defaultPath: `codeshelf-library-${stamp()}.json`, filters: JSON_FILTER });
      if (!target) return;
      const file = await api.writeTextFile(target, payload);
      notify(`Exported ${count} snippets to ${file.name}`);
    } catch (error) {
      notify("Export failed: " + errorText(error));
    }
  }, [currentPayload]);

  const importText = useCallback((text: string, name: string) => {
    const { notify } = optionsRef.current;
    try {
      const parsed = parseLibraryFile(text);
      setPreview({ name, snippets: parsed.snippets, skipped: parsed.skipped, meta: parsed.meta });
    } catch (error) {
      notify("Import failed: " + errorText(error));
    }
  }, []);

  const importFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => importText(String(reader.result ?? ""), file.name);
    reader.onerror = () => optionsRef.current.notify("Import failed: the file could not be read");
    reader.readAsText(file);
  }, [importText]);

  const pickImport = useCallback(async () => {
    if (!isDesktop) return false;
    const { notify } = optionsRef.current;
    try {
      const picked = await open({ multiple: false, directory: false, filters: JSON_FILTER });
      if (!picked || Array.isArray(picked)) return true;
      const text = await api.readTextFile(picked);
      const name = picked.split(/[\\/]/).pop() || "library.json";
      importText(text, name);
    } catch (error) {
      notify("Import failed: " + errorText(error));
    }
    return true;
  }, [importText]);

  const backupNow = useCallback(async () => {
    const { notify } = optionsRef.current;
    if (!isDesktop) {
      notify("Backup is available in the desktop app");
      return null;
    }
    try {
      const file = await api.backupLibrary(currentPayload());
      setLastBackup(file);
      notify(`Backup saved · ${file.name}`);
      return file;
    } catch (error) {
      notify("Backup failed: " + errorText(error));
      return null;
    }
  }, [currentPayload]);

  const restoreBackup = useCallback(async (file: StoredFile) => {
    const { notify, apply, getSnippets, version } = optionsRef.current;
    if (!window.confirm(`Restore “${file.name}”?\n\nYour current library is backed up first, then replaced with the contents of this backup.`)) return;
    try {
      const text = await api.readTextFile(file.path);
      const parsed = parseLibraryFile(text);
      // Keep a safety copy of what is on screen right now before overwriting it.
      try {
        await api.backupLibrary(buildLibraryFile(getSnippets(), version));
      } catch {
        /* a failed safety copy should not block the restore */
      }
      notify(apply(parsed.snippets, "replace"));
    } catch (error) {
      notify("Restore failed: " + errorText(error));
    }
  }, []);

  const removeBackup = useCallback(async (file: StoredFile) => {
    const { notify } = optionsRef.current;
    if (!window.confirm(`Delete the backup “${file.name}”?`)) return;
    try {
      await api.deleteFile(file.path);
      notify("Backup deleted");
    } catch (error) {
      notify("Could not delete backup: " + errorText(error));
    }
  }, []);

  const confirmImport = useCallback((mode: "merge" | "replace") => {
    const { apply, notify } = optionsRef.current;
    setPreview((current) => {
      if (current) notify(apply(current.snippets, mode));
      return null;
    });
  }, []);

  const cancelImport = useCallback(() => setPreview(null), []);

  return useMemo(
    () => ({
      preview,
      lastBackup,
      exportLibrary,
      pickImport,
      importFile,
      importText,
      backupNow,
      restoreBackup,
      removeBackup,
      confirmImport,
      cancelImport,
    }),
    [preview, lastBackup, exportLibrary, pickImport, importFile, importText, backupNow, restoreBackup, removeBackup, confirmImport, cancelImport],
  );
}
