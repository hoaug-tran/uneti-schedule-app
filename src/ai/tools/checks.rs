use serde_json::{Map, Value, json};

use super::{
    Records,
    common::{gpa_text, has, pending_semesters, total_credits},
};
use crate::{
    ai::knowledge::{attendance_result, scholarship_level},
    core::{
        format::number_of,
        js::{self, num, opt_num, to_fixed},
    },
    gpa::{CourseRecords, Gpa, parse_semester_order},
};

const YEAR_CREDITS: [f64; 3] = [38.0, 76.0, 114.0];
const RETAKE_LIMIT_SHARE: f64 = 0.05;
const RETAKE_LIMIT_NOTE: &str = "Vượt mốc này thì hạng Giỏi hoặc Xuất sắc bị hạ một bậc; hạng Khá trở xuống không bị hạ. Học cải thiện môn đã đạt không tính.";

const FIRST_EXTRA_TERM: i64 = 3;
const TERMS_PER_YEAR_CODE: i64 = 10;

const MAX_FAILED_SHARE: f64 = 0.5;
const MAX_OUTSTANDING_CREDITS: f64 = 24.0;
const FIRST_SEMESTER_MIN_GPA: f64 = 0.8;
const SEMESTER_MIN_GPA: f64 = 1.0;
const YEAR_MIN_GPAS: [f64; 4] = [1.2, 1.4, 1.6, 1.8];
const WARNING_CONDITIONS: usize = 2;

const SCHOLARSHIP_MIN_CREDITS: f64 = 15.0;
const SCHOLARSHIP_NOTE: &str = "App chưa kiểm tra được các mục trong notChecked, nên đạt điều kiện cơ bản không có nghĩa chắc chắn được nhận.";

const PASSING_POINT: f64 = 1.0;
const MAX_POINT: f64 = 4.0;
const TOLERANCE: f64 = 1e-9;

pub fn study_year(credits: f64) -> usize {
    1 + YEAR_CREDITS
        .iter()
        .filter(|start| credits >= **start)
        .count()
}

pub fn retake_limit(resolved: &CourseRecords, program_credits: f64) -> Value {
    let limit = to_fixed(program_credits * RETAKE_LIMIT_SHARE, 2)
        .parse()
        .unwrap_or(0.0);
    let retaken = resolved.stats.retake_credits;
    let failed_once: Vec<&Value> = resolved
        .courses
        .iter()
        .filter(|row| row["resolution"] == "failed" && row["attemptCount"] == 1)
        .collect();
    let mut check = json!({
        "limitCredits": num(limit),
        "retakenCredits": num(retaken),
        "overLimit": retaken > limit,
        "note": RETAKE_LIMIT_NOTE,
    });
    if !failed_once.is_empty() {
        let possible = retaken + total_credits(failed_once.iter().copied());
        let names: Vec<&Value> = failed_once.iter().map(|row| &row["subjectName"]).collect();
        check["failedNotYetRetaken"] = json!(names);
        check["creditsIfThoseAreRetaken"] = num(possible);
        check["overLimitIfThoseAreRetaken"] = (possible > limit).into();
    }
    check
}

struct Semester<'a> {
    name: &'a str,
    gpa: f64,
    training: Option<f64>,
    order: i64,
}

struct CompletedSemester<'a> {
    semester: Semester<'a>,
    is_first: bool,
    courses: Vec<&'a Value>,
}

fn last_completed(records: &Records) -> Option<CompletedSemester<'_>> {
    let mut semesters: Vec<Semester> = records.academic["semesterSummaries"]
        .as_object()?
        .iter()
        .filter_map(|(name, row)| {
            Some(Semester {
                name,
                gpa: number_of(&row["semGpa4"])?,
                training: number_of(&row["trainingPoint"]),
                order: parse_semester_order(&name.as_str().into()),
            })
        })
        .collect();
    semesters.sort_by_key(|semester| std::cmp::Reverse(semester.order));
    let first = semesters.last()?.name;
    let pending = pending_semesters(records);
    let semester = semesters.into_iter().find(|semester| {
        !pending.contains(semester.name)
            && semester.order.rem_euclid(TERMS_PER_YEAR_CODE) < FIRST_EXTRA_TERM
    })?;
    let courses = records
        .subjects()
        .iter()
        .filter(|row| row["semester"] == semester.name && !has(row, "excludedFromGpa"))
        .collect();
    Some(CompletedSemester {
        is_first: semester.name == first,
        semester,
        courses,
    })
}

pub fn academic_warning(records: &Records, resolved: &CourseRecords) -> Value {
    let Some(last) = last_completed(records) else {
        return Value::Null;
    };
    let is_failed = |row: &&Value| js::text_or_empty(&row["letter"]).starts_with('F');
    let credits = total_credits(last.courses.iter().copied());
    let failed = total_credits(last.courses.iter().copied().filter(is_failed));
    let outstanding = resolved.stats.failed_credits;
    let has_failed_much = failed > credits * MAX_FAILED_SHARE;

    let semester_minimum = if last.is_first {
        FIRST_SEMESTER_MIN_GPA
    } else {
        SEMESTER_MIN_GPA
    };
    let summary = &records.academic["summary"];
    let year = study_year(number_of(&summary["accumulatedCredits"]).unwrap_or(0.0));
    let cumulative_minimum = YEAR_MIN_GPAS[year - 1];
    let cumulative = number_of(&summary["cumGpa4"]).unwrap_or(0.0);

    let conditions = [
        (
            "tín chỉ không đạt trong kỳ trên 50% hoặc F tồn đọng trên 24 tín chỉ".to_owned(),
            has_failed_much || outstanding > MAX_OUTSTANDING_CREDITS,
        ),
        (
            format!("GPA học kỳ dưới {}", gpa_text(semester_minimum)),
            last.semester.gpa < semester_minimum,
        ),
        (
            format!(
                "GPA tích lũy dưới {} (năm thứ {year})",
                gpa_text(cumulative_minimum)
            ),
            cumulative < cumulative_minimum,
        ),
    ];
    let met = conditions.iter().filter(|(_, is_met)| *is_met).count();
    let conditions: Map<String, Value> = conditions
        .into_iter()
        .map(|(name, is_met)| (name, is_met.into()))
        .collect();
    json!({
        "semester": last.semester.name,
        "semesterGpa": gpa_text(last.semester.gpa),
        "cumulativeGpa": gpa_text(cumulative),
        "outstandingFailedCredits": num(outstanding),
        "conditions": conditions,
        "conditionsMet": met,
        "atRisk": met >= WARNING_CONDITIONS,
    })
}

pub fn scholarship(records: &Records) -> Value {
    let Some(last) = last_completed(records) else {
        return Value::Null;
    };
    let gpa = last.semester.gpa;
    let training = last.semester.training;
    let credits = total_credits(last.courses.iter().copied());
    let level = training.and_then(|training| scholarship_level(gpa, training));
    json!({
        "semester": last.semester.name,
        "semesterGpa": gpa_text(gpa),
        "trainingPoint": opt_num(training),
        "credits": num(credits),
        "minimumCredits": num(SCHOLARSHIP_MIN_CREDITS),
        "meetsBasicConditions": training
            .map(|_| level.is_some() && credits >= SCHOLARSHIP_MIN_CREDITS),
        "level": level,
        "notChecked": [
            "kỷ luật",
            "đóng học phí",
            "điểm thi lần thứ nhất",
            "quỹ học bổng",
        ],
        "note": SCHOLARSHIP_NOTE,
    })
}

pub fn attendance(row: &Value) -> Value {
    let total = js::number_or_zero(&row["totalPeriods"]);
    let absent = js::number_or_zero(&row["absentPeriods"]);
    if total <= 0.0 {
        return Value::Null;
    }
    let percent = to_fixed(absent / total * 100.0, 1).parse().unwrap_or(0.0);
    let result = attendance_result(percent);
    json!({
        "percent": num(percent),
        "score": num(result.score),
        "banned": result.is_banned,
        "periodsLeftBeforeBan": num(((total / 2.0).floor() - absent).max(0.0)),
    })
}

pub fn graduation_plan(records: &Records, base: &Gpa, target: f64) -> Value {
    let required = number_of(&records.academic["curriculum"]["totalRequiredCredits"]);
    let Some(required) = required.filter(|credits| *credits != 0.0) else {
        return Value::Null;
    };
    let passed = || {
        base.subjects
            .iter()
            .filter(|row| row.point >= PASSING_POINT)
    };
    let credits: f64 = passed().map(|row| row.credit).sum();
    let points: f64 = passed().map(|row| row.credit * row.point).sum();
    let remaining = required - credits;
    if remaining <= 0.0 {
        return Value::Null;
    }
    let needed = (target * required - points) / remaining;
    let rounded_up = (needed * 100.0 - TOLERANCE).ceil() / 100.0;
    json!({
        "programGpaCredits": num(required),
        "passedCredits": num(credits),
        "remainingCredits": num(remaining),
        "averageNeededOverRemaining": gpa_text(rounded_up.max(0.0)),
        "possibleWithoutImprovingPast": needed <= MAX_POINT + TOLERANCE,
        "maxFinalGpa": gpa_text((points + MAX_POINT * remaining) / required),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn places_students_by_earned_credits() {
        let years = [0.0, 37.9, 38.0, 75.0, 76.0, 113.0, 114.0, 160.0].map(study_year);
        assert_eq!(years, [1, 1, 2, 2, 3, 3, 4, 4]);
    }
}
