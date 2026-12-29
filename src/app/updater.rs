use std::{
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

use serde_json::{Value, json};
use tauri::{AppHandle, async_runtime::spawn};
use tauri_plugin_updater::{Error as UpdateError, Update, UpdaterExt};
use tokio::{sync::watch, time};

use super::{
    events::{self, Event},
    notifications,
    state::state,
};
use crate::{
    core::{
        config::RELEASES_URL,
        debug_env,
        error::{Error, Result},
        i18n::t,
        js, logger,
    },
    storage::settings::AUTO_UPDATE,
};

const FIRST_CHECK_DELAY: Duration = Duration::from_secs(15);
const CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);
const CHECK_TIMEOUT: Duration = Duration::from_secs(10);
const STALL_TIMEOUT: Duration = Duration::from_secs(20);
const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);

#[derive(Default)]
pub struct Updates {
    in_flight: tokio::sync::Mutex<()>,
    available: Mutex<Option<Update>>,
    downloaded: Mutex<Option<(Update, Vec<u8>)>>,
}

fn lock<T>(value: &Mutex<T>) -> MutexGuard<'_, T> {
    value.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn start_schedule(app: &AppHandle) {
    if !is_supported() {
        return;
    }
    let app = app.clone();
    spawn(async move {
        time::sleep(FIRST_CHECK_DELAY).await;
        loop {
            if state(&app).settings.flag(AUTO_UPDATE, true) {
                announce_update(&app).await;
            }
            time::sleep(CHECK_INTERVAL).await;
        }
    });
}

async fn announce_update(app: &AppHandle) {
    if let Ok(Some(version)) = check(app).await {
        let message = format!("New update available (v{version}). Click to update.");
        events::send(app, Event::UpdateAvailable, message);
    }
}

fn is_supported() -> bool {
    !cfg!(debug_assertions) || test_endpoint().is_some()
}

fn test_endpoint() -> Option<String> {
    debug_env::var("UNETI_UPDATE_ENDPOINT")
}

pub async fn check(app: &AppHandle) -> Result<Option<String>> {
    if !is_supported() {
        return Ok(None);
    }
    let updates = &state(app).updates;
    let _turn = updates.in_flight.lock().await;
    let update = match time::timeout(CHECK_TIMEOUT, find_update(app)).await {
        Ok(result) => result.map_err(|error| {
            logger::error(format!("[updater] check failed: {error}"));
            Error::new(describe(&error).message)
        })?,
        Err(_) => {
            logger::warn("[updater] check timed out");
            return Err(Error::new("Request timed out"));
        }
    };
    let version = update.as_ref().map(|update| update.version.clone());
    logger::info(format!("[updater] newest version: {version:?}"));
    *lock(&updates.available) = update;
    Ok(version)
}

async fn find_update(app: &AppHandle) -> Result<Option<Update>, UpdateError> {
    let mut builder = app.updater_builder();
    if let Some(endpoint) = test_endpoint() {
        builder = builder.endpoints(vec![endpoint.parse()?])?;
    }
    builder.build()?.check().await
}

pub async fn download(app: &AppHandle) -> bool {
    let updates = &state(app).updates;
    let _turn = updates.in_flight.lock().await;
    let Some(update) = lock(&updates.available).clone() else {
        return false;
    };
    match download_with_progress(app, &update).await {
        Ok(installer) => {
            logger::info(format!("[updater] {} is downloaded", update.version));
            *lock(&updates.downloaded) = Some((update, installer));
            events::notify(app, Event::UpdateDownloaded);
            notifications::show_when_in_background(
                app,
                &t("updateAvailable"),
                &t("updateReadyNotification"),
            );
            true
        }
        Err(failure) => {
            events::send(app, Event::UpdateError, failure.to_json());
            false
        }
    }
}

async fn download_with_progress(
    app: &AppHandle,
    update: &Update,
) -> std::result::Result<Vec<u8>, Failure> {
    let (sender, receiver) = watch::channel(0);
    let mut progress = Progress::new(app.clone());
    let download = update.download(
        |bytes, total| {
            progress.advance(bytes as u64, total);
            sender.send_replace(progress.transferred);
        },
        || {},
    );
    tokio::select! {
        result = download => result.map_err(|error| {
            logger::error(format!("[updater] download failed: {error}"));
            describe(&error)
        }),
        () = wait_for_stall(receiver) => {
            logger::error("[updater] download stalled");
            Err(Failure::retryable("updateInterrupted"))
        }
    }
}

async fn wait_for_stall(mut progress: watch::Receiver<u64>) {
    while time::timeout(STALL_TIMEOUT, progress.changed())
        .await
        .is_ok()
    {}
}

struct Progress {
    app: AppHandle,
    started: Instant,
    reported: Option<Instant>,
    transferred: u64,
}

impl Progress {
    fn new(app: AppHandle) -> Self {
        Self {
            app,
            started: Instant::now(),
            reported: None,
            transferred: 0,
        }
    }

    fn advance(&mut self, bytes: u64, total: Option<u64>) {
        self.transferred += bytes;
        let is_done = total == Some(self.transferred);
        let is_too_soon = self
            .reported
            .is_some_and(|time| time.elapsed() < PROGRESS_INTERVAL);
        if is_too_soon && !is_done {
            return;
        }
        self.reported = Some(Instant::now());
        let transferred = self.transferred as f64;
        let total = total.map_or(0.0, |total| total as f64);
        let percent = if total > 0.0 {
            transferred / total * 100.0
        } else {
            0.0
        };
        let speed = transferred / self.started.elapsed().as_secs_f64().max(f64::EPSILON);
        let payload = json!({
            "percent": percent,
            "transferred": self.transferred,
            "total": js::num(total),
            "bytesPerSecond": js::num(speed.round()),
        });
        events::send(&self.app, Event::UpdateProgress, payload);
    }
}

pub fn install(app: &AppHandle) -> bool {
    let state = state(app);
    let Some((update, installer)) = lock(&state.updates.downloaded).take() else {
        return false;
    };
    logger::info(format!("[updater] installing {}", update.version));
    state.uneti.session.invalidate();
    match update.install(installer) {
        Ok(()) => true,
        Err(error) => {
            logger::error(format!("[updater] install failed: {error}"));
            false
        }
    }
}

#[derive(Debug, PartialEq)]
struct Failure {
    message: String,
    is_download_failure: bool,
}

impl Failure {
    fn new(key: &str) -> Self {
        Self {
            message: t(key),
            is_download_failure: false,
        }
    }

    fn retryable(key: &str) -> Self {
        Self {
            is_download_failure: true,
            ..Self::new(key)
        }
    }

    fn to_json(&self) -> Value {
        json!({
            "message": self.message,
            "isDownloadFailure": self.is_download_failure,
            "githubUrl": RELEASES_URL,
        })
    }
}

fn describe(error: &UpdateError) -> Failure {
    match error {
        UpdateError::Minisign(_)
        | UpdateError::Base64(_)
        | UpdateError::SignatureUtf8(_)
        | UpdateError::SignedVersionMismatch { .. }
        | UpdateError::MissingSignedVersion => Failure::retryable("updateChecksum"),
        UpdateError::Reqwest(error) if error.is_timeout() => Failure::retryable("updateSlow"),
        UpdateError::Reqwest(_) | UpdateError::Network(_) => Failure::new("updateNetwork"),
        _ => Failure::new("updateError"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explains_failures_to_the_user() {
        let tampered = describe(&UpdateError::SignatureUtf8("x".into()));
        assert_eq!(tampered, Failure::retryable("updateChecksum"));
        let offline = describe(&UpdateError::Network("x".into()));
        assert_eq!(offline, Failure::new("updateNetwork"));
        assert_eq!(offline.to_json()["githubUrl"], RELEASES_URL);
    }

    #[tokio::test(start_paused = true)]
    async fn a_download_without_progress_is_stopped() {
        let (sender, receiver) = watch::channel(0);
        let started = time::Instant::now();
        let sending = async {
            time::sleep(STALL_TIMEOUT / 2).await;
            sender.send_replace(1);
            std::future::pending::<()>().await;
        };
        tokio::select! {
            () = sending => unreachable!(),
            () = wait_for_stall(receiver) => {}
        }
        assert_eq!(started.elapsed(), STALL_TIMEOUT / 2 + STALL_TIMEOUT);
    }
}
