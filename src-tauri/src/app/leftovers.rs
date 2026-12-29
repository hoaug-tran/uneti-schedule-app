use std::{env, fs, path::Path, time::Duration};

use tauri::{
    AppHandle,
    async_runtime::{spawn, spawn_blocking},
};
use tokio::time;

use crate::{core::logger, electron};

const INSTALLER_EXIT_TIME: Duration = Duration::from_secs(20);
const INSTALLER_DIR_MARK: &str = "-updater-";

pub fn remove_later(app: &AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    let app_name = app.package_info().name.clone();
    spawn(async move {
        time::sleep(INSTALLER_EXIT_TIME).await;
        let _ = spawn_blocking(move || {
            remove_installers(&env::temp_dir(), &app_name);
            if let Err(error) = electron::remove_update_cache() {
                logger::warn(format!("[cleanup] the old update cache was kept: {error}"));
            }
        })
        .await;
    });
}

fn remove_installers(dir: &Path, app_name: &str) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if !is_installer_dir(&entry.file_name().to_string_lossy(), app_name) {
            continue;
        }
        if let Err(error) = fs::remove_dir_all(entry.path()) {
            logger::warn(format!("[cleanup] an old installer was kept: {error}"));
        }
    }
}

fn is_installer_dir(name: &str, app_name: &str) -> bool {
    name.strip_prefix(app_name)
        .and_then(|rest| rest.strip_prefix('-'))
        .and_then(|rest| rest.split_once(INSTALLER_DIR_MARK))
        .is_some_and(|(version, _)| version.starts_with(|first: char| first.is_ascii_digit()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::TempDir;

    #[test]
    fn removes_only_installers_of_this_app() {
        let dir = TempDir::new();
        let names = [
            "Widget-2.0.1-updater-aB3xYz",
            "Widget-notes",
            "Widget-my-updater-notes",
            "Other-2.0.1-updater-aB3xYz",
        ];
        for name in names {
            fs::create_dir_all(dir.path().join(name)).unwrap();
            fs::write(dir.path().join(name).join("setup.exe"), "x").unwrap();
        }
        remove_installers(dir.path(), "Widget");
        let kept: Vec<bool> = names
            .iter()
            .map(|name| dir.path().join(name).exists())
            .collect();
        assert_eq!(kept, [false, true, true, true]);
    }
}
