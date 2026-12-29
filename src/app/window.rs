use std::{thread, time::Duration};

use tauri::{
    AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent,
    webview::{Color, NewWindowResponse},
};
use windows::Win32::{
    Graphics::Dwm::{DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmSetWindowAttribute},
    UI::WindowsAndMessaging::GetForegroundWindow,
};

use super::{state::state, webview};
use crate::{
    core::{
        debug_env,
        error::{Error, Result},
    },
    electron::PENDING_PREFERENCES,
};

pub const MAIN: &str = "main";
pub const BACKGROUND: Color = Color(0x14, 0x14, 0x14, 0xff);

const RESTORE_PREFERENCES: &str = include_str!("restore_preferences.js");
const APP_HOST: &str = "tauri.localhost";
const WIDTH: f64 = 800.0;
const HEIGHT: f64 = 610.0;
const MAX_REQUESTED_HEIGHT: f64 = 10_000.0;
const BLUR_HIDE_DELAY: Duration = Duration::from_millis(150);
const PROFILE_RELEASE_ATTEMPTS: u32 = 40;
const PROFILE_RELEASE_INTERVAL: Duration = Duration::from_millis(250);

pub fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(MAIN)
}

pub fn create_main(app: &AppHandle) -> tauri::Result<()> {
    let window = build_once_profile_is_released(app)?;
    window.with_webview(webview::lock_down)?;
    round_corners(&window);
    watch_events(&window);
    show(app);
    Ok(())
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
    let preferences = state(app).settings.get(PENDING_PREFERENCES);
    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()))
        .initialization_script(format!("{RESTORE_PREFERENCES}({preferences})"))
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
    webview::with_test_profile(builder).build()
}

fn watch_events(window: &WebviewWindow) {
    let main = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            hide_window(&main);
        }
        WindowEvent::Focused(false) => hide_after_blur(main.clone()),
        _ => {}
    });
}

fn hide_after_blur(window: WebviewWindow) {
    if debug_env::is_unattended() {
        return;
    }
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(BLUR_HIDE_DELAY).await;
        if !is_foreground(&window) {
            hide_window(&window);
        }
    });
}

fn is_foreground(window: &WebviewWindow) -> bool {
    window
        .hwnd()
        .is_ok_and(|hwnd| unsafe { GetForegroundWindow() } == hwnd)
}

pub fn is_visible(app: &AppHandle) -> bool {
    main_window(app).is_some_and(|window| window.is_visible().unwrap_or(false))
}

pub fn is_in_front(app: &AppHandle) -> bool {
    main_window(app)
        .is_some_and(|window| window.is_visible().unwrap_or(false) && is_foreground(&window))
}

pub fn hide(app: &AppHandle) {
    if let Some(window) = main_window(app) {
        hide_window(&window);
    }
}

fn hide_window(window: &WebviewWindow) {
    let _ = window.hide();
    webview::set_low_memory(window, true);
}

pub fn show(app: &AppHandle) {
    let Some(window) = main_window(app) else {
        return;
    };
    if let Some(monitor) = monitor_at_cursor(app) {
        let _ = center_on(&window, &monitor);
    }
    webview::set_low_memory(&window, false);
    let _ = window.show();
    let _ = window.set_focus();
}

pub fn toggle(app: &AppHandle) {
    if is_visible(app) {
        hide(app);
    } else {
        show(app);
    }
}

pub fn monitor_at_cursor(app: &AppHandle) -> Option<Monitor> {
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

pub fn centered(start: i32, available: u32, size: u32) -> i32 {
    start + (available as i32 - size as i32) / 2
}

pub fn fit_height(window: &WebviewWindow, requested: f64) -> Result<f64> {
    if !(1.0..=MAX_REQUESTED_HEIGHT).contains(&requested) {
        return Err(Error::new("Invalid window height"));
    }
    let available = window.current_monitor()?.map_or(HEIGHT, |monitor| {
        f64::from(monitor.work_area().size.height) / monitor.scale_factor()
    });
    let height = HEIGHT.min(available);
    window.set_size(LogicalSize::new(WIDTH, height))?;
    Ok(height)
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
