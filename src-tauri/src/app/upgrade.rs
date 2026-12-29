use tauri::{AppHandle, async_runtime::spawn_blocking};

use super::{
    paths::Paths,
    state::{AppState, state},
};
use crate::{
    core::{error::Result, logger},
    electron::{self, Destination, OldApp, Profile, remove_update_cache},
    storage::settings::LAST_APP_VERSION,
};

pub fn run(app: &AppHandle, paths: &Paths) {
    let Some(profile) = Profile::installed() else {
        return;
    };
    let state = state(app);
    let destination = Destination {
        settings: &state.settings,
        uneti: &state.uneti,
        store: &paths.store,
        chats: &paths.chats,
    };
    if let Err(error) = electron::import(&profile, &destination) {
        logger::error(format!("[import] will be tried again: {error}"));
        return;
    }
    let app = app.clone();
    spawn_blocking(move || {
        if let Err(error) = remove_old_app(&app, &profile) {
            logger::warn(format!("[import] some old files were kept: {error}"));
        }
    });
}

fn remove_old_app(app: &AppHandle, profile: &Profile) -> Result<()> {
    let state = state(app);
    let version = app.package_info().version.to_string();
    let old_app = OldApp::find();
    if old_app.is_none() && is_updated(&state, &version) {
        profile.erase()?;
    }
    state.settings.set(LAST_APP_VERSION, version)?;
    if let Some(old_app) = old_app {
        old_app.uninstall(&state.settings)?;
    }
    remove_update_cache()
}

fn is_updated(state: &AppState, version: &str) -> bool {
    state
        .settings
        .get(LAST_APP_VERSION)
        .as_str()
        .is_some_and(|last| last != version)
}

pub fn erase_old_profile() -> Result<()> {
    Profile::installed().map_or(Ok(()), |profile| profile.erase())
}
