use serde_json::Value;

use super::scale::{MAX_POINT, PASS_POINT, PASS_SCORE, grade_of_score, letter_point};
use crate::core::{
    format::number_of,
    js::{self, RegexExt, num, regex},
};

const ORDERS_PER_YEAR: i64 = 10;
const SUMMER_TERM: i64 = 3;

pub fn is_blank(value: &Value) -> bool {
    value.is_null() || value.as_str() == Some("")
}

pub fn final_score_of(row: &Value) -> &Value {
    js::first_set(row, &["finalScore", "diemTongKet"])
}

pub fn grade_point_field(row: &Value) -> &Value {
    js::first_set(row, &["gradePoint", "diemTinChi"])
}

pub fn letter_field(row: &Value) -> &Value {
    js::first_set(row, &["letter", "diemChu"])
}

fn letter_text(row: &Value) -> String {
    match letter_field(row) {
        Value::Null => String::new(),
        letter => js::text(letter).trim().to_uppercase(),
    }
}

pub fn credits_of(row: &Value) -> Option<f64> {
    number_of(js::first_set(row, &["credits", "soTinChi", "tinChi"]))
}

pub fn parse_semester_order(name: &Value) -> i64 {
    let name = js::text_or_empty(name);
    let name = name.trim();
    if name.is_empty() {
        return 0;
    }
    let start_year = regex!(r"(\d{4})\s*[\u2013-]\s*(\d{4})")
        .group(name, 1)
        .and_then(|year| year.parse::<i64>().ok())
        .unwrap_or(0);
    if regex!(
        r"hockyphu|ky\s*phu|học\s*kỳ\s*phụ|kỳ\s*hè|ky\s*he|summer",
        "i"
    )
    .test(name)
    {
        return start_year * ORDERS_PER_YEAR + SUMMER_TERM;
    }
    let before_paren = regex!(r"\([^)]*\)", "g").replace_all(name, " ");
    let term = regex!(r"(?:học\s*kỳ|hk|kỳ|semester)?\s*(\d+)", "i")
        .group(&before_paren, 1)
        .and_then(|term| term.parse::<i64>().ok())
        .unwrap_or(0);
    start_year * ORDERS_PER_YEAR + term
}

pub fn is_attempt_pending(row: &Value) -> bool {
    row.is_object()
        && (row["isPending"] == true
            || (letter_text(row).is_empty()
                && number_of(grade_point_field(row)).is_none()
                && number_of(final_score_of(row)).is_none()))
}

pub fn is_attempt_failed(row: &Value) -> bool {
    if !js::truthy(row) || is_attempt_pending(row) {
        return false;
    }
    if matches!(letter_text(row).as_str(), "F" | "F+") {
        return true;
    }
    match grade_point_of(row) {
        Some(point) => point < PASS_POINT,
        None => number_of(final_score_of(row)).is_some_and(|score| score < PASS_SCORE),
    }
}

pub fn grade_point_of(row: &Value) -> Option<f64> {
    number_of(grade_point_field(row))
        .filter(|point| (0.0..=MAX_POINT).contains(point))
        .or_else(|| {
            number_of(final_score_of(row))
                .and_then(grade_of_score)
                .map(|grade| grade.point)
        })
        .or_else(|| letter_point(&letter_text(row)))
}

pub fn matches_non_gpa_pattern(text: &str) -> bool {
    regex!(
        r"giáo\s*dục\s*quốc\s*phòng|quốc\s*phòng\s*-\s*an\s*ninh|\bgdqp\b|giáo\s*dục\s*thể\s*chất|\bgdtc\b|chuẩn\s*đầu\s*ra|tiếng\s*anh\s*tăng\s*cường|kỹ\s*năng\s*mềm",
        "i"
    )
    .test(text)
}

pub fn is_gpa_subject(row: &Value) -> bool {
    if !js::truthy(row)
        || row["excludedFromGpa"] == true
        || js::is_yes(&row["khongTinhDiemTBC"])
        || matches!(&row["isTinhTBC"], Value::Bool(false))
        || row["isTinhTBC"].as_f64() == Some(0.0)
        || row["isTinhTBC"].as_str() == Some("0")
        || credits_of(row).is_some_and(|credits| credits <= 0.0)
    {
        return false;
    }
    let label = |keys: &[&str]| match js::first_set(row, keys) {
        Value::Null => String::new(),
        value => js::text(value).trim().to_owned(),
    };
    !matches_non_gpa_pattern(&label(&["subjectName", "name", "tenMonHoc"]))
        && !matches_non_gpa_pattern(&label(&["courseId", "subjectId", "subjectCode"]))
}

pub fn source_index(row: &Value, fallback: usize) -> Value {
    match row["sourceIndex"].as_f64() {
        Some(index) if index.fract() == 0.0 => num(index),
        _ => fallback.into(),
    }
}
