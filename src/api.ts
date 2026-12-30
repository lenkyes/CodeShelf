import { invoke } from "@tauri-apps/api/core";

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
  downloadUpdate: (url: string, fileName: string, size: number) =>
    invoke<string>("download_update", { url, fileName, size }),
  applyUpdate: (path: string) => invoke<void>("apply_update", { path }),
};
