use indexmap::IndexMap;
use serde_json::{Value, json};

use crate::{
    core::{
        error::Result,
        format::number_of,
        js::{self, num, number_or_zero, opt_num, to_fixed},
    },
    gpa::{calculate_gpa, is_gpa_subject},
};

const MAX_EXTREMES: usize = 5;
const GPA_DIGITS: usize = 2;

pub fn best_score(row: &Value) -> Option<f64> {
    number_of(&row["bestGraded"]["finalScore"])
}

fn brief(row: &Value) -> Value {
    json!({
        "subject": row["subjectName"],
        "credits": row["credits"],
        "score": opt_num(best_score(row)),
        "letter": row["bestGraded"]["letter"],
    })
}

fn rows_scoring(scored: &[(f64, &Value)], score: f64) -> Vec<Value> {
    scored
        .iter()
        .filter(|(own, _)| *own == score)
        .take(MAX_EXTREMES)
        .map(|(_, row)| brief(row))
        .collect()
}

pub fn course_stats(courses: &[Value]) -> Result<Value> {
    let graded: Vec<&Value> = courses
        .iter()
        .filter(|row| js::truthy(&row["bestGraded"]))
        .collect();
    let counted = || graded.iter().copied().filter(|row| is_gpa_subject(row));
    let mut scored: Vec<(f64, &Value)> = counted()
        .filter_map(|row| Some((best_score(row)?, row)))
        .collect();
    scored.sort_by(|(a, _), (b, _)| b.total_cmp(a));

    let mut by_letter: IndexMap<String, usize> = IndexMap::new();
    for row in counted() {
        let letter = match js::text_or_empty(&row["bestGraded"]["letter"]) {
            letter if letter.is_empty() => "?".to_owned(),
            letter => letter,
        };
        *by_letter.entry(letter).or_default() += 1;
    }

    let best_attempts: Vec<Value> = graded
        .iter()
        .map(|row| Value::Object(js::merged(row, row["bestGraded"].clone())))
        .collect();
    let gpa = calculate_gpa(&best_attempts)?;

    let mut stats = json!({
        "courses": courses.len(),
        "totalCredits": num(courses.iter().map(|row| number_or_zero(&row["credits"])).sum()),
        "pendingCourses": courses.iter().filter(|row| row["isPending"] == true).count(),
        "gpaCoursesByLetter": by_letter,
    });
    if gpa.credits != 0.0 {
        stats["gpa4"] = to_fixed(gpa.gpa, GPA_DIGITS).into();
        stats["gpaCredits"] = num(gpa.credits);
    }
    if let (Some((top, _)), Some((bottom, _))) = (scored.first(), scored.last()) {
        stats["highest"] = rows_scoring(&scored, *top).into();
        stats["lowest"] = rows_scoring(&scored, *bottom).into();
    }
    Ok(stats)
}
