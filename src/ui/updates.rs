use std::time::Duration;

use gpui::{App, AsyncApp, Context, Entity, WeakEntity};
use serde_json::Value;

use super::toast::{Content, Kind, LONG, NORMAL, Slot, Toast, Toasts};
use crate::{
    app::{
        APP_VERSION,
        backend::{Backend, Progress, UpdateEvent, UpdateFailure},
        external, updater,
    },
    core::{
        config::RELEASES_URL,
        i18n::{t, t_with},
        logger, runtime,
    },
};

const OFFER_TIME: Duration = Duration::from_secs(10);
const RESTART_COUNTDOWN: u32 = 5;
const SECOND: Duration = Duration::from_secs(1);

pub struct Updates {
    backend: Backend,
    toasts: Entity<Toasts>,
    is_checking: bool,
}

impl Updates {
    pub fn new(backend: Backend, toasts: Entity<Toasts>) -> Self {
        Self {
            backend,
            toasts,
            is_checking: false,
        }
    }

    pub fn is_checking(&self) -> bool {
        self.is_checking
    }

    fn show(&self, toast: Toast, cx: &mut Context<Self>) {
        self.toasts.update(cx, |toasts, cx| toasts.show(toast, cx));
    }

    pub fn check(&mut self, cx: &mut Context<Self>) {
        if self.is_checking {
            return;
        }
        self.is_checking = true;
        self.show(
            Toast::text(Slot::Update, Kind::Info, t("updateChecking")),
            cx,
        );
        cx.notify();
        let backend = self.backend.clone();
        let check = runtime::run(async move { updater::check(&backend).await });
        cx.spawn(async move |updates: WeakEntity<Self>, cx: &mut AsyncApp| {
            let result = check.await;
            let _ = updates.update(cx, |updates, cx| {
                updates.is_checking = false;
                match result {
                    Ok(Some(version)) => updates.offer(&version, cx),
                    Ok(None) => updates.show(up_to_date(), cx),
                    Err(error) => updates.show(failed(error.to_string()), cx),
                }
                cx.notify();
            });
        })
        .detach();
    }

    pub fn handle(&mut self, event: UpdateEvent, cx: &mut Context<Self>) {
        match event {
            UpdateEvent::Available(version) => self.offer(&version, cx),
            UpdateEvent::Progress(progress) => self.show(downloading(progress), cx),
            UpdateEvent::Downloaded => self.restart_soon(cx),
            UpdateEvent::Failed(failure) => self.show(download_failed(failure), cx),
        }
    }

    fn offer(&self, version: &str, cx: &mut Context<Self>) {
        let message = t_with(
            "updateAvailableMessage",
            &[("version", &Value::from(version))],
        );
        let updates = cx.weak_entity();
        self.show(
            Toast::text(Slot::Update, Kind::Success, message)
                .lasting(OFFER_TIME)
                .on_click(move |cx| {
                    let _ = updates.update(cx, |updates, cx| updates.download(cx));
                }),
            cx,
        );
    }

    fn download(&self, cx: &mut Context<Self>) {
        self.show(downloading(Progress::default()), cx);
        let backend = self.backend.clone();
        runtime::spawn(async move { updater::download(&backend).await });
    }

    fn restart_soon(&self, cx: &Context<Self>) {
        cx.spawn(async move |updates: WeakEntity<Self>, cx: &mut AsyncApp| {
            for seconds in (1..=RESTART_COUNTDOWN).rev() {
                let message = format!("{} ({seconds}s)", t("updateDownloaded"));
                let toast =
                    Toast::new(Slot::Update, Kind::Success, Content::Strong(message.into()));
                let _ = updates.update(cx, |updates, cx| updates.show(toast, cx));
                cx.background_executor().timer(SECOND).await;
            }
            let _ = updates.update(cx, |updates, cx| updates.install(cx));
        })
        .detach();
    }

    fn install(&self, cx: &mut Context<Self>) {
        match updater::install(&self.backend) {
            Ok(()) => cx.quit(),
            Err(error) => {
                logger::error(format!("[updater] the installer did not start: {error}"));
                self.show(open_releases(t("updateDownloadRetry")), cx);
            }
        }
    }
}

fn up_to_date() -> Toast {
    let message = format!("{} (v{APP_VERSION})", t("updateNotAvailable"));
    Toast::text(Slot::Update, Kind::Info, message).lasting(NORMAL)
}

fn downloading(progress: Progress) -> Toast {
    Toast::new(Slot::Update, Kind::Info, Content::Download(progress))
}

fn failed(message: String) -> Toast {
    Toast::text(Slot::Update, Kind::Error, message).lasting(LONG)
}

fn open_releases(message: String) -> Toast {
    failed(message).lasting(OFFER_TIME).on_click(|_: &mut App| {
        if let Err(error) = external::open_allowed_url(RELEASES_URL) {
            logger::warn(format!("[updater] the download page did not open: {error}"));
        }
    })
}

fn download_failed(failure: UpdateFailure) -> Toast {
    if failure.can_download_by_hand {
        open_releases(failure.message)
    } else {
        failed(failure.message)
    }
}
