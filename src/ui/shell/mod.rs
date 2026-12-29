mod footer;
mod header;

use gpui::{
    AnyElement, App, AppContext, Context, Entity, FocusHandle, Focusable, InteractiveElement,
    IntoElement, KeyBinding, ParentElement, Render, Styled, Window, actions, div, px, relative,
};

use super::{
    assets::Icon,
    components::{ActionButton, Look, empty_state},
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
    cx.bind_keys([
        KeyBinding::new("escape", Dismiss, Some(CONTEXT)),
        KeyBinding::new("ctrl-w", HideWindow, Some(CONTEXT)),
    ]);
}

pub struct Shell {
    workspace: Entity<Workspace>,
    schedule: Entity<ScheduleView>,
    focus: FocusHandle,
}

impl Shell {
    pub fn new(workspace: Entity<Workspace>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        cx.observe(&workspace, |_, _, cx| cx.notify()).detach();
        cx.observe_window_appearance(window, |_, _, cx| super::theme::follow_system(cx))
            .detach();
        let focus = cx.focus_handle();
        window.focus(&focus, cx);
        let schedule = workspace.read(cx).schedule.clone();
        Self {
            schedule: cx.new(|cx| ScheduleView::new(schedule, cx)),
            workspace,
            focus,
        }
    }

    fn body(&self, cx: &App) -> AnyElement {
        let workspace = self.workspace.read(cx);
        match workspace.view() {
            View::Schedule => self.schedule_body(workspace, cx),
            View::Grades => div().into_any_element(),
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
        let is_schedule = self.workspace.read(cx).view() == View::Schedule;
        div()
            .key_context(CONTEXT)
            .track_focus(&self.focus)
            .on_action(|_: &Dismiss, _, cx| window::hide(cx))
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
            .children(is_schedule.then(|| footer::render(&self.workspace, cx)))
            .child(self.workspace.read(cx).toasts.clone())
    }
}
