use regress::Regex;
use serde_json::{Map, Value, json};

use super::failure;
use crate::{
    ai::{
        courses::match_courses,
        text::fold,
        tools::{
            Context, Records,
            common::{gpa_text, has, show},
        },
    },
    core::{
        error::Result,
        format::{number_of, parse_decimal},
        js::{self, RegexExt, num, regex},
    },
    gpa::{
        GRADE_BANDS, calculate_cumulative_gpa, course_final_score, estimate_process_score,
        is_gpa_subject, is_practice_course, required_exam_score, resolve_course_records,
        simulate_gpa,
    },
};

const MAX_SCORE: f64 = 10.0;
const PASSING_POINT: f64 = 1.0;
const FORMULA: &str = "40% điểm quá trình + 60% điểm thi, làm tròn 1 chữ số";
const OUT_OF_RANGE: &str = "Điểm quá trình và điểm thi phải từ 0 đến 10.";
const UNREACHABLE: &str = "không thể đạt";

fn is_score(score: f64) -> bool {
    (0.0..=MAX_SCORE).contains(&score)
}

fn course_named(args: &Value) -> &Value {
    let listed = js::items(&args["courses"]);
    match listed {
        _ if has(args, "courseQuery") => &args["courseQuery"],
        [only] => &only["courseQuery"],
        _ => &Value::Null,
    }
}

pub fn scores_in_question(args: &Value, context: &Context) -> Option<Value> {
    if !context.is_only_call {
        return None;
    }
    let question = fold(context.message);
    let read = |pattern: &Regex| {
        pattern
            .group(&question, 1)
            .and_then(parse_decimal)
            .filter(|score| is_score(*score))
    };
    let process = read(regex!(
        r"\b(?:qua trinh|thuong ky|qt)\D{0,12}?(\d+(?:[.,]\d+)?)\b"
    ));
    let Some(process) = process else {
        let exam = read(regex!(
            r"\bthi\b[^,.?]{0,40}?\b(?:duoc|dat)\s+(\d+(?:[.,]\d+)?)\b(?! *(?:mon|lan|tin))"
        ))?;
        let course = course_named(args);
        return js::truthy(course)
            .then(|| json!({ "scope": "exam", "courseQuery": course, "examScore": num(exam) }));
    };
    if !regex!(r"\bthi\b").test(&question) {
        return None;
    }
    let exam = read(regex!(
        r"\bthi (?:(?:lai|cuoi ky|ket thuc|duoc|dat|la) )*(\d+(?:[.,]\d+)?)\b(?! (?:mon|lan|tin))"
    ));
    Some(json!({
        "scope": "exam",
        "processScore": num(process),
        "examScore": exam.map(num),
    }))
}

fn scores_needed(process: f64) -> Value {
    GRADE_BANDS
        .iter()
        .filter(|band| band.point >= PASSING_POINT)
        .map(|band| {
            let needed = required_exam_score(process, band.score);
            (
                band.letter.to_owned(),
                needed.map_or_else(|| UNREACHABLE.into(), num),
            )
        })
        .collect::<Map<_, _>>()
        .into()
}

pub fn simulate(args: &Value, records: &Records) -> Result<Value> {
    let courses = resolve_course_records(records.subjects()).courses;
    let query = js::text_or_empty(&args["courseQuery"]);
    let matches = match_courses(&courses, &query);
    if matches.len() > 1 {
        let mut result = failure(format!(
            "Có nhiều môn khớp với \"{query}\". Hãy chỉ rõ mã môn."
        ));
        result["matches"] = matches
            .iter()
            .map(|row| json!({ "subject": row["subjectName"], "code": row["courseId"] }))
            .collect();
        return Ok(result);
    }
    let course = matches.first().copied();
    if !query.is_empty() && course.is_none() && args["processScore"].is_null() {
        return Ok(failure(format!(
            "Không tìm thấy môn \"{query}\" trong bảng điểm và chưa có điểm quá trình để tính."
        )));
    }
    if let Some(course) = course.filter(|course| is_practice_course(&course["details"])) {
        return Ok(failure(format!(
            "Môn {} là học phần thực hành: điểm học phần là trung bình các điểm đánh giá bộ phận, không theo công thức 40% quá trình và 60% thi.",
            show(course, "subjectName")
        )));
    }

    let stated = number_of(&args["processScore"]);
    let recorded = course.and_then(|course| estimate_process_score(&course["details"]).value);
    let Some(process) = stated.or(recorded) else {
        let course = course.map_or_else(String::new, |course| {
            format!(
                "Môn {} chưa có điểm quá trình trong bảng điểm. ",
                show(course, "subjectName")
            )
        });
        return Ok(failure(format!(
            "{course}Cần điểm quá trình (0 đến 10) để tính điểm thi cần đạt. Công thức: 40% điểm quá trình + 60% điểm thi."
        )));
    };
    let exam = number_of(&args["examScore"]);
    if !is_score(process) || exam.is_some_and(|exam| !is_score(exam)) {
        return Ok(failure(OUT_OF_RANGE));
    }

    let mut result = json!({
        "scope": "exam",
        "isHypothetical": true,
        "formula": FORMULA,
        "processScore": num(process),
        "processScoreSource": if stated.is_some() { "câu hỏi" } else { "bảng điểm" },
        "examScoreNeeded": scores_needed(process),
    });
    if let Some(course) = course {
        result["subject"] = course["subjectName"].clone();
        result["code"] = course["courseId"].clone();
        result["credits"] = course["credits"].clone();
    }
    if has(args, "targetGrade") {
        result["targetGrade"] = show(args, "targetGrade").trim().to_uppercase().into();
    }
    let outcome = exam.and_then(|exam| Some((exam, course_final_score(process, exam)?)));
    if let Some((exam, grade)) = outcome {
        result["examScore"] = num(exam);
        result["finalScore"] = num(grade.score);
        result["letter"] = grade.letter.into();
        result["passed"] = (grade.point >= PASSING_POINT).into();
        if let Some(course) = course.filter(|course| is_gpa_subject(course)) {
            let overrides = json!({ show(course, "courseKey"): num(grade.score) });
            let subjects = records.subjects();
            result["currentGpa"] = gpa_text(calculate_cumulative_gpa(subjects)?.gpa).into();
            result["projectedGpa"] = gpa_text(simulate_gpa(subjects, &overrides)?.gpa).into();
        }
    }
    Ok(result)
}
