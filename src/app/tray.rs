use tauri::{
    AppHandle, Wry,
    menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

use super::{
    account, autostart,
    events::{self, Event},
    state::state,
    window,
};
use crate::{
    core::{
        config::{CONTACT_EMAIL, REPOSITORY_URL},
        i18n::t,
        logger, shell,
    },
    storage::settings::AUTO_UPDATE,
};

const TRAY_ID: &str = "main";
const TOOLTIP: &str = "UNETI Schedule Widget";
const DEVELOPER: &str = "Trần Kính Hoàng (hoaug)";
const REPOSITORY_NAME: &str = "uneti-schedule-app";

const AUTOSTART: &str = "autostart";
const CLEAR_SCHEDULE: &str = "clear-schedule";
const CLEAR_USER_DATA: &str = "clear-user-data";
const VIEW_LOGS: &str = "view-logs";
const OPEN_REPOSITORY: &str = "open-repository";
const SEND_EMAIL: &str = "send-email";
const AUTO_UPDATES: &str = "auto-updates";
const EXIT: &str = "exit";

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(TOOLTIP)
        .menu(&build_menu(app)?)
        .show_menu_on_left_click(false)
        .on_menu_event(handle_menu)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                window::toggle(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app).map(drop)
}

pub fn refresh_menu(app: &AppHandle) {
    let result = build_menu(app).and_then(|menu| match app.tray_by_id(TRAY_ID) {
        Some(tray) => tray.set_menu(Some(menu)),
        None => Ok(()),
    });
    if let Err(error) = result {
        logger::warn(format!("[tray] menu was not updated: {error}"));
    }
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let settings = &state(app).settings;
    let action = |id: &str, label: String| MenuItem::with_id(app, id, label, true, None::<&str>);
    let label = |text: String| MenuItem::new(app, text, false, None::<&str>);
    let toggle = |id: &str, label: String, checked: bool| {
        CheckMenuItem::with_id(app, id, label, true, checked, None::<&str>)
    };
    let separator = || PredefinedMenuItem::separator(app);
    let about = Submenu::with_items(
        app,
        t("trayAbout"),
        true,
        &[
            &label(t("aboutTitle"))?,
            &separator()?,
            &label(format!("{}: {DEVELOPER}", t("aboutDeveloper")))?,
            &action(
                OPEN_REPOSITORY,
                format!("{}: {REPOSITORY_NAME}", t("aboutGitHub")),
            )?,
            &action(SEND_EMAIL, format!("{}: {CONTACT_EMAIL}", t("aboutEmail")))?,
        ],
    )?;
    Menu::with_items(
        app,
        &[
            &toggle(
                AUTOSTART,
                t("trayStartWithWindows"),
                autostart::is_enabled(settings),
            )?,
            &separator()?,
            &action(CLEAR_SCHEDULE, t("trayClearSchedule"))?,
            &action(CLEAR_USER_DATA, t("trayClearUserData"))?,
            &action(VIEW_LOGS, t("trayViewLogs"))?,
            &about,
            &separator()?,
            &toggle(
                AUTO_UPDATES,
                t("trayAutoUpdate"),
                settings.flag(AUTO_UPDATE, true),
            )?,
            &separator()?,
            &action(EXIT, t("trayExit"))?,
        ],
    )
}

fn handle_menu(app: &AppHandle, event: MenuEvent) {
    let state = state(app);
    let settings = &state.settings;
    let result = match event.id().as_ref() {
        AUTOSTART => autostart::set_enabled(settings, !autostart::is_enabled(settings)),
        AUTO_UPDATES => settings.set(AUTO_UPDATE, !settings.flag(AUTO_UPDATE, true)),
        CLEAR_SCHEDULE => state
            .uneti
            .schedule
            .store
            .clear()
            .inspect(|()| events::notify(app, Event::Reload)),
        CLEAR_USER_DATA => {
            tauri::async_runtime::spawn(account::logout(app.clone()));
            Ok(())
        }
        VIEW_LOGS => {
            logger::current_file().map_or(Ok(()), |file| shell::open(&file.to_string_lossy()))
        }
        OPEN_REPOSITORY => shell::open(REPOSITORY_URL),
        SEND_EMAIL => shell::open(&format!("mailto:{CONTACT_EMAIL}")),
        EXIT => {
            app.exit(0);
            Ok(())
        }
        _ => Ok(()),
    };
    if let Err(error) = result {
        logger::error(format!("[tray] {} failed: {error}", event.id().as_ref()));
    }
    refresh_menu(app);
}
