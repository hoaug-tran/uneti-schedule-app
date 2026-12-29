use serde_json::{Map, Value, json};

use super::fields::gpa;
use crate::core::js;

const UNKNOWN_SEMESTER: &str = "Không rõ học kỳ";

fn count(value: &Value) -> Value {
    if value.is_null() {
        0.into()
    } else {
        value.clone()
    }
}

pub fn by_semester(rows: &[Value]) -> Map<String, Value> {
    rows.iter()
        .map(|row| {
            let name = match js::text_or_empty(&row[gpa::SEMESTER_NAME]) {
                name if name.is_empty() => UNKNOWN_SEMESTER.into(),
                name => name,
            };
            let summary = json!({
                "semGpa10": row[gpa::SEMESTER_10],
                "semGpa4": row[gpa::SEMESTER_4],
                "cumGpa10": row[gpa::CUMULATIVE_10],
                "cumGpa4": row[gpa::CUMULATIVE_4],
                "registeredCredits": count(&row[gpa::REGISTERED_CREDITS]),
                "accumulatedCredits": count(&row[gpa::ACCUMULATED_CREDITS]),
                "debtCredits": count(&row[gpa::DEBT_CREDITS]),
                "academicRank": js::text_or_empty(&row[gpa::ACADEMIC_RANK]),
                "semesterRank": "",
                "academicAction": "",
                "trainingPoint": row[gpa::TRAINING_POINT],
                "trainingRank": js::text_or_empty(&row[gpa::TRAINING_RANK]),
            });
            (name, summary)
        })
        .collect()
}

pub fn overall(rows: &[Value]) -> Value {
    let latest = rows.first().unwrap_or(&Value::Null);
    json!({
        "registeredCredits": count(&latest[gpa::REGISTERED_CREDITS]),
        "accumulatedCredits": count(&latest[gpa::ACCUMULATED_CREDITS]),
        "debtCredits": count(&latest[gpa::DEBT_CREDITS]),
        "academicRank": js::text_or_empty(&latest[gpa::ACADEMIC_RANK]),
        "cumGpa4": latest[gpa::CUMULATIVE_4],
        "cumGpa10": latest[gpa::CUMULATIVE_10],
    })
}
