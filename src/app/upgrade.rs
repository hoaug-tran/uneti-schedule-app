use super::{APP_VERSION, backend::Backend};
use crate::{
    core::{error::Result, logger, runtime::spawn_blocking},
    electron::{self, Destination, OldApp, Profile},
    storage::settings::{LAST_APP_VERSION, Settings},
};

pub fn run(backend: &Backend) {
    let Some(profile) = Profile::installed() else {
        return;
    };
    let destination = Destination {
        settings: &backend.settings,
        uneti: &backend.uneti,
        store: &backend.paths.store,
        chats: &backend.paths.chats,
    };
    if let Err(error) = electron::import(&profile, &destination) {
        logger::error(format!("[import] will be tried again: {error}"));
        return;
    }
    let backend = backend.clone();
    spawn_blocking(move || {
        if let Err(error) = remove_old_app(&backend.settings, &profile) {
            logger::warn(format!("[import] some old files were kept: {error}"));
        }
    });
}

fn remove_old_app(settings: &Settings, profile: &Profile) -> Result<()> {
    let old_app = OldApp::find();
    if old_app.is_none() && is_updated(settings) {
        profile.erase()?;
    }
    settings.set(LAST_APP_VERSION, APP_VERSION)?;
    old_app.map_or(Ok(()), |old_app| old_app.uninstall(settings))
}

fn is_updated(settings: &Settings) -> bool {
    settings
        .get(LAST_APP_VERSION)
        .as_str()
        .is_some_and(|last| last != APP_VERSION)
}

pub fn erase_old_profile() -> Result<()> {
    Profile::installed().map_or(Ok(()), |profile| profile.erase())
}
