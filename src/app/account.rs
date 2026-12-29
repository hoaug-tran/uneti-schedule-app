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
use tauri::{AppHandle, async_runtime::spawn};
use tokio_util::sync::CancellationToken;

use super::{
    background,
    events::{self, Event},
    login, notifications, reminders,
    state::state,
    upgrade, window,
};
use crate::core::{
    error::{Error, Result},
    i18n::t,
    logger,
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

pub async fn login(app: AppHandle) -> Result<()> {
    let task = {
        let handle = app.clone();
        join_or_start(&state(&app).account.login, || complete_login(handle))
    };
    task.await
}

async fn complete_login(app: AppHandle) -> Result<()> {
    let logout = lock(&state(&app).account.logout).clone();
    if let Some(logout) = logout {
        let _ = logout.await;
    }
    let result = login_and_load(&app).await;
    window::show(&app);
    result.map_err(|error| {
        logger::error(format!("[login] failed: {error}"));
        Error::new("Login failed or cancelled")
    })
}

async fn login_and_load(app: &AppHandle) -> Result<()> {
    login::sign_in(app).await?;
    let state = state(app);
    let snapshot = state.uneti.session.capture();
    state.account.set_needs_login(false);
    start_services(app);
    match state.uneti.schedule.refresh_current().await {
        Ok(_) => {
            spawn(prefetch_results(app.clone()));
        }
        Err(error) => logger::warn(format!("[login] schedule was not loaded: {error}")),
    }
    snapshot.ensure_active()?;
    events::notify(app, Event::LoginSuccess);
    Ok(())
}

async fn prefetch_results(app: AppHandle) {
    if let Err(error) = state(&app).uneti.academic.refresh(false).await {
        logger::warn(format!("[login] results were not loaded: {error}"));
    }
}

pub async fn logout(app: AppHandle) -> Result<()> {
    let task = {
        let handle = app.clone();
        join_or_start(&state(&app).account.logout, || erase_everything(handle))
    };
    task.await
}

async fn erase_everything(app: AppHandle) -> Result<()> {
    let state = state(&app);
    state.uneti.session.invalidate();
    state.account.stop_services();
    login::cancel(&app);
    let erased: Result<()> = [
        state.assistant.erase(),
        state.uneti.erase(),
        upgrade::erase_old_profile(),
    ]
    .into_iter()
    .collect();
    events::notify(&app, Event::LoginRequired);
    events::notify(&app, Event::Reload);
    erased.map_err(|error| {
        logger::error(format!("[logout] could not erase everything: {error}"));
        Error::new("User data could not be fully erased")
    })
}

pub fn require_login(app: &AppHandle, reason: &str) {
    let state = state(app);
    if !state.account.may_prompt() {
        return;
    }
    logger::warn(format!("[account] login required: {reason}"));
    state.uneti.session.invalidate();
    state.account.stop_services();
    state.account.set_needs_login(true);
    events::notify(app, Event::LoginRequired);
    notifications::show_when_in_background(app, &t("title"), &t("sessionExpiredNotification"));
}

pub fn start_services(app: &AppHandle) {
    let services = state(app).account.renew_services();
    for service in [
        background::keep_session_alive(app.clone()).boxed(),
        reminders::watch(app.clone()).boxed(),
    ] {
        spawn(services.clone().run_until_cancelled_owned(service));
    }
}
