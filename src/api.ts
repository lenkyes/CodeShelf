import { invoke } from "@tauri-apps/api/core";
import type { MessageKey } from "./i18n";

/** localStorage key holding the optional GitHub token used for update checks. */
export const GITHUB_TOKEN_KEY = "codeshelf.githubToken";

/** Maps the stable update error codes from Rust to localized text. */
export function updateErrorText(raw: string, t: (key: MessageKey) => string): string {
  if (raw === "update-not-found") return t("update.err.notFound");
  if (raw === "update-unauthorized") return t("update.err.unauthorized");
  if (raw === "update-download-failed") return t("update.err.downloadFailed");
  if (raw === "update-unreachable") return t("update.err.unreachable");
  return raw;
}

export type StoredFile = {
  name: string;
  path: string;
  bytes: number;
  modified_ms: number;
};

export type AppInfo = {
  version: string;
  exe_path: string;
  backup_folder: string;
  export_folder: string;
};

export type UpdateInfo = {
  current: string;
  latest: string;
  available: boolean;
  notes: string;
  published_at: string;
  asset_name: string;
  asset_url: string;
  asset_id: number;
  asset_size: number;
  page_url: string;
};

export type UpdateProgress = {
  received: number;
  total: number;
  done: boolean;
};

export type HotkeyStatus = {
  quick_search: boolean;
  new_snippet: boolean;
};

export type SecurityStatus = {
  protected: boolean;
  unlocked: boolean;
  hint: string;
  failures: number;
  attempts_left: number;
  locked_until_ms: number;
};

export type UnlockOutcome = {
  ok: boolean;
  status: SecurityStatus;
};

/** Maps the stable security error codes from Rust to localized text. */
export function securityErrorText(raw: string, t: (key: MessageKey) => string): string {
  if (raw === "security-invalid-code") return t("security.err.length");
  if (raw === "security-wrong-code") return t("security.err.wrong");
  if (raw === "security-too-many" || raw === "security-locked") return t("security.err.locked");
  if (raw === "security-already-set") return t("security.err.already");
  if (raw === "security-not-set") return t("security.err.notSet");
  return raw;
}

export function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "Unexpected error";
}

/** Typed wrappers around the Tauri commands defined in src-tauri/src/lib.rs. */
export const api = {
  hotkeyStatus: () => invoke<HotkeyStatus>("hotkey_status"),
  appInfo: () => invoke<AppInfo>("app_info"),
  backupLibrary: (contents: string) => invoke<StoredFile>("backup_library", { contents }),
  exportLibrary: (contents: string) => invoke<StoredFile>("export_library", { contents }),
  listBackups: () => invoke<StoredFile[]>("list_backups"),
  readTextFile: (path: string) => invoke<string>("read_text_file", { path }),
  writeTextFile: (path: string, contents: string) => invoke<StoredFile>("write_text_file", { path, contents }),
  deleteFile: (path: string) => invoke<void>("delete_file", { path }),
  revealInFolder: (path: string) => invoke<void>("reveal_in_folder", { path }),
  checkUpdate: () => invoke<UpdateInfo>("check_update"),
  downloadUpdate: (url: string, assetId: number, fileName: string, size: number) =>
    invoke<string>("download_update", { url, assetId, fileName, size }),
  applyUpdate: (path: string) => invoke<void>("apply_update", { path }),
  securityStatus: () => invoke<SecurityStatus>("security_status"),
  securityEnable: (code: string, hint: string, library: string) =>
    invoke<SecurityStatus>("security_enable", { code, hint, library }),
  securityUnlock: (code: string) => invoke<UnlockOutcome>("security_unlock", { code }),
  securityLock: () => invoke<SecurityStatus>("security_lock"),
  securityChange: (current: string, next: string, hint: string, library: string) =>
    invoke<SecurityStatus>("security_change", { current, next, hint, library }),
  securityDisable: (code: string) => invoke<SecurityStatus>("security_disable", { code }),
  vaultLoad: () => invoke<string>("vault_load"),
  vaultSave: (library: string) => invoke<void>("vault_save", { library }),
};
