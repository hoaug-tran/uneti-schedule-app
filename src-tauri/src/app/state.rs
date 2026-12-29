use tauri::{AppHandle, Manager, State};

use super::{account::AccountFlow, paths::Paths, updater::Updates};
use crate::{storage::settings::Settings, uneti::Uneti};

pub struct AppState {
    pub settings: Settings,
    pub uneti: Uneti,
    pub account: AccountFlow,
    pub updates: Updates,
}

impl AppState {
    pub fn open(paths: &Paths) -> Self {
        Self {
            settings: Settings::open(paths.settings.clone()),
            uneti: Uneti::open(&paths.store),
            account: AccountFlow::default(),
            updates: Updates::default(),
        }
    }
}

pub fn state(app: &AppHandle) -> State<'_, AppState> {
    app.state()
}
