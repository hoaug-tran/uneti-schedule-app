use gpui::{
    AnyElement, App, AppContext, Context, Div, Entity, FontWeight, InteractiveElement, IntoElement,
    ParentElement, Render, SharedString, Stateful, StatefulInteractiveElement, Styled,
    Subscription, Window, div, px, relative,
};
use gpui_base::{
    Button,
    input::{InputEvent, InputState},
};
use serde_json::Value;

use super::{
    score_sheet::{empty, exam_score, one_digit},
    tags::letter_tone,
};
use crate::{
    core::{
        format::parse_decimal,
        i18n::{Lang, lang, t},
    },
    gpa::{
        Grade, MAX_SCORE, course_final_score, estimate_process_score, is_practice_course,
        practice_average, practice_scores, required_exam_score, required_practice_score,
    },
    ui::{
        assets::Icon,
        components::{
            Spoken, TAG_RADIUS, clean_score, focus_ring, heading, icon, label, named, parse_score,
            text_field,
        },
        theme::{ActiveTheme, Palette},
    },
};

const FIELD_HEIGHT: f32 = 32.0;
const CHIP_HEIGHT: f32 = 24.0;
const CHIP_WIDTH: f32 = 70.0;
const TITLE_ICON: f32 = 14.0;
const RESULT_SHARE: f32 = 1.35;
const UNREACHABLE_OPACITY: f32 = 0.48;
const SCORE_RANGE: &str = "0 - 10";
const MILESTONES: [(&str, f64); 5] = [("D", 4.0), ("C", 5.5), ("B", 7.0), ("B+", 7.8), ("A", 8.5)];

#[derive(Debug, PartialEq)]
enum Scores {
    Theory {
        process: Option<f64>,
        exam: Option<f64>,
    },
    Practice {
        done: Vec<f64>,
        next: Option<f64>,
    },
}

impl Scores {
    fn result(&self) -> Option<Grade> {
        match self {
            Self::Theory { process, exam } => course_final_score((*process)?, (*exam)?),
            Self::Practice { done, next } => practice_average(done, *next),
        }
    }

    fn can_advise(&self) -> bool {
        !matches!(self, Self::Theory { process: None, .. })
    }

    fn required(&self, target: f64) -> Option<f64> {
        match self {
            Self::Theory { process, .. } => required_exam_score((*process)?, target),
            Self::Practice { done, .. } => required_practice_score(done, target),
        }
    }
}

fn parse_list(text: &str) -> Vec<f64> {
    text.split([',', ';', ' '])
        .filter_map(parse_decimal)
        .filter(|score| (0.0..=MAX_SCORE).contains(score))
        .collect()
}

pub struct Calculator {
    lang: Lang,
    is_practice: bool,
    known: Entity<InputState>,
    planned: Entity<InputState>,
    _changes: [Subscription; 2],
}

impl Calculator {
    pub fn new(details: &Value, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let is_practice = is_practice_course(details);
        let score_text = |score: Option<f64>| score.map(one_digit).unwrap_or_default();
        let (known, planned) = if is_practice {
            let done: Vec<String> = practice_scores(details)
                .into_iter()
                .map(one_digit)
                .collect();
            (done.join(", "), String::new())
        } else {
            (
                score_text(estimate_process_score(details).value),
                score_text(exam_score(details)),
            )
        };
        let mut input = |id: &'static str, label: &str, value: String| {
            cx.new(|cx| named(InputState::new(window, cx), id, t(label)).default_value(value))
        };
        let [known_label, planned_label] = labels(is_practice);
        let known = input("calculator-known", known_label, known);
        let planned = input("calculator-planned", planned_label, planned);
        let watch = |field: &Entity<InputState>, is_score: bool, cx: &mut Context<Self>| {
            cx.subscribe_in(field, window, move |_, field, event, window, cx| {
                if !matches!(event, InputEvent::Change) {
                    return;
                }
                if is_score {
                    keep_score(field, window, cx);
                }
                cx.notify();
            })
        };
        let calculator = Self {
            _changes: [watch(&known, !is_practice, cx), watch(&planned, true, cx)],
            lang: lang(),
            is_practice,
            known,
            planned,
        };
        calculator.write_hints(window, cx);
        calculator
    }

    fn write_hints(&self, window: &mut Window, cx: &mut Context<Self>) {
        let known_hint = if self.is_practice {
            t("gpaDetailCalcPracticeListPlaceholder")
        } else {
            SCORE_RANGE.to_owned()
        };
        for (field, hint) in [
            (&self.known, known_hint),
            (&self.planned, t("gpaDetailCalcExamPlaceholder")),
        ] {
            field.update(cx, |state, cx| state.set_placeholder(hint, window, cx));
        }
    }

    fn follow_language(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.lang != lang() {
            self.lang = lang();
            self.write_hints(window, cx);
        }
    }

    fn scores(&self, cx: &App) -> Scores {
        let known = self.known.read(cx).value();
        let planned = parse_score(&self.planned.read(cx).value());
        if self.is_practice {
            Scores::Practice {
                done: parse_list(&known),
                next: planned,
            }
        } else {
            Scores::Theory {
                process: parse_score(&known),
                exam: planned,
            }
        }
    }

    fn chips(&self, scores: &Scores, palette: &'static Palette, cx: &mut Context<Self>) -> Div {
        let row = div().flex().flex_wrap().gap(px(6.0));
        if !scores.can_advise() {
            return row.child(empty(palette));
        }
        row.children(
            MILESTONES
                .map(|(letter, target)| self.chip(letter, scores.required(target), palette, cx)),
        )
    }

    fn chip(
        &self,
        letter: &'static str,
        required: Option<f64>,
        palette: &'static Palette,
        cx: &mut Context<Self>,
    ) -> AnyElement {
        let grade = div()
            .font_weight(FontWeight::BOLD)
            .text_color(letter_tone(letter, palette).map_or(palette.text, |tone| tone.text))
            .child(letter);
        let Some(required) = required else {
            let reason = t("gpaDetailCalcImpossible");
            return chip_shape(div(), palette)
                .spoken(
                    SharedString::from(format!("milestone-{letter}")),
                    format!("{letter} {reason}"),
                )
                .opacity(UNREACHABLE_OPACITY)
                .child(grade)
                .child(reason)
                .into_any_element();
        };
        let score = one_digit(required);
        let planned = self.planned.clone();
        let label = format!("≥ {score}");
        chip_shape(
            Button::new(SharedString::from(format!("milestone-{letter}"))),
            palette,
        )
        .accessibility_id(format!("milestone-{letter}"))
        .accessibility_label(format!("{letter} {label}"))
        .cursor_pointer()
        .hover(|style| style.border_color(palette.accent_light))
        .focus_visible(focus_ring(palette))
        .on_click(cx.listener(move |_, _, window, cx| {
            planned.update(cx, |field, cx| field.set_value(score.clone(), window, cx));
            cx.notify();
        }))
        .child(grade)
        .child(label)
        .into_any_element()
    }
}

fn chip_shape<E: Styled>(chip: E, palette: &Palette) -> E {
    chip.flex_none()
        .h(px(CHIP_HEIGHT))
        .min_w(px(CHIP_WIDTH))
        .flex()
        .items_center()
        .justify_center()
        .gap(px(5.0))
        .px(px(9.0))
        .rounded(px(TAG_RADIUS))
        .border_1()
        .border_color(palette.tint(0.11))
        .bg(palette.card)
        .text_size(px(11.0))
        .line_height(relative(1.0))
        .font_weight(FontWeight::MEDIUM)
}

pub fn keep_score(field: &Entity<InputState>, window: &mut Window, cx: &mut App) {
    let typed = field.read(cx).value();
    let cleaned = clean_score(&typed);
    if typed != cleaned {
        field.update(cx, |field, cx| field.set_value(cleaned, window, cx));
    }
}

fn labels(is_practice: bool) -> [&'static str; 2] {
    if is_practice {
        [
            "gpaDetailCalcPracticeListLabel",
            "gpaDetailCalcPracticeNextLabel",
        ]
    } else {
        ["gpaDetailCalcProcessLabel", "gpaDetailCalcExamLabel"]
    }
}

fn field(label: &str, share: f32, control: impl IntoElement, palette: &Palette) -> Div {
    div()
        .flex_basis(px(0.0))
        .flex_grow(share)
        .min_w_0()
        .flex()
        .flex_col()
        .gap(px(5.0))
        .child(
            div()
                .text_size(px(11.0))
                .line_height(relative(1.2))
                .text_color(palette.muted)
                .child(t(label)),
        )
        .child(control)
}

fn box_shape(shape: Div) -> Div {
    shape
        .h(px(FIELD_HEIGHT))
        .px(px(10.0))
        .rounded(px(6.0))
        .text_size(px(13.0))
}

fn result_summary(grade: Option<&Grade>) -> String {
    let value = match grade {
        Some(grade) => format!(
            "{} / {} {} {}",
            one_digit(grade.score),
            one_digit(grade.point),
            grade.letter,
            t(verdict(grade)),
        ),
        None => t("gpaDetailCalcEmpty"),
    };
    format!("{}: {value}", t("gpaDetailCalcResultLabel"))
}

fn verdict(grade: &Grade) -> &'static str {
    if grade.is_passed() {
        "gpaDetailCalcPass"
    } else {
        "gpaDetailCalcFail"
    }
}

fn result(grade: Option<Grade>, palette: &Palette) -> Stateful<Div> {
    let shape = box_shape(div())
        .spoken("calculator-result", result_summary(grade.as_ref()))
        .flex()
        .items_center()
        .gap(px(6.0))
        .border_1()
        .border_color(palette.tint(0.1))
        .bg(palette.tint(0.03))
        .whitespace_nowrap()
        .overflow_hidden();
    let Some(grade) = grade else {
        return shape
            .text_color(palette.muted)
            .child(t("gpaDetailCalcEmpty"));
    };
    let bold = |text: String| div().font_weight(FontWeight::BOLD).child(text);
    let letter = letter_tone(grade.letter, palette).map_or(palette.text, |tone| tone.text);
    let tone = if grade.is_passed() {
        palette.green
    } else {
        palette.red
    };
    shape
        .child(bold(one_digit(grade.score)))
        .child(div().text_color(palette.muted).child("/"))
        .child(one_digit(grade.point))
        .child(bold(grade.letter.to_owned()).text_color(letter))
        .child(
            div()
                .ml_auto()
                .text_size(px(11.0))
                .font_weight(FontWeight::SEMIBOLD)
                .text_color(tone.text)
                .child(t(verdict(&grade))),
        )
}

impl Render for Calculator {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.follow_language(window, cx);
        let palette = cx.palette();
        let scores = self.scores(cx);
        let [known_label, planned_label] = labels(self.is_practice);
        let (formula, targets) = if self.is_practice {
            (
                "gpaDetailCalcFormulaPractice",
                "gpaDetailCalcTargetsPractice",
            )
        } else {
            ("gpaDetailCalcFormulaTheory", "gpaDetailCalcTargets")
        };
        let input = |state: &Entity<InputState>, window: &Window, cx: &App| {
            box_shape(text_field(state, window, cx))
                .bg(palette.card)
                .font_weight(FontWeight::SEMIBOLD)
        };
        let known = input(&self.known, window, cx);
        let planned = input(&self.planned, window, cx);
        div()
            .flex()
            .flex_col()
            .gap(px(10.0))
            .pt(px(14.0))
            .border_t_1()
            .border_color(palette.tint(0.07))
            .child(
                div()
                    .flex()
                    .flex_wrap()
                    .items_center()
                    .justify_between()
                    .gap(px(10.0))
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap(px(6.0))
                            .text_size(px(12.0))
                            .line_height(relative(1.2))
                            .font_weight(FontWeight::BOLD)
                            .child(icon(Icon::Calculator, TITLE_ICON).text_color(palette.text))
                            .child(heading(
                                "calculator-title",
                                t("gpaDetailCalcTitle").to_uppercase(),
                            )),
                    )
                    .child(
                        label("calculator-formula", t(formula))
                            .text_size(px(11.0))
                            .font_weight(FontWeight::MEDIUM)
                            .text_color(palette.muted),
                    ),
            )
            .child(
                div()
                    .flex()
                    .items_end()
                    .gap(px(10.0))
                    .child(field(known_label, 1.0, known, palette))
                    .child(field(planned_label, 1.0, planned, palette))
                    .child(field(
                        "gpaDetailCalcResultLabel",
                        RESULT_SHARE,
                        result(scores.result(), palette),
                        palette,
                    )),
            )
            .child(
                div()
                    .flex()
                    .flex_wrap()
                    .items_center()
                    .gap_x(px(8.0))
                    .gap_y(px(6.0))
                    .child(
                        label("calculator-targets", format!("{}:", t(targets)))
                            .text_size(px(11.0))
                            .text_color(palette.muted),
                    )
                    .child(self.chips(&scores, palette, cx)),
            )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_theory_course_needs_both_scores() {
        let scores = |process, exam| Scores::Theory { process, exam };
        assert_eq!(scores(Some(7.8), None).result(), None);
        assert!(!scores(None, Some(8.0)).can_advise());
        let result = scores(Some(7.8), Some(6.4)).result().expect("result");
        assert_eq!((result.score, result.letter), (7.0, "B"));
        assert_eq!(scores(Some(7.8), None).required(7.0), Some(6.4));
        assert_eq!(scores(Some(0.0), None).required(8.5), None);
    }

    #[test]
    fn a_practice_course_averages_every_score() {
        let scores = Scores::Practice {
            done: parse_list("10, 8;8 abc 12"),
            next: None,
        };
        assert_eq!(scores.result().map(|grade| grade.score), Some(8.7));
        assert_eq!(scores.required(8.5), Some(7.8));
    }
}
