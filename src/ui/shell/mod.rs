mod footer;
mod header;

use gpui::{
    AnyElement, App, AppContext, Context, Entity, FocusHandle, Focusable, InteractiveElement,
    IntoElement, KeyBinding, ParentElement, Render, Styled, Window, actions, div, px, relative,
};

use super::{
    assets::Icon,
    chat::{self, Chat, ChatView},
    components::{ActionButton, Look, empty_state},
    grades::{Grades, GradesView},
    schedule::ScheduleView,
    theme::{ActiveTheme, TEXT_FONT},
    window,
    workspace::{Access, View, Workspace},
};
use crate::core::i18n::t;

actions!(shell, [Dismiss, HideWindow]);

const CONTEXT: &str = "Shell";
const TEXT_LINE_HEIGHT: f32 = 1.33;

pub fn init(cx: &mut App) {
    chat::init(cx);
    cx.bind_keys([
        KeyBinding::new("escape", Dismiss, Some(CONTEXT)),
        KeyBinding::new("ctrl-w", HideWindow, Some(CONTEXT)),
    ]);
}

pub struct Shell {
    workspace: Entity<Workspace>,
    schedule: Entity<ScheduleView>,
    grades: Entity<GradesView>,
    chat: Option<Entity<ChatView>>,
    focus: FocusHandle,
}

impl Shell {
    pub fn new(workspace: Entity<Workspace>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        cx.observe_in(&workspace, window, |shell, _, window, cx| {
            shell.follow_chat(window, cx);
            cx.notify();
        })
        .detach();
        cx.observe_window_appearance(window, |_, _, cx| super::theme::follow_system(cx))
            .detach();
        cx.on_focus_lost(window, |shell, window, cx| window.focus(&shell.focus, cx))
            .detach();
        let focus = cx.focus_handle();
        window.focus(&focus, cx);
        let schedule = workspace.read(cx).schedule.clone();
        let grades = workspace.read(cx).grades.clone();
        let mut shell = Self {
            schedule: cx.new(|cx| ScheduleView::new(schedule, cx)),
            grades: cx.new(|cx| GradesView::new(grades, window, cx)),
            chat: None,
            workspace,
            focus,
        };
        shell.follow_chat(window, cx);
        shell
    }

    fn follow_chat(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let chat = self.workspace.read(cx).chat.clone();
        let is_open = chat.read(cx).is_open();
        if is_open && self.chat.is_none() {
            self.chat = Some(cx.new(|cx| ChatView::new(chat, window, cx)));
        } else if !is_open && self.chat.take().is_some() {
            window.focus(&self.focus, cx);
        }
    }

    fn body(&self, cx: &App) -> AnyElement {
        if let Some(chat) = &self.chat {
            return chat.clone().into_any_element();
        }
        let workspace = self.workspace.read(cx);
        match workspace.view() {
            View::Schedule => self.schedule_body(workspace, cx),
            View::Grades => self.grades_body(workspace, cx),
        }
    }

    fn grades_body(&self, workspace: &Workspace, cx: &App) -> AnyElement {
        let grades = workspace.grades.read(cx);
        if grades.has_transcript() || grades.is_loading() {
            return self.grades.clone().into_any_element();
        }
        let handle = self.workspace.clone();
        let palette = cx.palette();
        let is_signed_in = workspace.access(cx) == Access::SignedIn;
        let (title, description, action) = if is_signed_in {
            let refresh = ActionButton::text("grades-refresh", t("refresh"))
                .look(Look::Primary)
                .disabled(workspace.is_refreshing())
                .on_click(move |_, _, cx| handle.update(cx, Workspace::refresh));
            ("gpaNoDataTitle", "gpaNoDataDesc", refresh)
        } else {
            let sign_in = ActionButton::text("grades-login", t("login"))
                .look(Look::Primary)
                .disabled(workspace.is_signing_in())
                .on_click(move |_, _, cx| handle.update(cx, Workspace::sign_in));
            ("gpaNotLoggedInTitle", "gpaNotLoggedInDesc", sign_in)
        };
        empty_state(
            palette,
            Icon::GraduationCap,
            t(title),
            t(description),
            action,
        )
        .into_any_element()
    }

    fn dismiss(&mut self, cx: &mut Context<Self>) {
        let workspace = self.workspace.read(cx);
        let (chat, grades) = (workspace.chat.clone(), workspace.grades.clone());
        if chat.read(cx).is_open() {
            chat.update(cx, Chat::step_back);
        } else if workspace.view() == View::Grades && grades.read(cx).is_reading_course() {
            grades.update(cx, Grades::close_course);
        } else {
            window::hide(cx);
        }
    }

    fn schedule_body(&self, workspace: &Workspace, cx: &App) -> AnyElement {
        let schedule = workspace.schedule.read(cx);
        let is_ready = schedule.week().is_some();
        if workspace.is_signing_in() || is_ready || schedule.is_loading() {
            return self.schedule.clone().into_any_element();
        }
        let access = workspace.access(cx);
        let handle = self.workspace.clone();
        let palette = cx.palette();
        if access == Access::SignedIn {
            let refresh = ActionButton::text("empty-refresh", t("refresh"))
                .look(Look::Primary)
                .disabled(workspace.is_refreshing())
                .on_click(move |_, _, cx| handle.update(cx, Workspace::refresh));
            return empty_state(
                palette,
                Icon::CalendarCheck,
                t("noClass"),
                t("refreshReminder"),
                refresh,
            )
            .into_any_element();
        }
        let sign_in = ActionButton::text("empty-login", t(access.action()))
            .look(Look::Primary)
            .on_click(move |_, _, cx| handle.update(cx, Workspace::sign_in));
        empty_state(
            palette,
            Icon::CalendarOff,
            t("noData"),
            t("noDataDesc"),
            sign_in,
        )
        .into_any_element()
    }
}

impl Focusable for Shell {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus.clone()
    }
}

impl Render for Shell {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let palette = cx.palette();
        let has_footer = self.chat.is_none() && self.workspace.read(cx).view() == View::Schedule;
        div()
            .key_context(CONTEXT)
            .track_focus(&self.focus)
            .on_action(cx.listener(|shell, _: &Dismiss, _, cx| shell.dismiss(cx)))
            .on_action(|_: &HideWindow, _, cx| window::hide(cx))
            .relative()
            .size_full()
            .flex()
            .flex_col()
            .gap(px(6.0))
            .px(px(10.0))
            .py(px(8.0))
            .bg(palette.background)
            .text_color(palette.text)
            .font_family(TEXT_FONT)
            .line_height(relative(TEXT_LINE_HEIGHT))
            .child(header::render(&self.workspace, window, cx))
            .child(
                div()
                    .flex_1()
                    .min_h_0()
                    .flex()
                    .flex_col()
                    .child(self.body(cx)),
            )
            .children(has_footer.then(|| footer::render(&self.workspace, cx)))
            .child(self.workspace.read(cx).toasts.clone())
    }
}
