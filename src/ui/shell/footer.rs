use gpui::{App, Div, Entity, FontWeight, ParentElement, Stateful, Styled, div, px, relative};

use crate::{
    core::i18n::t,
    ui::{
        assets::Icon,
        components::{ActionButton, Spoken, icon, label},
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
        None => details.child(label("no-data", t("noData"))),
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

fn week_details(week: &Week, palette: &Palette) -> Vec<Stateful<Div>> {
    let updated = label(
        "updated-at",
        format!("{}: {}", t("updated"), format::date_time(week.updated_at)),
    );
    let stale = week
        .is_stale
        .then(|| label("saved-data", t("cachedDataWarning")).text_color(palette.amber.text));
    let monday = format!("{}: {}", t("week"), format::date(week.monday));
    let sunday = format::date(week.sunday());
    let range = div()
        .spoken("week-range", format!("{monday} - {sunday}"))
        .flex()
        .items_center()
        .gap(px(4.0))
        .font_weight(FontWeight::BOLD)
        .text_color(palette.text)
        .child(monday)
        .child(icon(Icon::ArrowRight, 13.0).text_color(palette.text))
        .child(sunday);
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
