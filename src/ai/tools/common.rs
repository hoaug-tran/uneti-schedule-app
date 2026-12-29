use std::collections::HashSet;

use serde_json::{Value, json};

use super::{Context, Moment, Records};
use crate::{
    ai::courses::resolve_semesters,
    core::{
        format::{number_of, rank_of},
        js::{self, opt_num, to_fixed},
    },
};

const GPA_DIGITS: usize = 2;
const DAY_MS: f64 = 24.0 * 60.0 * 60.0 * 1000.0;

pub fn gpa_text(gpa: f64) -> String {
    to_fixed(gpa, GPA_DIGITS)
}

pub fn gpa_value(gpa: Option<f64>) -> Value {
    gpa.map(gpa_text).into()
}

pub fn show(row: &Value, key: &str) -> String {
    js::text(&row[key])
}

pub fn show_or(row: &Value, key: &str, fallback: &str) -> String {
    js::text_or(&row[key], fallback)
}

pub fn has(row: &Value, key: &str) -> bool {
    js::truthy(&row[key])
}

pub fn or_null(value: &Value) -> Value {
    if js::truthy(value) {
        value.clone()
    } else {
        Value::Null
    }
}

pub fn list(rows: &[Value], separator: &str, line: impl Fn(&Value) -> String) -> String {
    rows.iter().map(line).collect::<Vec<_>>().join(separator)
}

pub fn joined(values: &Value, separator: &str) -> String {
    list(js::items(values), separator, js::text)
}

pub fn total_credits<'a>(rows: impl IntoIterator<Item = &'a Value>) -> f64 {
    rows.into_iter()
        .map(|row| js::number_or_zero(&row["credits"]))
        .sum::<f64>()
        + 0.0
}

pub fn is_pending(row: &Value) -> bool {
    has(row, "isPending")
}

pub fn is_outdated(academic: &Value, now: Moment) -> bool {
    number_of(&academic["updated_at"]).is_some_and(|saved| now.ms as f64 - saved > DAY_MS)
}

pub fn pending_semesters(records: &Records) -> HashSet<&str> {
    records
        .subjects()
        .iter()
        .filter(|row| is_pending(row))
        .filter_map(|row| row["semester"].as_str())
        .collect()
}

pub fn semester_row(name: &str, summary: &Value, in_progress: &HashSet<&str>) -> Value {
    let gpa = number_of(&summary["semGpa4"]);
    let mut row = json!({
        "semester": name,
        "gpa": gpa_value(gpa),
        "rank": or_null(&rank_of(gpa).into()),
        "cumulativeGpa": gpa_value(number_of(&summary["cumGpa4"])),
        "trainingPoint": opt_num(number_of(&summary["trainingPoint"])),
        "trainingRank": or_null(&summary["trainingRank"]),
    });
    if in_progress.contains(name) {
        row["inProgress"] = true.into();
    }
    row
}

pub fn semester_rows(records: &Records, names: &[String]) -> Vec<Value> {
    let in_progress = pending_semesters(records);
    names
        .iter()
        .filter_map(|name| {
            let summary = records.academic["semesterSummaries"].get(name)?;
            Some(semester_row(name, summary, &in_progress))
        })
        .collect()
}

pub fn add_asked_semesters(result: &mut Value, records: &Records, context: &Context) {
    let names = resolve_semesters(context.message, &records.academic);
    let rows = semester_rows(records, &names);
    if !rows.is_empty() {
        result["askedSemesters"] = rows.into();
    }
}

pub fn semester_fact(row: &Value) -> String {
    format!(
        "Kỳ {}: GPA kỳ {}{}, GPA tích lũy đến hết kỳ {}, điểm rèn luyện {}{}.",
        show(row, "semester"),
        show_or(row, "gpa", "chưa có"),
        if has(row, "inProgress") {
            " (chưa đủ điểm)".to_owned()
        } else {
            in_brackets(&row["rank"])
        },
        show_or(row, "cumulativeGpa", "chưa có"),
        show_or(row, "trainingPoint", "chưa có"),
        in_brackets(&row["trainingRank"]),
    )
}

pub fn in_brackets(value: &Value) -> String {
    if js::truthy(value) {
        format!(" ({})", js::text(value))
    } else {
        String::new()
    }
}
