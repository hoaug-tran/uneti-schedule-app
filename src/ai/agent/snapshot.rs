use serde_json::Value;

use crate::{
    ai::tools::{
        Records,
        common::{gpa_text, has, is_pending, show, total_credits},
    },
    core::{
        error::Result,
        format::{number_of, rank_of},
        js::{self, number_text, to_fixed},
    },
    gpa::{calculate_cumulative_gpa, resolve_course_records},
};

const RETAKE_LIMIT_SHARE: f64 = 0.05;
const RETAKE_LIMIT_DIGITS: usize = 1;

fn program_line(academic: &Value) -> Option<String> {
    let (profile, curriculum) = (&academic["profile"], &academic["curriculum"]);
    let either = |key: &str| {
        [profile, curriculum]
            .into_iter()
            .map(|row| js::text_or_empty(&row[key]))
            .find(|text| !text.is_empty())
    };
    let own = |key: &str| has(profile, key).then(|| show(profile, key));
    let details: Vec<String> = [
        ("major", either("major")),
        ("specialization", either("specialization")),
        ("cohort", either("cohort")),
        ("degree", own("degreeLevel")),
        ("training_type", own("trainingType")),
        ("faculty", own("faculty")),
        ("status", own("academicStatus")),
    ]
    .into_iter()
    .filter_map(|(label, text)| Some(format!("{label}: {}", text?)))
    .collect();
    (!details.is_empty()).then(|| details.join(" | "))
}

fn curriculum_line(curriculum: &Value) -> Option<String> {
    let is_current = !curriculum["totalProgramCredits"].is_null()
        || js::items(&curriculum["courses"])
            .iter()
            .any(|course| has(course, "category"));
    let required = number_of(&curriculum["totalRequiredCredits"])
        .filter(|credits| is_current && *credits > 0.0)?;
    Some(format!(
        "curriculum_gpa_credits: {} | curriculum_non_gpa_credits: {} | curriculum_total_credits: {} | qd832_art25_5pct_retake_limit: {} credits",
        number_text(required),
        number_text(number_of(&curriculum["nonGpaCredits"]).unwrap_or(0.0)),
        number_text(number_of(&curriculum["totalProgramCredits"]).unwrap_or(required)),
        to_fixed(required * RETAKE_LIMIT_SHARE, RETAKE_LIMIT_DIGITS)
    ))
}

pub fn describe(records: &Records) -> Result<Option<String>> {
    let subjects = records.subjects();
    if subjects.is_empty() {
        return Ok(None);
    }
    let academic = &records.academic;
    let official = &academic["summary"];
    let base = calculate_cumulative_gpa(subjects)?;
    let resolved = resolve_course_records(subjects);
    let gpa = number_of(&official["cumGpa4"]).unwrap_or(base.gpa);
    let earned = number_of(&official["accumulatedCredits"]).unwrap_or(base.credits);
    let registered = number_of(&official["registeredCredits"])
        .map(|credits| format!(" | registered_credits: {}", number_text(credits)))
        .unwrap_or_default();
    let pending: Vec<&Value> = resolved
        .courses
        .iter()
        .filter(|row| is_pending(row))
        .collect();
    let pending_credits = total_credits(
        pending
            .iter()
            .copied()
            .filter(|row| !has(row, "excludedFromGpa")),
    );
    let semester = if has(academic, "currentSemester") {
        format!(", semester: {}", show(academic, "currentSemester"))
    } else {
        String::new()
    };
    let lines = [
        program_line(academic),
        Some(format!(
            "gpa4: {} ({}) | gpa_credits: {} | accumulated_credits: {}{registered} | debt_credits: {}",
            gpa_text(gpa),
            rank_of(Some(gpa)),
            number_text(base.credits),
            number_text(earned),
            number_text(resolved.stats.failed_credits)
        )),
        Some(format!(
            "mandatory_retake_credits: {} | improved_courses: {} | pending_courses: {} ({} GPA credits{semester})",
            number_text(resolved.stats.retake_credits),
            resolved.stats.improved,
            pending.len(),
            number_text(pending_credits)
        )),
        curriculum_line(&academic["curriculum"]),
    ];
    let lines: Vec<String> = lines.into_iter().flatten().collect();
    Ok(Some(format!(
        "<student_snapshot>\n{}\n</student_snapshot>",
        lines.join("\n")
    )))
}
