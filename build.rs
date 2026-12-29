use tauri_build::{AppManifest, Attributes};

const COMMANDS: &[&str] = &[
    "academic_load_file",
    "academic_refresh",
    "ai_abort",
    "ai_ask",
    "ai_clear",
    "ai_clear_threads",
    "ai_configure",
    "ai_delete_thread",
    "ai_health",
    "ai_list_threads",
    "ai_load_thread",
    "ai_ping",
    "ai_settings",
    "app_check_update",
    "app_confirm_install",
    "app_get_version",
    "app_install_update",
    "app_open_external",
    "gpa_custom_plan",
    "gpa_plan",
    "gpa_simulate",
    "i18n_set_lang",
    "logger_log",
    "schedule_cookies_exists",
    "schedule_load_file",
    "ui_ready",
    "widget_fetch_week",
    "widget_hide",
    "widget_login",
    "widget_logout",
    "widget_quit",
    "widget_refresh",
    "window_resize_height",
];

fn main() {
    tauri_build::try_build(Attributes::new().app_manifest(AppManifest::new().commands(COMMANDS)))
        .expect("failed to run tauri-build");
}
