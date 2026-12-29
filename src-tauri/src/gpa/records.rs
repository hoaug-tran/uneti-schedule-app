use std::cmp::Ordering;

use indexmap::IndexMap;
use serde_json::{Value, json};

use super::{
    details::extract_course_score_details,
    subject::{
        credits_of, final_score_of, grade_point_of, is_attempt_failed, is_attempt_pending,
        is_gpa_subject, parse_semester_order, source_index,
    },
};
use crate::core::{
    format::{course_key_of, number_of},
    js::{self, num, opt_num},
};

const NO_GRADE: f64 = -1.0;

pub(super) struct Attempt {
    row: Value,
    pending: bool,
    semester_order: i64,
    point: f64,
    score: f64,
    source_index: i64,
}

impl Attempt {
    pub(super) fn new(row: Value) -> Self {
        Self {
            pending: is_attempt_pending(&row),
            semester_order: parse_semester_order(&row["semester"]),
            point: grade_point_of(&row).unwrap_or(NO_GRADE),
            score: number_of(final_score_of(&row)).unwrap_or(NO_GRADE),
            source_index: row["sourceIndex"].as_i64().unwrap_or(0),
            row,
        }
    }

    pub(super) fn compare_grade(&self, other: &Self) -> Ordering {
        self.point
            .total_cmp(&other.point)
            .then(self.score.total_cmp(&other.score))
            .then(self.semester_order.cmp(&other.semester_order))
            .then(self.source_index.cmp(&other.source_index))
    }

    fn graded_summary(&self) -> Value {
        json!({
            "semester": self.row["semester"],
            "letter": self.row["letter"],
            "gradePoint": opt_num(grade_point_of(&self.row)),
            "finalScore": opt_num(number_of(final_score_of(&self.row))),
        })
    }
}

#[derive(Default)]
pub struct CourseStats {
    pub retake_credits: f64,
    pub failed_credits: f64,
    pub improved: usize,
    pub retaken_passed: usize,
    pub pending: usize,
}

impl CourseStats {
    pub fn to_json(&self) -> Value {
        json!({
            "retakeCredits": num(self.retake_credits),
            "failedCredits": num(self.failed_credits),
            "improvedCount": self.improved,
            "retakenPassedCount": self.retaken_passed,
            "pendingCount": self.pending,
        })
    }
}

pub struct CourseRecords {
    pub courses: Vec<Value>,
    pub stats: CourseStats,
}

pub fn resolve_course_records(subjects: &[Value]) -> CourseRecords {
    let mut grouped: IndexMap<String, Vec<Attempt>> = IndexMap::new();
    for (index, row) in subjects
        .iter()
        .enumerate()
        .filter(|(_, row)| row.is_object())
    {
        let key = match course_key_of(row) {
            key if key.is_empty() => match js::text_or_empty(&row["subjectName"]) {
                name if name.is_empty() => format!("row_{index}"),
                name => name.trim().to_lowercase(),
            },
            key => key,
        };
        let entry = js::merged(
            row,
            json!({ "courseKey": key, "sourceIndex": source_index(row, index) }),
        );
        grouped
            .entry(key)
            .or_default()
            .push(Attempt::new(Value::Object(entry)));
    }
    let mut stats = CourseStats::default();
    let courses = grouped
        .into_iter()
        .map(|(key, attempts)| course_record(key, attempts, &mut stats))
        .collect();
    CourseRecords { courses, stats }
}

fn course_record(key: String, mut attempts: Vec<Attempt>, stats: &mut CourseStats) -> Value {
    attempts.sort_by(|a, b| {
        b.pending
            .cmp(&a.pending)
            .then(b.semester_order.cmp(&a.semester_order))
            .then_with(|| b.compare_grade(a))
    });
    let graded: Vec<usize> = (0..attempts.len())
        .filter(|&index| !attempts[index].pending)
        .collect();
    let mut best: Option<usize> = None;
    for &index in &graded {
        if best.is_none_or(|best| attempts[index].compare_grade(&attempts[best]).is_gt()) {
            best = Some(index);
        }
    }
    let had_failed = graded
        .iter()
        .any(|&index| is_attempt_failed(&attempts[index].row));
    let is_pending = attempts[0].pending;
    let displayed = if is_pending { 0 } else { best.unwrap_or(0) };
    let shown = &attempts[displayed].row;
    let gpa_eligible = is_gpa_subject(shown);
    let credits = credits_of(shown).unwrap_or(0.0);
    let best_failed = best.is_some_and(|index| is_attempt_failed(&attempts[index].row));

    let resolution = if !gpa_eligible {
        if is_pending { "pending" } else { "excluded" }
    } else if is_pending {
        stats.pending += 1;
        if best.is_none() {
            "pending"
        } else if best_failed {
            stats.retake_credits += credits;
            stats.failed_credits += credits;
            "retaking"
        } else {
            "improving"
        }
    } else if best_failed {
        stats.failed_credits += credits;
        if graded.len() > 1 {
            stats.retake_credits += credits;
        }
        "failed"
    } else if graded.len() > 1 && had_failed {
        stats.retaken_passed += 1;
        stats.retake_credits += credits;
        "retaken_passed"
    } else if graded.len() > 1 {
        stats.improved += 1;
        "improved"
    } else {
        "passed"
    };

    let total = attempts.len();
    let described: Vec<Value> = attempts
        .iter()
        .enumerate()
        .map(|(index, attempt)| {
            Value::Object(js::merged(
                &attempt.row,
                json!({
                    "attemptNumber": total - index,
                    "isEffective": Some(index) == best,
                    "isDisplayed": index == displayed,
                    "isPending": attempt.pending,
                    "isFailed": is_attempt_failed(&attempt.row),
                    "details": extract_course_score_details(&attempt.row),
                }),
            ))
        })
        .collect();
    let previous: Vec<&Value> = described
        .iter()
        .filter(|a| a["isDisplayed"] != true)
        .collect();
    let first = graded
        .iter()
        .copied()
        .min_by_key(|&index| attempts[index].semester_order)
        .filter(|first| Some(*first) != best);

    Value::Object(js::merged(
        shown,
        json!({
            "courseKey": key,
            "credits": num(credits),
            "excludedFromGpa": !gpa_eligible,
            "isPending": is_pending,
            "resolution": resolution,
            "hadFailedAttempt": had_failed,
            "attemptCount": total,
            "bestGraded": best.map(|index| attempts[index].graded_summary()),
            "firstGraded": first.map(|index| attempts[index].graded_summary()),
            "previousAttempts": previous,
            "attempts": described,
            "details": extract_course_score_details(shown),
        }),
    ))
}
