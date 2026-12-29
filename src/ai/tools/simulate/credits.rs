use std::collections::HashSet;

use serde_json::{Value, json};

use super::{asked_grade, failure, semester::current_courses};
use crate::{
    ai::tools::{
        Records,
        common::{gpa_text, is_pending, total_credits},
    },
    core::{
        error::Result,
        format::{course_key_of, number_of, rank_of},
        js::num,
    },
    gpa::{Gpa, calculate_cumulative_gpa},
};

const MAX_POINT: f64 = 4.0;
const MAX_EXTRA_CREDITS: f64 = 200.0;
const BAD_INPUT: &str = "Cần GPA giả định từ 0 đến 4 và số tín chỉ hợp lệ để mô phỏng.";
const NOTHING_PENDING: &str = "Kỳ hiện tại không còn môn tính GPA nào chờ điểm.";

struct Prior {
    credits: f64,
    points: f64,
}

impl Prior {
    fn of(gpa: &Gpa) -> Self {
        Self {
            credits: gpa.credits,
            points: gpa.gpa * gpa.credits,
        }
    }
}

fn before_this_semester(records: &Records) -> Result<Option<(Prior, f64)>> {
    let selection = current_courses(records);
    if !selection.courses.iter().any(|row| is_pending(row)) {
        return Ok(None);
    }
    let keys: HashSet<String> = selection
        .courses
        .iter()
        .map(|row| course_key_of(row))
        .collect();
    let earlier: Vec<Value> = records
        .subjects()
        .iter()
        .filter(|row| row["semester"] != *selection.semester || !keys.contains(&course_key_of(row)))
        .cloned()
        .collect();
    let before = calculate_cumulative_gpa(&earlier)?;
    let mut prior = Prior::of(&before);
    for replaced in before.subjects.iter().filter(|row| keys.contains(&row.key)) {
        prior.credits -= replaced.credit;
        prior.points -= replaced.credit * replaced.point;
    }
    Ok(Some((
        prior,
        total_credits(selection.courses.iter().copied()),
    )))
}

pub fn simulate(args: &Value, records: &Records) -> Result<Value> {
    let extra = number_of(&args["extraCredits"]);
    let point = number_of(&args["semesterGpa"])
        .or_else(|| asked_grade(args).map(|grade| grade.point))
        .filter(|point| (0.0..=MAX_POINT).contains(point));
    let is_valid_extra = extra.is_none_or(|extra| extra > 0.0 && extra <= MAX_EXTRA_CREDITS);
    let Some(point) = point.filter(|_| is_valid_extra) else {
        return Ok(failure(BAD_INPUT));
    };
    let base = calculate_cumulative_gpa(records.subjects())?;
    let (prior, credits) = match extra {
        Some(extra) => (Prior::of(&base), extra),
        None => match before_this_semester(records)? {
            Some(before) => before,
            None => return Ok(failure(NOTHING_PENDING)),
        },
    };
    let total = prior.credits + credits;
    let gpa = (prior.points + point * credits) / total;
    Ok(json!({
        "scope": if extra.is_some() { "extraCredits" } else { "semesterGpa" },
        "isHypothetical": true,
        "assumedGpa": gpa_text(point),
        "assumedCredits": num(credits),
        "currentGpa": gpa_text(base.gpa),
        "projectedGpa": gpa_text(gpa),
        "projectedRank": rank_of(Some(gpa)),
        "gpaCreditsAfter": num(total),
    }))
}
