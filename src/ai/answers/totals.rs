use serde_json::Value;

use super::{bulleted, courses::Extreme, paragraphs, semester_line};
use crate::{
    ai::tools::common::{gpa_text, has, in_brackets, joined, show},
    core::{
        format::number_of,
        js::{self, RegexExt, number_text, regex},
    },
};

pub fn trend(result: &Value, question: &str) -> Option<String> {
    if !has(result, "hasData") {
        return Some(show(result, "message"));
    }
    let is_training = regex!(r"\bren luyen\b").test(question);
    let key = if is_training { "trainingPoint" } else { "gpa" };
    let semesters = js::items(&result["semesters"]);
    let rows: Vec<(f64, &Value)> = semesters
        .iter()
        .filter(|row| is_training || !has(row, "inProgress"))
        .filter_map(|row| Some((number_of(&row[key])?, row)))
        .collect();
    let (_, latest) = rows.first()?;
    let extreme = regex!(r"\b(cao|thap|tot|te|kem) nhat\b").group(question, 1);
    if let Some(extreme) = extreme.map(Extreme::parse) {
        let values = rows.iter().map(|(value, _)| *value);
        let best = match extreme {
            Extreme::Highest => values.fold(f64::MIN, f64::max),
            Extreme::Lowest => values.fold(f64::MAX, f64::min),
        };
        let names: Vec<String> = rows
            .iter()
            .filter(|(value, _)| *value == best)
            .map(|(_, row)| show(row, "semester"))
            .collect();
        let (label, shown) = if is_training {
            ("điểm rèn luyện", number_text(best))
        } else {
            ("GPA", gpa_text(best))
        };
        return Some(format!(
            "Kỳ có {label} {} nhất: {} với {shown}.",
            extreme.word(),
            names.join(", ")
        ));
    }
    let asks_each = regex!(r"\bcac ky\b|\btung ky\b").test(question);
    if is_training && !asks_each {
        return Some(format!(
            "Điểm rèn luyện gần nhất: {}{}, kỳ {}.",
            show(latest, "trainingPoint"),
            in_brackets(&latest["trainingRank"]),
            show(latest, "semester")
        ));
    }
    let heading = if is_training {
        "Điểm rèn luyện các kỳ:"
    } else {
        "GPA các kỳ:"
    };
    Some(bulleted(heading, semesters.iter().map(semester_line)))
}

#[derive(Default)]
pub struct CreditTopics {
    pub left: bool,
    pub total: bool,
    pub earned: bool,
    pub debt: bool,
    pub retaken: bool,
    pub courses: bool,
}

impl CreditTopics {
    pub fn any(&self) -> bool {
        self.left || self.total || self.earned || self.debt || self.retaken || self.courses
    }
}

fn program_total(progress: &Value) -> String {
    let names: Vec<String> = ["major", "specialization"]
        .into_iter()
        .filter(|key| has(progress, key))
        .map(|key| show(progress, key))
        .collect();
    format!(
        "Ngành {}: {} tín chỉ tính GPA và {} tín chỉ GDTC, GDQP, tổng {}.",
        names.join(", chuyên ngành "),
        show(progress, "totalRequiredCredits"),
        show(progress, "nonGpaCredits"),
        show(progress, "totalProgramCredits")
    )
}

fn program_progress(progress: &Value) -> String {
    format!(
        "Bạn đã tích lũy {}/{} tín chỉ ({}), còn thiếu {} tín chỉ, chưa kể GDTC và GDQP.",
        show(progress, "completedCredits"),
        show(progress, "totalRequiredCredits"),
        show(progress, "percentageCompleted"),
        show(progress, "remainingCredits")
    )
}

fn program_courses(progress: &Value) -> String {
    let remaining = js::items(&progress["remainingCourses"]);
    if remaining.is_empty() {
        return "Không còn môn nào trong chương trình mà bạn chưa học.".to_owned();
    }
    bulleted(
        &format!(
            "Môn trong chương trình chưa học hoặc chưa đạt ({}):",
            show(progress, "remainingCoursesCount")
        ),
        remaining.iter().map(|row| {
            format!(
                "{}: {} tín chỉ, {}, {}",
                show(row, "name"),
                show(row, "credits"),
                if has(row, "mandatory") {
                    "bắt buộc"
                } else {
                    "tự chọn"
                },
                show(row, "status")
            )
        }),
    )
}

pub fn credits(progress: &Value, summary: Option<&Value>, wanted: &CreditTopics) -> Option<String> {
    let mut lines = Vec::new();
    let has_program = has(progress, "loaded");
    if !has_program && (wanted.left || wanted.total || wanted.courses) {
        return Some(show(progress, "message"));
    }
    if has_program && wanted.total {
        lines.push(program_total(progress));
    }
    if has_program && (wanted.left || wanted.earned) {
        lines.push(program_progress(progress));
    }
    if has_program && wanted.courses {
        lines.push(program_courses(progress));
    }
    if let Some(summary) = summary.filter(|summary| has(summary, "loaded")) {
        if wanted.earned && !has_program {
            lines.push(format!(
                "Bạn đã tích lũy {} tín chỉ.",
                show(summary, "accumulatedCredits")
            ));
        }
        if wanted.retaken {
            lines.push(format!(
                "Tín chỉ đã phải học lại vì trượt: {}, không kể học cải thiện.",
                show(summary, "retakeCredits")
            ));
        }
        if wanted.debt {
            lines.push(format!(
                "Tín chỉ đang nợ: {}.",
                show(summary, "debtCredits")
            ));
        }
    }
    Some(paragraphs(lines))
}

fn official_or_computed(result: &Value) -> String {
    js::text(js::first_set(result, &["officialGpa", "computedGpa"]))
}

fn when_loaded(result: &Value, answer: impl FnOnce() -> String) -> Option<String> {
    Some(if has(result, "loaded") {
        answer()
    } else {
        show(result, "message")
    })
}

pub fn summary(result: &Value, with_gpa: bool, with_year: bool) -> Option<String> {
    when_loaded(result, || {
        let mut lines = Vec::new();
        if with_gpa {
            let on_ten = if result["officialGpa10"].is_null() {
                String::new()
            } else {
                format!(". Theo thang 10 là {}", show(result, "officialGpa10"))
            };
            lines.push(format!(
                "GPA tích lũy của bạn là {}, loại {}, trên {} tín chỉ tính GPA{on_ten}.",
                official_or_computed(result),
                show(result, "rank"),
                show(result, "gpaCredits")
            ));
        }
        if with_year {
            lines.push(format!(
                "Theo {} tín chỉ tích lũy, bạn là sinh viên năm thứ {}.",
                show(result, "accumulatedCredits"),
                show(result, "studyYear")
            ));
        }
        paragraphs(lines)
    })
}

pub fn warning(result: &Value) -> Option<String> {
    when_loaded(result, || {
        let check = &result["warningCheck"];
        if check.is_null() {
            return String::new();
        }
        format!(
            "Xét theo kỳ {}, bạn {} bị cảnh báo học tập ({}/3 điều kiện). GPA tích lũy hiện là {}.",
            show(check, "semester"),
            if has(check, "atRisk") {
                "có nguy cơ"
            } else {
                "chưa thuộc diện"
            },
            show(check, "conditionsMet"),
            official_or_computed(result)
        )
    })
}

pub fn scholarship(result: &Value) -> Option<String> {
    when_loaded(result, || {
        let check = &result["scholarshipCheck"];
        if check["meetsBasicConditions"].is_null() {
            return String::new();
        }
        let verdict = if has(check, "meetsBasicConditions") {
            format!("đạt mức học bổng loại {}", show(check, "level"))
        } else {
            "chưa đạt điều kiện học bổng".to_owned()
        };
        format!(
            "Kỳ {}: GPA {}, rèn luyện {}, {} tín chỉ, nên {verdict}.\nApp chưa kiểm tra được: {}.",
            show(check, "semester"),
            show(check, "semesterGpa"),
            show(check, "trainingPoint"),
            show(check, "credits"),
            joined(&check["notChecked"], ", ")
        )
    })
}
