use std::{
    path::{Path, PathBuf},
    process::Command,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

mod security;
use security::{SecurityState, SecurityStatus, UnlockOutcome};

const MAIN_WINDOW: &str = "main";
const QUICK_SEARCH_WINDOW: &str = "quick-search";
const TRAY_ID: &str = "codeshelf";

const HOTKEY_QUICK_SEARCH: i32 = 1;
const HOTKEY_NEW_SNIPPET: i32 = 2;

const UPDATE_REPO: &str = "lenkyes/CodeShelf";

/// Shared runtime flags. Lives in Tauri state so the hotkey thread, the command
/// handlers and the window lifecycle all observe the same values.
#[derive(Default)]
struct RuntimeState {
    quick_search_hotkey: AtomicBool,
    new_snippet_hotkey: AtomicBool,
    quick_search_ready: AtomicBool,
    main_ready: AtomicBool,
    pending_new_snippet: AtomicBool,
    /// Interface language of the tray menu: false = English, true = 简体中文.
    chinese: AtomicBool,
    /// Optional GitHub access token entered in Settings → Updates (for private repositories).
    github_token: std::sync::Mutex<Option<String>>,
}

#[derive(Serialize, Clone)]
struct HotkeyStatus {
    quick_search: bool,
    new_snippet: bool,
}

impl RuntimeState {
    fn hotkeys(&self) -> HotkeyStatus {
        HotkeyStatus {
            quick_search: self.quick_search_hotkey.load(Ordering::Relaxed),
            new_snippet: self.new_snippet_hotkey.load(Ordering::Relaxed),
        }
    }
}

#[derive(Serialize, Clone)]
struct StoredFile {
    name: String,
    path: String,
    bytes: u64,
    modified_ms: u64,
}

#[derive(Serialize, Clone)]
struct AppInfo {
    version: String,
    exe_path: String,
    backup_folder: String,
    export_folder: String,
}

#[derive(Serialize, Clone)]
struct UpdateInfo {
    current: String,
    latest: String,
    available: bool,
    notes: String,
    published_at: String,
    asset_name: String,
    asset_url: String,
    asset_id: u64,
    asset_size: u64,
    page_url: String,
}

#[derive(Serialize, Clone)]
struct UpdateProgress {
    received: u64,
    total: u64,
    done: bool,
}

// ----------------------------------------------------------------------------
// Window helpers
// ----------------------------------------------------------------------------

fn show_main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    let main = app
        .get_webview_window(MAIN_WINDOW)
        .ok_or("CodeShelf's main window is unavailable")?;
    main.unminimize().map_err(|error| error.to_string())?;
    main.show().map_err(|error| error.to_string())?;
    #[cfg(windows)]
    if let Ok(handle) = main.hwnd() {
        // SAFETY: the window belongs to this process and is alive for the call.
        unsafe { force_foreground(handle.0 as *mut std::ffi::c_void, false) };
    }
    main.set_focus().map_err(|error| error.to_string())?;
    if security_locked(app) {
        let _ = app.emit_to(MAIN_WINDOW, "security-locked", ());
    }
    Ok(main)
}

/// True while a security code is configured and the current session is locked.
fn security_locked(app: &AppHandle) -> bool {
    let state = app.state::<SecurityState>();
    state.protected() && !state.unlocked()
}

fn show_quick_search_window(app: &AppHandle) -> Result<(), String> {
    // A locked library must never be readable through Quick Search.
    if security_locked(app) {
        return show_main_window(app).map(|_| ());
    }
    let search = app
        .get_webview_window(QUICK_SEARCH_WINDOW)
        .ok_or("The quick search window is unavailable")?;
    search.show().map_err(|error| error.to_string())?;
    // Keep it above fullscreen apps, then hand it the keyboard.
    let _ = search.set_always_on_top(true);
    #[cfg(windows)]
    if let Ok(handle) = search.hwnd() {
        // SAFETY: the window belongs to this process and is alive for the call.
        unsafe { force_foreground(handle.0 as *mut std::ffi::c_void, true) };
    }
    search.set_focus().map_err(|error| error.to_string())?;
    let _ = app.emit_to(QUICK_SEARCH_WINDOW, "quick-search-open", ());
    Ok(())
}

/// Ctrl+Shift+Z behaves like a launcher: it toggles a focused panel away and
/// always re-activates a panel that is visible but in the background.
fn toggle_quick_search(app: &AppHandle) -> Result<(), String> {
    if security_locked(app) {
        return show_main_window(app).map(|_| ());
    }
    let search = app
        .get_webview_window(QUICK_SEARCH_WINDOW)
        .ok_or("The quick search window is unavailable")?;
    let visible = search.is_visible().unwrap_or(false);
    let focused = search.is_focused().unwrap_or(false);
    if visible && focused {
        return search.hide().map_err(|error| error.to_string());
    }
    show_quick_search_window(app)
}

fn open_new_snippet(app: &AppHandle) -> Result<(), String> {
    if security_locked(app) {
        // Show the lock screen; the hotkey does nothing else while locked.
        return show_main_window(app).map(|_| ());
    }
    let state = app.state::<Arc<RuntimeState>>();
    // The webview acknowledges the request through `take_pending_new_snippet`,
    // which keeps a hotkey pressed during startup from creating two snippets.
    state.pending_new_snippet.store(true, Ordering::SeqCst);
    show_main_window(app)?;
    if state.main_ready.load(Ordering::Relaxed) {
        let _ = app.emit_to(MAIN_WINDOW, "new-snippet", ());
    }
    Ok(())
}

/// Windows refuses `SetForegroundWindow` for background processes in many cases
/// (another app owns the foreground lock). Attaching to the foreground thread's
/// input queue lifts that restriction, which is what made Ctrl+Shift+Z look like
/// it "sometimes does nothing".
#[cfg(windows)]
unsafe fn force_foreground(hwnd: *mut std::ffi::c_void, keep_topmost: bool) {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, IsIconic, SetForegroundWindow,
        SetWindowPos, ShowWindow, HWND_NOTOPMOST, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SWP_SHOWWINDOW, SW_RESTORE,
    };

    let target = hwnd as HWND;
    if target.is_null() {
        return;
    }
    if IsIconic(target) != 0 {
        ShowWindow(target, SW_RESTORE);
    }

    let foreground = GetForegroundWindow();
    let mut attached: u32 = 0;
    if !foreground.is_null() && foreground != target {
        let foreground_thread = GetWindowThreadProcessId(foreground, std::ptr::null_mut());
        let current_thread = GetCurrentThreadId();
        if foreground_thread != 0
            && foreground_thread != current_thread
            && AttachThreadInput(current_thread, foreground_thread, 1) != 0
        {
            attached = foreground_thread;
        }
    }

    SetForegroundWindow(target);
    BringWindowToTop(target);
    if attached != 0 {
        AttachThreadInput(GetCurrentThreadId(), attached, 0);
    }

    // A short topmost nudge also pulls the panel in front of fullscreen windows.
    SetWindowPos(
        target,
        HWND_TOPMOST,
        0,
        0,
        0,
        0,
        SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW | SWP_NOACTIVATE,
    );
    if !keep_topmost {
        SetWindowPos(
            target,
            HWND_NOTOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW | SWP_NOACTIVATE,
        );
    }
    SetForegroundWindow(target);
}

// ----------------------------------------------------------------------------
// Global hotkeys
// ----------------------------------------------------------------------------

#[cfg(windows)]
fn spawn_hotkey_listener(app: AppHandle, state: Arc<RuntimeState>) {
    use std::{ptr::null_mut, thread};
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        RegisterHotKey, UnregisterHotKey, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, VK_X, VK_Z,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        DispatchMessageW, MSG, MsgWaitForMultipleObjectsEx, PM_NOREMOVE, PM_REMOVE, PeekMessageW,
        QS_ALLINPUT, TranslateMessage, WM_HOTKEY, WM_QUIT,
    };

    const MWMO_INPUT_AVAILABLE: u32 = 0x0004;

    const RETRY_DELAY_MS: u32 = 5_000;

    let spawned = thread::Builder::new()
        .name("codeshelf-hotkeys".to_owned())
        .spawn(move || unsafe {
            let mut message = MSG::default();
            // Registers a message queue for this thread so RegisterHotKey can post WM_HOTKEY.
            PeekMessageW(&mut message, null_mut(), 0, 0, PM_NOREMOVE);

            loop {
                let mut missing = false;

                if !state.quick_search_hotkey.load(Ordering::Relaxed) {
                    let ok = RegisterHotKey(
                        null_mut(),
                        HOTKEY_QUICK_SEARCH,
                        MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT,
                        u32::from(VK_Z),
                    ) != 0;
                    if ok {
                        state.quick_search_hotkey.store(true, Ordering::Relaxed);
                        let _ = app.emit_to(MAIN_WINDOW, "hotkeys-changed", state.hotkeys());
                    }
                    missing |= !ok;
                }

                if !state.new_snippet_hotkey.load(Ordering::Relaxed) {
                    let ok = RegisterHotKey(
                        null_mut(),
                        HOTKEY_NEW_SNIPPET,
                        MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT,
                        u32::from(VK_X),
                    ) != 0;
                    if ok {
                        state.new_snippet_hotkey.store(true, Ordering::Relaxed);
                        let _ = app.emit_to(MAIN_WINDOW, "hotkeys-changed", state.hotkeys());
                    }
                    missing |= !ok;
                }

                let all_registered = state.quick_search_hotkey.load(Ordering::Relaxed)
                    && state.new_snippet_hotkey.load(Ordering::Relaxed);
                let timeout = if missing || !all_registered { RETRY_DELAY_MS } else { u32::MAX };

                MsgWaitForMultipleObjectsEx(0, null_mut(), timeout, QS_ALLINPUT, MWMO_INPUT_AVAILABLE);

                loop {
                    if PeekMessageW(&mut message, null_mut(), 0, 0, PM_REMOVE) == 0 {
                        break;
                    }
                    if message.message == WM_QUIT {
                        UnregisterHotKey(null_mut(), HOTKEY_QUICK_SEARCH);
                        UnregisterHotKey(null_mut(), HOTKEY_NEW_SNIPPET);
                        return;
                    }
                    if message.message == WM_HOTKEY {
                        match message.wParam as i32 {
                            HOTKEY_QUICK_SEARCH => {
                                let handle = app.clone();
                                let _ = app.run_on_main_thread(move || {
                                    if let Err(error) = toggle_quick_search(&handle) {
                                        eprintln!("{error}");
                                    }
                                });
                            }
                            HOTKEY_NEW_SNIPPET => {
                                let handle = app.clone();
                                let _ = app.run_on_main_thread(move || {
                                    if let Err(error) = open_new_snippet(&handle) {
                                        eprintln!("{error}");
                                    }
                                });
                            }
                            _ => {}
                        }
                        continue;
                    }
                    TranslateMessage(&message);
                    DispatchMessageW(&message);
                }
            }
        });

    if let Err(error) = spawned {
        eprintln!("Could not start the CodeShelf hotkey listener: {error}");
    }
}

// ----------------------------------------------------------------------------
// Tray
// ----------------------------------------------------------------------------

fn tray_tooltip(chinese: bool) -> &'static str {
    if chinese {
        "CodeShelf — Ctrl+Shift+Z 快速搜索 · Ctrl+Shift+X 新建片段"
    } else {
        "CodeShelf — Ctrl+Shift+Z to search, Ctrl+Shift+X for a new snippet"
    }
}

fn tray_menu(app: &AppHandle, state: &RuntimeState) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};

    let chinese = state.chinese.load(Ordering::Relaxed);
    let quick = state.quick_search_hotkey.load(Ordering::Relaxed);
    let fresh = state.new_snippet_hotkey.load(Ordering::Relaxed);
    let (open_label, new_label, search_label, quit_label) = if chinese {
        (
            "打开 CodeShelf".to_string(),
            if fresh { "新建片段 (Ctrl+Shift+X)".to_string() } else { "新建片段".to_string() },
            if quick { "快速搜索 (Ctrl+Shift+Z)".to_string() } else { "快速搜索".to_string() },
            "退出 CodeShelf".to_string(),
        )
    } else {
        (
            "Open CodeShelf".to_string(),
            if fresh { "New Snippet (Ctrl+Shift+X)".to_string() } else { "New Snippet".to_string() },
            if quick { "Quick Search (Ctrl+Shift+Z)".to_string() } else { "Quick Search".to_string() },
            "Quit CodeShelf".to_string(),
        )
    };
    let open = MenuItem::with_id(app, "open-library", &open_label, true, None::<&str>)?;
    let new_snippet = MenuItem::with_id(app, "new-snippet", &new_label, true, None::<&str>)?;
    let search = MenuItem::with_id(app, "quick-search", &search_label, true, None::<&str>)?;
    let divider = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", &quit_label, true, None::<&str>)?;
    Menu::with_items(app, &[&open, &new_snippet, &search, &divider, &quit])
}

fn create_tray(app: &AppHandle, state: &RuntimeState) -> tauri::Result<()> {
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let menu = tray_menu(app, state)?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(tray_tooltip(state.chinese.load(Ordering::Relaxed)))
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open-library" => {
                let _ = show_main_window(app);
            }
            "new-snippet" => {
                let _ = open_new_snippet(app);
            }
            "quick-search" => {
                let _ = show_quick_search_window(app);
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let _ = show_main_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

// ----------------------------------------------------------------------------
// Local files: backups and library transfer
// ----------------------------------------------------------------------------

fn home_join(folder: &str) -> Option<PathBuf> {
    let profile = std::env::var("USERPROFILE")
        .ok()
        .or_else(|| std::env::var("HOME").ok())?;
    let base = Path::new(&profile);
    let documents = base.join("Documents");
    let root = if documents.is_dir() {
        documents
    } else if base.is_dir() {
        base.to_path_buf()
    } else {
        return None;
    };
    Some(root.join("CodeShelf").join(folder))
}

fn ensure_dir(path: &Path) -> Result<(), String> {
    std::fs::create_dir_all(path).map_err(|error| format!("Could not create {}: {error}", path.display()))
}

fn backup_folder() -> Result<PathBuf, String> {
    let folder = home_join("backups").ok_or("Could not locate the user profile")?;
    ensure_dir(&folder)?;
    Ok(folder)
}

fn export_folder() -> Result<PathBuf, String> {
    let folder = home_join("exports").ok_or("Could not locate the user profile")?;
    ensure_dir(&folder)?;
    Ok(folder)
}

fn stamp() -> String {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
    // Convert to a readable UTC timestamp without pulling in a date crate.
    let (days, seconds) = (now / 86_400, now % 86_400);
    let (year, month, day) = civil_from_days(days as i64);
    let (hour, minute, second) = (seconds / 3600, (seconds % 3600) / 60, seconds % 60);
    format!("{year:04}{month:02}{day:02}-{hour:02}{minute:02}{second:02}")
}

fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

fn describe(path: &Path) -> Result<StoredFile, String> {
    let metadata = std::fs::metadata(path).map_err(|error| error.to_string())?;
    let modified_ms = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default();
    Ok(StoredFile {
        name: path
            .file_name()
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_else(|| "codeshelf.json".to_string()),
        path: path.to_string_lossy().to_string(),
        bytes: metadata.len(),
        modified_ms,
    })
}

fn write_in(folder: PathBuf, prefix: &str, contents: &str) -> Result<StoredFile, String> {
    ensure_dir(&folder)?;
    let path = folder.join(format!("{prefix}-{}.json", stamp()));
    std::fs::write(&path, contents).map_err(|error| format!("Could not write {}: {error}", path.display()))?;
    describe(&path)
}

#[tauri::command]
fn backup_library(contents: String) -> Result<StoredFile, String> {
    write_in(backup_folder()?, "codeshelf-backup", &contents)
}

#[tauri::command]
fn export_library(contents: String) -> Result<StoredFile, String> {
    write_in(export_folder()?, "codeshelf-library", &contents)
}

#[tauri::command]
fn list_backups() -> Result<Vec<StoredFile>, String> {
    let folder = backup_folder()?;
    let mut files: Vec<StoredFile> = std::fs::read_dir(&folder)
        .map_err(|error| error.to_string())?
        .filter_map(|entry| entry.ok())
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("json")))
        .filter_map(|path| describe(&path).ok())
        .collect();
    files.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
    Ok(files)
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|error| format!("Could not read {path}: {error}"))
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<StoredFile, String> {
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        ensure_dir(parent)?;
    }
    std::fs::write(&target, contents).map_err(|error| format!("Could not write {path}: {error}"))?;
    describe(&target)
}

#[tauri::command]
fn delete_file(path: String) -> Result<(), String> {
    std::fs::remove_file(&path).map_err(|error| format!("Could not delete {path}: {error}"))
}

#[tauri::command]
fn app_info(app: AppHandle) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        exe_path: std::env::current_exe()
            .map(|path| path.to_string_lossy().to_string())
            .unwrap_or_default(),
        backup_folder: backup_folder()
            .map(|path| path.to_string_lossy().to_string())
            .unwrap_or_default(),
        export_folder: export_folder()
            .map(|path| path.to_string_lossy().to_string())
            .unwrap_or_default(),
    }
}

// ----------------------------------------------------------------------------
// Updates
// ----------------------------------------------------------------------------

/// Token from Settings → Updates wins; the CODESHELF_GITHUB_TOKEN environment
/// variable remains as a fallback for scripted or managed deployments.
fn resolve_github_token(state: &RuntimeState) -> Option<String> {
    if let Ok(guard) = state.github_token.lock() {
        if let Some(token) = guard.as_ref() {
            let trimmed = token.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    std::env::var("CODESHELF_GITHUB_TOKEN")
        .ok()
        .filter(|token| !token.trim().is_empty())
}

#[cfg(windows)]
fn curl_binary() -> PathBuf {
    let system = PathBuf::from(r"C:\Windows\System32\curl.exe");
    if system.is_file() {
        return system;
    }
    PathBuf::from("curl.exe")
}

fn curl_json(url: &str, token: Option<&str>) -> Result<String, String> {
    let mut command = Command::new(curl_binary());
    command.args(["--silent", "--show-error", "--fail", "--location", "--max-time", "25"]);
    command.args(["-H", "Accept: application/vnd.github+json"]);
    command.args(["-H", "User-Agent: CodeShelf"]);
    if let Some(token) = token {
        command.args(["-H", &format!("Authorization: Bearer {token}")]);
    }
    command.arg(url);
    let output = command.output().map_err(|error| format!("Could not run curl: {error}"))?;
    if !output.status.success() {
        let message = String::from_utf8_lossy(&output.stderr).trim().to_string();
        // Stable codes so the interface can show a localized explanation.
        return Err(if message.contains("404") {
            "update-not-found".to_string()
        } else if message.contains(" 401") || message.contains(" 403") {
            "update-unauthorized".to_string()
        } else if message.is_empty() {
            "update-unreachable".to_string()
        } else {
            message
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

fn parse_version(value: &str) -> Vec<u64> {
    value
        .trim_start_matches(['v', 'V'])
        .split(['-', '+'])
        .next()
        .unwrap_or("")
        .split('.')
        .map(|part| part.parse::<u64>().unwrap_or(0))
        .collect()
}

fn is_newer(latest: &str, current: &str) -> bool {
    let mut left = parse_version(latest);
    let mut right = parse_version(current);
    left.resize(3, 0);
    right.resize(3, 0);
    left > right
}

#[tauri::command]
async fn check_update(app: AppHandle, state: tauri::State<'_, Arc<RuntimeState>>) -> Result<UpdateInfo, String> {
    let current = app.package_info().version.to_string();
    let token = resolve_github_token(&state);
    let body = curl_json(
        &format!("https://api.github.com/repos/{UPDATE_REPO}/releases/latest"),
        token.as_deref(),
    )?;
    let release: serde_json::Value =
        serde_json::from_str(&body).map_err(|error| format!("Unexpected update response: {error}"))?;
    let tag = release
        .get("tag_name")
        .and_then(|value| value.as_str())
        .unwrap_or_default()
        .to_string();
    if tag.is_empty() {
        return Err("The latest release has no version tag".to_string());
    }
    let assets = release
        .get("assets")
        .and_then(|value| value.as_array())
        .cloned()
        .unwrap_or_default();
    let asset = assets
        .iter()
        .find(|asset| {
            asset
                .get("name")
                .and_then(|value| value.as_str())
                .is_some_and(|name| name.to_ascii_lowercase().ends_with(".exe"))
        })
        .or_else(|| assets.first());
    let asset_name = asset
        .and_then(|value| value.get("name"))
        .and_then(|value| value.as_str())
        .unwrap_or_default()
        .to_string();
    let asset_url = asset
        .and_then(|value| value.get("browser_download_url"))
        .and_then(|value| value.as_str())
        .unwrap_or_default()
        .to_string();
    let asset_size = asset
        .and_then(|value| value.get("size"))
        .and_then(|value| value.as_u64())
        .unwrap_or_default();
    let asset_id = asset
        .and_then(|value| value.get("id"))
        .and_then(|value| value.as_u64())
        .unwrap_or_default();
    Ok(UpdateInfo {
        available: is_newer(&tag, &current),
        current,
        latest: tag,
        notes: release
            .get("body")
            .and_then(|value| value.as_str())
            .unwrap_or_default()
            .to_string(),
        published_at: release
            .get("published_at")
            .and_then(|value| value.as_str())
            .unwrap_or_default()
            .to_string(),
        asset_name,
        asset_url,
        asset_id,
        asset_size,
        page_url: release
            .get("html_url")
            .and_then(|value| value.as_str())
            .unwrap_or_default()
            .to_string(),
    })
}

#[tauri::command]
async fn download_update(
    app: AppHandle,
    state: tauri::State<'_, Arc<RuntimeState>>,
    url: String,
    asset_id: u64,
    file_name: String,
    size: u64,
) -> Result<String, String> {
    let folder = std::env::temp_dir().join("codeshelf-update");
    ensure_dir(&folder)?;
    let safe_name = if file_name.to_ascii_lowercase().ends_with(".exe") {
        file_name
    } else {
        "CodeShelf-Portable.exe".to_string()
    };
    let target = folder.join(safe_name);
    let _ = std::fs::remove_file(&target);

    let mut command = Command::new(curl_binary());
    command.args(["--silent", "--show-error", "--fail", "--location", "--retry", "2"]);
    command.args(["-H", "User-Agent: CodeShelf"]);
    command.args(["-H", "Accept: application/octet-stream"]);
    let token = resolve_github_token(&state);
    if let Some(token) = token.as_deref() {
        command.args(["-H", &format!("Authorization: Bearer {token}")]);
    }
    // Private repositories answer 404 on the web "browser_download_url"; the
    // REST asset endpoint with Accept: application/octet-stream redirects to a
    // signed download URL that works with an access token (and also for public
    // repositories, anonymously). Fall back to the plain URL if no id is known.
    let source = if asset_id > 0 {
        format!("https://api.github.com/repos/{UPDATE_REPO}/releases/assets/{asset_id}")
    } else {
        url
    };
    command.arg("-o").arg(&target).arg(&source);
    let mut child = command.spawn().map_err(|error| format!("Could not run curl: {error}"))?;

    let progress_app = app.clone();
    loop {
        if let Ok(Some(status)) = child.try_wait() {
            if !status.success() {
                let _ = std::fs::remove_file(&target);
                return Err("update-download-failed".to_string());
            }
            break;
        }
        let received = std::fs::metadata(&target).map(|meta| meta.len()).unwrap_or(0);
        let _ = progress_app.emit_to(
            MAIN_WINDOW,
            "update-progress",
            UpdateProgress {
                received,
                total: size,
                done: false,
            },
        );
        std::thread::sleep(Duration::from_millis(220));
    }

    let received = std::fs::metadata(&target).map(|meta| meta.len()).unwrap_or(0);
    let _ = app.emit_to(
        MAIN_WINDOW,
        "update-progress",
        UpdateProgress {
            received,
            total: if size == 0 { received } else { size },
            done: true,
        },
    );
    if received == 0 || (size > 0 && received != size) {
        let _ = std::fs::remove_file(&target);
        return Err("update-download-failed".to_string());
    }
    Ok(target.to_string_lossy().to_string())
}

#[cfg(windows)]
fn run_hidden(program: &str, args: &[String]) -> std::io::Result<std::process::Child> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const DETACHED_PROCESS: u32 = 0x0000_0008;
    Command::new(program)
        .args(args)
        .creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS)
        .spawn()
}

/// Replaces the running executable with the downloaded one. Windows keeps a lock
/// on a running image, so a small detached script waits for this process to exit,
/// swaps the file and starts the new build.
#[tauri::command]
fn apply_update(app: AppHandle, path: String) -> Result<(), String> {
    let current = std::env::current_exe().map_err(|error| error.to_string())?;
    let pid = std::process::id();
    let script = std::env::temp_dir().join("codeshelf-apply-update.cmd");
    let contents = format!(
        "@echo off\r\n\
setlocal enableextensions\r\n\
set \"CS_PID={pid}\"\r\n\
set \"CS_TARGET={target}\"\r\n\
set \"CS_SOURCE={source}\"\r\n\
set /a CS_WAIT=0\r\n\
:wait\r\n\
tasklist /FI \"PID eq %CS_PID%\" 2>nul | find \"%CS_PID%\" >nul\r\n\
if not errorlevel 1 (\r\n\
  set /a CS_WAIT+=1\r\n\
  if %CS_WAIT% GEQ 240 goto force\r\n\
  ping -n 2 127.0.0.1 >nul\r\n\
  goto wait\r\n\
)\r\n\
:force\r\n\
if exist \"%CS_TARGET%.old\" del /f /q \"%CS_TARGET%.old\" >nul 2>&1\r\n\
move /y \"%CS_TARGET%\" \"%CS_TARGET%.old\" >nul 2>&1\r\n\
move /y \"%CS_SOURCE%\" \"%CS_TARGET%\" >nul 2>&1\r\n\
start \"\" \"%CS_TARGET%\"\r\n\
del \"%~f0\"\r\n",
        pid = pid,
        target = current.display(),
        source = path,
    );
    std::fs::write(&script, contents).map_err(|error| format!("Could not stage the update: {error}"))?;
    run_hidden("cmd", &[ "/c".to_string(), "start".to_string(), "".to_string(), "/min".to_string(), script.to_string_lossy().to_string() ])
        .map_err(|error| format!("Could not start the updater: {error}"))?;

    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(320));
        handle.exit(0);
    });
    Ok(())
}

// ----------------------------------------------------------------------------
// Commands used by the webview
// ----------------------------------------------------------------------------

#[tauri::command]
fn hotkey_status(state: tauri::State<Arc<RuntimeState>>) -> HotkeyStatus {
    state.hotkeys()
}

/// Kept for backwards compatibility with older frontends.
#[tauri::command]
fn global_hotkey_available(state: tauri::State<Arc<RuntimeState>>) -> bool {
    state.quick_search_hotkey.load(Ordering::Relaxed)
}

#[tauri::command]
fn show_quick_search(app: AppHandle) -> Result<(), String> {
    toggle_quick_search(&app)
}

#[tauri::command]
fn hide_quick_search(app: AppHandle) -> Result<(), String> {
    let search = app
        .get_webview_window(QUICK_SEARCH_WINDOW)
        .ok_or("The quick search window is unavailable")?;
    search.hide().map_err(|error| error.to_string())
}

#[tauri::command]
fn open_snippet(app: AppHandle, id: String) -> Result<(), String> {
    app.emit_to(MAIN_WINDOW, "open-snippet", id)
        .map_err(|error| error.to_string())?;
    show_main_window(&app)?;
    hide_quick_search(app)
}

#[tauri::command]
fn window_ready(app: AppHandle, window: WebviewWindow, state: tauri::State<Arc<RuntimeState>>) {
    match window.label() {
        MAIN_WINDOW => {
            state.main_ready.store(true, Ordering::Relaxed);
            let _ = app.emit_to(MAIN_WINDOW, "hotkeys-changed", state.hotkeys());
        }
        QUICK_SEARCH_WINDOW => {
            state.quick_search_ready.store(true, Ordering::Relaxed);
            if window.is_visible().unwrap_or(false) {
                let _ = app.emit_to(QUICK_SEARCH_WINDOW, "quick-search-open", ());
            }
        }
        _ => {}
    }
}

#[tauri::command]
fn take_pending_new_snippet(state: tauri::State<Arc<RuntimeState>>) -> bool {
    state.pending_new_snippet.swap(false, Ordering::SeqCst)
}

/// Re-labels the tray menu when the interface language changes.
#[tauri::command]
fn set_language(app: AppHandle, state: tauri::State<Arc<RuntimeState>>, lang: String) {
    let chinese = lang.to_lowercase().starts_with("zh");
    state.chinese.store(chinese, Ordering::Relaxed);
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let runtime: &RuntimeState = &state;
        if let Ok(menu) = tray_menu(&app, runtime) {
            let _ = tray.set_menu(Some(menu));
        }
        let _ = tray.set_tooltip(Some(tray_tooltip(chinese)));
    }
}

/// Stores (or clears, with an empty string) the GitHub token used for update
/// checks and downloads against a private repository. The value is kept in
/// memory only; the interface persists it locally and re-sends it on start.
#[tauri::command]
fn set_github_token(state: tauri::State<Arc<RuntimeState>>, token: String) {
    let trimmed = token.trim().to_string();
    if let Ok(mut guard) = state.github_token.lock() {
        *guard = if trimmed.is_empty() { None } else { Some(trimmed) };
    }
}

#[cfg(windows)]
fn spawn_reveal(target: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    Command::new("explorer.exe")
        .arg(format!("/select,{}", target.display()))
        .creation_flags(0x0800_0000)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[cfg(not(windows))]
fn spawn_reveal(_target: &Path) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
fn reveal_in_folder(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("{path} does not exist"));
    }
    spawn_reveal(&target)
}

// ----------------------------------------------------------------------------
// Security code
// ----------------------------------------------------------------------------

#[tauri::command]
fn security_status(state: tauri::State<'_, SecurityState>) -> SecurityStatus {
    state.status()
}

#[tauri::command]
fn security_enable(
    state: tauri::State<'_, SecurityState>,
    code: String,
    hint: String,
    library: String,
) -> Result<SecurityStatus, String> {
    state.enable(&code, &hint, &library)
}

#[tauri::command]
fn security_unlock(state: tauri::State<'_, SecurityState>, code: String) -> UnlockOutcome {
    state.unlock(&code)
}

#[tauri::command]
fn security_lock(app: AppHandle, state: tauri::State<'_, SecurityState>) -> SecurityStatus {
    state.lock();
    let _ = app.emit_to(MAIN_WINDOW, "security-locked", ());
    state.status()
}

#[tauri::command]
fn security_change(
    state: tauri::State<'_, SecurityState>,
    current: String,
    next: String,
    hint: String,
    library: String,
) -> Result<SecurityStatus, String> {
    state.change(&current, &next, &hint, &library)
}

#[tauri::command]
fn security_disable(state: tauri::State<'_, SecurityState>, code: String) -> Result<SecurityStatus, String> {
    state.disable(&code)
}

#[tauri::command]
fn vault_load(state: tauri::State<'_, SecurityState>) -> Result<String, String> {
    state.vault_load()
}

#[tauri::command]
fn vault_save(state: tauri::State<'_, SecurityState>, library: String) -> Result<(), String> {
    state.vault_save(&library)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let state = Arc::new(RuntimeState::default());
            app.manage(state.clone());

            let security_dir = app
                .path()
                .app_local_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("codeshelf"));
            app.manage(SecurityState::open(security_dir));

            #[cfg(windows)]
            spawn_hotkey_listener(app.handle().clone(), state.clone());

            if let Err(error) = create_tray(app.handle(), &state) {
                eprintln!("Could not create the CodeShelf tray icon: {error}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if window.label() == MAIN_WINDOW && window.app_handle().tray_by_id(TRAY_ID).is_none() {
                    window.app_handle().exit(0);
                } else {
                    let _ = window.hide();
                    if window.label() == MAIN_WINDOW {
                        // Closing the main window puts CodeShelf in the tray; lock it
                        // so reopening always asks for the security code again.
                        let handle = window.app_handle();
                        handle.state::<SecurityState>().lock();
                        let _ = handle.emit_to(MAIN_WINDOW, "security-locked", ());
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            hotkey_status,
            global_hotkey_available,
            security_status,
            security_enable,
            security_unlock,
            security_lock,
            security_change,
            security_disable,
            vault_load,
            vault_save,
            show_quick_search,
            hide_quick_search,
            open_snippet,
            window_ready,
            take_pending_new_snippet,
            set_language,
            set_github_token,
            reveal_in_folder,
            app_info,
            backup_library,
            export_library,
            list_backups,
            read_text_file,
            write_text_file,
            delete_file,
            check_update,
            download_update,
            apply_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running CodeShelf");
}
