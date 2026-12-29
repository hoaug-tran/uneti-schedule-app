use serde_json::{Value, json};
use tauri::AppHandle;

use crate::app::updater;

#[tauri::command]
pub async fn app_check_update(app: AppHandle) -> Value {
    match updater::check(&app).await {
        Ok(Some(version)) => json!({ "update": true, "version": version }),
        Ok(None) => json!({ "update": false, "version": app.package_info().version.to_string() }),
        Err(error) => json!({ "error": error }),
    }
}

#[tauri::command]
pub async fn app_install_update(app: AppHandle) -> bool {
    updater::download(&app).await
}

#[tauri::command(async)]
pub fn app_confirm_install(app: AppHandle) -> bool {
    updater::install(&app)
}
