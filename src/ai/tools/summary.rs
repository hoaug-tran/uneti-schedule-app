use serde_json::{Value, json};

use super::{
    Context, Records, checks,
    common::{
        add_asked_semesters, gpa_text, gpa_value, has, is_outdated, is_pending, joined, or_null,
        show, show_or, total_credits,
    },
    trend::semesters_newest_first,
};
use crate::{
    core::{
        error::Result,
        format::{number_of, rank_of},
        js::{self, num, opt_num},
    },
    gpa::{CourseRecords, calculate_cumulative_gpa, calculate_gpa, resolve_course_records},
};

const MAX_SEMESTERS: usize = 12;
const PASSING_POINT: f64 = 1.0;
const NOT_LOADED: &str = "Chưa có bảng điểm được lưu. Hãy mở mục GPA để tải bảng điểm.";

fn add_curriculum(result: &mut Value, curriculum: &Value, resolved: &CourseRecords) {
    let is_current = !curriculum["totalProgramCredits"].is_null()
        || js::items(&curriculum["courses"])
            .iter()
            .any(|course| has(course, "category"));
    let required = number_of(&curriculum["totalRequiredCredits"])
        .filter(|credits| is_current && *credits != 0.0);
    if let Some(required) = required {
        result["curriculumGpaCredits"] = num(required);
        result["curriculumNonGpaCredits"] =
            num(number_of(&curriculum["nonGpaCredits"]).unwrap_or(0.0));
        result["curriculumTotalCredits"] = opt_num(number_of(&curriculum["totalProgramCredits"]));
        result["retakeLimit"] = checks::retake_limit(resolved, required);
    }
}

pub fn run(records: &Records, context: &Context) -> Result<Value> {
    let academic = &records.academic;
    let subjects = records.subjects();
    if subjects.is_empty() {
        return Ok(json!({ "loaded": false, "message": NOT_LOADED }));
    }
    let base = calculate_cumulative_gpa(subjects)?;
    let resolved = resolve_course_records(subjects);
    let pending: Vec<&Value> = resolved
        .courses
        .iter()
        .filter(|row| is_pending(row))
        .collect();
    let failed = calculate_gpa(subjects)?
        .subjects
        .iter()
        .filter(|subject| subject.point < PASSING_POINT)
        .count();

    let official = &academic["summary"];
    let official_gpa = number_of(&official["cumGpa4"]);
    let earned = number_of(&official["accumulatedCredits"]).unwrap_or(base.credits);
    let mut semesters = semesters_newest_first(records);
    semesters.truncate(MAX_SEMESTERS);

    let mut result = json!({
        "loaded": true,
        "computedGpa": gpa_text(base.gpa),
        "officialGpa": gpa_value(official_gpa),
        "officialGpa10": opt_num(number_of(&official["cumGpa10"])),
        "rank": rank_of(Some(official_gpa.unwrap_or(base.gpa))),
        "studyYear": checks::study_year(earned),
        "gpaCredits": num(base.credits),
        "registeredCredits": opt_num(number_of(&official["registeredCredits"])),
        "accumulatedCredits": num(earned),
        "debtCredits": num(number_of(&official["debtCredits"]).unwrap_or(0.0)),
        "retakeCredits": num(resolved.stats.retake_credits),
        "warningCheck": checks::academic_warning(records, &resolved),
        "scholarshipCheck": checks::scholarship(records),
        "improvedCount": resolved.stats.improved,
        "retakenPassedCount": resolved.stats.retaken_passed,
        "pendingCount": pending.len(),
        "pendingCredits": num(total_credits(pending.iter().copied())),
        "failedCount": failed,
        "totalCourses": resolved.courses.len(),
        "currentSemester": or_null(&academic["currentSemester"]),
        "updatedAt": academic["updated_at"],
        "stale": is_outdated(academic, context.now),
    });
    if has(academic, "profile") {
        result["profile"] = academic["profile"].clone();
    }
    add_curriculum(&mut result, &academic["curriculum"], &resolved);
    let trained = semesters.iter().find(|row| !row["trainingPoint"].is_null());
    if let Some(row) = trained {
        result["latestTrainingPoint"] = json!({
            "semester": row["semester"],
            "score": row["trainingPoint"],
            "rank": row["trainingRank"],
        });
    }
    result["semesters"] = semesters.into();
    add_asked_semesters(&mut result, records, context);
    Ok(result)
}

fn retake_limit_fact(limit: &Value) -> String {
    let retaken_later = if has(limit, "creditsIfThoseAreRetaken") {
        format!(
            ", nếu phải học lại {} sẽ thành {} ({})",
            joined(&limit["failedNotYetRetaken"], ", "),
            show(limit, "creditsIfThoseAreRetaken"),
            if has(limit, "overLimitIfThoseAreRetaken") {
                "vượt mốc"
            } else {
                "chưa vượt"
            }
        )
    } else {
        String::new()
    };
    format!(
        "Mốc hạ bậc bằng Giỏi/Xuất sắc: {} tín chỉ học lại; hiện có {} ({}){retaken_later}.",
        show(limit, "limitCredits"),
        show(limit, "retakenCredits"),
        if has(limit, "overLimit") {
            "đã vượt"
        } else {
            "chưa vượt"
        }
    )
}

fn warning_fact(warning: &Value) -> String {
    format!(
        "Xét cảnh báo học tập theo kỳ {}: thỏa {}/3 điều kiện, {}.",
        show(warning, "semester"),
        show(warning, "conditionsMet"),
        if has(warning, "atRisk") {
            "có nguy cơ bị cảnh báo"
        } else {
            "chưa thuộc diện cảnh báo"
        }
    )
}

fn scholarship_fact(scholarship: &Value) -> String {
    let verdict = if has(scholarship, "meetsBasicConditions") {
        format!("đạt điều kiện cơ bản loại {}", show(scholarship, "level"))
    } else {
        "chưa đạt điều kiện cơ bản".to_owned()
    };
    format!(
        "Học bổng kỳ {}: GPA {}, rèn luyện {}, {} tín chỉ, {verdict}. App chưa kiểm tra được: {}.",
        show(scholarship, "semester"),
        show(scholarship, "semesterGpa"),
        show(scholarship, "trainingPoint"),
        show(scholarship, "credits"),
        joined(&scholarship["notChecked"], ", ")
    )
}

pub fn facts(result: &Value) -> Vec<String> {
    if !has(result, "loaded") {
        return vec![show(result, "message")];
    }
    let value = |key: &str| show(result, key);
    let when = |key: &str, fact: String| has(result, key).then_some(fact);
    let training = &result["latestTrainingPoint"];
    let scholarship = &result["scholarshipCheck"];
    [
        Some(format!(
            "GPA tính trong app: {} ({}), tín chỉ tính GPA: {}.",
            value("computedGpa"),
            value("rank"),
            value("gpaCredits")
        )),
        when(
            "officialGpa",
            format!(
                "GPA chính thức: {}, tín chỉ tích lũy: {}.",
                value("officialGpa"),
                value("accumulatedCredits")
            ),
        ),
        (!result["officialGpa10"].is_null())
            .then(|| format!("GPA tích lũy hệ 10: {}.", value("officialGpa10"))),
        when("studyYear", study_year_fact(result)),
        when(
            "debtCredits",
            format!("Tín chỉ nợ: {}.", value("debtCredits")),
        ),
        when(
            "retakeCredits",
            format!(
                "Tín chỉ học phần phải học lại (Điều 25): {} tín chỉ.",
                value("retakeCredits")
            ),
        ),
        when("retakeLimit", retake_limit_fact(&result["retakeLimit"])),
        when("warningCheck", warning_fact(&result["warningCheck"])),
        (!scholarship["meetsBasicConditions"].is_null()).then(|| scholarship_fact(scholarship)),
        when(
            "latestTrainingPoint",
            format!(
                "Điểm rèn luyện gần nhất: {} ({}), kỳ {}.",
                show(training, "score"),
                show_or(training, "rank", "chưa xếp loại"),
                show(training, "semester")
            ),
        ),
        when(
            "curriculumTotalCredits",
            format!(
                "Chương trình: {} tín chỉ tính GPA và {} tín chỉ GDTC/GDQP, tổng {}.",
                value("curriculumGpaCredits"),
                value("curriculumNonGpaCredits"),
                value("curriculumTotalCredits")
            ),
        ),
        when(
            "improvedCount",
            format!("Số học phần đã học cải thiện: {}.", value("improvedCount")),
        ),
        Some(format!(
            "Số môn chờ điểm: {}; số môn chưa đạt (F/F+): {}.",
            value("pendingCount"),
            value("failedCount")
        )),
    ]
    .into_iter()
    .flatten()
    .collect()
}

pub fn study_year_fact(result: &Value) -> String {
    format!(
        "Theo số tín chỉ tích lũy: sinh viên năm thứ {}.",
        show(result, "studyYear")
    )
}
