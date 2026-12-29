use serde_json::Value;

use super::scale::{Grade, MAX_SCORE, grade_of_score};
use crate::core::{
    format::number_of,
    js::{self, RegexExt, regex},
};

const PROCESS_WEIGHT: f64 = 0.4;
const COEF1_WEIGHT: f64 = 1.0;
const COEF2_WEIGHT: f64 = 2.0;
const SCORE_DIGITS: i32 = 1;
const EXAM_STEPS: u32 = 100;
const EXAM_STEPS_PER_POINT: f64 = 10.0;

fn has_items(value: &Value) -> bool {
    value.as_array().is_some_and(|items| !items.is_empty())
}

pub fn is_practice_course(details: &Value) -> bool {
    let has = |value: &Value| number_of(value).is_some();
    let attendance = &details["attendance"];
    let has_theory = has_items(&details["coef1"])
        || has_items(&details["coef2"])
        || ["avgProcess", "exam1", "exam2", "examFinal"]
            .iter()
            .any(|key| has(&details[*key]))
        || has(&attendance["theory"]);
    !has_theory
        && (has_items(&details["practice"])
            || has(&attendance["practice"])
            || has(&details["avgPractice"])
            || regex!(r"thực\s*hành|thí\s*nghiệm|thực\s*tập", "i")
                .test(&js::text_or_empty(&details["courseType"])))
}

fn valid_score(value: &Value) -> Option<f64> {
    number_of(value).filter(|score| (0.0..=MAX_SCORE).contains(score))
}

fn component_scores(items: &Value) -> impl Iterator<Item = f64> + '_ {
    items
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| valid_score(&item["value"]))
}

pub fn practice_scores(details: &Value) -> Vec<f64> {
    valid_score(&details["attendance"]["practice"])
        .into_iter()
        .chain(component_scores(&details["practice"]))
        .collect()
}

pub fn practice_average(scores: &[f64], next: Option<f64>) -> Option<Grade> {
    let scores = || scores.iter().copied().chain(next);
    let count = scores().count();
    if count == 0 {
        return None;
    }
    grade_of_score(js::round_to(
        scores().sum::<f64>() / count as f64,
        SCORE_DIGITS,
    ))
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ProcessScore {
    pub value: Option<f64>,
    pub source: &'static str,
}

impl ProcessScore {
    pub fn is_estimated(&self) -> bool {
        self.source == "estimated"
    }
}

pub fn estimate_process_score(details: &Value) -> ProcessScore {
    let official = |value| ProcessScore {
        value: Some(value),
        source: "official",
    };
    let estimated = |sum: f64, weight: f64| ProcessScore {
        value: Some(js::round_to(sum / weight, SCORE_DIGITS)),
        source: "estimated",
    };
    if let Some(score) = valid_score(&details["avgProcess"]) {
        return official(score);
    }
    let attendance = &details["attendance"];
    let credit_weight = number_of(&details["credits"]).unwrap_or(1.0).max(1.0);
    let (mut sum, mut weight) = (0.0, 0.0);
    let attended = number_of(&attendance["theory"]).or_else(|| number_of(&attendance["practice"]));
    if let Some(score) = attended.filter(|score| (0.0..=MAX_SCORE).contains(score)) {
        sum += score * credit_weight;
        weight += credit_weight;
    }
    for score in component_scores(&details["coef1"]) {
        sum += score * COEF1_WEIGHT;
        weight += COEF1_WEIGHT;
    }
    for score in component_scores(&details["coef2"]) {
        sum += score * COEF2_WEIGHT;
        weight += COEF2_WEIGHT;
    }
    if weight > 0.0 && (has_items(&details["coef1"]) || has_items(&details["coef2"])) {
        return estimated(sum, weight);
    }
    if let Some(score) = valid_score(&details["avgPractice"]) {
        return official(score);
    }
    let practice = practice_scores(details);
    if !practice.is_empty() {
        return estimated(practice.iter().sum(), practice.len() as f64);
    }
    if weight > 0.0 {
        return estimated(sum, weight);
    }
    ProcessScore {
        value: None,
        source: "none",
    }
}

pub fn course_final_score(process: f64, exam: f64) -> Option<Grade> {
    let valid = 0.0..=MAX_SCORE;
    if !valid.contains(&process) || !valid.contains(&exam) {
        return None;
    }
    grade_of_score(js::round_to(
        process * PROCESS_WEIGHT + exam * (1.0 - PROCESS_WEIGHT),
        SCORE_DIGITS,
    ))
}

fn lowest_score(target: f64, grade: impl Fn(f64) -> Option<Grade>) -> Option<f64> {
    (0..=EXAM_STEPS)
        .map(|step| f64::from(step) / EXAM_STEPS_PER_POINT)
        .find(|score| grade(*score).is_some_and(|grade| grade.score >= target))
}

pub fn required_exam_score(process: f64, target: f64) -> Option<f64> {
    lowest_score(target, |exam| course_final_score(process, exam))
}

pub fn required_practice_score(scores: &[f64], target: f64) -> Option<f64> {
    lowest_score(target, |next| practice_average(scores, Some(next)))
}
