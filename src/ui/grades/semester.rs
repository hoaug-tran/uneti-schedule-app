use gpui::{
    AnyElement, App, Div, Entity, FontWeight, InteractiveElement, IntoElement, ParentElement, Role,
    SharedString, Stateful, StatefulInteractiveElement, Styled, TextAlign, Window, div,
    prelude::FluentBuilder, px, relative,
};
use gpui_base::{Button, input::InputState};

use super::{
    Grades,
    choices::{Choices, Goal},
    projection::two_digits,
    tags::{current_badge, not_counted, row_badge, row_grade, row_pending},
    transcript::{Course, Semester},
};
use crate::{
    core::{
        i18n::{t, t_with},
        js::{self, num},
    },
    ui::{
        assets::Icon,
        components::{
            Dropdown, MenuItem, MenuSize, Spoken, TAG_RADIUS, focus_ring, heading, icon, label,
            text_field, tooltip,
        },
        theme::{ActiveTheme, Palette},
    },
};

const COLUMNS: [f32; 5] = [0.40, 0.08, 0.12, 0.22, 0.18];
const ROW_HEIGHT: f32 = 42.0;
const PENCIL: f32 = 12.0;
const DASH: f32 = 13.0;

pub fn render(
    grades: &Entity<Grades>,
    semester: &Semester,
    choices: &Choices,
    inputs: &impl Fn(&str) -> Option<Entity<InputState>>,
    window: &mut Window,
    cx: &mut App,
) -> Stateful<Div> {
    let palette = cx.palette();
    let title = SharedString::from(semester.title());
    div()
        .described(title.clone(), Role::Table, title)
        .flex_none()
        .flex()
        .flex_col()
        .mb(px(16.0))
        .rounded(px(8.0))
        .border_1()
        .border_color(palette.tint(0.08))
        .bg(palette.panel)
        .child(head(semester, palette))
        .child(column_names(palette))
        .children(semester.courses.iter().map(|course| {
            let input = inputs(&course.key);
            row(grades, course, choices, input, window, cx)
        }))
}

fn head(semester: &Semester, palette: &Palette) -> Div {
    let summary = if semester.is_current {
        t_with(
            "gpaCurrentSemSummary",
            &[("credits", &num(semester.registered))],
        )
    } else {
        t_with(
            "gpaSemSummary",
            &[
                ("gpa", &two_digits(semester.gpa).into()),
                ("credits", &num(semester.earned)),
            ],
        )
    };
    div()
        .flex()
        .items_center()
        .justify_between()
        .h(px(36.67))
        .px(px(14.0))
        .rounded_t(px(7.0))
        .bg(palette.tint(palette.pick(0.04, 0.03)))
        .border_b_1()
        .border_color(palette.tint(0.06))
        .text_size(px(12.0))
        .child(
            div()
                .flex()
                .items_center()
                .gap(px(8.0))
                .font_weight(FontWeight::BOLD)
                .text_color(palette.accent_light)
                .child(heading("semester-title", semester.title()))
                .children(semester.is_current.then(|| current_badge(palette))),
        )
        .child(label("semester-summary", summary).text_color(palette.muted))
}

fn cell(column: usize) -> Div {
    let cell = div()
        .w(relative(COLUMNS[column]))
        .flex_none()
        .flex()
        .items_center()
        .px(px(12.0));
    if column == 0 {
        cell
    } else {
        cell.justify_center()
    }
}

fn column_names(palette: &Palette) -> Div {
    let names = [
        "gpaColSubject",
        "gpaColCredits",
        "gpaColLetter",
        "gpaProjectedCol",
        "gpaTargetCol",
    ];
    const EDITABLE: usize = 3;
    div()
        .flex()
        .h(px(36.33))
        .bg(palette.heading)
        .border_b_1()
        .border_color(palette.tint(0.05))
        .text_size(px(12.0))
        .font_weight(FontWeight::SEMIBOLD)
        .text_color(palette.muted)
        .children(names.into_iter().enumerate().map(|(column, key)| {
            cell(column)
                .gap(px(4.0))
                .whitespace_nowrap()
                .child(t(key).to_uppercase())
                .when(column == EDITABLE, |cell| {
                    cell.child(icon(Icon::Pencil, PENCIL).text_color(palette.muted))
                })
        }))
}

fn dash(palette: &Palette) -> AnyElement {
    icon(Icon::Minus, DASH)
        .text_color(palette.text)
        .into_any_element()
}

fn summary(course: &Course, credits: &str) -> String {
    let mut parts = vec![
        course.name.to_string(),
        format!("{} {credits}", t("gpaColCredits")),
    ];
    if course.is_pending {
        parts.push(t("gpaTagPendingLetter"));
    } else if !course.letter.is_empty() {
        parts.push(format!("{} {}", t("gpaColLetter"), course.letter));
    }
    if course.resolution.is_remarkable() {
        parts.push(course.resolution.label());
    }
    if !course.is_counted {
        parts.push(t("gpaTagNoGpa"));
    }
    parts.join(", ")
}

fn row(
    grades: &Entity<Grades>,
    course: &Course,
    choices: &Choices,
    input: Option<Entity<InputState>>,
    window: &mut Window,
    cx: &mut App,
) -> Stateful<Div> {
    let palette = cx.palette();
    let letter = if course.is_pending {
        row_pending(palette).into_any_element()
    } else if course.letter.is_empty() {
        dash(palette)
    } else {
        row_grade(&course.letter, palette).into_any_element()
    };
    let score = match input.filter(|_| course.is_counted) {
        Some(input) => {
            let has_choice = choices.score(&course.key).is_some();
            score_field(&input, has_choice, window, cx).into_any_element()
        }
        None => not_counted(palette).into_any_element(),
    };
    let credits = course
        .credits
        .map_or_else(|| "-".to_owned(), js::number_text);
    let row_id = SharedString::from(format!("row-{}", course.key));
    div()
        .described(row_id, Role::Row, summary(course, &credits))
        .flex()
        .min_h(px(ROW_HEIGHT))
        .border_b_1()
        .border_color(palette.tint(0.05))
        .text_size(px(13.0))
        .child(name(grades, course, palette))
        .child(cell(1).child(credits))
        .child(cell(2).child(letter))
        .child(cell(3).child(score))
        .child(cell(4).child(goal(grades, course, choices, palette)))
}

fn name(grades: &Entity<Grades>, course: &Course, palette: &'static Palette) -> Div {
    let (grades, key) = (grades.clone(), course.key.clone());
    let link = Button::new(SharedString::from(format!("course-{key}")))
        .accessibility_id(format!("course-{key}"))
        .accessibility_label(course.name.clone())
        .justify_start()
        .max_w_full()
        .rounded(px(3.0))
        .text_left()
        .line_height(relative(1.4))
        .font_weight(FontWeight::MEDIUM)
        .cursor_pointer()
        .hover(|style| style.text_color(palette.accent_light).underline())
        .focus_visible(focus_ring(palette))
        .tooltip(tooltip(t("gpaDetailViewHint")))
        .on_click(move |_, _, cx| {
            grades.update(cx, |grades, cx| grades.open_course(key.clone(), cx));
        })
        .child(div().min_w_0().child(course.name.clone()));
    let badge = course.resolution.is_remarkable().then(|| {
        row_badge(&course.key, course.resolution, palette)
            .when_some(course.improvement.clone(), |badge, improvement| {
                badge.tooltip(tooltip(improvement))
            })
    });
    cell(0)
        .flex_wrap()
        .gap(px(6.0))
        .py(px(10.0))
        .child(link)
        .children(badge)
}

fn score_field(input: &Entity<InputState>, has_choice: bool, window: &Window, cx: &App) -> Div {
    let palette = cx.palette();
    let field = text_field(input, window, cx)
        .w(px(52.0))
        .h(px(21.33))
        .px(px(4.0))
        .rounded(px(TAG_RADIUS))
        .text_size(px(12.0))
        .text_align(TextAlign::Center);
    if has_choice {
        field
            .border_color(palette.blue.fill(0.6))
            .bg(palette.blue.fill(0.1))
            .text_color(palette.highlight)
            .font_weight(FontWeight::SEMIBOLD)
    } else {
        field.bg(palette.tint(palette.pick(0.07, 0.04)))
    }
}

fn goal(
    grades: &Entity<Grades>,
    course: &Course,
    choices: &Choices,
    palette: &'static Palette,
) -> AnyElement {
    let goals: Vec<Goal> = Goal::above(course.point).collect();
    if !course.is_counted || course.is_pending || goals.is_empty() {
        return dash(palette);
    }
    let chosen = choices.grade(&course.key);
    let mut items: Vec<MenuItem> = goals
        .iter()
        .map(|goal| MenuItem::new(goal.letter, Some(goal.letter) == chosen))
        .collect();
    if chosen.is_some() {
        items.push(MenuItem::removal(t("gpaCustomUnselect")));
    }
    let (grades, key) = (grades.clone(), course.key.clone());
    let label = chosen.map_or_else(
        || format!("+ {}", t("gpaCustomSelectSubject")),
        ToOwned::to_owned,
    );
    Dropdown::new(
        SharedString::from(format!("goal-{key}")),
        format!("{}: {}", t("gpaTargetCol"), course.name),
        MenuSize::Compact,
        palette.amber.text,
    )
    .items(items)
    .on_select(move |index, _, cx| {
        let goal = goals.get(index).copied();
        grades.update(cx, |grades, cx| grades.aim(&key, goal, cx));
    })
    .trigger(move |is_open, palette| goal_trigger(label, chosen.is_some(), is_open, palette))
    .into_any_element()
}

fn goal_trigger(label: String, is_chosen: bool, is_open: bool, palette: &'static Palette) -> Div {
    let trigger = div()
        .w(px(68.0))
        .h(px(24.0))
        .flex()
        .items_center()
        .justify_center()
        .gap(px(4.0))
        .rounded(px(TAG_RADIUS))
        .border_1()
        .text_size(px(11.0))
        .line_height(relative(1.0))
        .whitespace_nowrap();
    let (trigger, color) = if is_chosen {
        let tone = palette.amber;
        (
            trigger
                .border_color(tone.fill(0.5))
                .bg(tone.fill(0.18))
                .font_weight(FontWeight::BOLD)
                .hover(|style| style.bg(tone.fill(0.28))),
            tone.text,
        )
    } else {
        (
            trigger
                .border_color(palette.tint(0.12))
                .bg(palette.tint(0.05))
                .font_weight(FontWeight::SEMIBOLD)
                .hover(|style| {
                    style
                        .bg(palette.blue.fill(0.15))
                        .border_color(palette.blue.fill(0.45))
                }),
            palette.muted,
        )
    };
    trigger
        .text_color(color)
        .child(label)
        .child(super::chevron(is_open, 10.0, color))
}
