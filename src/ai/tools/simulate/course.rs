use serde_json::{Map, Value, json};

use super::{asked_score, failure};
use crate::{
    ai::{
        courses::match_courses,
        tools::{
            Context, Records,
            common::{gpa_text, is_outdated, is_pending, show},
        },
    },
    core::{
        error::Result,
        format::rank_of,
        js::{self, num},
    },
    gpa::{Grade, calculate_cumulative_gpa, grade_of_score, is_gpa_subject, simulate_gpa},
};

const MAX_COURSES: usize = 15;
const NO_COURSE: &str = "Không xác định được môn học để mô phỏng.";
const WAITING: &str = "chờ điểm";

fn projection(overrides: &Value, records: &Records, context: &Context) -> Result<Value> {
    let base = calculate_cumulative_gpa(records.subjects())?;
    let projected = simulate_gpa(records.subjects(), overrides)?;
    Ok(json!({
        "isHypothetical": true,
        "currentGpa": gpa_text(base.gpa),
        "projectedGpa": gpa_text(projected.gpa),
        "projectedRank": rank_of(Some(projected.gpa)),
        "gpaCreditsBefore": num(base.credits),
        "gpaCreditsAfter": num(projected.credits),
        "creditsAdded": num(projected.credits - base.credits),
        "stale": is_outdated(&records.academic, context.now),
    }))
}

fn old_letter(row: &Value) -> Option<String> {
    let letter = js::text_or_empty(&row["bestGraded"]["letter"]);
    if !letter.is_empty() {
        Some(letter)
    } else {
        is_pending(row).then(|| WAITING.to_owned())
    }
}

fn code_of(row: &Value) -> &Value {
    js::first_truthy(row, &["courseId", "courseKey"])
}

fn wanted_course<'a>(
    entry: &Value,
    args: &Value,
    courses: &'a [Value],
) -> Result<(&'a Value, Grade), String> {
    let query = js::text_or_empty(js::first_truthy(entry, &["courseQuery", "course"]));
    let query = query.trim();
    let score = asked_score(entry).or_else(|| asked_score(args));
    let grade = score
        .and_then(grade_of_score)
        .filter(|_| !query.is_empty())
        .ok_or_else(|| {
            let name = if query.is_empty() { "?" } else { query };
            format!("Thiếu tên môn hoặc điểm hợp lệ cho \"{name}\".")
        })?;
    match match_courses(courses, query)[..] {
        [] => Err(format!("Không tìm thấy môn \"{query}\" trong bảng điểm.")),
        [course] if is_gpa_subject(course) => Ok((course, grade)),
        [course] => Err(format!(
            "Môn {} không tính vào GPA.",
            show(course, "subjectName")
        )),
        _ => Err(format!("Có nhiều môn khớp \"{query}\".")),
    }
}

pub fn simulate_many(
    listed: &[Value],
    args: &Value,
    courses: &[Value],
    records: &Records,
    context: &Context,
) -> Result<Value> {
    let mut overrides = Map::new();
    let mut items = Vec::new();
    let mut problems = Vec::new();
    for entry in listed.iter().take(MAX_COURSES) {
        let (course, grade) = match wanted_course(entry, args, courses) {
            Ok(wanted) => wanted,
            Err(problem) => {
                problems.push(problem);
                continue;
            }
        };
        overrides.insert(show(course, "courseKey"), num(grade.score));
        let old_point = &course["bestGraded"]["gradePoint"];
        items.push(json!({
            "subject": course["subjectName"],
            "code": code_of(course),
            "credits": course["credits"],
            "oldLetter": old_letter(course).unwrap_or_else(|| "?".to_owned()),
            "oldPoint": old_point,
            "newScore": num(grade.score),
            "newLetter": grade.letter,
            "newPoint": num(grade.point),
            "isImprovement": !old_point.is_null(),
        }));
    }
    if items.is_empty() {
        return Ok(failure(if problems.is_empty() {
            NO_COURSE.to_owned()
        } else {
            problems.join(" ")
        }));
    }
    let mut result = projection(&overrides.into(), records, context)?;
    result["scope"] = "multi_course".into();
    result["items"] = items.into();
    if !problems.is_empty() {
        result["partialErrors"] = problems.into();
    }
    Ok(result)
}

pub fn simulate_one(
    args: &Value,
    grade: Grade,
    courses: &[Value],
    records: &Records,
    context: &Context,
) -> Result<Value> {
    let query = show(args, "courseQuery");
    let matches = match_courses(courses, &query);
    let [course] = matches[..] else {
        let mut result = failure(if matches.is_empty() {
            format!("Không tìm thấy môn \"{query}\" trong bảng điểm.")
        } else {
            format!("Có nhiều môn khớp với \"{query}\". Hãy chỉ rõ mã môn.")
        });
        result["matches"] = matches
            .iter()
            .map(|row| json!({ "subject": row["subjectName"], "code": code_of(row) }))
            .collect();
        return Ok(result);
    };
    if !is_gpa_subject(course) {
        return Ok(failure(format!(
            "Môn {} không được tính vào GPA.",
            show(course, "subjectName")
        )));
    }
    let overrides = json!({ show(course, "courseKey"): num(grade.score) });
    let mut result = projection(&overrides, records, context)?;
    let described = json!({
        "scope": "course",
        "subject": course["subjectName"],
        "code": code_of(course),
        "credits": course["credits"],
        "oldLetter": old_letter(course),
        "oldPoint": course["bestGraded"]["gradePoint"],
        "score": num(grade.score),
        "letter": grade.letter,
        "newPoint": num(grade.point),
    });
    result = Value::Object(js::merged(&result, described));
    Ok(result)
}
