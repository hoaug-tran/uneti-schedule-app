use gpui::{
    App, Context, Div, ElementId, Entity, FontWeight, InteractiveElement, IntoElement,
    ParentElement, RenderOnce, Role, Stateful, StatefulInteractiveElement, Styled, Window, div,
    prelude::FluentBuilder, px, relative,
};
use gpui_base::Button;

use super::{
    Grades,
    choices::{Choices, Target},
    projection::{Change, Outlook, Projection, two_digits},
    tags::health_pill,
    transcript::Transcript,
};
use crate::{
    core::{
        i18n::{t, t_with},
        js::{self, num},
    },
    ui::{
        assets::Icon,
        components::{
            Dropdown, MenuItem, MenuSize, Spoken, focus_ring, hover, icon, label, tooltip,
        },
        theme::{ActiveTheme, BLACK, Palette, Tone, fade, mix},
    },
};

const COLUMNS: f32 = 4.0;
const COLUMN_NAMES: [&str; 3] = ["gpaSummaryActual", "gpaSummaryProjected", "gpaSummaryDelta"];
const RETAKE_LIMIT_PERCENT: f64 = 5.0;
const PERCENT: f64 = 100.0;
const SMALL_ICON: f32 = 13.0;
const BUTTON_ICON: f32 = 14.0;
const CONTROL_HEIGHT: f32 = 28.0;

pub fn render(
    grades: &Entity<Grades>,
    transcript: &Transcript,
    choices: &Choices,
    projection: &Projection,
    palette: &'static Palette,
) -> Div {
    div()
        .flex_none()
        .flex()
        .flex_col()
        .mb(px(14.0))
        .rounded(px(8.0))
        .border_1()
        .border_color(palette.tint(0.08))
        .bg(palette.panel)
        .child(header(palette))
        .children(figures(transcript, projection, palette))
        .children(health(transcript, palette))
        .child(footer(grades, choices, projection, palette))
}

fn cell() -> Div {
    div()
        .w(relative(1.0 / COLUMNS))
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .gap(px(4.0))
        .px(px(12.0))
}

fn header(palette: &Palette) -> Div {
    div()
        .flex()
        .h(px(35.0))
        .rounded_t(px(7.0))
        .bg(palette.heading)
        .border_b_1()
        .border_color(palette.tint(0.05))
        .text_size(px(11.0))
        .font_weight(FontWeight::SEMIBOLD)
        .text_color(palette.muted)
        .child(cell())
        .children(COLUMN_NAMES.map(|key| cell().child(t(key).to_uppercase())))
}

fn row(
    id: &'static str,
    label: &str,
    values: [Option<String>; 3],
    palette: &Palette,
) -> Stateful<Div> {
    let values: Vec<String> = COLUMN_NAMES
        .iter()
        .zip(values)
        .filter_map(|(name, value)| Some(format!("{} {}", t(name), value?)))
        .collect();
    div()
        .described(id, Role::Row, format!("{label}: {}", values.join(", ")))
        .flex()
        .h(px(38.0))
        .text_size(px(13.0))
        .border_b_1()
        .border_color(palette.tint(0.05))
        .child(
            cell()
                .justify_start()
                .text_size(px(12.0))
                .text_color(palette.muted)
                .child(label.to_owned()),
        )
}

fn strong(text: String) -> Div {
    div().font_weight(FontWeight::BOLD).child(text)
}

fn dash(palette: &Palette) -> Div {
    div().child(icon(Icon::Minus, SMALL_ICON).text_color(palette.muted))
}

fn delta(change: Change, icons: Option<(Icon, Icon)>, text: String, palette: &Palette) -> Div {
    let (tone, name) = match change {
        Change::None => {
            return dash(palette);
        }
        Change::Up(_) => (palette.green, icons.map(|icons| icons.0)),
        Change::Down(_) => (palette.red, icons.map(|icons| icons.1)),
    };
    div()
        .flex()
        .items_center()
        .gap(px(4.0))
        .font_weight(FontWeight::BOLD)
        .text_color(tone.text)
        .children(name.map(|name| icon(name, SMALL_ICON).text_color(tone.text)))
        .child(text)
}

fn change_text(change: Change) -> Option<String> {
    match change {
        Change::None => None,
        Change::Up(by) => Some(format!("+{}", two_digits(by))),
        Change::Down(by) => Some(two_digits(by)),
    }
}

fn numeric(change: Change, palette: &Palette) -> Div {
    let text = change_text(change).unwrap_or_default();
    delta(change, None, text, palette)
}

fn figures(
    transcript: &Transcript,
    projection: &Projection,
    palette: &Palette,
) -> Vec<Stateful<Div>> {
    let official = &transcript.official;
    let estimate = projection
        .local_gpa
        .map(|gpa| format!("{}*", two_digits(gpa)));
    let projected = projection.gpa.map(two_digits);
    let values = [
        official.gpa.map(two_digits).or_else(|| estimate.clone()),
        projected.clone(),
        change_text(projection.gpa_change),
    ];
    let current = match (official.gpa, estimate) {
        (Some(gpa), _) => strong(two_digits(gpa)).into_any_element(),
        (None, Some(estimate)) => div()
            .id("local-gpa")
            .text_color(palette.muted)
            .tooltip(tooltip(t("gpaSignInUpdate")))
            .child(estimate)
            .into_any_element(),
        (None, None) => dash(palette).into_any_element(),
    };
    let mut rows = vec![
        row("gpa-4", "GPA / 4.0", values, palette)
            .child(cell().child(current))
            .child(cell().child(projected.map_or_else(|| dash(palette), strong)))
            .child(cell().child(numeric(projection.gpa_change, palette))),
    ];
    if let Some(gpa10) = official.gpa10 {
        let values = [
            Some(two_digits(gpa10)),
            projection.gpa10.map(two_digits),
            change_text(projection.gpa10_change),
        ];
        let projected = match projection.gpa10 {
            Some(gpa10) => div().child(two_digits(gpa10)),
            None => dash(palette),
        };
        rows.push(
            row("gpa-10", "GPA / 10", values, palette)
                .child(cell().child(two_digits(gpa10)))
                .child(cell().child(projected))
                .child(cell().child(numeric(projection.gpa10_change, palette))),
        );
    }
    let added = projection.added_credits;
    let (added_change, added_text) = if added > 0.0 {
        let text = format!("+{} {}", js::number_text(added), t("gpaCreditsUnit"));
        (Change::Up(added), text)
    } else {
        (Change::None, String::new())
    };
    let values = [
        Some(js::number_text(projection.credits)),
        Some(js::number_text(projection.credits + added)),
        (added > 0.0).then(|| added_text.clone()),
    ];
    rows.push(
        row("credits", &t("gpaSummaryCredits"), values, palette)
            .child(cell().child(js::number_text(projection.credits)))
            .child(cell().child(strong(js::number_text(projection.credits + added))))
            .child(cell().child(delta(added_change, None, added_text, palette))),
    );
    let values = [
        projection.rank.clone(),
        projection.projected_rank.clone(),
        None,
    ];
    rows.push(
        row("rank", &t("gpaSummaryRank"), values, palette)
            .child(
                cell().child(
                    projection
                        .rank
                        .clone()
                        .map_or_else(|| dash(palette), |rank| div().child(rank)),
                ),
            )
            .child(
                cell().child(
                    projection
                        .projected_rank
                        .clone()
                        .map_or_else(|| dash(palette), strong),
                ),
            )
            .child(cell().child(delta(
                projection.rank_change,
                Some((Icon::TrendingUp, Icon::TrendingDown)),
                projection.projected_rank.clone().unwrap_or_default(),
                palette,
            ))),
    );
    rows
}

fn health(transcript: &Transcript, palette: &Palette) -> Option<Div> {
    let stats = &transcript.stats;
    let mut pills = Vec::new();
    if stats.failed_credits > 0.0 {
        let label = t_with("gpaHealthDebt", &[("credits", &num(stats.failed_credits))]);
        pills.push((label, Some(palette.amber)));
    }
    if stats.retake_credits > 0.0 {
        let credits = num(stats.retake_credits);
        pills.push(match transcript.required_credits {
            Some(total) => {
                let percent = js::round_to(stats.retake_credits / total * PERCENT, 1);
                let label = t_with(
                    "gpaHealthRetakePct",
                    &[
                        ("credits", &credits),
                        ("total", &num(total)),
                        ("pct", &js::to_fixed(percent, 1).into()),
                    ],
                );
                let tone = (percent > RETAKE_LIMIT_PERCENT).then_some(palette.amber);
                (label, tone)
            }
            None => {
                let label = t_with("gpaHealthRetake", &[("credits", &credits)]);
                (label, None)
            }
        });
    }
    if stats.improved > 0 {
        let label = t_with("gpaHealthImproved", &[("count", &stats.improved.into())]);
        pills.push((label, Some(palette.green)));
    }
    (!pills.is_empty()).then(|| {
        div()
            .flex()
            .flex_wrap()
            .items_center()
            .gap(px(6.0))
            .px(px(14.0))
            .py(px(8.0))
            .bg(fade(BLACK, palette.pick(0.06, 0.03)))
            .children(pills.into_iter().enumerate().map(|(index, (label, tone))| {
                health_pill(label.clone(), tone, palette).spoken(("health", index), label)
            }))
    })
}

fn footer(
    grades: &Entity<Grades>,
    choices: &Choices,
    projection: &Projection,
    palette: &'static Palette,
) -> Div {
    let outlook = projection.outlook;
    let message = label(
        "grades-outlook",
        outlook.describe(choices.target, choices.planned()),
    )
    .flex_1()
    .min_w_0()
    .truncate()
    .text_size(px(12.0))
    .map(|message| match outlook {
        Outlook::Ungraded => message.text_color(palette.muted),
        Outlook::Achieved | Outlook::Reached { .. } => message
            .font_weight(FontWeight::SEMIBOLD)
            .text_color(palette.green.text),
        Outlook::Unplanned { .. } | Outlook::Short { .. } => message.text_color(palette.red.text),
    });
    let action = if !choices.is_empty() {
        Some(PlanButton {
            id: "grades-reset",
            label: t("gpaResetBtn"),
            leading: None,
            tone: palette.red,
            grades: grades.clone(),
            action: Grades::clear_choices,
        })
    } else if matches!(outlook, Outlook::Unplanned { .. }) {
        Some(PlanButton {
            id: "grades-suggest",
            label: t("gpaAutoSuggestBtn"),
            leading: Some(Icon::Sparkles),
            tone: palette.blue,
            grades: grades.clone(),
            action: Grades::suggest,
        })
    } else {
        None
    };
    div()
        .flex()
        .items_center()
        .gap(px(12.0))
        .px(px(14.0))
        .py(px(10.0))
        .rounded_b(px(7.0))
        .bg(fade(BLACK, 0.1))
        .border_t_1()
        .border_color(palette.tint(0.05))
        .child(message)
        .child(
            div()
                .flex_none()
                .flex()
                .items_center()
                .gap(px(8.0))
                .children(action)
                .child(
                    div()
                        .flex()
                        .items_center()
                        .gap(px(6.0))
                        .child(
                            div()
                                .text_size(px(11.0))
                                .text_color(palette.muted)
                                .child(format!("{}:", t("gpaTargetLabel"))),
                        )
                        .child(target_picker(grades, choices.target, palette)),
                ),
        )
}

#[derive(IntoElement)]
struct PlanButton {
    id: &'static str,
    label: String,
    leading: Option<Icon>,
    tone: Tone,
    grades: Entity<Grades>,
    action: fn(&mut Grades, &mut Context<Grades>),
}

impl RenderOnce for PlanButton {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        let hover = hover(&ElementId::from(self.id), window, cx);
        let tone = self.tone;
        let blend =
            |rest: f32, hovered: f32| mix(tone.fill(rest), tone.fill(hovered), hover.progress);
        let (grades, action) = (self.grades, self.action);
        Button::new(self.id)
            .accessibility_id(self.id)
            .accessibility_label(self.label.clone())
            .flex_none()
            .h(px(CONTROL_HEIGHT))
            .px(px(10.0))
            .gap(px(5.0))
            .rounded(px(4.0))
            .border_1()
            .border_color(blend(0.35, 0.5))
            .bg(blend(0.13, 0.26))
            .text_color(tone.text)
            .text_size(px(12.0))
            .line_height(relative(1.0))
            .font_weight(FontWeight::SEMIBOLD)
            .whitespace_nowrap()
            .cursor_pointer()
            .focus_visible(focus_ring(cx.palette()))
            .on_hover(hover.listener())
            .on_click(move |_, _, cx| grades.update(cx, action))
            .children(
                self.leading
                    .map(|name| icon(name, BUTTON_ICON).text_color(tone.text)),
            )
            .child(self.label)
    }
}

fn target_picker(
    grades: &Entity<Grades>,
    target: Target,
    palette: &'static Palette,
) -> impl IntoElement {
    let grades = grades.clone();
    Dropdown::new(
        "grades-target",
        t("gpaTargetLabel"),
        MenuSize::Wide,
        palette.highlight,
    )
    .items(
        Target::ALL
            .iter()
            .map(|choice| MenuItem::new(choice.label(), *choice == target))
            .collect(),
    )
    .on_select(move |index, _, cx| {
        grades.update(cx, |grades, cx| grades.set_target(Target::ALL[index], cx));
    })
    .trigger(move |is_open, palette| {
        div()
            .h(px(CONTROL_HEIGHT))
            .flex()
            .items_center()
            .gap(px(8.0))
            .pl(px(12.0))
            .pr(px(9.0))
            .rounded(px(4.0))
            .border_1()
            .border_color(if is_open {
                palette.accent
            } else {
                palette.tint(0.14)
            })
            .bg(palette.card)
            .text_size(px(12.0))
            .line_height(relative(1.0))
            .font_weight(FontWeight::SEMIBOLD)
            .whitespace_nowrap()
            .hover(|style| style.bg(palette.card_hover))
            .child(target.label())
            .child(super::chevron(is_open, 12.0, palette.muted))
    })
}
