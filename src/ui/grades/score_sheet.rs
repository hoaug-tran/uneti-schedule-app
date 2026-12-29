use gpui::{
    AnyElement, Div, FontWeight, IntoElement, ParentElement, SharedString, Styled, div,
    prelude::FluentBuilder, px,
};
use serde_json::Value;

use crate::{
    core::{
        format::number_of,
        i18n::t,
        js::{self, to_fixed},
    },
    gpa::{estimate_process_score, is_practice_course},
    ui::{components::Spoken, theme::Palette},
};

const SCORE_DIGITS: usize = 1;
const NO_SCORE: &str = "-";
const PROCESS_KEY: &str = "gpaDetailProcessAvg";

pub fn one_digit(score: f64) -> String {
    to_fixed(score, SCORE_DIGITS)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Weight {
    Normal,
    Strong,
    Muted,
}

#[derive(Debug, Clone, PartialEq)]
struct Item {
    label: Option<String>,
    score: String,
    note: Option<String>,
    weight: Weight,
}

impl Item {
    fn new(score: f64) -> Self {
        Self {
            label: None,
            score: one_digit(score),
            note: None,
            weight: Weight::Normal,
        }
    }

    fn labelled(label: impl Into<String>, score: f64) -> Self {
        Self {
            label: Some(label.into()),
            ..Self::new(score)
        }
    }

    fn summary(&self) -> String {
        let parts = [
            self.label.as_deref(),
            Some(&self.score),
            self.note.as_deref(),
        ];
        parts.into_iter().flatten().collect::<Vec<_>>().join(" ")
    }

    fn weighing(self, weight: Weight) -> Self {
        Self { weight, ..self }
    }
}

#[derive(Debug, Clone, PartialEq)]
struct Line {
    title: String,
    items: Vec<Item>,
    is_subtotal: bool,
}

impl Line {
    fn new(key: &str, items: Vec<Item>) -> Self {
        Self {
            title: t(key),
            items,
            is_subtotal: key == PROCESS_KEY,
        }
    }

    fn summary(&self) -> String {
        if self.items.is_empty() {
            return format!("{}: {NO_SCORE}", self.title);
        }
        let items: Vec<String> = self.items.iter().map(Item::summary).collect();
        format!("{}: {}", self.title, items.join(", "))
    }
}

fn components(details: &Value, field: &str, prefix: &str) -> Vec<Item> {
    js::items(&details[field])
        .iter()
        .filter_map(|item| {
            let label = format!("{prefix}{}", js::text(&item["index"]));
            Some(Item::labelled(label, number_of(&item["value"])?))
        })
        .collect()
}

fn attendance(details: &Value) -> Vec<Item> {
    let part = |field: &str| number_of(&details["attendance"][field]);
    let mut items = match (part("theory"), part("practice")) {
        (Some(theory), Some(practice)) => vec![
            Item::labelled(t("gpaDetailAttTheory"), theory),
            Item::labelled(t("gpaDetailAttPractice"), practice),
        ],
        (theory, practice) => theory.or(practice).map(Item::new).into_iter().collect(),
    };
    items.extend(
        part("rollCall")
            .filter(|score| *score > 0.0)
            .map(|score| Item::labelled(t("gpaDetailRollCall"), score)),
    );
    items
}

pub fn exam_score(details: &Value) -> Option<f64> {
    ["examFinal", "exam2", "exam1"]
        .iter()
        .find_map(|field| number_of(&details[*field]))
}

fn exams(details: &Value) -> Vec<Item> {
    let score = |field: &str| number_of(&details[field]);
    let mut items = match (score("exam1"), score("exam2")) {
        (Some(first), Some(second)) => {
            let official = score("examFinal")
                .filter(|score| *score != first && *score != second)
                .map(|score| {
                    Item::labelled(t("gpaDetailExamOfficial"), score).weighing(Weight::Strong)
                });
            [
                Item::labelled(t("gpaDetailExam1"), first),
                Item::labelled(t("gpaDetailExam2"), second),
            ]
            .into_iter()
            .chain(official)
            .collect()
        }
        _ => exam_score(details)
            .map(|score| Item::new(score).weighing(Weight::Strong))
            .into_iter()
            .collect::<Vec<_>>(),
    };
    items.extend(components(
        details,
        "skillExams",
        &format!("{} ", t("gpaDetailSkillExam")),
    ));
    items
}

fn process(details: &Value) -> Vec<Item> {
    let estimate = estimate_process_score(details);
    let note = estimate
        .is_estimated()
        .then(|| format!("({})", t("gpaDetailProcessEstimated")));
    estimate
        .value
        .map(|score| Item {
            note,
            ..Item::new(score).weighing(Weight::Strong)
        })
        .into_iter()
        .collect()
}

fn lines(details: &Value) -> Vec<Line> {
    let is_practice = is_practice_course(details);
    let average = number_of(&details["avgPractice"])
        .filter(|_| !is_practice)
        .map(|score| Item::labelled(t("gpaDetailAvgPractice"), score).weighing(Weight::Muted));
    let practice = components(details, "practice", "TH");
    let practice = if practice.is_empty() {
        practice
    } else {
        practice.into_iter().chain(average).collect()
    };
    let attendance_title = if is_practice {
        "gpaDetailAttPractice"
    } else {
        "gpaDetailAttendance"
    };
    let mut lines: Vec<Line> = [
        (attendance_title, attendance(details)),
        ("gpaDetailCoef1", components(details, "coef1", "HS1.")),
        ("gpaDetailCoef2", components(details, "coef2", "HS2.")),
        ("gpaDetailPractice", practice),
    ]
    .into_iter()
    .filter(|(_, items)| !items.is_empty())
    .map(|(key, items)| Line::new(key, items))
    .collect();
    if !is_practice {
        lines.push(Line::new(PROCESS_KEY, process(details)));
        lines.push(Line::new("gpaDetailExamFinal", exams(details)));
    }
    let totals = number_of(&details["final1"]).zip(number_of(&details["final2"]));
    if let Some((first, second)) = totals {
        let total = |key, score| Item::labelled(t(key), score).weighing(Weight::Muted);
        lines.push(Line::new(
            "gpaDetailFinalOfficial",
            vec![
                total("gpaDetailFinal1", first),
                total("gpaDetailFinal2", second),
            ],
        ));
    } else if lines.is_empty() {
        lines.push(Line::new("gpaDetailFinalOfficial", Vec::new()));
    }
    lines
}

struct Remark {
    text: String,
    is_warning: bool,
}

fn remarks(details: &Value) -> Vec<Remark> {
    let warning = |text: String| Remark {
        text,
        is_warning: true,
    };
    let notes: Vec<String> = js::items(&details["notes"]).iter().map(js::text).collect();
    let rank = details["rank"]
        .as_str()
        .filter(|rank| !rank.is_empty())
        .map(|rank| Remark {
            text: format!("{}: {rank}", t("gpaDetailRank")),
            is_warning: false,
        });
    let absent = (details["absent"] == true).then(|| warning(t("gpaDetailAbsent")));
    let barred = (details["examEligible"] == false).then(|| {
        warning(format!(
            "{}: {}",
            t("gpaDetailExamEligible"),
            t("gpaDetailNo")
        ))
    });
    let notes = (!notes.is_empty()).then(|| warning(notes.join("; ")));
    [rank, absent, barred, notes]
        .into_iter()
        .flatten()
        .collect()
}

pub fn render(details: &Value, palette: &Palette) -> Div {
    let lines = lines(details);
    let remarks = remarks(details);
    let last = lines.len() - usize::from(remarks.is_empty());
    div()
        .flex()
        .flex_col()
        .border_y_1()
        .border_color(palette.tint(0.07))
        .children(lines.into_iter().enumerate().map(|(index, line)| {
            let is_subtotal = line.is_subtotal;
            let summary = line.summary();
            let scores = if line.items.is_empty() {
                empty(palette)
            } else {
                scores(line.items, palette)
            };
            row(line.title, is_subtotal, index < last, palette)
                .spoken(("score-line", index), summary)
                .child(scores)
        }))
        .when(!remarks.is_empty(), |sheet| {
            let texts: Vec<&str> = remarks.iter().map(|remark| remark.text.as_str()).collect();
            let title = t("gpaDetailNotes");
            let summary = format!("{title}: {}", texts.join(", "));
            sheet.child(
                row(title, false, false, palette)
                    .spoken("score-remarks", summary)
                    .child(remark_text(remarks, palette)),
            )
        })
}

fn row(title: String, is_subtotal: bool, has_border: bool, palette: &Palette) -> Div {
    let label = div()
        .flex_none()
        .text_size(px(12.0))
        .font_weight(FontWeight::MEDIUM)
        .text_color(palette.muted)
        .child(title);
    div()
        .flex()
        .items_center()
        .justify_between()
        .gap(px(16.0))
        .p(px(8.0))
        .text_size(px(13.0))
        .when(has_border, |row| {
            row.border_b_1().border_color(palette.tint(0.05))
        })
        .when(is_subtotal, |row| row.py(px(9.0)).bg(palette.tint(0.025)))
        .child(if is_subtotal {
            label
                .text_color(palette.text)
                .font_weight(FontWeight::SEMIBOLD)
        } else {
            label
        })
}

pub fn empty(palette: &Palette) -> AnyElement {
    div()
        .text_color(palette.muted)
        .child(NO_SCORE)
        .into_any_element()
}

fn scores(items: Vec<Item>, palette: &Palette) -> AnyElement {
    let small = |text: String| {
        div()
            .text_size(px(11.0))
            .text_color(palette.muted)
            .child(text)
    };
    div()
        .flex()
        .flex_wrap()
        .items_center()
        .justify_end()
        .gap_x(px(14.0))
        .gap_y(px(6.0))
        .children(items.into_iter().map(|item| {
            let score = div().child(SharedString::from(item.score));
            let score = match item.weight {
                Weight::Normal => score.font_weight(FontWeight::SEMIBOLD),
                Weight::Strong => score.text_size(px(14.0)).font_weight(FontWeight::BOLD),
                Weight::Muted => score
                    .text_color(palette.muted)
                    .font_weight(FontWeight::MEDIUM),
            };
            div()
                .flex()
                .items_baseline()
                .gap(px(5.0))
                .children(item.label.map(small))
                .child(score)
                .children(item.note.map(small))
        }))
        .into_any_element()
}

fn remark_text(remarks: Vec<Remark>, palette: &Palette) -> Div {
    div()
        .flex()
        .flex_wrap()
        .justify_end()
        .gap_x(px(6.0))
        .text_size(px(12.0))
        .text_color(palette.muted)
        .children(remarks.into_iter().enumerate().flat_map(|(index, remark)| {
            let text = div()
                .when(remark.is_warning, |text| {
                    text.text_color(palette.amber.text)
                        .font_weight(FontWeight::SEMIBOLD)
                })
                .child(remark.text);
            [(index > 0).then(|| div().child("|")), Some(text)]
                .into_iter()
                .flatten()
        }))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn titles(details: &Value) -> Vec<String> {
        lines(details).into_iter().map(|line| line.title).collect()
    }

    #[test]
    fn a_theory_course_always_shows_process_and_exam() {
        let details = json!({
            "attendance": { "theory": 7.0 },
            "coef1": [{ "index": 1, "value": 9 }],
            "coef2": [], "practice": [],
        });
        assert_eq!(
            titles(&details),
            [
                "Chuyên cần",
                "Hệ số 1",
                "Điểm quá trình (40%)",
                "Điểm thi (60%)"
            ]
        );
        let lines = lines(&details);
        assert!(lines[2].is_subtotal && lines[2].items[0].note.is_some());
        assert!(lines[3].items.is_empty());
        assert_eq!(lines[1].summary(), "Hệ số 1: HS1.1 9.0");
        assert_eq!(lines[3].summary(), "Điểm thi (60%): -");
    }

    #[test]
    fn a_practice_course_has_no_exam() {
        let details = json!({
            "attendance": { "practice": 9.0 },
            "practice": [{ "index": 1, "value": 8.5 }],
        });
        assert_eq!(titles(&details), ["Chuyên cần TH", "Thực hành"]);
    }

    #[test]
    fn shows_both_exams_and_a_different_official_score() {
        let labels = |details: Value| {
            exams(&details)
                .into_iter()
                .filter_map(|item| item.label)
                .collect::<Vec<_>>()
        };
        assert_eq!(
            labels(json!({ "exam1": 3, "exam2": 6, "examFinal": 5 })),
            ["Thi lần 1", "Thi lần 2", "Điểm thi"]
        );
        assert_eq!(
            labels(json!({ "exam1": 3, "exam2": 6, "examFinal": 6 })).len(),
            2
        );
    }

    #[test]
    fn warns_about_missed_and_barred_exams() {
        let details = json!({ "absent": true, "examEligible": false, "notes": ["a", "b"] });
        let texts: Vec<String> = remarks(&details).into_iter().map(|r| r.text).collect();
        assert_eq!(texts, ["Vắng thi", "Xét dự thi: Không", "a; b"]);
        assert!(remarks(&json!({ "examEligible": null })).is_empty());
    }
}
