mod release;

use std::{
    env, fs, io,
    path::PathBuf,
    sync::{LazyLock, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

use reqwest::Client;
use semver::Version;
use tokio::{sync::watch, time};

use self::release::{Failure, Release};
use super::{
    APP_ID, APP_VERSION,
    backend::{Backend, Event, Progress, UpdateEvent, UpdateFailure},
};
use crate::{
    core::{
        config::UPDATE_MANIFEST_URL,
        debug_env,
        error::{Error, Result},
        i18n::t,
        logger,
        runtime::spawn,
        shell,
    },
    storage::settings::AUTO_UPDATE,
};

const PUBLIC_KEY: &str = include_str!("public.key");
const FIRST_CHECK_DELAY: Duration = Duration::from_secs(15);
const CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);
const CHECK_TIMEOUT: Duration = Duration::from_secs(10);
const STALL_TIMEOUT: Duration = Duration::from_secs(20);
const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);
const INSTALLER_NAME: &str = "setup.exe";
const INSTALL_SILENTLY_AND_REOPEN: &str = "/UPDATE /S /R";

static CLIENT: LazyLock<Client> = LazyLock::new(|| {
    Client::builder()
        .user_agent(concat!("uneti-schedule-widget/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(CHECK_TIMEOUT)
        .build()
        .expect("http client")
});

#[derive(Default)]
pub struct Updates {
    in_flight: tokio::sync::Mutex<()>,
    available: Mutex<Option<Release>>,
    installer: Mutex<Option<PathBuf>>,
}

fn lock<T>(value: &Mutex<T>) -> MutexGuard<'_, T> {
    value.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn start_schedule(backend: &Backend) {
    if !is_supported() {
        return;
    }
    let backend = backend.clone();
    spawn(async move {
        time::sleep(FIRST_CHECK_DELAY).await;
        remove_installer();
        loop {
            if backend.settings.flag(AUTO_UPDATE, true)
                && let Ok(Some(version)) = check(&backend).await
            {
                backend.send(Event::Update(UpdateEvent::Available(version)));
            }
            time::sleep(CHECK_INTERVAL).await;
        }
    });
}

fn is_supported() -> bool {
    !cfg!(debug_assertions) || test_endpoint().is_some()
}

fn test_endpoint() -> Option<String> {
    debug_env::var("UNETI_UPDATE_ENDPOINT")
}

fn installer_dir() -> PathBuf {
    env::temp_dir().join(format!("{APP_ID}.update"))
}

fn remove_installer() {
    if let Err(error) = fs::remove_dir_all(installer_dir())
        && error.kind() != io::ErrorKind::NotFound
    {
        logger::warn(format!("[updater] an old installer was kept: {error}"));
    }
}

pub async fn check(backend: &Backend) -> Result<Option<String>> {
    if !is_supported() {
        return Ok(None);
    }
    let _turn = backend.updates.in_flight.lock().await;
    let endpoint = test_endpoint().unwrap_or_else(|| UPDATE_MANIFEST_URL.to_owned());
    let installed = Version::parse(APP_VERSION).expect("cargo versions are semantic");
    let search = release::find(&CLIENT, &endpoint, &installed);
    let found = time::timeout(CHECK_TIMEOUT, search)
        .await
        .unwrap_or(Err(Failure::Slow))
        .map_err(|failure| {
            logger::error(format!("[updater] check failed: {failure:?}"));
            Error::new(describe(&failure).message)
        })?;
    let version = found.as_ref().map(|release| release.version.to_string());
    logger::info(format!("[updater] newest version: {version:?}"));
    *lock(&backend.updates.available) = found;
    Ok(version)
}

pub async fn download(backend: &Backend) {
    let updates = &backend.updates;
    let _turn = updates.in_flight.lock().await;
    let Some(release) = lock(&updates.available).clone() else {
        return;
    };
    match download_verified(backend, &release).await {
        Ok(installer) => {
            logger::info(format!("[updater] {} is downloaded", release.version));
            *lock(&updates.installer) = Some(installer);
            backend.send(Event::Update(UpdateEvent::Downloaded));
            backend.notify_when_in_background(t("updateAvailable"), t("updateReadyNotification"));
        }
        Err(failure) => {
            logger::error(format!("[updater] download failed: {failure:?}"));
            backend.send(Event::Update(UpdateEvent::Failed(describe(&failure))));
        }
    }
}

async fn download_verified(backend: &Backend, release: &Release) -> Result<PathBuf, Failure> {
    let (sender, receiver) = watch::channel(0);
    let mut report = Report::new(backend);
    let installer = tokio::select! {
        result = release.download(&CLIENT, |received, total| {
            report.advance(received, total);
            sender.send_replace(received);
        }) => result?,
        () = wait_for_stall(receiver) => return Err(Failure::Slow),
    };
    release.verify(&installer, PUBLIC_KEY)?;
    save(&installer).map_err(|error| Failure::Broken(error.to_string()))
}

fn save(installer: &[u8]) -> io::Result<PathBuf> {
    let dir = installer_dir();
    fs::create_dir_all(&dir)?;
    let path = dir.join(INSTALLER_NAME);
    fs::write(&path, installer)?;
    Ok(path)
}

async fn wait_for_stall(mut progress: watch::Receiver<u64>) {
    while time::timeout(STALL_TIMEOUT, progress.changed())
        .await
        .is_ok()
    {}
}

struct Report<'a> {
    backend: &'a Backend,
    started: Instant,
    sent: Option<Instant>,
}

impl<'a> Report<'a> {
    fn new(backend: &'a Backend) -> Self {
        Self {
            backend,
            started: Instant::now(),
            sent: None,
        }
    }

    fn advance(&mut self, transferred: u64, total: u64) {
        let is_too_soon = self
            .sent
            .is_some_and(|time| time.elapsed() < PROGRESS_INTERVAL);
        if is_too_soon && transferred != total {
            return;
        }
        self.sent = Some(Instant::now());
        let seconds = self.started.elapsed().as_secs_f64().max(f64::EPSILON);
        self.backend
            .send(Event::Update(UpdateEvent::Progress(Progress {
                transferred,
                total,
                bytes_per_second: transferred as f64 / seconds,
            })));
    }
}

pub fn install(backend: &Backend) -> Result<()> {
    let installer = lock(&backend.updates.installer)
        .take()
        .ok_or_else(|| Error::new("No update is downloaded"))?;
    logger::info("[updater] starting the installer");
    backend.uneti.session.invalidate();
    shell::run(&installer.to_string_lossy(), INSTALL_SILENTLY_AND_REOPEN)
}

fn describe(failure: &Failure) -> UpdateFailure {
    let (key, can_download_by_hand) = match failure {
        Failure::Network(_) => ("updateNetwork", false),
        Failure::Slow => ("updateSlow", true),
        Failure::Untrusted(_) => ("updateChecksum", true),
        Failure::Broken(_) => ("updateError", false),
    };
    UpdateFailure {
        message: t(key),
        can_download_by_hand,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explains_failures_to_the_user() {
        let tampered = describe(&Failure::Untrusted("x".into()));
        assert_eq!(tampered.message, t("updateChecksum"));
        assert!(tampered.can_download_by_hand);
        let offline = describe(&Failure::Network("x".into()));
        assert_eq!(offline.message, t("updateNetwork"));
        assert!(!offline.can_download_by_hand);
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
