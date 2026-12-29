mod account;
mod autostart;
mod background;
mod commands;
mod events;
mod external;
mod leftovers;
mod login;
mod notifications;
mod paths;
mod power;
mod reminders;
mod state;
mod tray;
mod updater;
mod upgrade;
mod webview;
mod window;

use tauri::{App, AppHandle, Manager, RunEvent, generate_context, generate_handler};

use self::{paths::Paths, state::AppState};
use crate::core::logger;

pub fn run() {
    build().run(keep_running_without_windows);
}

fn build() -> App {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            window::show(app);
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(generate_handler![
            commands::academic::academic_load_file,
            commands::academic::academic_refresh,
            commands::academic::gpa_custom_plan,
            commands::academic::gpa_plan,
            commands::academic::gpa_simulate,
            commands::ai::ai_abort,
            commands::ai::ai_ask,
            commands::ai::ai_clear,
            commands::ai::ai_clear_threads,
            commands::ai::ai_configure,
            commands::ai::ai_delete_thread,
            commands::ai::ai_health,
            commands::ai::ai_list_threads,
            commands::ai::ai_load_thread,
            commands::ai::ai_ping,
            commands::ai::ai_settings,
            commands::schedule::schedule_cookies_exists,
            commands::schedule::schedule_load_file,
            commands::schedule::widget_fetch_week,
            commands::schedule::widget_refresh,
            commands::system::app_get_version,
            commands::system::app_open_external,
            commands::system::i18n_set_lang,
            commands::system::logger_log,
            commands::system::ui_ready,
            commands::updates::app_check_update,
            commands::updates::app_confirm_install,
            commands::updates::app_install_update,
            commands::widget::widget_hide,
            commands::widget::widget_login,
            commands::widget::widget_logout,
            commands::widget::widget_quit,
            commands::widget::window_resize_height,
        ])
        .setup(|app| Ok(start(app.handle())?))
        .build(generate_context!())
        .expect("failed to build the app")
}

fn start(app: &AppHandle) -> tauri::Result<()> {
    let paths = Paths::resolve(app)?;
    logger::init(paths.logs.clone());
    log_panics();
    logger::info(format!("[app] starting {}", app.package_info().version));
    app.manage(AppState::open(&paths));
    upgrade::run(app, &paths);
    autostart::refresh(&app.state::<AppState>().settings);
    tray::create(app)?;
    window::create_main(app)?;
    background::start(app);
    updater::start_schedule(app);
    leftovers::remove_later(app);
    Ok(())
}

fn log_panics() {
    let print_to_console = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic| {
        logger::error(format!("[panic] {panic}"));
        print_to_console(panic);
    }));
}

fn keep_running_without_windows(_: &AppHandle, event: RunEvent) {
    if let RunEvent::ExitRequested {
        code: None, api, ..
    } = event
    {
        api.prevent_exit();
    }
}
