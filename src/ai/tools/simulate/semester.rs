use indexmap::IndexSet;
use serde_json::{Value, json};

use super::failure;
use crate::{
    ai::tools::{
        Context, Records,
        common::{gpa_text, is_outdated, is_pending, total_credits},
    },
    core::{
        error::Result,
        format::rank_of,
        js::{self, num},
    },
    gpa::{Grade, calculate_cumulative_gpa, calculate_gpa, is_gpa_subject, simulate_gpa},
};

const UNKNOWN_SEMESTER: &str = "Chưa xác định được duy nhất học kỳ hiện tại để mô phỏng toàn kỳ.";

pub struct Selection<'a> {
    pub semester: String,
    pub courses: Vec<&'a Value>,
    choices: IndexSet<String>,
}

pub fn current_courses(records: &Records) -> Selection<'_> {
    let name_of = |row: &Value| js::text_or_empty(&row["semester"]);
    let choices: IndexSet<String> = records
        .subjects()
        .iter()
        .filter(|row| is_pending(row))
        .map(name_of)
        .filter(|name| !name.is_empty())
        .collect();
    let mut semester = js::text_or_empty(&records.academic["currentSemester"]);
    if semester.is_empty() && choices.len() == 1 {
        semester.clone_from(&choices[0]);
    }
    let courses = records
        .subjects()
        .iter()
        .filter(|row| !semester.is_empty() && name_of(row) == semester && is_gpa_subject(row))
        .collect();
    Selection {
        semester,
        courses,
        choices,
    }
}

fn with_grade(row: &Value, grade: Grade) -> Value {
    Value::Object(js::merged(
        row,
        json!({
            "finalScore": num(grade.score),
            "gradePoint": num(grade.point),
            "letter": grade.letter,
            "isPending": false,
        }),
    ))
}

pub fn simulate(grade: Grade, records: &Records, context: &Context) -> Result<Value> {
    let selection = current_courses(records);
    if selection.courses.is_empty() {
        let mut result = failure(UNKNOWN_SEMESTER);
        result["choices"] = json!(selection.choices);
        return Ok(result);
    }
    let mut simulated = selection.courses.clone();
    if simulated.iter().any(|row| is_pending(row)) {
        simulated.retain(|row| is_pending(row));
    }
    let is_in = |rows: &[&Value], row: &Value| rows.iter().any(|other| std::ptr::eq(*other, row));
    let predicted = |row: &Value| {
        if is_in(&simulated, row) {
            with_grade(row, grade)
        } else {
            row.clone()
        }
    };
    let subjects = records.subjects();
    let all: Vec<Value> = subjects.iter().map(predicted).collect();
    let in_semester: Vec<Value> = selection.courses.iter().map(|row| predicted(row)).collect();
    let base = calculate_cumulative_gpa(subjects)?;
    let projected = simulate_gpa(&all, &Value::Null)?;
    let semester = calculate_gpa(&in_semester)?;
    Ok(json!({
        "isHypothetical": true,
        "scope": "currentSemester",
        "semester": selection.semester,
        "coursesCount": semester.subjects.len(),
        "credits": num(semester.credits),
        "simulatedCourses":
            simulated.iter().map(|row| &row["subjectName"]).collect::<Vec<_>>(),
        "simulatedCredits": num(total_credits(simulated.iter().copied())),
        "score": num(grade.score),
        "letter": grade.letter,
        "currentGpa": gpa_text(base.gpa),
        "termGpa": gpa_text(semester.gpa),
        "projectedGpa": gpa_text(projected.gpa),
        "projectedRank": rank_of(Some(projected.gpa)),
        "gpaCreditsBefore": num(base.credits),
        "gpaCreditsAfter": num(projected.credits),
        "stale": is_outdated(&records.academic, context.now),
    }))
}
