use std::time::Duration;

use gpui::{App, AppContext, AsyncApp, Context, Entity, Task, WeakEntity};

use super::{
    chat::{Chat, ChatEvent},
    grades::Grades,
    schedule::{LoadFailure, Schedule},
    theme,
    toast::{Kind, LONG, NORMAL, SHORT, Slot, Toast, Toasts},
    updates::Updates,
};
use crate::{
    ai,
    app::{
        account,
        backend::{Backend, Event},
        network,
        schedule::Refresh,
    },
    core::{
        config::WEBVIEW2_DOWNLOAD_URL,
        error::{Error, Result},
        i18n::{self, Lang, t},
        logger, runtime, shell,
    },
    storage::settings::LANGUAGE,
};

const SLOW_START: Duration = Duration::from_secs(1);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum View {
    Schedule,
    Grades,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Access {
    SignedOut,
    Expired,
    SignedIn,
}

impl Access {
    pub fn action(self) -> &'static str {
        match self {
            Self::SignedOut => "login",
            Self::Expired => "loginAgain",
            Self::SignedIn => "logout",
        }
    }
}

pub struct Workspace {
    pub backend: Backend,
    pub schedule: Entity<Schedule>,
    pub grades: Entity<Grades>,
    pub chat: Entity<Chat>,
    pub toasts: Entity<Toasts>,
    pub updates: Entity<Updates>,
    view: View,
    is_signed_in: bool,
    is_signing_in: bool,
    is_refreshing: bool,
    is_online: bool,
    _network_hint: Task<()>,
}

impl Workspace {
    pub fn new(backend: Backend, cx: &mut App) -> Entity<Self> {
        let toasts = cx.new(|_| Toasts::default());
        let schedule = Schedule::new(backend.clone(), cx);
        let grades = Grades::new(backend.clone(), cx);
        let chat = Chat::new(backend.clone(), cx);
        let updates = cx.new(|_| Updates::new(backend.clone(), toasts.clone()));
        cx.new(|cx| {
            cx.observe(&schedule, |_, _, cx| cx.notify()).detach();
            cx.observe(&grades, |_, _, cx| cx.notify()).detach();
            cx.observe(&chat, |_, _, cx| cx.notify()).detach();
            cx.subscribe(&chat, |workspace: &mut Self, _, event, cx| {
                if let ChatEvent::Failed(reason) = event {
                    workspace.show(
                        Toast::text(Slot::Action, Kind::Error, reason.clone()).lasting(NORMAL),
                        cx,
                    );
                }
            })
            .detach();
            cx.subscribe(&schedule, |workspace: &mut Self, _, failure, cx| {
                workspace.explain_failure(failure, cx);
            })
            .detach();
            let is_online = network::is_online();
            Self {
                is_signed_in: backend.uneti.cookies.has_valid(),
                backend,
                schedule,
                grades,
                chat,
                toasts,
                updates,
                view: View::Schedule,
                is_signing_in: false,
                is_refreshing: false,
                is_online,
                _network_hint: Self::warn_when_offline(is_online, cx),
            }
        })
    }

    pub fn view(&self) -> View {
        self.view
    }

    pub fn is_signing_in(&self) -> bool {
        self.is_signing_in
    }

    pub fn is_refreshing(&self) -> bool {
        self.is_refreshing
    }

    pub fn access(&self, cx: &App) -> Access {
        if self.is_signed_in {
            Access::SignedIn
        } else if self.schedule.read(cx).week().is_some() {
            Access::Expired
        } else {
            Access::SignedOut
        }
    }

    pub fn show(&self, toast: Toast, cx: &mut Context<Self>) {
        self.toasts.update(cx, |toasts, cx| toasts.show(toast, cx));
    }

    fn hide(&self, slot: Slot, cx: &mut Context<Self>) {
        self.toasts.update(cx, |toasts, cx| toasts.hide(slot, cx));
    }

    pub fn toggle_chat(&mut self, cx: &mut Context<Self>) {
        let subject = match self.view {
            View::Schedule => ai::View::Schedule,
            View::Grades => ai::View::Academic,
        };
        self.chat.update(cx, |chat, cx| {
            if chat.is_open() {
                chat.close(cx);
            } else {
                chat.open(subject, cx);
            }
        });
    }

    pub fn toggle_view(&mut self, cx: &mut Context<Self>) {
        self.chat.update(cx, Chat::close);
        self.view = match self.view {
            View::Schedule => View::Grades,
            View::Grades => View::Schedule,
        };
        self.open_grades(cx);
        cx.notify();
    }

    fn open_grades(&self, cx: &mut Context<Self>) {
        if self.view == View::Grades {
            let can_refresh = self.is_signed_in && self.is_online;
            self.grades
                .update(cx, |grades, cx| grades.open(can_refresh, cx));
        }
    }

    pub fn toggle_language(&mut self, cx: &mut Context<Self>) {
        let lang = match i18n::lang() {
            Lang::Vi => Lang::En,
            Lang::En => Lang::Vi,
        };
        i18n::set_lang(lang);
        self.save_setting(self.backend.settings.set(LANGUAGE, lang.code()));
        self.backend.send(Event::LanguageChanged);
        cx.refresh_windows();
    }

    pub fn cycle_theme(&mut self, cx: &mut Context<Self>) {
        self.save_setting(theme::cycle(&self.backend.settings, cx));
        cx.notify();
    }

    fn save_setting(&self, result: Result<()>) {
        if let Err(error) = result {
            logger::warn(format!("[settings] a choice was not saved: {error}"));
        }
    }

    pub fn sign_in_or_out(&mut self, cx: &mut Context<Self>) {
        if self.is_signed_in {
            runtime::spawn(account::logout(self.backend.clone()));
        } else {
            self.sign_in(cx);
        }
    }

    pub fn sign_in(&mut self, cx: &mut Context<Self>) {
        if self.is_signing_in {
            return;
        }
        self.is_signing_in = true;
        cx.notify();
        let login = runtime::run(account::login(self.backend.clone()));
        cx.spawn(
            async move |workspace: WeakEntity<Self>, cx: &mut AsyncApp| {
                let result = login.await;
                let _ = workspace.update(cx, |workspace, cx| {
                    workspace.is_signing_in = false;
                    if let Err(error) = result {
                        workspace.explain_failed_login(&error, cx);
                    }
                    workspace.check_access(cx);
                });
            },
        )
        .detach();
    }

    fn explain_failed_login(&self, error: &Error, cx: &mut Context<Self>) {
        let failed = |key| Toast::text(Slot::Action, Kind::Error, t(key));
        let toast = match error {
            Error::Cancelled | Error::SessionChanged => return,
            Error::BrowserMissing => failed("loginNeedsBrowser").on_click(|_| {
                if let Err(error) = shell::open(WEBVIEW2_DOWNLOAD_URL) {
                    logger::warn(format!("[login] the download did not open: {error}"));
                }
            }),
            _ => failed("loginFailed").lasting(NORMAL),
        };
        self.show(toast, cx);
    }

    fn check_access(&mut self, cx: &mut Context<Self>) {
        self.is_signed_in = self.backend.uneti.cookies.has_valid();
        self.schedule.update(cx, Schedule::reload);
        self.open_grades(cx);
        cx.notify();
    }

    pub fn refresh(&mut self, cx: &mut Context<Self>) {
        if self.is_refreshing {
            return;
        }
        self.is_refreshing = true;
        match self.view {
            View::Schedule => self.refresh_schedule(cx),
            View::Grades => self.refresh_grades(cx),
        }
    }

    fn refresh_grades(&mut self, cx: &mut Context<Self>) {
        self.show(Toast::text(Slot::Action, Kind::Info, t("fetchingGpa")), cx);
        cx.notify();
        let refresh = self.grades.update(cx, Grades::refresh);
        cx.spawn(
            async move |workspace: WeakEntity<Self>, cx: &mut AsyncApp| {
                let result = refresh.await;
                let _ = workspace.update(cx, |workspace, cx| {
                    workspace.is_refreshing = false;
                    match result {
                        Ok(()) => workspace.show(
                            Toast::text(Slot::Action, Kind::Success, t("gpaRefreshSuccess"))
                                .lasting(SHORT),
                            cx,
                        ),
                        Err(error) if error.is_auth() => workspace.ask_to_sign_in(cx),
                        Err(Error::SessionChanged) => workspace.hide(Slot::Action, cx),
                        Err(_) => workspace.show(workspace.unreachable(), cx),
                    }
                    cx.notify();
                });
            },
        )
        .detach();
    }

    fn refresh_schedule(&mut self, cx: &mut Context<Self>) {
        self.show(Toast::text(Slot::Action, Kind::Info, t("fetchingWeek")), cx);
        cx.notify();
        let backend = self.backend.clone();
        let refresh = runtime::run(async move { Ok(backend.refresh_schedule().await) });
        cx.spawn(
            async move |workspace: WeakEntity<Self>, cx: &mut AsyncApp| {
                let outcome = refresh.await.unwrap_or(Refresh::Failed);
                let _ = workspace.update(cx, |workspace, cx| workspace.finish_refresh(outcome, cx));
            },
        )
        .detach();
    }

    fn finish_refresh(&mut self, outcome: Refresh, cx: &mut Context<Self>) {
        self.is_refreshing = false;
        match outcome {
            Refresh::Live => self.show(
                Toast::text(Slot::Action, Kind::Success, t("fetchSuccess")).lasting(SHORT),
                cx,
            ),
            Refresh::LoginRequired => self.ask_to_sign_in(cx),
            Refresh::Interrupted => self.hide(Slot::Action, cx),
            Refresh::Stale | Refresh::Failed => self.show(self.unreachable(), cx),
        }
        cx.notify();
    }

    fn unreachable(&self) -> Toast {
        if self.is_online {
            Toast::text(Slot::Action, Kind::Error, t("fetchError")).lasting(NORMAL)
        } else {
            Toast::text(Slot::Action, Kind::Warning, t("offlineMode")).lasting(NORMAL)
        }
    }

    fn explain_failure(&mut self, failure: &LoadFailure, cx: &mut Context<Self>) {
        let toast = match failure {
            LoadFailure::Saved => self.unreachable(),
            LoadFailure::Empty => {
                Toast::text(Slot::Action, Kind::Error, t("noDataForWeek")).lasting(LONG)
            }
            LoadFailure::SignedOut => return,
        };
        self.show(toast, cx);
    }

    pub fn on_reload(&mut self, cx: &mut Context<Self>) {
        self.schedule.update(cx, Schedule::catch_up);
        self.check_access(cx);
    }

    pub fn on_login_required(&mut self, cx: &mut Context<Self>) {
        self.view = View::Schedule;
        self.chat.update(cx, Chat::start_over);
        self.ask_to_sign_in(cx);
        self.check_access(cx);
    }

    fn ask_to_sign_in(&self, cx: &mut Context<Self>) {
        self.hide(Slot::Action, cx);
        let workspace = cx.weak_entity();
        self.show(
            Toast::text(Slot::LoginRequired, Kind::Error, t("sessionExpired")).on_click(
                move |cx| {
                    let _ = workspace.update(cx, Self::sign_in);
                },
            ),
            cx,
        );
    }

    pub fn on_logged_out(&mut self, is_complete: bool, cx: &mut Context<Self>) {
        self.view = View::Schedule;
        self.grades.update(cx, Grades::reset);
        self.chat.update(cx, Chat::start_over);
        self.hide(Slot::LoginRequired, cx);
        if !is_complete {
            self.show(
                Toast::text(Slot::Action, Kind::Error, t("logoutIncomplete")).lasting(LONG),
                cx,
            );
        }
        self.check_access(cx);
    }

    pub fn on_login_success(&mut self, cx: &mut Context<Self>) {
        self.chat.update(cx, Chat::start_over);
        self.hide(Slot::LoginRequired, cx);
        self.show(
            Toast::text(Slot::Action, Kind::Success, t("loginSuccess")).lasting(SHORT),
            cx,
        );
        self.check_access(cx);
    }

    fn warn_when_offline(is_online: bool, cx: &Context<Self>) -> Task<()> {
        cx.spawn(
            async move |workspace: WeakEntity<Self>, cx: &mut AsyncApp| {
                if is_online {
                    return;
                }
                cx.background_executor().timer(SLOW_START).await;
                let _ = workspace.update(cx, |workspace, cx| workspace.show_offline(cx));
            },
        )
    }

    fn show_offline(&self, cx: &mut Context<Self>) {
        self.show(
            Toast::text(Slot::Network, Kind::Warning, t("offlineWarning")).on_click(|_| {}),
            cx,
        );
    }

    pub fn on_network_change(&mut self, is_online: bool, cx: &mut Context<Self>) {
        if self.is_online == is_online {
            return;
        }
        self.is_online = is_online;
        if is_online {
            self.show(
                Toast::text(Slot::Network, Kind::Success, t("onlineRestored")).lasting(SHORT),
                cx,
            );
        } else {
            self.show_offline(cx);
        }
    }
}
