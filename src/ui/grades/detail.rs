use gpui::{
    AnyElement, App, Context, Div, ElementId, Entity, FontWeight, InteractiveElement, IntoElement,
    ParentElement, Role, Stateful, StatefulInteractiveElement, Styled, Window, div,
    prelude::FluentBuilder, px, relative,
};
use gpui_base::Button;
use serde_json::Value;

use super::{
    Grades, GradesView,
    calculator::Calculator,
    score_sheet::{self, one_digit},
    tags::{attempt_tag, detail_badge, detail_grade, detail_pending, letter_tone},
    transcript::{Attempt, Course, semester_title},
};
use crate::{
    core::{
        format::number_of,
        i18n::{t, t_with},
        js,
    },
    ui::{
        assets::Icon,
        components::{Spoken, expander, focus_ring, heading, hover, icon, label},
        theme::{ActiveTheme, Palette, mix},
    },
};

const ICON: f32 = 14.0;
const DIMMED: f32 = 0.4;

pub fn render(
    grades: &Entity<Grades>,
    course: &Course,
    calculator: Entity<Calculator>,
    is_history_open: bool,
    window: &mut Window,
    cx: &mut Context<GradesView>,
) -> Div {
    let palette = cx.palette();
    let details = &course.details;
    div()
        .flex_none()
        .flex()
        .flex_col()
        .gap(px(10.0))
        .child(top_bar(grades, details, window, cx))
        .child(
            div()
                .flex()
                .flex_col()
                .gap(px(16.0))
                .px(px(18.0))
                .py(px(16.0))
                .rounded(px(8.0))
                .border_1()
                .border_color(palette.tint(0.08))
                .bg(palette.panel)
                .child(head(course, palette))
                .children(course.is_pending.then(|| pending_banner(palette)))
                .child(breakdown(details, palette))
                .child(calculator)
                .when(!course.previous.is_empty(), |surface| {
                    surface.child(history(&course.previous, is_history_open, palette, cx))
                }),
        )
}

fn separated(
    id: &'static str,
    parts: Vec<String>,
    mark: &'static str,
    palette: &Palette,
) -> Stateful<Div> {
    let line = div()
        .spoken(id, parts.join(", "))
        .flex()
        .flex_wrap()
        .items_center()
        .gap(px(7.0))
        .text_size(px(12.0))
        .text_color(palette.muted);
    parts
        .into_iter()
        .enumerate()
        .fold(line, |line, (index, part)| {
            line.when(index > 0, |line| {
                line.child(div().opacity(DIMMED).child(mark))
            })
            .child(part)
        })
}

fn field(details: &Value, name: &str) -> String {
    js::text_or_empty(&details[name])
}

fn top_bar(grades: &Entity<Grades>, details: &Value, window: &mut Window, cx: &mut App) -> Div {
    let palette = cx.palette();
    let credits = number_of(&details["credits"])
        .filter(|credits| *credits > 0.0)
        .map(|credits| format!("{} {}", js::number_text(credits), t("gpaColCredits")));
    let facts = [
        Some(semester_title(&field(details, "semester"))),
        credits,
        Some(field(details, "courseType")).filter(|kind| !kind.is_empty()),
    ];
    div()
        .flex()
        .flex_wrap()
        .items_center()
        .justify_between()
        .gap(px(12.0))
        .child(back_button(grades, window, cx))
        .child(separated(
            "course-context",
            facts.into_iter().flatten().collect(),
            "/",
            palette,
        ))
}

fn back_button(grades: &Entity<Grades>, window: &mut Window, cx: &mut App) -> impl IntoElement {
    const ID: &str = "course-back";
    let palette = cx.palette();
    let hover = hover(&ElementId::from(ID), window, cx);
    let color = mix(palette.text, palette.accent_light, hover.progress);
    let grades = grades.clone();
    Button::new(ID)
        .accessibility_id(ID)
        .accessibility_label(t("gpaDetailBack"))
        .flex_none()
        .h(px(28.0))
        .px(px(11.0))
        .gap(px(6.0))
        .rounded(px(6.0))
        .border_1()
        .border_color(mix(palette.tint(0.12), palette.accent, hover.progress))
        .bg(palette.card)
        .text_color(color)
        .text_size(px(12.0))
        .line_height(relative(1.0))
        .font_weight(FontWeight::SEMIBOLD)
        .cursor_pointer()
        .focus_visible(focus_ring(palette))
        .on_hover(hover.listener())
        .on_click(move |_, _, cx| grades.update(cx, Grades::close_course))
        .child(icon(Icon::ArrowLeft, ICON).text_color(color))
        .child(t("gpaDetailBack"))
}

fn head(course: &Course, palette: &Palette) -> Div {
    let details = &course.details;
    let labelled = |label: &str, name: &str| {
        Some(field(details, name))
            .filter(|value| !value.is_empty())
            .map(|value| format!("{}: {value}", t(label)))
    };
    let counted = if course.is_counted {
        "gpaDetailYes"
    } else {
        "gpaDetailNo"
    };
    let facts = [
        labelled("gpaDetailCourseCode", "courseId"),
        labelled("gpaDetailClassSection", "classSectionId"),
        labelled("gpaDetailClassName", "className"),
        Some(format!("{}: {}", t("gpaDetailCountGpa"), t(counted))),
    ];
    div()
        .flex()
        .items_start()
        .justify_between()
        .gap(px(16.0))
        .pb(px(14.0))
        .border_b_1()
        .border_color(palette.tint(0.07))
        .child(
            div()
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .gap(px(5.0))
                .child(
                    div()
                        .flex()
                        .flex_wrap()
                        .items_center()
                        .gap(px(8.0))
                        .child(
                            heading("course-name", course.name.clone())
                                .max_w_full()
                                .text_size(px(17.0))
                                .line_height(relative(1.3))
                                .font_weight(FontWeight::BOLD),
                        )
                        .child(
                            detail_badge(course.resolution, palette)
                                .spoken("course-state", course.resolution.label()),
                        ),
                )
                .child(separated(
                    "course-facts",
                    facts.into_iter().flatten().collect(),
                    "|",
                    palette,
                )),
        )
        .child(div().flex_none().child(final_score(course, palette)))
}

fn final_score(course: &Course, palette: &Palette) -> AnyElement {
    if course.is_pending {
        return detail_pending(palette).into_any_element();
    }
    let details = &course.details;
    let Some(score) = number_of(&details["finalScore"]) else {
        return score_sheet::empty(palette);
    };
    let letter = field(details, "letter");
    let point = number_of(&details["gradePoint"]).map(one_digit);
    let parts = [Some(one_digit(score)), point.clone(), Some(letter.clone())];
    let parts: Vec<String> = parts.into_iter().flatten().collect();
    div()
        .spoken(
            "final-score",
            format!("{}: {}", t("gpaDetailFinalOfficial"), parts.join(", ")),
        )
        .flex()
        .items_center()
        .gap(px(8.0))
        .child(
            div()
                .text_size(px(24.0))
                .line_height(relative(1.0))
                .font_weight(FontWeight::BOLD)
                .child(one_digit(score)),
        )
        .children(point.map(|point| {
            div()
                .text_size(px(13.0))
                .font_weight(FontWeight::SEMIBOLD)
                .text_color(palette.muted)
                .child(point)
        }))
        .when(!letter.is_empty(), |score| {
            score.child(detail_grade(&letter, palette))
        })
        .into_any_element()
}

fn pending_banner(palette: &Palette) -> Div {
    div()
        .flex()
        .items_center()
        .gap(px(8.0))
        .px(px(12.0))
        .py(px(8.0))
        .rounded(px(6.0))
        .border_1()
        .border_color(palette.blue.fill(0.22))
        .bg(palette.blue.fill(0.1))
        .text_size(px(12.0))
        .text_color(palette.highlight)
        .child(icon(Icon::Clock, ICON).text_color(palette.highlight))
        .child(
            label("pending-notice", t("gpaDetailPendingNotice"))
                .flex_1()
                .min_w_0(),
        )
}

fn breakdown(details: &Value, palette: &Palette) -> Div {
    div()
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(
            heading(
                "breakdown-title",
                t("gpaDetailSectionBreakdown").to_uppercase(),
            )
            .text_size(px(11.0))
            .font_weight(FontWeight::BOLD)
            .text_color(palette.muted),
        )
        .child(score_sheet::render(details, palette))
}

fn history(
    attempts: &[Attempt],
    is_open: bool,
    palette: &'static Palette,
    cx: &mut Context<GradesView>,
) -> Div {
    let label = t_with(
        "gpaDetailHistoryToggle",
        &[("count", &attempts.len().into())],
    );
    let view = cx.entity();
    let toggle = move |cx: &mut App| view.update(cx, GradesView::toggle_history);
    let toggle = expander("course-history", label.clone(), is_open, toggle)
        .self_start()
        .gap(px(6.0))
        .px(px(2.0))
        .py(px(4.0))
        .rounded(px(4.0))
        .text_size(px(12.0))
        .line_height(relative(1.25))
        .font_weight(FontWeight::SEMIBOLD)
        .text_color(palette.accent_light)
        .cursor_pointer()
        .focus_visible(focus_ring(palette))
        .child(icon(Icon::History, ICON).text_color(palette.accent_light))
        .child(label)
        .child(super::chevron(is_open, 12.0, palette.accent_light));
    div()
        .flex()
        .flex_col()
        .pt(px(10.0))
        .border_t_1()
        .border_color(palette.tint(0.07))
        .child(toggle)
        .when(is_open, |section| {
            section.child(
                div().flex().flex_col().gap(px(12.0)).pt(px(10.0)).children(
                    attempts
                        .iter()
                        .map(|attempt| past_attempt(attempt, palette)),
                ),
            )
        })
}

fn past_attempt(attempt: &Attempt, palette: &Palette) -> Stateful<Div> {
    let details = &attempt.details;
    let number = t_with(
        "gpaDetailHistoryAttempt",
        &[("num", &attempt.number.into())],
    );
    let semester = semester_title(&field(details, "semester"));
    let (state, tone) = if attempt.is_effective {
        ("gpaDetailHistoryEffective", Some(palette.green))
    } else if attempt.is_failed {
        ("gpaBadgeFailed", Some(palette.red))
    } else {
        ("gpaDetailHistorySuperseded", None)
    };
    let state = t(state);
    let title = format!("{number} - {semester}");
    let class = field(details, "classSectionId");
    div()
        .described(
            ("attempt", attempt.number),
            Role::Group,
            format!("{title}, {state}"),
        )
        .flex()
        .flex_col()
        .gap(px(6.0))
        .child(
            div()
                .flex()
                .flex_wrap()
                .items_center()
                .justify_between()
                .gap(px(8.0))
                .text_size(px(12.0))
                .child(
                    div()
                        .flex()
                        .flex_wrap()
                        .items_center()
                        .gap(px(8.0))
                        .child(div().font_weight(FontWeight::BOLD).child(title))
                        .child(attempt_tag(state, tone, palette)),
                )
                .child(
                    div()
                        .flex()
                        .items_center()
                        .gap(px(10.0))
                        .when(!class.is_empty(), |side| {
                            side.child(
                                div()
                                    .text_size(px(11.0))
                                    .text_color(palette.muted)
                                    .child(class),
                            )
                        })
                        .children(past_score(details, palette)),
                ),
        )
        .child(score_sheet::render(details, palette))
}

fn past_score(details: &Value, palette: &Palette) -> Option<Stateful<Div>> {
    let score = number_of(&details["finalScore"])?;
    let letter = field(details, "letter");
    let point = number_of(&details["gradePoint"]).map(|point| format!("/ {}", one_digit(point)));
    let parts = [Some(one_digit(score)), point.clone(), Some(letter.clone())];
    let parts: Vec<String> = parts.into_iter().flatten().collect();
    let color = letter_tone(&letter, palette).map_or(palette.text, |tone| tone.text);
    let bold = || div().font_weight(FontWeight::BOLD);
    Some(
        div()
            .spoken("attempt-score", parts.join(" "))
            .flex()
            .gap(px(4.0))
            .child(bold().child(one_digit(score)))
            .children(point)
            .child(bold().text_color(color).child(letter)),
    )
}
