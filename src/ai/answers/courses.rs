use serde_json::Value;

use super::{bulleted, day_text, paragraphs, score_text, semester_line, semester_name};
use crate::{
    ai::tools::common::{has, is_pending, joined, list, show, show_or},
    core::js::{self, number_or_zero, number_text},
};

const NOT_COUNTED: &str = ", không tính GPA";

fn pending_line(row: &Value) -> String {
    let process = if !row["avgProcess"].is_null() {
        format!(", điểm quá trình {}", show(row, "avgProcess"))
    } else if !row["processEstimate"].is_null() {
        format!(
            ", điểm quá trình tạm tính từ các điểm đã có là {}",
            show(row, "processEstimate")
        )
    } else {
        String::new()
    };
    format!(
        "{}: đang chờ điểm ({} tín chỉ, kỳ {}){process}",
        show(row, "subject"),
        show(row, "credits"),
        semester_name(&row["semester"])
    )
}

fn course_line(row: &Value) -> String {
    if is_pending(row) && row["score"].is_null() {
        return pending_line(row);
    }
    let is_failed = js::text_or_empty(&row["letter"]).starts_with('F');
    let mut parts = vec![
        format!(
            "{}: {}, {}",
            show(row, "subject"),
            score_text(row),
            if is_failed { "chưa đạt" } else { "đạt" }
        ),
        format!("{} tín chỉ", show(row, "credits")),
        format!("kỳ {}", semester_name(&row["semester"])),
    ];
    for (label, key) in [
        ("điểm quá trình", "avgProcess"),
        ("thi", "exam1"),
        ("thi lần 2", "exam2"),
    ] {
        if !row[key].is_null() {
            parts.push(format!("{label} {}", show(row, key)));
        }
    }
    let previous = js::items(&row["previousSummary"]);
    if !previous.is_empty() {
        parts.push(format!(
            "đã học {} lần, lần trước {}",
            previous.len() + 1,
            list(previous, "; ", |attempt| format!(
                "{} kỳ {}",
                score_text(attempt),
                semester_name(&attempt["semester"])
            ))
        ));
    }
    format!("{}{}", parts.join(", "), counted_note(row))
}

fn counted_note(row: &Value) -> &'static str {
    if has(row, "excluded") {
        NOT_COUNTED
    } else {
        ""
    }
}

fn items(result: &Value) -> &[Value] {
    js::items(&result["items"])
}

fn short_line(row: &Value) -> String {
    format!("{}: {}", show(row, "subject"), score_text(row))
}

pub fn course_results(results: &[Value]) -> String {
    paragraphs(
        results
            .iter()
            .flat_map(items)
            .map(|row| format!("{}.", course_line(row))),
    )
}

pub fn with_letters(result: &Value, letters: &str) -> String {
    let rows = items(result);
    let counted = rows.iter().filter(|row| !has(row, "excluded")).count();
    let others = number_or_zero(&result["totalFound"]) as usize - counted;
    let totals: Vec<String> = [(counted, "môn tính GPA"), (others, "môn không tính GPA")]
        .into_iter()
        .filter(|(count, _)| *count > 0)
        .map(|(count, name)| format!("{count} {name}"))
        .collect();
    if totals.is_empty() {
        return format!("Không có môn nào được {letters}.");
    }
    bulleted(
        &format!("Bạn có {} được {letters}:", totals.join(" và ")),
        rows.iter()
            .map(|row| format!("{}{}", short_line(row), counted_note(row))),
    )
}

pub fn perfect(result: &Value) -> String {
    if !has(result, "totalFound") {
        return "Không có môn nào được 10 điểm.".to_owned();
    }
    bulleted(
        &format!("Có {} môn được 10 điểm:", show(result, "totalFound")),
        items(result).iter().map(|row| show(row, "subject")),
    )
}

pub fn bounded(result: &Value, is_below: bool, score: f64) -> String {
    let bound = format!(
        "{} {} điểm",
        if is_below { "dưới" } else { "trên" },
        number_text(score)
    );
    if !has(result, "totalFound") {
        return format!("Không có môn nào {bound}.");
    }
    bulleted(
        &format!("Có {} môn {bound}:", show(result, "totalFound")),
        items(result).iter().map(short_line),
    )
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Extreme {
    Highest,
    Lowest,
}

impl Extreme {
    pub fn parse(word: &str) -> Self {
        if matches!(word, "cao" | "tot") {
            Self::Highest
        } else {
            Self::Lowest
        }
    }

    pub fn word(self) -> &'static str {
        match self {
            Self::Highest => "cao",
            Self::Lowest => "thấp",
        }
    }
}

pub fn extremes(result: &Value, extreme: Extreme, with_total: bool) -> String {
    let total = if with_total {
        format!("Có {} môn. ", show(result, "totalFound"))
    } else {
        String::new()
    };
    let key = match extreme {
        Extreme::Highest => "highest",
        Extreme::Lowest => "lowest",
    };
    let rows = js::items(&result["stats"][key]);
    if rows.is_empty() {
        return format!("{total}Chưa có môn nào có điểm khớp với câu hỏi.");
    }
    let place = if has(result, "semesters") {
        format!(" kỳ {}", joined(&result["semesters"], ", "))
    } else {
        String::new()
    };
    let courses = list(rows, "; ", |row| {
        format!(
            "{} {}, {} tín chỉ",
            show(row, "subject"),
            score_text(row),
            show(row, "credits")
        )
    });
    format!("{total}Môn điểm {} nhất{place}: {courses}.", extreme.word())
}

pub fn semesters(result: &Value, with_courses: bool) -> String {
    let mut parts: Vec<String> = js::items(&result["askedSemesters"])
        .iter()
        .map(|row| format!("{}.", semester_line(row)))
        .collect();
    if with_courses {
        let heading = format!(
            "{} môn, {} tín chỉ:",
            show(result, "totalFound"),
            show(&result["stats"], "totalCredits")
        );
        parts.push(bulleted(&heading, items(result).iter().map(short_line)));
    }
    paragraphs(parts)
}

pub struct DebtTopics {
    pub pending: bool,
    pub failed: bool,
    pub retaken: bool,
    pub semesters: Vec<String>,
}

fn failed_courses(result: &Value, semesters: &[String]) -> String {
    let in_scope = |row: &&Value| {
        semesters.is_empty() || semesters.iter().any(|name| row["semester"] == **name)
    };
    let rows: Vec<String> = [("failed", ""), ("failedOutsideGpa", NOT_COUNTED)]
        .into_iter()
        .flat_map(|(key, note)| {
            js::items(&result[key])
                .iter()
                .filter(in_scope)
                .map(move |row| {
                    format!(
                        "{}, {} tín chỉ{note}",
                        short_line(row),
                        show(row, "credits")
                    )
                })
        })
        .collect();
    if rows.is_empty() {
        return "Bạn không có môn nào chưa đạt.".to_owned();
    }
    bulleted(&format!("Môn chưa đạt ({}):", rows.len()), rows)
}

fn pending_courses(result: &Value) -> String {
    let rows = js::items(&result["pending"]);
    if rows.is_empty() {
        return "Không có môn nào đang chờ điểm.".to_owned();
    }
    bulleted(
        &format!("Môn chưa có điểm ({}):", rows.len()),
        rows.iter().map(|row| {
            let exam = &row["exam"];
            let exam = if exam.is_null() {
                "chưa thấy lịch thi".to_owned()
            } else {
                let status = if has(exam, "done") {
                    "đã thi"
                } else {
                    "thi ngày"
                };
                format!("{status} {}", day_text(&show(exam, "day")))
            };
            format!(
                "{}: {} tín chỉ, {exam}",
                show(row, "subject"),
                show(row, "credits")
            )
        }),
    )
}

fn retaken_courses(result: &Value) -> String {
    let rows = js::items(&result["alreadyRetaken"]);
    if rows.is_empty() {
        return "Bạn chưa học lại hay học cải thiện môn nào.".to_owned();
    }
    bulleted(
        &format!("Môn đã học hơn một lần ({}):", rows.len()),
        rows.iter().map(|row| {
            format!(
                "{}: {}, {} lần, cao nhất {}",
                show(row, "subject"),
                show(row, "reason"),
                show(row, "attempts"),
                show_or(row, "bestLetter", "chưa có điểm")
            )
        }),
    )
}

pub fn debts(result: &Value, wanted: &DebtTopics) -> String {
    let when = |is_wanted: bool, part: String| if is_wanted { part } else { String::new() };
    paragraphs([
        when(wanted.failed, failed_courses(result, &wanted.semesters)),
        when(wanted.pending, pending_courses(result)),
        when(wanted.retaken, retaken_courses(result)),
    ])
}
