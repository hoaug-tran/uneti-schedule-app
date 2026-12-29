use std::sync::Arc;

use tray_icon::{
    Icon, MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent,
    menu::{CheckMenuItem, IsMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu},
};

use super::{
    APP_NAME, account, autostart,
    backend::{Backend, Event},
};
use crate::{
    core::{
        config::{CONTACT_EMAIL, REPOSITORY_URL},
        error::{Error, Result},
        i18n::t,
        logger,
        runtime::spawn,
        shell,
    },
    storage::settings::AUTO_UPDATE,
};

const ICON_RESOURCE: u16 = 1;
const DEVELOPER: &str = "Trần Kính Hoàng (hoaug)";
const REPOSITORY_NAME: &str = "uneti-schedule-app";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Command {
    ToggleAutostart,
    ToggleAutoUpdate,
    ClearSchedule,
    ClearUserData,
    ViewLogs,
    OpenRepository,
    SendEmail,
    Exit,
}

const COMMANDS: [(Command, &str); 8] = [
    (Command::ToggleAutostart, "toggle-autostart"),
    (Command::ToggleAutoUpdate, "toggle-auto-update"),
    (Command::ClearSchedule, "clear-schedule"),
    (Command::ClearUserData, "clear-user-data"),
    (Command::ViewLogs, "view-logs"),
    (Command::OpenRepository, "open-repository"),
    (Command::SendEmail, "send-email"),
    (Command::Exit, "exit"),
];

impl Command {
    fn id(self) -> &'static str {
        COMMANDS
            .iter()
            .find(|(command, _)| *command == self)
            .map_or("", |(_, id)| id)
    }

    fn parse(id: &str) -> Option<Self> {
        COMMANDS
            .iter()
            .find(|(_, name)| *name == id)
            .map(|(command, _)| *command)
    }

    pub fn run(self, backend: &Backend) {
        let settings = &backend.settings;
        let result = match self {
            Self::ToggleAutostart => {
                autostart::set_enabled(settings, !autostart::is_enabled(settings))
            }
            Self::ToggleAutoUpdate => settings.set(AUTO_UPDATE, !settings.flag(AUTO_UPDATE, true)),
            Self::ClearSchedule => backend
                .uneti
                .schedule
                .store
                .clear()
                .inspect(|()| backend.send(Event::Reload)),
            Self::ClearUserData => {
                spawn(account::logout(backend.clone()));
                Ok(())
            }
            Self::ViewLogs => {
                logger::current_file().map_or(Ok(()), |file| shell::open(&file.to_string_lossy()))
            }
            Self::OpenRepository => shell::open(REPOSITORY_URL),
            Self::SendEmail => shell::open(&format!("mailto:{CONTACT_EMAIL}")),
            Self::Exit => Ok(()),
        };
        if let Err(error) = result {
            logger::error(format!("[tray] {} failed: {error}", self.id()));
        }
    }
}

pub struct Tray(TrayIcon);

impl Tray {
    pub fn create(backend: &Backend) -> Result<Self> {
        let sender = backend.clone();
        MenuEvent::set_event_handler(Some(Arc::new(move |event: MenuEvent| {
            if let Some(command) = Command::parse(event.id().as_ref()) {
                sender.send(Event::Tray(command));
            }
        })));
        let sender = backend.clone();
        TrayIconEvent::set_event_handler(Some(move |event| {
            if is_left_click(&event) {
                sender.send(Event::ToggleWindow);
            }
        }));
        let mut tray = TrayIconBuilder::new()
            .with_tooltip(APP_NAME)
            .with_menu(Box::new(build_menu(backend)?))
            .with_menu_on_left_click(false);
        if let Ok(icon) = Icon::from_resource(ICON_RESOURCE, None) {
            tray = tray.with_icon(icon);
        }
        tray.build().map(Self).map_err(failed)
    }

    pub fn refresh(&self, backend: &Backend) {
        match build_menu(backend) {
            Ok(menu) => self.0.set_menu(Some(Box::new(menu))),
            Err(error) => logger::warn(format!("[tray] menu was not updated: {error}")),
        }
    }
}

fn is_left_click(event: &TrayIconEvent) -> bool {
    matches!(
        event,
        TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        }
    )
}

fn failed(error: impl ToString) -> Error {
    Error::new(error.to_string())
}

fn build_menu(backend: &Backend) -> Result<Menu> {
    let settings = &backend.settings;
    let action =
        |command: Command, label: String| MenuItem::with_id(command.id(), label, true, None);
    let toggle = |command: Command, label: String, is_on: bool| {
        CheckMenuItem::with_id(command.id(), label, true, is_on, None)
    };
    let label = |text: String| MenuItem::new(text, false, None);
    let separator = PredefinedMenuItem::separator;

    let about: [&dyn IsMenuItem; 5] = [
        &label(t("aboutTitle")),
        &separator(),
        &label(format!("{}: {DEVELOPER}", t("aboutDeveloper"))),
        &action(
            Command::OpenRepository,
            format!("{}: {REPOSITORY_NAME}", t("aboutGitHub")),
        ),
        &action(
            Command::SendEmail,
            format!("{}: {CONTACT_EMAIL}", t("aboutEmail")),
        ),
    ];
    Menu::with_items(&[
        &toggle(
            Command::ToggleAutostart,
            t("trayStartWithWindows"),
            autostart::is_enabled(settings),
        ),
        &separator(),
        &action(Command::ClearSchedule, t("trayClearSchedule")),
        &action(Command::ClearUserData, t("trayClearUserData")),
        &action(Command::ViewLogs, t("trayViewLogs")),
        &Submenu::with_items(t("trayAbout"), true, &about).map_err(failed)?,
        &separator(),
        &toggle(
            Command::ToggleAutoUpdate,
            t("trayAutoUpdate"),
            settings.flag(AUTO_UPDATE, true),
        ),
        &separator(),
        &action(Command::Exit, t("trayExit")),
    ])
    .map_err(failed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn menu_ids_lead_back_to_their_commands() {
        for (command, id) in COMMANDS {
            assert_eq!(command.id(), id);
            assert_eq!(Command::parse(id), Some(command));
        }
        assert_eq!(Command::parse("unknown"), None);
    }
}
