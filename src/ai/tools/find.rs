use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::{
    Context, Records,
    common::{has, is_pending, joined, list, or_null, semester_rows, show, show_or},
};
use crate::{
    ai::{
        courses::{
            best_score, course_in_semesters, course_stats, match_courses, resolve_semesters,
        },
        text::fold,
    },
    core::{
        error::Result,
        format::number_of,
        js::{self, RegexExt, number_or_zero, opt_num, regex},
    },
    gpa::{estimate_process_score, is_gpa_subject, resolve_course_records},
};

const MAX_DETAILED: usize = 12;
const MAX_LISTED: usize = 150;
const NOTHING_FOUND: &str = "Không tìm thấy môn học phù hợp trong bảng điểm.";

fn matches_status(row: &Value, status: &str) -> bool {
    let is_one_of = |names: &[&str]| names.iter().any(|name| row["resolution"] == *name);
    match status {
        "failed" => is_one_of(&["failed", "retaking"]),
        "passed" => is_one_of(&["passed", "improved", "retaken_passed"]),
        "pending" => is_pending(row),
        "excluded" => has(row, "excludedFromGpa") || !is_gpa_subject(row),
        "improved" | "retaken" => {
            is_one_of(&["improved", "improving", "retaken_passed", "retaking"])
        }
        _ => true,
    }
}

fn letters_in(value: &Value) -> Vec<String> {
    js::text_or_empty(value)
        .to_uppercase()
        .split(|letter: char| !matches!(letter, 'A'..='F' | '+'))
        .filter(|letter| !letter.is_empty())
        .map(str::to_owned)
        .collect()
}

fn keep_asked(rows: &mut Vec<Value>, args: &Value, message: &str) {
    rows.retain(|row| matches_status(row, args["status"].as_str().unwrap_or_default()));
    let letters = letters_in(&args["letterGrade"]);
    if !letters.is_empty() {
        rows.retain(|row| letters.contains(&js::text_or_empty(&row["bestGraded"]["letter"])));
    }
    if let Some(minimum) = number_of(&args["minScore"]) {
        rows.retain(|row| best_score(row).is_some_and(|score| score >= minimum));
    }
    if let Some(maximum) = number_of(&args["maxScore"]) {
        rows.retain(|row| best_score(row).is_some_and(|score| score <= maximum));
    }
    let credits: Option<f64> = regex!(r"\bmon(?: nao)? (?:co )?(\d) (?:tin|tc)\b")
        .group(&fold(message), 1)
        .and_then(|digit| digit.parse().ok());
    if let Some(credits) = credits {
        rows.retain(|row| number_or_zero(&row["credits"]) == credits);
    }
}

fn sort(rows: &mut Vec<Value>, order: &str) {
    if order == "credits_desc" {
        let credits = |row: &Value| number_or_zero(&row["credits"]);
        rows.sort_by(|a, b| credits(b).total_cmp(&credits(a)));
    }
    if !matches!(order, "score_desc" | "score_asc") {
        return;
    }
    rows.retain(|row| best_score(row).is_some() && is_gpa_subject(row));
    let score = |row: &Value| best_score(row).unwrap_or(0.0);
    rows.sort_by(|a, b| {
        let ascending = score(a).total_cmp(&score(b));
        if order == "score_asc" {
            ascending
        } else {
            ascending.reverse()
        }
    });
}

fn brief(row: &Value) -> Value {
    json!({
        "subject": row["subjectName"],
        "code": row["courseId"],
        "credits": row["credits"],
        "semester": or_null(&row["semester"]),
        "score": opt_num(best_score(row)),
        "letter": or_null(&row["bestGraded"]["letter"]),
        "isPending": is_pending(row),
        "excluded": has(row, "excludedFromGpa"),
    })
}

fn detailed(row: &Value) -> Value {
    let details = &row["details"];
    let previous: Vec<Value> = js::items(&row["previousAttempts"])
        .iter()
        .map(|attempt| {
            json!({
                "semester": attempt["semester"],
                "score": attempt["finalScore"],
                "letter": or_null(&attempt["letter"]),
            })
        })
        .collect();
    let mut result = json!({
        "subject": row["subjectName"],
        "code": row["courseId"],
        "credits": row["credits"],
        "semester": or_null(&row["semester"]),
        "score": row["finalScore"],
        "letter": or_null(&row["letter"]),
        "resolution": row["resolution"],
        "attemptCount": row["attemptCount"],
        "avgProcess": details["avgProcess"],
        "exam1": details["exam1"],
        "exam2": details["exam2"],
        "final1": details["final1"],
        "final2": details["final2"],
        "notes": details["notes"],
        "isPending": is_pending(row),
        "excluded": has(row, "excludedFromGpa"),
    });
    if has(row, "laterResult") {
        result["laterResult"] = row["laterResult"].clone();
    }
    if is_pending(row) && number_of(&details["avgProcess"]).is_none() {
        result["processEstimate"] = opt_num(estimate_process_score(details).value);
    }
    if !previous.is_empty() {
        result["previousSummary"] = previous.into();
    }
    result
}

fn asked_semesters(args: &Value, records: &Records, context: &Context) -> Vec<String> {
    let asked = if context.is_only_call {
        resolve_semesters(context.message, &records.academic)
    } else {
        Vec::new()
    };
    if asked.is_empty() {
        resolve_semesters(&js::text_or_empty(&args["semester"]), &records.academic)
    } else {
        asked
    }
}

pub fn run(args: &Value, records: &Records, context: &Context) -> Result<Value> {
    if records.subjects().is_empty() {
        return Ok(json!({ "loaded": false, "items": [] }));
    }
    let semesters = asked_semesters(args, records, context);
    if has(args, "semester") && semesters.is_empty() {
        return Ok(json!({
            "loaded": true,
            "totalFound": 0,
            "items": [],
            "error": format!(
                "Không có học kỳ \"{}\" trong bảng điểm.",
                show(args, "semester")
            ),
        }));
    }
    let mut rows = resolve_course_records(records.subjects()).courses;
    if has(args, "query") {
        rows = match_courses(&rows, &show(args, "query"))
            .into_iter()
            .cloned()
            .collect();
    }
    if !semesters.is_empty() {
        rows.retain(|row| {
            js::items(&row["attempts"])
                .iter()
                .any(|attempt| semesters.iter().any(|name| attempt["semester"] == **name))
        });
        rows = rows
            .iter()
            .map(|row| course_in_semesters(row, &semesters))
            .collect();
    }
    keep_asked(&mut rows, args, context.message);
    sort(&mut rows, args["sortBy"].as_str().unwrap_or_default());

    let items: Vec<Value> = if rows.len() > MAX_DETAILED {
        rows.iter().take(MAX_LISTED).map(brief).collect()
    } else {
        rows.iter().map(detailed).collect()
    };
    let mut result = json!({
        "loaded": true,
        "totalFound": rows.len(),
        "stats": course_stats(&rows)?,
        "items": items,
        "updatedAt": records.academic["updated_at"],
    });
    if !semesters.is_empty() {
        result["askedSemesters"] = semester_rows(records, &semesters).into();
        result["semesters"] = semesters.into();
    }
    Ok(result)
}

fn extremes_text(rows: &Value) -> String {
    list(js::items(rows), "; ", |row| {
        format!(
            "{} ({}, {}, {} TC)",
            show(row, "subject"),
            show(row, "score"),
            show(row, "letter"),
            show(row, "credits")
        )
    })
}

fn totals_facts(result: &Value) -> Vec<String> {
    let stats = &result["stats"];
    let letters = stats["gpaCoursesByLetter"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(letter, count)| format!("{letter}: {}", js::text(count)))
        .collect::<Vec<_>>()
        .join(", ");
    let has_semesters = has(result, "semesters");
    let semesters = if has_semesters {
        format!("Kỳ {}: ", joined(&result["semesters"], ", "))
    } else {
        String::new()
    };
    let letters = if letters.is_empty() {
        letters
    } else {
        format!("; điểm chữ các môn tính GPA: {letters}")
    };
    let gpa = if has(stats, "gpa4") && !has_semesters {
        format!("; GPA riêng nhóm này {}", show(stats, "gpa4"))
    } else {
        String::new()
    };
    let mut facts = vec![format!(
        "{semesters}{} môn, {} tín chỉ{letters}{gpa}.",
        show(result, "totalFound"),
        show(stats, "totalCredits")
    )];
    let (highest, lowest) = (&stats["highest"], &stats["lowest"]);
    if !highest.is_null() && highest[0]["score"] != lowest[0]["score"] {
        facts.push(format!(
            "Điểm cao nhất: {}. Điểm thấp nhất: {}.",
            extremes_text(highest),
            extremes_text(lowest)
        ));
    }
    facts
}

fn group_label(row: &Value) -> String {
    if has(row, "excluded") {
        "Không tính GPA".to_owned()
    } else if is_pending(row) {
        "Chờ điểm".to_owned()
    } else {
        show_or(row, "letter", "?")
    }
}

fn grouped_facts(items: &[Value]) -> Vec<String> {
    let mut groups: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for row in items {
        let score = if row["score"].is_null() {
            String::new()
        } else {
            format!(" {}", show(row, "score"))
        };
        groups
            .entry(group_label(row))
            .or_default()
            .push(format!("{}{score}", show(row, "subject")));
    }
    groups
        .into_iter()
        .map(|(label, rows)| format!("{label} ({}): {}.", rows.len(), rows.join("; ")))
        .collect()
}

fn history_of(row: &Value) -> Vec<String> {
    let when_set = |label: &str, key: &str| {
        (!row[key].is_null()).then(|| format!("{label} {}", show(row, key)))
    };
    let later = &row["laterResult"];
    let has_later = js::truthy(later);
    let is_resolved_as = |name: &str| row["resolution"] == name && !has_later;
    let previous = list(js::items(&row["previousSummary"]), ", ", |attempt| {
        let grade = js::first_truthy(attempt, &["letter", "score"]);
        format!(
            "{} ({})",
            js::text_or(grade, "?"),
            js::text_or_empty(&attempt["semester"])
        )
    });
    [
        when_set("điểm quá trình", "avgProcess"),
        has_later.then(|| {
            format!(
                "sau đó học lại hoặc cải thiện được {} ({})",
                show_or(later, "finalScore", "?"),
                show_or(later, "letter", "?")
            )
        }),
        when_set("thi L1", "exam1"),
        when_set("thi L2", "exam2"),
        is_resolved_as("improved").then(|| "đã cải thiện".to_owned()),
        is_resolved_as("retaken_passed").then(|| "đã học lại đạt".to_owned()),
        (!previous.is_empty()).then(|| format!("lần học trước: {previous}")),
    ]
    .into_iter()
    .flatten()
    .collect()
}

fn course_fact(row: &Value) -> String {
    let status = if is_pending(row) {
        "Đang chờ điểm".to_owned()
    } else {
        let letter = js::text_or_empty(&row["letter"]);
        let outcome = match letter.chars().next() {
            None => "?".to_owned(),
            Some('F') => format!("{letter}, chưa đạt"),
            Some(_) => format!("{letter}, đã đạt"),
        };
        format!("Điểm {} ({outcome})", show_or(row, "score", "?"))
    };
    let history = history_of(row);
    let history = if history.is_empty() {
        String::new()
    } else {
        format!(" [{}]", history.join("; "))
    };
    format!(
        "{} ({}): {status}, {} tín chỉ{}{history}.",
        show(row, "subject"),
        show(row, "code"),
        show(row, "credits"),
        if has(row, "excluded") {
            " (không tính GPA)"
        } else {
            ""
        }
    )
}

pub fn facts(result: &Value) -> Vec<String> {
    let items = js::items(&result["items"]);
    if items.is_empty() {
        return vec![show_or(result, "error", NOTHING_FOUND)];
    }
    let mut facts = if items.len() > 1 {
        totals_facts(result)
    } else {
        Vec::new()
    };
    if items.len() > MAX_DETAILED {
        facts.extend(grouped_facts(items));
    } else {
        facts.extend(items.iter().map(course_fact));
    }
    facts
}
