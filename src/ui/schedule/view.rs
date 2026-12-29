use std::{array, time::Duration};

use gpui::{
    AnyElement, App, BoxShadow, Context, Div, ElementId, Entity, FontWeight, IntoElement,
    ParentElement, Render, Rgba, Role, ScrollHandle, SharedString, Stateful,
    StatefulInteractiveElement, Styled, Window, div, linear_color_stop, linear_gradient, point,
    prelude::FluentBuilder, px, relative,
};
use gpui_base::transition;

use super::{
    Schedule,
    week::{DAYS, Lesson, LessonKind, Week, day_of},
};
use crate::{
    core::{date::vietnam_now, i18n::t},
    ui::{
        components::{
            ScrollArea, Skeleton, Spoken, TAG_RADIUS, child_id, hover, label, soft_landing,
        },
        format,
        theme::{ActiveTheme, BLACK, Palette, TRANSPARENT, WHITE, accents, fade, mix},
    },
};

const COLUMN_WIDTH: f32 = 220.0;
const COLUMN_GAP: f32 = 14.0;
const TODAY_PADDING: f32 = 4.0;
const DOWNWARDS: f32 = 180.0;
const FADE_SHARE: f32 = 0.15;
const LIFT: f32 = 2.0;
const LIFT_TIME: Duration = Duration::from_millis(180);
const TAG_FILL: f32 = 0.2;
const TAG_WIDTH: f32 = 30.0;

pub struct ScheduleView {
    schedule: Entity<Schedule>,
    calendar: ScrollHandle,
    days: [ScrollHandle; DAYS],
}

impl ScheduleView {
    pub fn new(schedule: Entity<Schedule>, cx: &mut Context<Self>) -> Self {
        cx.observe(&schedule, |_, _, cx| cx.notify()).detach();
        Self {
            schedule,
            calendar: ScrollHandle::new(),
            days: array::from_fn(|_| ScrollHandle::new()),
        }
    }

    fn calendar(&self, columns: Vec<AnyElement>) -> ScrollArea {
        ScrollArea::horizontal("calendar", &self.calendar)
            .flex()
            .flex_row()
            .gap(px(COLUMN_GAP))
            .children(columns)
    }
}

impl Render for ScheduleView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let palette = cx.palette();
        let schedule = self.schedule.clone();
        let schedule = schedule.read(cx);
        let columns = match schedule.week() {
            Some(week) => {
                let week = week.clone();
                (0..DAYS)
                    .map(|index| self.day(&week, index, palette, window, cx))
                    .collect()
            }
            None => (0..DAYS).map(|index| loading_day(index, palette)).collect(),
        };
        self.calendar(columns)
    }
}

impl ScheduleView {
    fn day(
        &self,
        week: &Week,
        index: usize,
        palette: &'static Palette,
        window: &mut Window,
        cx: &mut App,
    ) -> AnyElement {
        let date = day_of(week.monday, index);
        let is_today = date == vietnam_now().date();
        let lessons = &week.days[index];
        let body = if lessons.is_empty() {
            no_class(palette).into_any_element()
        } else {
            ScrollArea::vertical(("day", index), &self.days[index])
                .flex()
                .flex_col()
                .gap(px(10.0))
                .pt(px(LIFT))
                .pr(px(2.0))
                .children(lessons.iter().enumerate().map(|(position, lesson)| {
                    let id = ElementId::NamedInteger(week.monday.to_string().into(), {
                        (index * usize::from(u8::MAX) + position) as u64
                    });
                    card(id, lesson, palette, window, cx)
                }))
                .into_any_element()
        };
        let name = format::week_day(date);
        column(index, is_today, palette)
            .described(("week-day", index), Role::List, name.clone())
            .child(day_header(is_today, palette).child(name))
            .child(body)
            .into_any_element()
    }
}

fn vertical_fade(color: Rgba, is_start: bool) -> gpui::Background {
    let clear = fade(color, 0.0);
    let (top, bottom) = if is_start {
        (clear, color)
    } else {
        (color, clear)
    };
    linear_gradient(
        DOWNWARDS,
        linear_color_stop(top, 0.0),
        linear_color_stop(bottom, 1.0),
    )
}

fn faded_strip(color: Rgba) -> Div {
    div()
        .absolute()
        .top_0()
        .bottom_0()
        .flex()
        .flex_col()
        .child(div().h(relative(FADE_SHARE)).bg(vertical_fade(color, true)))
        .child(div().flex_1().bg(color))
        .child(
            div()
                .h(relative(FADE_SHARE))
                .bg(vertical_fade(color, false)),
        )
}

fn column(index: usize, is_today: bool, palette: &Palette) -> Div {
    let gap = px(-COLUMN_GAP / 2.0);
    let edge = palette.tint(palette.pick(0.22, 0.2));
    div()
        .relative()
        .flex_none()
        .w(px(COLUMN_WIDTH))
        .h_full()
        .flex()
        .flex_col()
        .when(is_today, |column| {
            column
                .px(px(TODAY_PADDING))
                .child(faded_strip(palette.tint(0.03)).left_0().right_0())
                .child(faded_strip(edge).left(gap).w(px(1.0)))
                .child(faded_strip(edge).right(gap).w(px(1.0)))
        })
        .when(!is_today && index + 1 < DAYS, |column| {
            column.child(
                div()
                    .absolute()
                    .top_0()
                    .bottom_0()
                    .right(gap)
                    .w(px(1.0))
                    .bg(palette.tint(0.06)),
            )
        })
}

fn day_header(is_today: bool, palette: &Palette) -> Div {
    let header = div()
        .flex_none()
        .p(px(8.0))
        .mb(px(12.0 - LIFT))
        .rounded(px(8.0))
        .border_1()
        .text_center()
        .text_size(px(14.0));
    if is_today {
        header
            .bg(palette.tint(palette.pick(0.08, 0.05)))
            .border_color(palette.tint(palette.pick(0.18, 0.15)))
            .text_color(palette.today_text)
            .font_weight(FontWeight::BOLD)
    } else {
        header
            .bg(palette.card)
            .border_color(palette.border)
            .font_weight(FontWeight::SEMIBOLD)
    }
}

fn no_class(palette: &Palette) -> Stateful<Div> {
    label("no-class", t("noClass"))
        .flex_1()
        .flex()
        .items_center()
        .justify_center()
        .text_center()
        .text_size(px(13.0))
        .italic()
        .opacity(0.7)
        .text_color(palette.muted)
}

fn loading_day(index: usize, palette: &Palette) -> AnyElement {
    column(index, false, palette)
        .child(
            day_header(false, palette).child(
                Skeleton::new(("day-name", index))
                    .h(px(18.0))
                    .w(relative(0.8))
                    .mx_auto(),
            ),
        )
        .child(
            Skeleton::new(("day-lessons", index))
                .flex_1()
                .mt(px(LIFT))
                .rounded(px(8.0)),
        )
        .into_any_element()
}

fn separator(palette: &Palette) -> Div {
    div().mx(px(2.0)).text_color(palette.separator).child("|")
}

fn tag(lesson: &Lesson) -> Div {
    let (text, fill) = match lesson.kind {
        LessonKind::Lecture => (accents::LECTURE, fade(accents::LECTURE_FILL, TAG_FILL)),
        LessonKind::Practice => (accents::SUCCESS, fade(accents::SUCCESS, TAG_FILL)),
        LessonKind::Online => (accents::WARNING, fade(accents::WARNING, TAG_FILL)),
        LessonKind::Exam => (WHITE, accents::EXAM),
    };
    let label = match lesson.kind {
        LessonKind::Exam => lesson.label.to_uppercase().into(),
        _ => lesson.label.clone(),
    };
    div()
        .min_w(px(TAG_WIDTH))
        .px(px(6.0))
        .py(px(1.5))
        .text_center()
        .rounded(px(TAG_RADIUS))
        .text_size(px(10.5))
        .line_height(relative(1.2))
        .text_color(text)
        .bg(fill)
        .child(label)
}

fn period(lesson: &Lesson) -> SharedString {
    format!("{} {}", t("period"), lesson.periods).into()
}

fn teacher(lesson: &Lesson) -> SharedString {
    format!("{} {}", t("instructor"), lesson.teacher).into()
}

fn summary(lesson: &Lesson) -> String {
    let mut parts = vec![
        lesson.subject.clone(),
        lesson.label.clone(),
        period(lesson),
        lesson.time.clone(),
        lesson.session.clone(),
        lesson.room.clone(),
    ];
    if !lesson.teacher.is_empty() {
        parts.push(teacher(lesson));
    }
    parts.retain(|part| !part.is_empty());
    parts.join(", ")
}

fn period_line(lesson: &Lesson, palette: &Palette) -> Div {
    let parts = [period(lesson), lesson.time.clone(), lesson.session.clone()];
    let line = div()
        .flex()
        .flex_wrap()
        .items_center()
        .gap_x(px(6.0))
        .gap_y(px(3.0))
        .text_size(px(12.5))
        .line_height(relative(1.55))
        .font_weight(FontWeight::SEMIBOLD)
        .text_color(palette.accent_light);
    parts
        .into_iter()
        .enumerate()
        .fold(line, |line, (index, part)| {
            line.when(index > 0, |line| line.child(separator(palette)))
                .child(part)
        })
        .child(tag(lesson))
}

fn card(
    id: ElementId,
    lesson: &Lesson,
    palette: &Palette,
    window: &mut Window,
    cx: &mut App,
) -> AnyElement {
    let is_exam = lesson.kind == LessonKind::Exam;
    let hover = hover(&id, window, cx);
    let raised = transition(
        child_id(&id, "lift"),
        if hover.progress > 0.0 { 1.0 } else { 0.0 },
        soft_landing(LIFT_TIME),
        window,
        cx,
    );
    let blend = |from, to| mix(from, to, hover.progress);
    let shadow = BoxShadow {
        color: fade(BLACK, 0.2 * raised).into(),
        offset: point(px(0.0), px(4.0)),
        blur_radius: px(12.0),
        spread_radius: px(0.0),
        inset: false,
    };
    let edge = if is_exam {
        accents::EXAM_EDGE
    } else {
        blend(palette.border, palette.accent)
    };
    let (room, room_weight) = if is_exam {
        (accents::EXAM_ROOM, FontWeight::BOLD)
    } else {
        (accents::SUCCESS, FontWeight::SEMIBOLD)
    };

    div()
        .described(id, Role::ListItem, summary(lesson))
        .relative()
        .top(px(-LIFT * raised))
        .flex_none()
        .flex()
        .flex_col()
        .gap(px(7.0))
        .px(px(12.0))
        .py(px(11.0))
        .rounded(px(6.0))
        .border_1()
        .when(is_exam, |card| card.border_l(px(4.0)))
        .border_color(edge)
        .bg(blend(palette.card, palette.card_hover))
        .when(raised > 0.0, |card| card.shadow(vec![shadow]))
        .on_hover(hover.listener())
        .when(!is_exam, |card| {
            card.child(
                div()
                    .absolute()
                    .top_0()
                    .bottom_0()
                    .left_0()
                    .w(px(3.0))
                    .rounded_l(px(5.0))
                    .bg(mix(TRANSPARENT, palette.accent, hover.progress)),
            )
        })
        .child(
            div()
                .mb(px(1.0))
                .text_size(px(14.0))
                .line_height(relative(1.35))
                .font_weight(FontWeight::SEMIBOLD)
                .child(lesson.subject.clone()),
        )
        .child(period_line(lesson, palette))
        .child(
            div()
                .text_size(px(12.5))
                .line_height(relative(1.4))
                .font_weight(room_weight)
                .text_color(room)
                .child(lesson.room.clone()),
        )
        .when(!lesson.teacher.is_empty(), |card| {
            card.child(
                div()
                    .text_size(px(11.5))
                    .line_height(relative(1.4))
                    .text_color(palette.muted)
                    .child(teacher(lesson)),
            )
        })
        .into_any_element()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_lesson_without_its_missing_parts() {
        let lesson = Lesson {
            subject: "Mạng máy tính".into(),
            periods: "4 - 6".into(),
            time: "09:30 - 11:55".into(),
            session: "Sáng".into(),
            kind: LessonKind::Lecture,
            label: "LT".into(),
            room: "".into(),
            teacher: "".into(),
        };
        assert_eq!(
            summary(&lesson),
            "Mạng máy tính, LT, Tiết 4 - 6, 09:30 - 11:55, Sáng"
        );
    }
}
