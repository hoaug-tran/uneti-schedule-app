use windows_registry::CURRENT_USER;

use crate::{
    core::{error::Result, logger},
    storage::settings::{OPEN_AT_LOGIN, Settings},
};

const VALUE_NAME: &str = "com.hoaug.uneti.schedule";
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const APPROVED_KEY: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
const DISABLED_FLAG: u8 = 1;

pub fn is_enabled(settings: &Settings) -> bool {
    if cfg!(debug_assertions) {
        return settings.flag(OPEN_AT_LOGIN, false);
    }
    is_registered() && !is_disabled_in_task_manager()
}

pub fn set_enabled(settings: &Settings, enabled: bool) -> Result<()> {
    settings.set(OPEN_AT_LOGIN, enabled)?;
    if cfg!(debug_assertions) {
        return Ok(());
    }
    clear_task_manager_choice();
    if enabled { register() } else { unregister() }
}

pub fn refresh(settings: &Settings) {
    if cfg!(debug_assertions) || !settings.flag(OPEN_AT_LOGIN, false) {
        return;
    }
    if let Err(error) = register() {
        logger::warn(format!("[autostart] could not be refreshed: {error}"));
    }
}

fn register() -> Result<()> {
    let command = format!("\"{}\"", std::env::current_exe()?.display());
    CURRENT_USER
        .create(RUN_KEY)?
        .set_string(VALUE_NAME, command)?;
    Ok(())
}

fn unregister() -> Result<()> {
    if is_registered() {
        CURRENT_USER.create(RUN_KEY)?.remove_value(VALUE_NAME)?;
    }
    Ok(())
}

fn is_registered() -> bool {
    CURRENT_USER
        .open(RUN_KEY)
        .and_then(|key| key.get_string(VALUE_NAME))
        .is_ok()
}

fn is_disabled_in_task_manager() -> bool {
    CURRENT_USER
        .open(APPROVED_KEY)
        .and_then(|key| key.get_value(VALUE_NAME))
        .is_ok_and(|value| {
            value
                .first()
                .is_some_and(|state| state & DISABLED_FLAG != 0)
        })
}

fn clear_task_manager_choice() {
    if let Ok(key) = CURRENT_USER.create(APPROVED_KEY) {
        let _ = key.remove_value(VALUE_NAME);
    }
}
