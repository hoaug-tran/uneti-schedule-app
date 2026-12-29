use std::time::Duration;

use tokio::time;

use crate::{
    core::{
        logger,
        runtime::{spawn, spawn_blocking},
    },
    electron,
};

const INSTALLER_EXIT_TIME: Duration = Duration::from_secs(20);

pub fn remove_later() {
    if cfg!(debug_assertions) {
        return;
    }
    spawn(async {
        time::sleep(INSTALLER_EXIT_TIME).await;
        spawn_blocking(|| {
            if let Err(error) = electron::remove_update_cache() {
                logger::warn(format!("[cleanup] the old update cache was kept: {error}"));
            }
        });
    });
}
