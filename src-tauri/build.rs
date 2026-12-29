use tauri_build::{AppManifest, Attributes};

const COMMANDS: &[&str] = &[
    "academic_load_file",
    "academic_refresh",
    "app_get_version",
    "i18n_set_lang",
    "logger_log",
    "schedule_cookies_exists",
    "schedule_load_file",
    "ui_ready",
    "widget_hide",
    "widget_login",
    "widget_quit",
    "widget_refresh",
    "window_resize_height",
];

fn main() {
    tauri_build::try_build(Attributes::new().app_manifest(AppManifest::new().commands(COMMANDS)))
        .expect("failed to run tauri-build");
}
