use serde_json::{Value, json};

use super::{
    Context, Records, checks,
    common::{has, joined, or_null, show},
};
use crate::{
    ai::{
        courses::{lecturer_words, matches_name, resolve_semesters},
        text::{fold, fold_value},
    },
    core::{
        error::Result,
        format::number_of,
        js::{self, RegexExt, num, number_or_zero, number_text},
    },
};

const ALL_SEMESTERS: &str = "all";
const NOT_LOADED: &str =
    "Chưa có dữ liệu điểm danh. Hãy bấm Làm mới trong mục GPA để tải từ cổng trường.";

fn total(rows: &[Value], key: &str) -> f64 {
    rows.iter()
        .map(|row| number_or_zero(&row[key]))
        .sum::<f64>()
        + 0.0
}

fn wanted_semesters(
    args: &Value,
    records: &Records,
    context: &Context,
    course: &str,
) -> Vec<String> {
    let academic = &records.academic;
    let asked_in = |text: &str| Some(resolve_semesters(text, academic)).filter(|s| !s.is_empty());
    let semester = js::text_or_empty(&args["semester"]);
    if let Some(semesters) = asked_in(context.message).or_else(|| asked_in(&semester)) {
        return semesters;
    }
    if !course.is_empty() || semester == ALL_SEMESTERS {
        return Vec::new();
    }
    let latest = js::items(&academic["attendance"]).last();
    let current = Some(&academic["currentSemester"])
        .filter(|name| !name.is_null())
        .or_else(|| latest.map(|row| &row["semester"]));
    current.map(js::text).into_iter().collect()
}

pub fn run(args: &Value, records: &Records, context: &Context) -> Result<Value> {
    let academic = &records.academic;
    let all = js::items(&academic["attendance"]);
    if all.is_empty() {
        return Ok(json!({ "loaded": false, "message": NOT_LOADED }));
    }
    let course = js::text_or_empty(&args["courseQuery"]);
    let course = course.trim();
    let wanted = wanted_semesters(args, records, context, course);
    let name = fold(course);
    let is_exact = |row: &Value| fold_value(&row["subjectName"]) == name;
    let has_exact = all.iter().any(is_exact);
    let rows: Vec<Value> = all
        .iter()
        .filter(|row| wanted.is_empty() || wanted.contains(&js::text_or_empty(&row["semester"])))
        .filter(|row| {
            course.is_empty()
                || if has_exact {
                    is_exact(row)
                } else {
                    matches_name(course, &js::text_or_empty(&row["subjectName"]))
                }
        })
        .map(|row| Value::Object(js::merged(row, checks::attendance(row))))
        .collect();
    Ok(json!({
        "loaded": true,
        "semesters": wanted,
        "query": or_null(&course.into()),
        "currentSemester": academic["currentSemester"],
        "totalFound": rows.len(),
        "asksLecturer": lecturer_words().test(&fold(context.message)),
        "absentPeriods": num(total(&rows, "absentPeriods")),
        "unexcused": num(total(&rows, "unexcused")),
        "excused": num(total(&rows, "excused")),
        "items": rows,
        "updatedAt": academic["updated_at"],
    }))
}

fn sessions_text(row: &Value) -> String {
    let (excused, unexcused) = (
        number_or_zero(&row["excused"]),
        number_or_zero(&row["unexcused"]),
    );
    format!(
        "{} buổi vắng ({} có phép, {} không phép)",
        number_text(excused + unexcused),
        number_text(excused),
        number_text(unexcused)
    )
}

fn ban_text(row: &Value, current: &Value) -> String {
    if has(row, "banned") {
        "đã quá 50% nên bị cấm thi".to_owned()
    } else if row["semester"] != *current {
        "không bị cấm thi".to_owned()
    } else if has(row, "periodsLeftBeforeBan") {
        format!(
            "chưa bị cấm thi, còn được vắng tối đa {} tiết",
            show(row, "periodsLeftBeforeBan")
        )
    } else {
        "chưa bị cấm thi nhưng vắng thêm 1 tiết là bị cấm".to_owned()
    }
}

fn absence_fact(row: &Value, current: &Value) -> String {
    let verdict = if row["percent"].is_null() {
        String::new()
    } else {
        format!(
            " = {}%; điểm chuyên cần theo quy định {}; {}",
            show(row, "percent"),
            show(row, "score"),
            ban_text(row, current)
        )
    };
    format!(
        "{} (kỳ {}): vắng {}, {}/{} tiết{verdict}.",
        show(row, "subjectName"),
        show(row, "semester"),
        sessions_text(row).replace("buổi vắng", "buổi"),
        show(row, "absentPeriods"),
        show(row, "totalPeriods"),
    )
}

pub fn facts(result: &Value) -> Vec<String> {
    if !has(result, "loaded") {
        return vec![show(result, "message")];
    }
    let items = js::items(&result["items"]);
    if has(result, "asksLecturer") {
        return items
            .iter()
            .filter(|row| has(row, "lecturer"))
            .map(|row| {
                format!(
                    "{} (kỳ {}): giảng viên {}.",
                    show(row, "subjectName"),
                    show(row, "semester"),
                    show(row, "lecturer")
                )
            })
            .collect();
    }
    let place = if js::items(&result["semesters"]).is_empty() {
        "tất cả các kỳ".to_owned()
    } else {
        format!("kỳ {}", joined(&result["semesters"], ", "))
    };
    if items.is_empty() {
        let course = if has(result, "query") {
            format!(" của môn \"{}\"", show(result, "query"))
        } else {
            String::new()
        };
        return vec![format!("Không có dữ liệu điểm danh{course} trong {place}.")];
    }
    let (mut missed, present): (Vec<&Value>, Vec<&Value>) = items
        .iter()
        .partition(|row| number_or_zero(&row["absentPeriods"]) > 0.0);
    let percent = |row: &Value| number_of(&row["percent"]).unwrap_or(0.0);
    missed.sort_by(|a, b| percent(b).total_cmp(&percent(a)));

    let mut facts = vec![format!(
        "Điểm danh {place}: {} môn, {} môn có vắng; tổng {}, {} tiết.",
        items.len(),
        missed.len(),
        sessions_text(result),
        show(result, "absentPeriods")
    )];
    facts.extend(
        missed
            .iter()
            .map(|row| absence_fact(row, &result["currentSemester"])),
    );
    if !present.is_empty() {
        let names: Vec<String> = present.iter().map(|row| show(row, "subjectName")).collect();
        facts.push(format!("Không vắng tiết nào: {}.", names.join(", ")));
    }
    facts
}
