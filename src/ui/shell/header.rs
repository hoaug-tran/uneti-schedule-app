use gpui::{
    App, Div, Entity, FontWeight, IntoElement, ParentElement, Styled, Window, div, img,
    prelude::FluentBuilder, px,
};

use crate::{
    app::APP_VERSION,
    core::i18n::{self, t},
    ui::{
        assets::{Icon, LOGO},
        components::{ActionButton, Look, heading, label},
        theme::{ActiveTheme, Palette, ThemeMode},
        window,
        workspace::{Access, View, Workspace},
    },
};

const LOGO_SIZE: f32 = 26.0;

pub fn render(workspace: &Entity<Workspace>, _: &mut Window, cx: &App) -> Div {
    let palette = cx.palette();
    div()
        .flex_none()
        .flex()
        .items_center()
        .justify_between()
        .gap(px(10.0))
        .pb(px(8.0))
        .border_b_1()
        .border_color(palette.border)
        .child(title(palette))
        .child(actions(workspace, cx))
}

fn title(palette: &Palette) -> impl IntoElement {
    div()
        .flex_none()
        .flex()
        .items_center()
        .gap(px(6.0))
        .whitespace_nowrap()
        .text_size(px(16.0))
        .font_weight(FontWeight::SEMIBOLD)
        .child(img(LOGO).size(px(LOGO_SIZE)))
        .child(heading("app-title", t("title")))
        .child(
            label("app-version", format!("v{APP_VERSION}"))
                .mt(px(3.0))
                .text_size(px(11.0))
                .font_weight(FontWeight::NORMAL)
                .text_color(palette.muted),
        )
}

fn theme_icon(mode: ThemeMode) -> Icon {
    match mode {
        ThemeMode::Light => Icon::Sun,
        ThemeMode::Dark => Icon::Moon,
        ThemeMode::System => Icon::Monitor,
    }
}

fn actions(workspace: &Entity<Workspace>, cx: &App) -> Div {
    let state = workspace.read(cx);
    let access = state.access(cx);
    let is_grades = state.view() == View::Grades;
    let is_chat = state.chat.read(cx).is_open();
    let run = |action: fn(&mut Workspace, &mut gpui::Context<Workspace>)| {
        let workspace = workspace.clone();
        move |_: &gpui::ClickEvent, _: &mut Window, cx: &mut App| workspace.update(cx, action)
    };
    let updates = state.updates.clone();
    let language = i18n::lang().code().to_uppercase();

    div()
        .flex()
        .items_center()
        .gap(px(4.0))
        .child(
            ActionButton::text("language", language)
                .leading(Icon::Globe)
                .emphasized()
                .hint(t("changeLanguage"))
                .on_click(run(Workspace::toggle_language)),
        )
        .child(
            ActionButton::text("update", t("checkUpdate"))
                .disabled(updates.read(cx).is_checking())
                .on_click(move |_, _, cx| updates.update(cx, |updates, cx| updates.check(cx))),
        )
        .child(
            ActionButton::text("account", t(access.action()))
                .disabled(state.is_signing_in())
                .on_click(run(Workspace::sign_in_or_out)),
        )
        .when(access == Access::SignedIn, |actions| {
            actions.child(
                ActionButton::text("refresh", t("refresh"))
                    .disabled(state.is_refreshing())
                    .on_click(run(Workspace::refresh)),
            )
        })
        .child(
            ActionButton::text(
                "grades",
                if is_grades {
                    t("scheduleTab")
                } else {
                    "GPA".into()
                },
            )
            .look(if is_grades {
                Look::Active
            } else {
                Look::Standard
            })
            .on_click(run(Workspace::toggle_view)),
        )
        .child(
            ActionButton::square("assistant", Icon::MessageCircle, t("aiTitle"))
                .look(if is_chat {
                    Look::Engaged
                } else {
                    Look::Standard
                })
                .on_click(run(Workspace::toggle_chat)),
        )
        .child(
            ActionButton::square("theme", theme_icon(cx.theme_mode()), t("toggleTheme"))
                .on_click(run(Workspace::cycle_theme)),
        )
        .child(
            ActionButton::text("minimize", t("minimize")).on_click(|_, _, cx| window::minimize(cx)),
        )
        .child(ActionButton::text("exit", t("exit")).on_click(|_, _, cx| cx.quit()))
}
