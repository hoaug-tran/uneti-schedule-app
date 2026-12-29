use std::{
    future::Future,
    sync::{
        Mutex, MutexGuard, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

use futures_util::{
    FutureExt,
    future::{BoxFuture, Shared},
};
use tokio_util::sync::CancellationToken;

use super::{
    backend::{Backend, Event},
    background, login, reminders, upgrade,
};
use crate::core::{
    error::{Error, Result},
    i18n::t,
    logger,
    runtime::spawn,
};

const PROMPT_INTERVAL: Duration = Duration::from_secs(3);

type SharedTask = Shared<BoxFuture<'static, Result<()>>>;

#[derive(Default)]
pub struct AccountFlow {
    login: Mutex<Option<SharedTask>>,
    logout: Mutex<Option<SharedTask>>,
    services: Mutex<CancellationToken>,
    last_prompt: Mutex<Option<Instant>>,
    needs_login: AtomicBool,
}

fn lock<T>(value: &Mutex<T>) -> MutexGuard<'_, T> {
    value.lock().unwrap_or_else(PoisonError::into_inner)
}

fn join_or_start<F>(slot: &Mutex<Option<SharedTask>>, start: impl FnOnce() -> F) -> SharedTask
where
    F: Future<Output = Result<()>> + Send + 'static,
{
    let mut slot = lock(slot);
    match slot.as_ref().filter(|task| task.peek().is_none()) {
        Some(running) => running.clone(),
        None => slot.insert(start().boxed().shared()).clone(),
    }
}

impl AccountFlow {
    pub fn needs_login(&self) -> bool {
        self.needs_login.load(Ordering::Relaxed)
    }

    fn set_needs_login(&self, needed: bool) {
        self.needs_login.store(needed, Ordering::Relaxed);
    }

    fn may_prompt(&self) -> bool {
        let mut last_prompt = lock(&self.last_prompt);
        if last_prompt.is_some_and(|time| time.elapsed() < PROMPT_INTERVAL) {
            return false;
        }
        *last_prompt = Some(Instant::now());
        true
    }

    fn renew_services(&self) -> CancellationToken {
        let mut services = lock(&self.services);
        services.cancel();
        *services = CancellationToken::new();
        services.clone()
    }

    fn stop_services(&self) {
        lock(&self.services).cancel();
    }
}

pub fn was_signed_in(backend: &Backend) -> bool {
    let uneti = &backend.uneti;
    !uneti.cookies.has_valid() && matches!(uneti.account.student_id(), Ok(Some(_)))
}

pub async fn login(backend: Backend) -> Result<()> {
    let task = join_or_start(&backend.account.login, || complete_login(backend.clone()));
    task.await
}

async fn complete_login(backend: Backend) -> Result<()> {
    let logout = lock(&backend.account.logout).clone();
    if let Some(logout) = logout {
        let _ = logout.await;
    }
    let result = login_and_load(&backend).await;
    backend.send(Event::ShowWindow);
    result.map_err(|error| {
        logger::error(format!("[login] failed: {error}"));
        Error::new("Login failed or cancelled")
    })
}

async fn login_and_load(backend: &Backend) -> Result<()> {
    login::sign_in(backend).await?;
    let snapshot = backend.uneti.session.capture();
    backend.account.set_needs_login(false);
    start_services(backend);
    match backend.uneti.schedule.refresh_current().await {
        Ok(_) => {
            spawn(prefetch_results(backend.clone()));
        }
        Err(error) => logger::warn(format!("[login] schedule was not loaded: {error}")),
    }
    snapshot.ensure_active()?;
    backend.send(Event::LoginSuccess);
    Ok(())
}

async fn prefetch_results(backend: Backend) {
    if let Err(error) = backend.uneti.academic.refresh(false).await {
        logger::warn(format!("[login] results were not loaded: {error}"));
    }
}

pub async fn logout(backend: Backend) -> Result<()> {
    let task = join_or_start(&backend.account.logout, || {
        erase_everything(backend.clone())
    });
    task.await
}

async fn erase_everything(backend: Backend) -> Result<()> {
    backend.uneti.session.invalidate();
    backend.account.stop_services();
    let erased: Result<()> = [
        backend.assistant.erase(),
        backend.uneti.erase(),
        upgrade::erase_old_profile(),
    ]
    .into_iter()
    .collect();
    backend.send(Event::LoggedOut {
        is_complete: erased.is_ok(),
    });
    erased.map_err(|error| {
        logger::error(format!("[logout] could not erase everything: {error}"));
        Error::new("User data could not be fully erased")
    })
}

pub fn require_login(backend: &Backend, reason: &str) {
    if !backend.account.may_prompt() {
        return;
    }
    logger::warn(format!("[account] login required: {reason}"));
    backend.uneti.session.invalidate();
    backend.account.stop_services();
    backend.account.set_needs_login(true);
    backend.send(Event::LoginRequired);
    backend.notify_when_in_background(t("title"), t("sessionExpiredNotification"));
}

pub fn start_services(backend: &Backend) {
    let services = backend.account.renew_services();
    for service in [
        background::keep_session_alive(backend.clone()).boxed(),
        reminders::watch(backend.clone()).boxed(),
    ] {
        spawn(services.clone().run_until_cancelled_owned(service));
    }
}
