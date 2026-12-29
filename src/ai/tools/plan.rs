use std::collections::HashMap;

use serde_json::{Value, json};

use super::{
    Context, Records, checks,
    common::{gpa_text, has, is_outdated, is_pending, list, show},
};
use crate::{
    core::{
        error::Result,
        format::{course_key_of, number_of, rank_of},
        js::{self, num, number_or_zero},
    },
    gpa::{Gpa, calculate_cumulative_gpa, is_gpa_subject, plan_gpa, resolve_course_records},
};

const MAX_POINT: f64 = 4.0;
const B_PLUS_POINT: f64 = 3.5;
const B_POINT: f64 = 3.0;
const TOLERANCE: f64 = 1e-9;
const MAX_LISTED: usize = 15;

const THIS_SEMESTER_ONLY: &str = "current_semester";
const PAST_COURSES_ONLY: &str = "improve_past";

const NO_RECORDS: &str = "Chưa có bảng điểm để lập kế hoạch GPA.";
const BAD_TARGET: &str =
    "Mục tiêu GPA phải nằm trong thang 0.0 đến 4.0 (ví dụ: 2.5 Khá, 3.2 Giỏi, 3.6 Xuất sắc).";

struct Pending<'a> {
    row: &'a Value,
    credits: f64,
}

fn a_grades_needed(pending: &[Pending], usual_point: f64, missing_points: f64) -> usize {
    let total: f64 = pending.iter().map(|course| course.credits).sum();
    let mut points = usual_point * total;
    let mut by_credits: Vec<f64> = pending.iter().map(|course| course.credits).collect();
    by_credits.sort_by(|a, b| b.total_cmp(a));
    by_credits
        .iter()
        .take_while(|credits| {
            let is_short = points < missing_points - TOLERANCE;
            points += (MAX_POINT - usual_point) * **credits;
            is_short
        })
        .count()
}

fn this_semester_plan(base: &Gpa, subjects: &[Value], target: f64) -> Value {
    let pending: Vec<Pending> = subjects
        .iter()
        .filter(|row| is_pending(row) && is_gpa_subject(row))
        .map(|row| Pending {
            row,
            credits: number_or_zero(&row["credits"]),
        })
        .filter(|course| course.credits > 0.0)
        .collect();
    if pending.is_empty() {
        return Value::Null;
    }
    let points: HashMap<&str, f64> = base
        .subjects
        .iter()
        .map(|subject| (subject.key.as_str(), subject.point))
        .collect();
    let (mut new_credits, mut retaken_credits, mut retaken_points) = (0.0, 0.0, 0.0);
    for course in &pending {
        match points.get(course_key_of(course.row).as_str()) {
            Some(point) => {
                retaken_credits += course.credits;
                retaken_points += point * course.credits;
            }
            None => new_credits += course.credits,
        }
    }
    let pending_credits = new_credits + retaken_credits;
    let credits_after = base.credits + new_credits;
    let kept_points = base.gpa * base.credits - retaken_points;
    let missing_points = target * credits_after - kept_points;
    let needed = missing_points / pending_credits;
    let max_gpa = if credits_after > 0.0 {
        (kept_points + MAX_POINT * pending_credits) / credits_after
    } else {
        base.gpa
    };
    let is_possible = needed <= MAX_POINT + TOLERANCE;
    let listed: Vec<Value> = pending
        .iter()
        .take(MAX_LISTED)
        .map(|course| {
            json!({
                "subject": course.row["subjectName"],
                "code": course.row["courseId"],
                "credits": num(course.credits),
            })
        })
        .collect();
    json!({
        "pendingCoursesCount": pending.len(),
        "pendingCredits": num(pending_credits),
        "possibleInCurrentSemester": is_possible,
        "neededSemesterGpa": is_possible.then(|| gpa_text(needed.max(0.0))),
        "maxPossibleCumulativeGpa": gpa_text(max_gpa),
        "minACoursesIfOthersBPlus":
            is_possible.then(|| a_grades_needed(&pending, B_PLUS_POINT, missing_points)),
        "minACoursesIfOthersB":
            is_possible.then(|| a_grades_needed(&pending, B_POINT, missing_points)),
        "pendingCourses": listed,
    })
}

fn past_courses_plan(subjects: &[Value], target: f64) -> Result<Value> {
    let plan = plan_gpa(subjects, &num(target))?;
    let suggestions = js::items(&plan["suggestions"]);
    let listed: Vec<Value> = suggestions
        .iter()
        .take(MAX_LISTED)
        .map(|row| {
            json!({
                "subject": row["subjectName"],
                "code": row["subjectCode"],
                "credits": row["credit"],
                "currentPoint4": row["point"],
                "improveToPoint4": row["improveTo"],
            })
        })
        .collect();
    Ok(json!({
        "possible": plan["possible"],
        "projectedGpa": gpa_text(number_or_zero(&plan["projectedGpa"])),
        "neededImprovementsCount": suggestions.len(),
        "suggestions": listed,
    }))
}

pub fn run(args: &Value, records: &Records, context: &Context) -> Result<Value> {
    let subjects = records.subjects();
    if subjects.is_empty() {
        return Ok(json!({ "error": NO_RECORDS }));
    }
    let target = Some(&args["target"])
        .filter(|target| !target.is_null())
        .map(js::to_number)
        .filter(|target| (0.0..=MAX_POINT).contains(target));
    let Some(target) = target else {
        return Ok(json!({ "error": BAD_TARGET }));
    };
    let academic = &records.academic;
    let mode = args["mode"].as_str().unwrap_or_default();
    let base = calculate_cumulative_gpa(subjects)?;
    let this_semester = if mode == PAST_COURSES_ONLY {
        Value::Null
    } else {
        this_semester_plan(&base, subjects, target)
    };
    let past_courses = if mode == THIS_SEMESTER_ONLY {
        Value::Null
    } else {
        past_courses_plan(subjects, target)?
    };
    let retake_limit = number_of(&academic["curriculum"]["totalRequiredCredits"])
        .filter(|credits| *credits != 0.0)
        .map(|credits| checks::retake_limit(&resolve_course_records(subjects), credits));
    Ok(json!({
        "isHypothetical": true,
        "target": gpa_text(target),
        "currentGpa": gpa_text(base.gpa),
        "currentGpaCredits": num(base.credits),
        "achieved": base.gpa >= target,
        "targetRank": rank_of(Some(target)),
        "currentSemesterPlan": this_semester,
        "graduationPlan": checks::graduation_plan(records, &base, target),
        "retakeLimit": retake_limit,
        "pastImprovementPlan": past_courses,
        "updatedAt": academic["updated_at"],
        "stale": is_outdated(academic, context.now),
    }))
}

fn conclusion_fact(result: &Value, plan: &Value) -> String {
    let goal = format!(
        "{} ({})",
        show(result, "target"),
        show(result, "targetRank")
    );
    let credits = show(plan, "remainingCredits");
    if has(plan, "possibleWithoutImprovingPast") {
        format!(
            "Kết luận: vẫn có thể ra trường với GPA {goal} nếu trung bình {credits} tín chỉ còn lại đạt từ {}/4.0.",
            show(plan, "averageNeededOverRemaining")
        )
    } else {
        format!(
            "Kết luận: không thể ra trường với GPA {goal} chỉ bằng {credits} tín chỉ còn lại (tối đa {}); phải học cải thiện thêm môn cũ.",
            show(plan, "maxFinalGpa")
        )
    }
}

fn this_semester_facts(plan: &Value) -> Vec<String> {
    let count = show(plan, "pendingCoursesCount");
    let is_possible = has(plan, "possibleInCurrentSemester");
    let outcome = if is_possible {
        format!(
            "các môn này cần trung bình tối thiểu {}/4.0",
            show(plan, "neededSemesterGpa")
        )
    } else {
        "không thể đạt mục tiêu ngay trong kỳ này".to_owned()
    };
    let mut facts = vec![format!(
        "Kỳ hiện tại còn {count} môn chờ điểm ({} TC): {outcome} (toàn A thì GPA tích lũy đạt {}).",
        show(plan, "pendingCredits"),
        show(plan, "maxPossibleCumulativeGpa")
    )];
    if is_possible {
        facts.push(format!(
            "Nếu các môn còn lại đạt B+ (3.5): cần tối thiểu {}/{count} môn A; nếu các môn còn lại đạt B (3.0): cần tối thiểu {}/{count} môn A.",
            show(plan, "minACoursesIfOthersBPlus"),
            show(plan, "minACoursesIfOthersB")
        ));
    }
    facts
}

fn graduation_fact(plan: &Value) -> String {
    format!(
        "Tính tới khi tốt nghiệp: còn {} tín chỉ chưa đạt, cần trung bình {}/4.0 trên số tín chỉ này{}; GPA tối đa khi ra trường {}.",
        show(plan, "remainingCredits"),
        show(plan, "averageNeededOverRemaining"),
        if has(plan, "possibleWithoutImprovingPast") {
            ""
        } else {
            " nên không đủ nếu không cải thiện môn cũ"
        },
        show(plan, "maxFinalGpa")
    )
}

fn past_courses_fact(plan: &Value) -> String {
    let courses = list(js::items(&plan["suggestions"]), ", ", |row| {
        format!(
            "{} ({}->{})",
            show(row, "subject"),
            show(row, "currentPoint4"),
            show(row, "improveToPoint4")
        )
    });
    format!(
        "Cách khác, không bắt buộc: học lại hoặc cải thiện môn cũ, cải thiện {} môn để đạt dự kiến {} ({courses}).",
        show(plan, "neededImprovementsCount"),
        show(plan, "projectedGpa")
    )
}

pub fn facts(result: &Value) -> Vec<String> {
    if has(result, "error") {
        return vec![show(result, "error")];
    }
    let mut facts = vec![format!(
        "Mục tiêu GPA: {}; GPA hiện tại: {} ({} TC tính GPA).",
        show(result, "target"),
        show(result, "currentGpa"),
        show(result, "currentGpaCredits")
    )];
    if has(result, "achieved") {
        facts.push("GPA hiện tại đã đạt mục tiêu.".to_owned());
        return facts;
    }
    let graduation = &result["graduationPlan"];
    if !graduation.is_null() {
        facts.push(conclusion_fact(result, graduation));
    }
    if has(result, "currentSemesterPlan") {
        facts.extend(this_semester_facts(&result["currentSemesterPlan"]));
    }
    if !graduation.is_null() {
        facts.push(graduation_fact(graduation));
    }
    let past = &result["pastImprovementPlan"];
    if !js::items(&past["suggestions"]).is_empty() {
        facts.push(past_courses_fact(past));
    }
    facts
}
