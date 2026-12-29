use serde_json::{Value, json};
use tauri::{AppHandle, State, WebviewWindow};

use crate::{
    app::{account, notifications, state::AppState, window},
    core::{error::Result, i18n::t, logger},
    storage::settings::MINIMIZE_HINT_SHOWN,
};

#[tauri::command]
pub fn widget_hide(app: AppHandle, state: State<'_, AppState>) {
    window::hide(&app);
    if state.settings.flag(MINIMIZE_HINT_SHOWN, false) {
        return;
    }
    if let Err(error) = state.settings.set(MINIMIZE_HINT_SHOWN, true) {
        logger::warn(format!("[widget] hint state was not saved: {error}"));
    }
    notifications::show(&app, &t("title"), &t("minimizedNotification"));
}

#[tauri::command]
pub fn widget_quit(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
pub async fn widget_login(app: AppHandle) -> Result<()> {
    account::login(app).await
}

#[tauri::command]
pub async fn widget_logout(app: AppHandle) -> Result<Value> {
    account::logout(app).await?;
    Ok(json!({ "success": true }))
}

#[tauri::command]
pub fn window_resize_height(window: WebviewWindow, height: f64) -> Result<Value> {
    let height = window::fit_height(&window, height)?;
    Ok(json!({ "ok": true, "height": height }))
}
