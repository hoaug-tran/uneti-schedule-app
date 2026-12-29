use serde_json::{Value, json};

use super::{
    Context, Records,
    common::{has, is_pending, list, or_null, show, show_or},
    schedule::exam_dates,
};
use crate::{
    core::{
        error::Result,
        format::number_of,
        js::{self, opt_num},
    },
    gpa::{calculate_gpa, resolve_course_records},
};

const PASSING_POINT: f64 = 1.0;
const NEAR_MISS_POINT: f64 = 0.5;

fn failed_courses(records: &Records) -> Result<Vec<Value>> {
    let failed = calculate_gpa(records.subjects())?.subjects;
    Ok(failed
        .into_iter()
        .filter(|subject| subject.point < PASSING_POINT)
        .map(|subject| {
            let letter = match js::text_or_empty(&subject.row["letter"]) {
                letter if !letter.is_empty() => letter,
                _ if subject.point == NEAR_MISS_POINT => "F+".to_owned(),
                _ => "F".to_owned(),
            };
            json!({
                "subject": subject.row["subjectName"],
                "code": subject.row["courseId"],
                "credits": subject.row["credits"],
                "score": subject.row["finalScore"],
                "letter": letter,
                "semester": or_null(&subject.row["semester"]),
            })
        })
        .collect())
}

fn pending_courses(records: &Records, context: &Context) -> Vec<Value> {
    let waiting: Vec<&Value> = records
        .subjects()
        .iter()
        .filter(|row| is_pending(row))
        .collect();
    let names: Vec<&Value> = waiting.iter().map(|row| &row["subjectName"]).collect();
    let exams = exam_dates(&records.weeks, &names, context.now);
    waiting
        .iter()
        .zip(exams)
        .map(|(row, exam)| {
            json!({
                "subject": row["subjectName"],
                "code": row["courseId"],
                "credits": row["credits"],
                "semester": or_null(&row["semester"]),
                "excluded": has(row, "excludedFromGpa"),
                "exam": exam,
            })
        })
        .collect()
}

fn failed_outside_gpa(courses: &[Value]) -> Vec<Value> {
    courses
        .iter()
        .filter(|row| has(row, "excludedFromGpa") && !is_pending(row))
        .filter(|row| {
            number_of(&row["bestGraded"]["gradePoint"]).is_some_and(|point| point < PASSING_POINT)
        })
        .map(|row| {
            json!({
                "subject": row["subjectName"],
                "credits": row["credits"],
                "score": opt_num(number_of(&row["bestGraded"]["finalScore"])),
                "letter": row["bestGraded"]["letter"],
                "semester": or_null(&row["semester"]),
            })
        })
        .collect()
}

fn already_retaken(courses: &[Value]) -> Vec<Value> {
    courses
        .iter()
        .filter(|row| js::number_or_zero(&row["attemptCount"]) > 1.0)
        .map(|row| {
            let is_retake = show(row, "resolution").starts_with("retak");
            json!({
                "subject": row["subjectName"],
                "credits": row["credits"],
                "reason": if is_retake { "học lại vì trượt" } else { "học cải thiện" },
                "attempts": row["attemptCount"],
                "bestLetter": row["bestGraded"]["letter"],
            })
        })
        .collect()
}

type Belongs = fn(&Value) -> bool;

pub fn run(records: &Records, context: &Context) -> Result<Value> {
    if records.subjects().is_empty() {
        return Ok(json!({
            "loaded": false,
            "pendingCount": 0,
            "pending": [],
            "failedCount": 0,
            "failed": [],
        }));
    }
    let pending = pending_courses(records, context);
    let failed = failed_courses(records)?;
    let courses = resolve_course_records(records.subjects()).courses;
    Ok(json!({
        "loaded": true,
        "alreadyRetaken": already_retaken(&courses),
        "pendingCount": pending.len(),
        "pending": pending,
        "failedCount": failed.len(),
        "failed": failed,
        "failedOutsideGpa": failed_outside_gpa(&courses),
        "updatedAt": records.academic["updated_at"],
    }))
}

fn pending_facts(pending: &[Value]) -> Vec<String> {
    let groups: [(&str, Belongs); 3] = [
        ("Môn còn phải thi", |row| {
            !row["exam"].is_null() && row["exam"]["done"] == false
        }),
        ("Môn đã thi, đang chờ điểm", |row| {
            row["exam"]["done"] == true
        }),
        ("Môn chưa có điểm và chưa thấy lịch thi", |row| {
            row["exam"].is_null()
        }),
    ];
    groups
        .into_iter()
        .filter_map(|(label, belongs)| {
            let rows: Vec<Value> = pending.iter().filter(|row| belongs(row)).cloned().collect();
            let courses = list(&rows, "; ", |row| {
                let exam = if row["exam"].is_null() {
                    String::new()
                } else {
                    format!(", ngày thi {}", show(&row["exam"], "day"))
                };
                format!(
                    "{} ({} TC{exam})",
                    show(row, "subject"),
                    show(row, "credits")
                )
            });
            (!rows.is_empty()).then(|| format!("{label} ({}): {courses}.", rows.len()))
        })
        .collect()
}

pub fn facts(result: &Value) -> Vec<String> {
    let rows = |key: &str| js::items(&result[key]);
    let mut facts = Vec::new();
    if !rows("failed").is_empty() {
        let failed = list(rows("failed"), ", ", |row| {
            let grade = if row["score"].is_null() {
                "letter"
            } else {
                "score"
            };
            format!(
                "{} ({}, {} TC)",
                show(row, "subject"),
                show(row, grade),
                show(row, "credits")
            )
        });
        facts.push(format!(
            "Môn đang nợ, đã có điểm F hoặc F+ ({}): {failed}.",
            show(result, "failedCount")
        ));
    }
    if !rows("failedOutsideGpa").is_empty() {
        let failed = list(rows("failedOutsideGpa"), ", ", |row| {
            format!(
                "{} ({}, {} TC)",
                show(row, "subject"),
                show_or(row, "letter", "?"),
                show(row, "credits")
            )
        });
        facts.push(format!(
            "Môn không tính GPA nhưng đang ghi chưa đạt: {failed}."
        ));
    }
    facts.extend(pending_facts(rows("pending")));
    if rows("failed").is_empty() && rows("pending").is_empty() {
        facts.push("Không có môn nợ hoặc môn đang chờ điểm.".to_owned());
    }
    let retaken = rows("alreadyRetaken");
    if !retaken.is_empty() {
        let courses = list(retaken, ", ", |row| {
            format!(
                "{} ({}, {} lần, cao nhất {})",
                show(row, "subject"),
                show(row, "reason"),
                show(row, "attempts"),
                show_or(row, "bestLetter", "chưa có điểm")
            )
        });
        facts.push(format!(
            "Môn đã học hơn một lần ({}): {courses}.",
            retaken.len()
        ));
    }
    facts
}
