mod core;
mod debug_env;
mod gpa;
mod spike;
mod storage;
mod uneti;
mod window;

#[cfg(test)]
mod golden;
#[cfg(test)]
mod testing;

use tauri::{App, AppHandle, RunEvent, generate_context, generate_handler};

pub const APP_ID: &str = "com.hoaug.uneti.schedule";

pub fn run() {
    build_app().run(keep_running_without_windows);
}

fn build_app() -> App {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            window::show(app);
        }))
        .invoke_handler(generate_handler![
            spike::academic_load_file,
            spike::academic_refresh,
            spike::app_get_version,
            spike::i18n_set_lang,
            spike::logger_log,
            spike::schedule_cookies_exists,
            spike::schedule_load_file,
            spike::ui_ready,
            spike::widget_hide,
            spike::widget_login,
            spike::widget_quit,
            spike::widget_refresh,
            window::window_resize_height,
        ])
        .setup(|app| {
            window::create_main(app.handle())?;
            spike::start(app.handle().clone());
            Ok(())
        })
        .build(generate_context!())
        .expect("failed to build the app")
}

fn keep_running_without_windows(_: &AppHandle, event: RunEvent) {
    if let RunEvent::ExitRequested {
        code: None, api, ..
    } = event
    {
        api.prevent_exit();
    }
}
