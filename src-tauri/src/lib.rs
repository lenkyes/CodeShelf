use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

const MAIN_WINDOW: &str = "main";
const QUICK_SEARCH_WINDOW: &str = "quick-search";
const TRAY_ID: &str = "codeshelf";

struct HotkeyRegistration(bool);

fn show_main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    let main = app
        .get_webview_window(MAIN_WINDOW)
        .ok_or("CodeShelf's main window is unavailable")?;
    main.unminimize().map_err(|error| error.to_string())?;
    main.show().map_err(|error| error.to_string())?;
    main.set_focus().map_err(|error| error.to_string())?;
    Ok(main)
}

fn show_quick_search_window(app: &AppHandle) -> Result<(), String> {
    let search = app
        .get_webview_window(QUICK_SEARCH_WINDOW)
        .ok_or("The quick search window is unavailable")?;
    search.show().map_err(|error| error.to_string())?;
    search.set_focus().map_err(|error| error.to_string())?;
    // Give keyboard focus to WebView2 as well as its native host window.
    search
        .as_ref()
        .set_focus()
        .map_err(|error| error.to_string())?;
    app.emit_to(QUICK_SEARCH_WINDOW, "quick-search-open", ())
        .map_err(|error| error.to_string())
}

#[cfg(windows)]
fn register_global_hotkey(app: AppHandle) -> bool {
    use std::{ptr::null_mut, sync::mpsc, thread};
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, RegisterHotKey, UnregisterHotKey, VK_Z,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetMessageW, MSG, PM_NOREMOVE, PeekMessageW, WM_HOTKEY,
    };

    const HOTKEY_ID: i32 = 1;
    let (sender, receiver) = mpsc::sync_channel(1);
    let listener = thread::Builder::new()
        .name("codeshelf-global-hotkey".to_owned())
        .spawn(move || {
            let mut message = MSG::default();
            // A thread-level hotkey posts WM_HOTKEY to this thread's own queue.
            let registered = unsafe {
                PeekMessageW(&mut message, null_mut(), 0, 0, PM_NOREMOVE);
                RegisterHotKey(
                    null_mut(),
                    HOTKEY_ID,
                    MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT,
                    u32::from(VK_Z),
                ) != 0
            };
            let _ = sender.send(registered);
            if !registered {
                return;
            }

            while unsafe { GetMessageW(&mut message, null_mut(), 0, 0) } > 0 {
                if message.message != WM_HOTKEY || message.wParam != HOTKEY_ID as usize {
                    continue;
                }
                let handle = app.clone();
                if app
                    .run_on_main_thread(move || {
                        if let Err(error) = show_quick_search_window(&handle) {
                            eprintln!("{error}");
                        }
                    })
                    .is_err()
                {
                    break;
                }
            }
            unsafe { UnregisterHotKey(null_mut(), HOTKEY_ID) };
        });
    listener.is_ok() && receiver.recv().unwrap_or(false)
}

fn create_tray(app: &AppHandle, hotkey_registered: bool) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let open = MenuItem::with_id(app, "open-library", "Open CodeShelf", true, None::<&str>)?;
    let search_label = if hotkey_registered {
        "Quick Search (Ctrl+Shift+Z)"
    } else {
        "Quick Search"
    };
    let search = MenuItem::with_id(app, "quick-search", search_label, true, None::<&str>)?;
    let divider = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit CodeShelf", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &search, &divider, &quit])?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("CodeShelf")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open-library" => {
                let _ = show_main_window(app);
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

#[tauri::command]
fn global_hotkey_available(registration: tauri::State<HotkeyRegistration>) -> bool {
    registration.0
}

#[tauri::command]
fn show_quick_search(app: AppHandle) -> Result<(), String> {
    show_quick_search_window(&app)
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

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            #[cfg(windows)]
            let registered = register_global_hotkey(app.handle().clone());
            #[cfg(not(windows))]
            let registered = false;
            app.manage(HotkeyRegistration(registered));
            if let Err(error) = create_tray(app.handle(), registered) {
                eprintln!("Could not create the CodeShelf tray icon: {error}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if window.label() == MAIN_WINDOW
                    && window.app_handle().tray_by_id(TRAY_ID).is_none()
                {
                    window.app_handle().exit(0);
                } else {
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            global_hotkey_available,
            show_quick_search,
            hide_quick_search,
            open_snippet
        ])
        .run(tauri::generate_context!())
        .expect("error while running CodeShelf");
}
