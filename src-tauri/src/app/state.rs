use std::sync::Arc;

use tauri::{AppHandle, Manager, State};

use super::{account::AccountFlow, paths::Paths, updater::Updates};
use crate::{ai::Assistant, storage::settings::Settings, uneti::Uneti};

pub struct AppState {
    pub settings: Arc<Settings>,
    pub uneti: Arc<Uneti>,
    pub assistant: Assistant,
    pub account: AccountFlow,
    pub updates: Updates,
}

impl AppState {
    pub fn open(paths: &Paths) -> Self {
        let settings = Arc::new(Settings::open(paths.settings.clone()));
        let uneti = Arc::new(Uneti::open(&paths.store));
        Self {
            assistant: Assistant::new(settings.clone(), uneti.clone(), paths.chats.clone()),
            settings,
            uneti,
            account: AccountFlow::default(),
            updates: Updates::default(),
        }
    }
}

pub fn state(app: &AppHandle) -> State<'_, AppState> {
    app.state()
}
