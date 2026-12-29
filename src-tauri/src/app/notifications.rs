use tauri::AppHandle;
use tauri_winrt_notification::Toast;

use super::window;
use crate::core::{debug_env, logger};

pub fn show(app: &AppHandle, title: &str, body: &str) {
    if debug_env::is_unattended() {
        logger::info(format!("[notifications] {title}: {body}"));
        return;
    }
    let handle = app.clone();
    let result = Toast::new(&app.config().identifier)
        .title(title)
        .text1(body)
        .on_activated(move |_| {
            window::show(&handle);
            Ok(())
        })
        .show();
    if let Err(error) = result {
        logger::warn(format!("[notifications] toast failed: {error}"));
    }
}

pub fn show_when_in_background(app: &AppHandle, title: &str, body: &str) {
    if !window::is_in_front(app) {
        show(app, title, body);
    }
}
