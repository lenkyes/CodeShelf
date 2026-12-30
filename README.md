<div align="center">

# CodeShelf

**A local-first code snippet library for Windows** — instant global search, one-click backups, a security-code lock and in-app updates.

**English** · [简体中文](README.zh-CN.md)

[![Latest release](https://img.shields.io/github/v/release/lenkyes/CodeShelf?display_name=tag&style=flat-square)](https://github.com/lenkyes/CodeShelf/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/lenkyes/CodeShelf/total?style=flat-square)](https://github.com/lenkyes/CodeShelf/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0078D4?style=flat-square)](#download-and-run)
[![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%202-24C8D8?style=flat-square)](https://tauri.app)
[![License: MIT](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)

</div>

---

## Highlights

- 🔍 **Global quick search** — press `Ctrl+Shift+Z` in any app to pop up a topmost search panel; type, hit `Enter`, and the snippet opens in CodeShelf. No account, no network.
- ✨ **New snippet from anywhere** — `Ctrl+Shift+X` opens the main window with a fresh snippet and the caret already in the title field.
- 📋 **One-key copy** — `Ctrl+Shift+C` copies the code of the snippet on screen.
- 💾 **Backup, export & import** — one click writes a complete JSON backup; move to another PC and import it (with a merge/replace preview).
- 🔐 **Security code** — lock CodeShelf behind a passcode. The library is encrypted at rest with a key derived from the code (Argon2id + AES-256-GCM).
- 🔄 **In-app updates** — check GitHub Releases, read the notes, download and restart into the new version.
- 🌍 **English / 简体中文** — switch language with one click; the first launch follows your system language.
- 🪟 **Three-pane workspace** — folders, tags, favorites, recent and untagged views; syntax highlighting; Markdown notes; long-line wrapping with pinned line numbers.

## Download and run

1. Download **`CodeShelf-Portable.exe`** from the [latest release](https://github.com/lenkyes/CodeShelf/releases/latest).
2. Double-click it. CodeShelf is portable — there is no installer, no admin prompt, no background service.

**Requirements:** 64-bit Windows 10 or 11 with the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (already present on Windows 11 and up-to-date Windows 10).

> Closing the main window keeps CodeShelf in the system tray so the global shortcuts keep working. Right-click the tray icon to reopen, create a snippet, open Quick Search, or quit.

## Keyboard shortcuts

| Shortcut | Where | Action |
| --- | --- | --- |
| `Ctrl+Shift+Z` | Anywhere | Show / hide the **Quick Search** panel (pressing it again while focused hides it) |
| `Ctrl+Shift+X` | Anywhere | Open the main window with a new snippet ready to type |
| `Ctrl+Shift+C` | Main window | **Quick copy** the code of the snippet on screen |
| `Enter` | Quick Search | Open the highlighted snippet in the main window |
| `Esc` | Quick Search | Hide the panel |
| `Ctrl+N` | Main window | New snippet |
| `Ctrl+F` | Main window | Focus the list search box |
| `Ctrl+S` | Main window (editing) | Save the current edit |

Global shortcuts (`Ctrl+Shift+Z`, `Ctrl+Shift+X`) are registered with Windows. If another app already owns one of them, CodeShelf keeps retrying every few seconds and **Settings → Keyboard shortcuts** shows whether each one is *Active* or *Unavailable*. The tray menu always works as a fallback.

### Quick Search

The Quick Search panel searches across titles, tags, folders, languages, descriptions, code and Markdown notes. Results update as you type; use `↑` / `↓` and `Enter`, or click a result. The panel always opens focused and resets to a clean state, even if it was hidden for a while.

## Features

### Library

- Three-pane layout: library navigation, snippet list, detail editor.
- Filter by **folder**, **tag**, **favorites**, **recently updated** and **untagged**.
- Create folders from the sidebar (**+**) — a dialog lets you name them; a folder exists even while empty, and new snippets created while a folder is selected go straight into it.
- Syntax-highlighted code view; **Wrap** toggle (on by default) so long lines wrap instead of scrolling; line numbers stay pinned on the left.
- The snippet list, sidebar and detail pane each scroll on their own — a long library never stretches the window.
- Markdown notes per snippet, usage counter, favorite flag.

### Backup, export & import

- **Back up now** — writes the whole library (snippets, folders, tags, notes, favorites) to `Documents\CodeShelf\backups\codeshelf-backup-<timestamp>.json`.
- **Saved backups** — restore a backup (the current library is backed up automatically first) or delete it; **Open backup folder** jumps to the folder in Explorer.
- **Export library…** — save a copy anywhere through the system *Save as* dialog.
- **Import library…** — pick a `.json` file, preview what it contains (snippet / folder / tag counts, export date) and choose **Merge** (add new, update newer, skip duplicates by title + code) or **Replace**.
- Moving to another PC: *Back up now* → copy the file → *Import library…* on the new machine.

### Security code

Set a code in **Settings → Security code**. Once enabled:

- Every **new launch** of CodeShelf, and every time you reopen the main window after closing it to the tray, starts on the lock screen. The code is required to see your snippets.
- While locked, `Ctrl+Shift+Z` / `Ctrl+Shift+X` do not reveal anything — they only bring the lock screen to the front.
- Change the code, remove protection (both require the current code), or **Lock now** at any time; an optional hint is shown on the lock screen.

How it resists poking around:

| Layer | Implementation |
| --- | --- |
| Code storage | Only a random salt + **Argon2id** digest (19 MiB, 2 passes, 32 bytes) in `security.json`; comparison is constant-time in the Rust backend |
| Data at rest | The library is encrypted as **AES-256-GCM** in `vault.json`; the key is derived from the code (Argon2id, separate salt) and only lives in process memory while unlocked. Enabling protection removes the plaintext WebView storage |
| Brute force | 5 wrong attempts → 30 s lock-out, doubling each round (max 10 min); the counter is persisted in `lockout.json` and survives restarts |
| Enforcement | Locked state is held in Rust: `vault_load` / `vault_save` refuse to run, and the global hotkeys are parked on the lock screen |

> **Limits, stated plainly:** this protects your snippets from someone who opens your PC or browses the files. It is a local client-side lock — it cannot stop an administrator who patches the binary or dumps process memory. **If you forget the code the data cannot be recovered** (delete `security.json` and `vault.json` to start empty). Backups and exports are plain JSON files wherever you save them, so store them carefully.

### Updates

**Settings → Updates → Check for updates** reads the latest GitHub Release (anonymous, no GitHub account needed) and shows the version and release notes. **Download & install** fetches `CodeShelf-Portable.exe` to the temp folder, verifies its size, replaces the running executable (the old one is kept as `.old`) and restarts into the new version.

### Language

The top-bar language button (globe) switches between **English** and **简体中文** in one click; the same choice lives in **Settings → Language**. The first launch follows the system language; the choice is stored locally, synced instantly between the main window and Quick Search, and the tray menu follows it too.

## Where your data lives

CodeShelf keeps everything on this device. Nothing is uploaded anywhere.

| What | Location |
| --- | --- |
| Snippets & preferences (unprotected) | `%LOCALAPPDATA%\com.codeshelf.desktop\EBWebView\Default\Local Storage\leveldb` — WebView2 localStorage: `codeshelf.library.v1`, `codeshelf.folders.v1`, `codeshelf.language`, `codeshelf.wrap` |
| Backups (**Back up now**) | `%USERPROFILE%\Documents\CodeShelf\backups\codeshelf-backup-<timestamp>.json` |
| Exports (**Export library…**) | Wherever you choose (the dialog suggests `Documents\CodeShelf\exports\`) |
| Security code files (when enabled) | `%LOCALAPPDATA%\com.codeshelf.desktop\` → `security.json`, `vault.json`, `lockout.json` |
| Update download cache | `%TEMP%\codeshelf-update\` |

The LevelDB folder is not meant to be edited by hand — use **Export library…** / **Back up now** to take data with you.

## Build from source

**Requirements:** Node.js 20+ (with npm), Rust stable with the MSVC toolchain, and Visual Studio Build Tools 2022 (workload *Desktop development with C++*, including the Windows SDK).

```powershell
npm ci                 # install frontend dependencies
npx tauri dev          # run the desktop app in development mode
```

Tests:

```powershell
node --experimental-strip-types --test tests/search.test.mjs tests/transfer.test.mjs
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

Build a portable executable:

```powershell
npx tauri build --no-bundle
```

The output is `src-tauri/target/release/codeshelf.exe` — rename it to `CodeShelf-Portable.exe` for a release.

> Do not package with a bare `cargo build --release`: without the environment the Tauri CLI sets, the binary would still load the development server URL.

## Tech stack

- [Tauri 2](https://tauri.app) (Rust backend) + [React 19](https://react.dev) + TypeScript + [Vite](https://vite.dev)
- [highlight.js](https://highlightjs.org) for syntax highlighting, [lucide-react](https://lucide.dev) for icons
- [Argon2id](https://github.com/RustCrypto/password-hashes) + [AES-256-GCM](https://github.com/RustCrypto/AEADs) for the security code
- Windows integration: Win32 global hotkeys, tray icon, WebView2

## Project structure

```
├─ src/                       React frontend
│  ├─ App.tsx                 main window (library, editor, shortcuts, security gate)
│  ├─ QuickSearchWindow.tsx   global quick-search panel
│  ├─ SettingsDialog.tsx      settings: language, security code, backup, updates
│  ├─ LockScreen.tsx          security-code lock screen
│  ├─ i18n.tsx                English / 简体中文 strings
│  ├─ transfer.ts             import / export / merge logic
│  └─ api.ts                  typed Tauri command wrappers
├─ src-tauri/
│  ├─ src/lib.rs              commands, global hotkeys, tray, updater
│  ├─ src/security.rs         Argon2id verifier + AES-256-GCM vault
│  └─ tauri.conf.json
├─ tests/                     Node unit tests
└─ vendor/                    vendored serde crates for offline builds
```

## Contributing

Issues and pull requests are welcome. Please run the tests above before submitting a PR, and keep user-facing strings in both `en` and `zh-CN` (see `src/i18n.tsx`).

## License

Released under the [MIT License](LICENSE) © 2026 lenkyes. You are free to use, copy, modify, merge, publish, distribute, sublicense and sell copies of the software, provided the copyright notice and this permission notice are included. The software is provided “as is”, without warranty of any kind — see the [LICENSE](LICENSE) file for the full text.

## Disclaimer

- **No warranty.** CodeShelf is provided “as is”, without warranty of any kind, express or implied. The author is not liable for any loss of data, loss of profit, or any other damage arising from the use of, or inability to use, this software.
- **Your data is your responsibility.** All snippets, folders, notes and settings are stored locally on your computer (see [Where your data lives](#where-your-data-lives)). There is no cloud sync and no automatic off-device backup — please use **Back up now** / **Export library…** regularly. Data can be lost if the app data folder is removed, the disk fails, or the system is reinstalled.
- **The security code is a local convenience lock.** It deters someone who opens your PC or browses your files; it is not a defence against an attacker with administrator rights, or one who patches the binary or dumps process memory. **If you forget the security code, the encrypted library cannot be recovered.**
- **Backups and exports are plain text.** Backup / export JSON files (and the plain WebView storage used before a security code is enabled) contain your snippets unencrypted — store them accordingly.
- **In-app updates** download and run the executable published in this repository's GitHub Releases. Check the release page if you want to verify what you are installing.
- **Third-party components** (Tauri, React, highlight.js, the Argon2id / AES-256-GCM crates, etc.) remain under their own licenses; see `package-lock.json`, `src-tauri/Cargo.lock` and `vendor/` for details.
- “Windows”, “GitHub” and other names are trademarks of their respective owners; CodeShelf is not affiliated with or endorsed by them.

---

<div align="center">

[简体中文](README.zh-CN.md) · **English**

</div>
