use std::{thread, time::Duration};

use serde_json::{Value, json};
use tauri::{
    AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent,
    webview::{Color, NewWindowResponse, PlatformWebview},
};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Settings3, ICoreWebView2Settings4, ICoreWebView2Settings6,
};
use windows::{
    Win32::{
        Graphics::Dwm::{DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmSetWindowAttribute},
        UI::WindowsAndMessaging::GetForegroundWindow,
    },
    core::Interface,
};

use crate::debug_env;

pub const MAIN: &str = "main";

const APP_HOST: &str = "tauri.localhost";
const BACKGROUND: Color = Color(0x14, 0x14, 0x14, 0xff);
const WIDTH: f64 = 800.0;
const HEIGHT: f64 = 610.0;
const MAX_REQUESTED_HEIGHT: f64 = 10_000.0;
const BLUR_HIDE_DELAY: Duration = Duration::from_millis(150);
const PROFILE_RELEASE_ATTEMPTS: u32 = 40;
const PROFILE_RELEASE_INTERVAL: Duration = Duration::from_millis(250);
const WRY_DEFAULT_BROWSER_ARGS: &str =
    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

pub fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(MAIN)
}

pub fn create_main(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let window = build_once_profile_is_released(app)?;
    window.with_webview(disable_browser_features)?;
    round_corners(&window);
    watch_window_events(&window);
    show(app);
    Ok(window)
}

fn build_once_profile_is_released(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    for _ in 0..PROFILE_RELEASE_ATTEMPTS {
        if let Ok(window) = build_main(app) {
            return Ok(window);
        }
        thread::sleep(PROFILE_RELEASE_INTERVAL);
    }
    build_main(app)
}

fn build_main(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()))
        .title("Lịch học UNETI")
        .inner_size(WIDTH, HEIGHT)
        .decorations(false)
        .shadow(true)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .background_color(BACKGROUND)
        .zoom_hotkeys_enabled(false)
        .devtools(cfg!(debug_assertions))
        .on_navigation(|url| url.host_str() == Some(APP_HOST))
        .on_new_window(|_, _| NewWindowResponse::Deny);
    match debug_env::var("UNETI_CDP_PORT") {
        Some(port) => builder
            .additional_browser_args(&format!(
                "{WRY_DEFAULT_BROWSER_ARGS} --remote-debugging-port={port}"
            ))
            .build(),
        None => builder.build(),
    }
}

fn watch_window_events(window: &WebviewWindow) {
    let main = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = main.hide();
        }
        WindowEvent::Focused(false) => hide_after_blur(main.clone()),
        _ => {}
    });
}

fn hide_after_blur(window: WebviewWindow) {
    if debug_env::var("UNETI_KEEP_OPEN").is_some() {
        return;
    }
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(BLUR_HIDE_DELAY).await;
        if !is_foreground(&window) {
            let _ = window.hide();
        }
    });
}

fn is_foreground(window: &WebviewWindow) -> bool {
    window
        .hwnd()
        .is_ok_and(|hwnd| unsafe { GetForegroundWindow() } == hwnd)
}

pub fn show(app: &AppHandle) {
    let Some(window) = main_window(app) else {
        return;
    };
    if let Some(monitor) = monitor_at_cursor(app) {
        let _ = center_on(&window, &monitor);
    }
    let _ = window.show();
    let _ = window.set_focus();
}

fn monitor_at_cursor(app: &AppHandle) -> Option<Monitor> {
    app.cursor_position()
        .and_then(|cursor| app.monitor_from_point(cursor.x, cursor.y))
        .ok()
        .flatten()
        .or_else(|| app.primary_monitor().ok().flatten())
}

fn center_on(window: &WebviewWindow, monitor: &Monitor) -> tauri::Result<()> {
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    window.set_position(area.position)?;
    window.set_size(PhysicalSize::new(
        (WIDTH * scale).min(area.size.width.into()),
        (HEIGHT * scale).min(area.size.height.into()),
    ))?;
    let frame = window.outer_size()?;
    window.set_position(PhysicalPosition::new(
        centered(area.position.x, area.size.width, frame.width),
        centered(area.position.y, area.size.height, frame.height),
    ))
}

fn centered(start: i32, available: u32, size: u32) -> i32 {
    start + (available as i32 - size as i32) / 2
}

#[tauri::command]
pub fn window_resize_height(window: WebviewWindow, height: f64) -> Result<Value, String> {
    if !(1.0..=MAX_REQUESTED_HEIGHT).contains(&height) {
        return Err("Invalid window height".into());
    }
    let height = HEIGHT.min(available_height(&window));
    window
        .set_size(LogicalSize::new(WIDTH, height))
        .map_err(|error| error.to_string())?;
    Ok(json!({ "ok": true, "height": height }))
}

fn available_height(window: &WebviewWindow) -> f64 {
    window
        .current_monitor()
        .ok()
        .flatten()
        .map_or(HEIGHT, |monitor| {
            f64::from(monitor.work_area().size.height) / monitor.scale_factor()
        })
}

fn disable_browser_features(webview: PlatformWebview) {
    if let Err(error) = unsafe { apply_locked_settings(&webview) } {
        eprintln!("[window] WebView2 settings failed: {error}");
    }
}

unsafe fn apply_locked_settings(webview: &PlatformWebview) -> windows::core::Result<()> {
    unsafe {
        let settings = webview.controller().CoreWebView2()?.Settings()?;
        settings.SetAreDefaultContextMenusEnabled(false)?;
        settings.SetIsStatusBarEnabled(false)?;
        settings
            .cast::<ICoreWebView2Settings3>()?
            .SetAreBrowserAcceleratorKeysEnabled(false)?;
        let autofill = settings.cast::<ICoreWebView2Settings4>()?;
        autofill.SetIsPasswordAutosaveEnabled(false)?;
        autofill.SetIsGeneralAutofillEnabled(false)?;
        settings
            .cast::<ICoreWebView2Settings6>()?
            .SetIsSwipeNavigationEnabled(false)
    }
}

fn round_corners(window: &WebviewWindow) {
    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let preference = DWMWCP_ROUND;
    let _ = unsafe {
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            (&raw const preference).cast(),
            size_of_val(&preference) as u32,
        )
    };
}
