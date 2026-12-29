use std::collections::HashSet;

use serde_json::{Value, json};

use super::{
    Records, checks,
    common::{gpa_text, has, is_pending, joined, list, or_null, show, total_credits},
    summary::study_year_fact,
};
use crate::{
    ai::text::fold_value,
    core::{
        error::Result,
        format::number_of,
        js::{self, num, to_fixed},
    },
    gpa::{calculate_cumulative_gpa, resolve_course_records},
};

const MAX_REMAINING: usize = 40;
const MAX_LISTED: usize = 15;
const SHORT_CODE_LENGTH: usize = 6;
const PROFILE_KEYS: [&str; 4] = ["faculty", "degreeLevel", "trainingType", "academicStatus"];
const FAILED_STATUS: &str = "đã học nhưng chưa đạt";
const NEW_STATUS: &str = "chưa học";
const NOT_LOADED: &str = "Chưa nạp chương trình khung đào tạo từ cổng trường. Hãy bấm Làm mới trong mục GPA để đồng bộ chương trình khung.";
const OLD_CACHE_NOTE: &str = "Dữ liệu chương trình khung hiện đang là bản cache cũ (gộp nhiều hướng chuyên ngành nên số tín chỉ có thể cao hơn thực tế). Hãy bấm Làm mới trong mục GPA để đồng bộ tổng tín chỉ chính xác từ cổng UNETI.";

fn code_of(value: &Value) -> String {
    js::text_or_empty(value).trim().to_lowercase()
}

fn short_code(code: &str) -> Option<&str> {
    code.get(code.len().checked_sub(SHORT_CODE_LENGTH)?..)
}

struct Taken {
    codes: HashSet<String>,
    names: HashSet<String>,
    failed_names: HashSet<String>,
}

impl Taken {
    fn new(courses: &[Value]) -> Self {
        let is_failed = |row: &&Value| row["resolution"] == "failed";
        let failed_names = courses.iter().filter(is_failed);
        let mut taken = Self {
            codes: HashSet::new(),
            names: HashSet::new(),
            failed_names: failed_names
                .map(|row| fold_value(&row["subjectName"]))
                .collect(),
        };
        for row in courses.iter().filter(|row| !is_failed(row)) {
            let course = code_of(&row["courseId"]);
            taken.codes.extend(short_code(&course).map(str::to_owned));
            taken.codes.extend([code_of(&row["subjectId"]), course]);
            taken.names.insert(fold_value(&row["subjectName"]));
        }
        taken.codes.remove("");
        taken.names.remove("");
        taken
    }

    fn includes(&self, course: &Value) -> bool {
        self.codes.contains(&code_of(&course["courseId"]))
            || self.names.contains(&fold_value(&course["courseName"]))
    }

    fn status_of(&self, course: &Value) -> &'static str {
        if self
            .failed_names
            .contains(&fold_value(&course["courseName"]))
        {
            FAILED_STATUS
        } else {
            NEW_STATUS
        }
    }
}

pub fn run(records: &Records) -> Result<Value> {
    let academic = &records.academic;
    let (curriculum, profile) = (&academic["curriculum"], &academic["profile"]);
    let courses = js::items(&curriculum["courses"]);
    let base = calculate_cumulative_gpa(records.subjects())?;
    let resolved = resolve_course_records(records.subjects());

    let earned = number_of(&academic["summary"]["accumulatedCredits"]).unwrap_or(base.credits);
    let pending: Vec<&Value> = resolved
        .courses
        .iter()
        .filter(|row| is_pending(row) && !has(row, "excludedFromGpa"))
        .collect();
    let in_progress = total_credits(pending.iter().copied());
    if courses.is_empty() {
        let gpa = number_of(&academic["summary"]["cumGpa4"]).unwrap_or(base.gpa);
        return Ok(json!({
            "loaded": false,
            "profile": or_null(profile),
            "completedCredits": num(earned),
            "inProgressGpaCredits": num(in_progress),
            "currentGpa": gpa_text(gpa),
            "message": NOT_LOADED,
        }));
    }

    let required = number_of(&curriculum["totalRequiredCredits"]).unwrap_or(0.0);
    let non_gpa = number_of(&curriculum["nonGpaCredits"])
        .unwrap_or_else(|| total_credits(courses.iter().filter(|course| !has(course, "isGpa"))));
    let program = number_of(&curriculum["totalProgramCredits"]).unwrap_or(required + non_gpa);

    let taken = Taken::new(&resolved.courses);
    let remaining: Vec<Value> = courses
        .iter()
        .filter(|course| !taken.includes(course))
        .map(|course| {
            json!({
                "code": course["courseId"],
                "name": course["courseName"],
                "credits": course["credits"],
                "isGpa": has(course, "isGpa"),
                "mandatory": has(course, "mandatory"),
                "status": taken.status_of(course),
            })
        })
        .collect();
    let remaining_mandatory = courses
        .iter()
        .filter(|course| has(course, "mandatory"))
        .filter(|course| {
            remaining
                .iter()
                .any(|row| row["code"] == course["courseId"])
        })
        .count();
    let new_credits = total_credits(
        pending
            .iter()
            .copied()
            .filter(|row| row["resolution"] != "improving"),
    );

    let described = |key: &str| {
        [curriculum, profile]
            .into_iter()
            .map(|source| &source[key])
            .find(|value| js::truthy(value))
    };
    let percent = (required > 0.0).then(|| format!("{}%", to_fixed(earned / required * 100.0, 1)));
    let mut result = json!({
        "loaded": true,
        "cohort": described("cohort"),
        "major": described("major"),
        "specialization": described("specialization"),
        "completedCredits": num(earned),
        "inProgressGpaCredits": num(in_progress),
        "pendingCourses": pending.iter().map(|row| &row["subjectName"]).collect::<Vec<_>>(),
        "totalRequiredCredits": num(required),
        "nonGpaCredits": num(non_gpa),
        "totalProgramCredits": num(program),
        "remainingCredits": num((required - earned).max(0.0)),
        "remainingAfterCurrentSemester": num((required - earned - new_credits).max(0.0)),
        "percentageCompleted": percent,
        "studyYear": checks::study_year(earned),
        "retakeLimit": (required > 0.0).then(|| checks::retake_limit(&resolved, required)),
        "totalCurriculumCourses": curriculum["totalCourses"],
        "remainingCoursesCount": remaining.len(),
        "remainingMandatoryCount": remaining_mandatory,
        "remainingCourses": remaining[..remaining.len().min(MAX_REMAINING)],
        "updatedAt": academic["updated_at"],
    });
    for key in PROFILE_KEYS.iter().filter(|key| has(profile, key)) {
        result[*key] = profile[*key].clone();
    }
    if !js::items(&curriculum["availableSpecializations"]).is_empty() {
        result["availableSpecializations"] = curriculum["availableSpecializations"].clone();
    }
    let is_old_cache = curriculum["totalProgramCredits"].is_null()
        && !courses.iter().any(|course| has(course, "category"));
    if is_old_cache {
        result["cacheNeedsRefresh"] = true.into();
        result["cacheNote"] = OLD_CACHE_NOTE.into();
    }
    Ok(result)
}

fn progress_fact(result: &Value) -> String {
    let value = |key: &str| show(result, key);
    let or_blank = |key: &str| js::text_or_empty(&or_null(&result[key]));
    let specialization = if has(result, "specialization") {
        format!(" (chuyên ngành {})", value("specialization"))
    } else {
        String::new()
    };
    let outside_gpa = if js::number_or_zero(&result["nonGpaCredits"]) > 0.0 {
        format!(
            " + {} TC không tính TBC (GDTC/GDQP) = {} TC toàn chương trình",
            value("nonGpaCredits"),
            value("totalProgramCredits")
        )
    } else {
        String::new()
    };
    format!(
        "Chương trình {} {}{specialization}: Tổng {} TC tính GPA{outside_gpa}. Đã tích lũy {}/{} TC ({}), đang học {} TC, còn thiếu {} TC.",
        or_blank("cohort"),
        or_blank("major"),
        value("totalRequiredCredits"),
        value("completedCredits"),
        value("totalRequiredCredits"),
        js::text_or(&result["percentageCompleted"], "0%"),
        value("inProgressGpaCredits"),
        value("remainingCredits")
    )
}

pub fn facts(result: &Value) -> Vec<String> {
    if !has(result, "loaded") {
        return vec![show(result, "message")];
    }
    let mut facts = vec![progress_fact(result)];
    let remaining = js::items(&result["remainingCourses"]);
    if !remaining.is_empty() {
        let courses = list(
            &remaining[..remaining.len().min(MAX_LISTED)],
            "; ",
            |course| {
                format!(
                    "{} ({} TC, {}, {})",
                    show(course, "name"),
                    show(course, "credits"),
                    if has(course, "mandatory") {
                        "bắt buộc"
                    } else {
                        "tự chọn"
                    },
                    show(course, "status")
                )
            },
        );
        facts.push(format!(
            "Môn trong chương trình chưa đạt và chưa đang chờ điểm ({}): {courses}.",
            show(result, "remainingCoursesCount")
        ));
    }
    if !js::items(&result["pendingCourses"]).is_empty() {
        facts.push(format!(
            "Môn đang chờ điểm: {}.",
            joined(&result["pendingCourses"], ", ")
        ));
    }
    if has(result, "studyYear") {
        facts.push(study_year_fact(result));
    }
    if has(result, "cacheNote") {
        facts.push(show(result, "cacheNote"));
    }
    facts
}
