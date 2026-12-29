mod course;
mod credits;
mod exam;
mod facts;
mod semester;

use serde_json::{Value, json};

pub use self::facts::facts;
use super::{Context, Records, common::has};
use crate::{
    ai::{courses::match_courses, text::fold},
    core::{
        error::Result,
        format::number_of,
        js::{self, RegexExt, regex},
    },
    gpa::{GRADE_BANDS, Grade, grade_of_score, resolve_course_records},
};

const NO_RECORDS: &str = "Chưa có bảng điểm để mô phỏng.";
const BAD_SCORE: &str = "Điểm mô phỏng không hợp lệ. Cần điểm hệ 10 từ 0 đến 10 hoặc điểm chữ (A, B+, B, C+, C, D+, D, F+, F).";

fn failure(message: impl Into<String>) -> Value {
    json!({ "error": message.into() })
}

fn asked_score(args: &Value) -> Option<f64> {
    let letter = args["letterGrade"].as_str().unwrap_or_default();
    let letter = letter.trim().to_uppercase();
    GRADE_BANDS
        .iter()
        .find(|band| band.letter == letter)
        .map(|band| band.score)
        .or_else(|| {
            Some(&args["score"])
                .filter(|score| !score.is_null())
                .map(js::to_number)
                .filter(|score| score.is_finite())
        })
}

fn asked_grade(args: &Value) -> Option<Grade> {
    asked_score(args).and_then(grade_of_score)
}

fn asks_about_remaining(message: &str) -> bool {
    let message = fold(message);
    regex!(r"\b(?:mon|hoc phan)\b.{0,20}\b(?:con lai|cho diem|chua co diem)\b").test(&message)
        && !regex!(r"\b(?:tot nghiep|ra truong|chuong trinh)\b").test(&message)
}

fn listed_courses(args: &Value, courses: &[Value], for_remaining: bool) -> Vec<Value> {
    let listed = js::items(&args["courses"]);
    let names_one_course = |entry: &Value| {
        match_courses(courses, &js::text_or_empty(&entry["courseQuery"])).len() == 1
    };
    if for_remaining && !listed.iter().any(names_one_course) {
        return Vec::new();
    }
    listed
        .iter()
        .filter(|entry| entry.is_object())
        .cloned()
        .collect()
}

pub fn run(args: &Value, records: &Records, context: &Context) -> Result<Value> {
    let mut result = simulate(args, records, context)?;
    if result["updatedAt"].is_null() {
        result["updatedAt"] = records.academic["updated_at"].clone();
    }
    Ok(result)
}

fn simulate(args: &Value, records: &Records, context: &Context) -> Result<Value> {
    let is_set = |key: &str| number_of(&args[key]).is_some();
    let asked = exam::scores_in_question(args, context);
    if asked.is_some()
        || args["scope"] == "exam"
        || is_set("processScore")
        || is_set("examScore")
        || has(args, "targetGrade")
    {
        let args = Value::Object(js::merged(args, asked.unwrap_or_else(|| json!({}))));
        return exam::simulate(&args, records);
    }
    if records.subjects().is_empty() {
        return Ok(failure(NO_RECORDS));
    }
    let for_remaining = asks_about_remaining(context.message);
    if !for_remaining && (is_set("semesterGpa") || is_set("extraCredits")) {
        return credits::simulate(args, records);
    }
    let courses = resolve_course_records(records.subjects()).courses;
    let listed = listed_courses(args, &courses, for_remaining);
    if !listed.is_empty() {
        return course::simulate_many(&listed, args, &courses, records, context);
    }
    let from_list = || {
        for_remaining
            .then(|| asked_score(&args["courses"][0]))
            .flatten()
            .and_then(grade_of_score)
    };
    let grade = match asked_score(args) {
        Some(score) => grade_of_score(score),
        None => from_list(),
    };
    let Some(grade) = grade else {
        return Ok(failure(BAD_SCORE));
    };
    if args["scope"] == "currentSemester" || !has(args, "courseQuery") || for_remaining {
        semester::simulate(grade, records, context)
    } else {
        course::simulate_one(args, grade, &courses, records, context)
    }
}
