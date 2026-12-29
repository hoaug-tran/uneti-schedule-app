use std::cmp::Reverse;

use serde_json::{Value, json};

use super::{
    Context, Records,
    common::{add_asked_semesters, has, list, pending_semesters, semester_row, show, show_or},
};
use crate::{
    core::{
        error::Result,
        format::number_of,
        js::{self, number_or_zero},
    },
    gpa::parse_semester_order,
};

const MAX_SEMESTERS: usize = 12;
const STABLE_RANGE: f64 = 0.1;
const NO_SEMESTERS: &str = "Chưa có dữ liệu điểm trung bình theo từng học kỳ.";
const IN_PROGRESS_NOTE: &str = "Kỳ có inProgress chưa đủ điểm; cổng trường tạm tính môn chờ điểm là 0 nên không dùng để so sánh.";

pub fn semesters_newest_first(records: &Records) -> Vec<Value> {
    let in_progress = pending_semesters(records);
    let mut semesters: Vec<(i64, Value)> = records.academic["semesterSummaries"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(name, summary)| {
            (
                parse_semester_order(&name.as_str().into()),
                semester_row(name, summary, &in_progress),
            )
        })
        .collect();
    semesters.sort_by_key(|(order, _)| Reverse(*order));
    semesters.into_iter().map(|(_, row)| row).collect()
}

fn direction_of(completed: &[&Value]) -> Option<&'static str> {
    let [latest, previous, ..] = completed else {
        return None;
    };
    let change = number_or_zero(&latest["gpa"]) - number_or_zero(&previous["gpa"]);
    Some(if change > STABLE_RANGE {
        "improving"
    } else if change < -STABLE_RANGE {
        "declining"
    } else {
        "stable"
    })
}

pub fn run(records: &Records, context: &Context) -> Result<Value> {
    let semesters = semesters_newest_first(records);
    if semesters.is_empty() {
        return Ok(json!({ "hasData": false, "message": NO_SEMESTERS }));
    }
    let completed: Vec<&Value> = semesters
        .iter()
        .filter(|row| !row["gpa"].is_null() && !has(row, "inProgress"))
        .collect();
    let gpa = |row: &&&Value| number_of(&row["gpa"]).unwrap_or(0.0);
    let best = completed
        .iter()
        .rev()
        .max_by(|a, b| gpa(a).total_cmp(&gpa(b)));
    let worst = completed.iter().min_by(|a, b| gpa(a).total_cmp(&gpa(b)));

    let mut result = json!({
        "hasData": true,
        "trend": direction_of(&completed),
        "best": best,
        "worst": worst,
        "semesters": semesters[..semesters.len().min(MAX_SEMESTERS)],
        "updatedAt": records.academic["updated_at"],
    });
    if !pending_semesters(records).is_empty() {
        result["note"] = IN_PROGRESS_NOTE.into();
    }
    add_asked_semesters(&mut result, records, context);
    Ok(result)
}

pub fn facts(result: &Value) -> Vec<String> {
    if !has(result, "hasData") {
        return vec![show(result, "message")];
    }
    let trend = match result["trend"].as_str() {
        None => "chưa đủ hai kỳ hoàn chỉnh để so sánh",
        Some("improving") => "tiến bộ",
        Some("declining") => "suy giảm",
        Some(_) => "ổn định",
    };
    let semesters = js::items(&result["semesters"]);
    let gpas = list(semesters, "; ", |row| {
        let note = if has(row, "inProgress") {
            " (chưa đủ điểm)"
        } else {
            ""
        };
        format!(
            "{}: {}{note}",
            show(row, "semester"),
            show_or(row, "gpa", "N/A")
        )
    });
    let training = list(semesters, "; ", |row| {
        format!(
            "{}: {}",
            show(row, "semester"),
            show_or(row, "trainingPoint", "chưa có")
        )
    });
    let mut facts = vec![
        format!("Xu hướng học tập: {trend}."),
        format!("GPA các kỳ: {gpas}."),
        format!("Điểm rèn luyện các kỳ: {training}."),
    ];
    for (label, key) in [("cao", "best"), ("thấp", "worst")] {
        let row = &result[key];
        if !row.is_null() {
            facts.push(format!(
                "Kỳ có GPA {label} nhất: {} ({}).",
                show(row, "semester"),
                show(row, "gpa")
            ));
        }
    }
    facts
}
