use std::{ops::RangeInclusive, time::Duration};

use chrono::Timelike;
use tokio::time;

use super::{
    account,
    backend::{Backend, Event},
};
use crate::{
    core::{date, error::Result, logger, runtime::spawn},
    uneti::schedule::{Freshness, Week},
};

const REFRESH_INTERVAL: Duration = Duration::from_secs(60 * 60);
const KEEP_ALIVE_INTERVAL: Duration = Duration::from_secs(15 * 60);
const ACTIVE_HOURS: RangeInclusive<u32> = 6..=23;

pub fn start(backend: &Backend) {
    spawn(refresh_on_startup(backend.clone()));
    spawn(refresh_regularly(backend.clone()));
}

async fn refresh_on_startup(backend: Backend) {
    if !backend.uneti.cookies.has_valid() {
        logger::info("[background] no saved session, login is needed");
        return;
    }
    account::start_services(&backend);
    refresh(&backend).await;
}

async fn refresh_regularly(backend: Backend) {
    loop {
        time::sleep(REFRESH_INTERVAL).await;
        if ACTIVE_HOURS.contains(&date::vietnam_now().hour()) {
            refresh_if_signed_in(&backend).await;
        }
    }
}

pub fn refresh_after_sleep(backend: &Backend) {
    let backend = backend.clone();
    spawn(async move { refresh_if_signed_in(&backend).await });
}

async fn refresh_if_signed_in(backend: &Backend) {
    if backend.uneti.cookies.has_valid() {
        refresh(backend).await;
    }
}

async fn refresh(backend: &Backend) {
    let result = backend.uneti.schedule.refresh_current().await;
    if let Err(error) = &result {
        logger::warn(format!("[background] schedule refresh failed: {error}"));
    }
    if !requires_login(backend, &result) {
        backend.send(Event::Reload);
    }
}

pub fn requires_login(backend: &Backend, result: &Result<Vec<Week>>) -> bool {
    let is_expired = match result {
        Ok(weeks) => weeks
            .iter()
            .any(|week| week.freshness == Freshness::AuthExpired),
        Err(error) => error.is_auth(),
    };
    if is_expired {
        account::require_login(backend, "Session expired while loading the schedule");
    }
    is_expired
}

pub async fn keep_session_alive(backend: Backend) {
    loop {
        time::sleep(KEEP_ALIVE_INTERVAL).await;
        match backend.uneti.keep_alive().await {
            Err(error) if error.is_auth() => {
                account::require_login(&backend, "Session expired in background");
                return;
            }
            Err(error) => logger::debug(format!("[background] keep-alive failed: {error}")),
            Ok(()) => {}
        }
    }
}
