use std::{ops::RangeInclusive, time::Duration};

use chrono::Timelike;
use tauri::{AppHandle, async_runtime::spawn};
use tokio::time;

use super::{
    account,
    events::{self, Event},
    power,
    state::state,
};
use crate::{
    core::{date, error::Result, logger},
    uneti::schedule::{Freshness, Week},
};

const REFRESH_INTERVAL: Duration = Duration::from_secs(60 * 60);
const KEEP_ALIVE_INTERVAL: Duration = Duration::from_secs(15 * 60);
const ACTIVE_HOURS: RangeInclusive<u32> = 6..=23;

pub fn start(app: &AppHandle) {
    spawn(refresh_on_startup(app.clone()));
    spawn(refresh_regularly(app.clone()));
    let handle = app.clone();
    power::on_resume(move || {
        spawn(refresh_after_sleep(handle.clone()));
    });
}

async fn refresh_on_startup(app: AppHandle) {
    if !state(&app).uneti.cookies.has_valid() {
        logger::info("[background] no saved session, login is needed");
        events::notify(&app, Event::LoginRequired);
        return;
    }
    account::start_services(&app);
    refresh(&app).await;
}

async fn refresh_regularly(app: AppHandle) {
    loop {
        time::sleep(REFRESH_INTERVAL).await;
        if ACTIVE_HOURS.contains(&date::vietnam_now().hour()) {
            refresh_if_signed_in(&app).await;
        }
    }
}

async fn refresh_after_sleep(app: AppHandle) {
    refresh_if_signed_in(&app).await;
}

async fn refresh_if_signed_in(app: &AppHandle) {
    if state(app).uneti.cookies.has_valid() {
        refresh(app).await;
    }
}

async fn refresh(app: &AppHandle) {
    let result = state(app).uneti.schedule.refresh_current().await;
    if let Err(error) = &result {
        logger::warn(format!("[background] schedule refresh failed: {error}"));
    }
    if !requires_login(app, &result) {
        events::notify(app, Event::Reload);
    }
}

pub fn requires_login(app: &AppHandle, result: &Result<Vec<Week>>) -> bool {
    let is_expired = match result {
        Ok(weeks) => weeks
            .iter()
            .any(|week| week.freshness == Freshness::AuthExpired),
        Err(error) => error.is_auth(),
    };
    if is_expired {
        account::require_login(app, "Session expired while loading the schedule");
    }
    is_expired
}

pub async fn keep_session_alive(app: AppHandle) {
    loop {
        time::sleep(KEEP_ALIVE_INTERVAL).await;
        match state(&app).uneti.keep_alive().await {
            Err(error) if error.is_auth() => {
                account::require_login(&app, "Session expired in background");
                return;
            }
            Err(error) => logger::debug(format!("[background] keep-alive failed: {error}")),
            Ok(()) => {}
        }
    }
}
