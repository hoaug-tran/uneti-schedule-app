use gpui::{App, Div, Entity, FontWeight, ParentElement, Styled, div, px, relative};

use crate::{
    core::i18n::t,
    ui::{
        assets::Icon,
        components::{ActionButton, icon},
        format,
        schedule::{Direction, Schedule, Week},
        theme::{ActiveTheme, Palette},
        workspace::Workspace,
    },
};

pub fn render(workspace: &Entity<Workspace>, cx: &App) -> Div {
    let palette = cx.palette();
    let schedule = &workspace.read(cx).schedule;
    let details = div()
        .text_size(px(13.0))
        .line_height(relative(1.33))
        .text_color(palette.muted);
    let details = match schedule.read(cx).week() {
        Some(week) => details.children(week_details(week, palette)),
        None => details.child(t("noData")),
    };
    div()
        .flex_none()
        .flex()
        .items_center()
        .justify_between()
        .mt(px(4.0))
        .child(details)
        .child(navigation(schedule, cx))
}

fn week_details(week: &Week, palette: &Palette) -> Vec<Div> {
    let updated = div().child(format!(
        "{}: {}",
        t("updated"),
        format::date_time(week.updated_at)
    ));
    let stale = week.is_stale.then(|| {
        div()
            .text_color(palette.amber.text)
            .child(t("cachedDataWarning"))
    });
    let range = div()
        .flex()
        .items_center()
        .gap(px(4.0))
        .font_weight(FontWeight::BOLD)
        .text_color(palette.text)
        .child(format!("{}: {}", t("week"), format::date(week.monday)))
        .child(icon(Icon::ArrowRight, 13.0).text_color(palette.text))
        .child(format::date(week.sunday()));
    [Some(updated), stale, Some(range)]
        .into_iter()
        .flatten()
        .collect()
}

fn navigation(schedule: &Entity<Schedule>, cx: &App) -> Div {
    let turn = |direction| {
        let schedule = schedule.clone();
        move |_: &gpui::ClickEvent, _: &mut gpui::Window, cx: &mut App| {
            schedule.update(cx, |schedule, cx| schedule.turn(direction, cx));
        }
    };
    let current = schedule.clone();
    div()
        .flex()
        .gap(px(9.0))
        .child(
            ActionButton::text("previous-week", t("previous"))
                .leading(Icon::ChevronLeft)
                .on_click(turn(Direction::Previous)),
        )
        .child(
            ActionButton::text("current-week", t("currentWeek"))
                .disabled(schedule.read(cx).is_current_week())
                .on_click(move |_, _, cx| current.update(cx, Schedule::show_current)),
        )
        .child(
            ActionButton::text("next-week", t("next"))
                .trailing(Icon::ChevronRight)
                .on_click(turn(Direction::Next)),
        )
}
