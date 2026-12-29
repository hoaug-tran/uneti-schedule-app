use serde_json::Value;

use super::{bulleted, day_text, days_text, paragraphs};
use crate::{
    ai::tools::{
        common::{has, show},
        schedule::{ONLINE_ROOM, UNASSIGNED_ROOM, UPCOMING},
    },
    core::js::{self, RegexExt, number_or_zero, regex},
};

const EXAM_KIND: &str = "Thi";

#[derive(Clone, Copy)]
pub enum DayPart {
    Morning,
    Afternoon,
    Evening,
}

impl DayPart {
    fn session(self) -> &'static str {
        match self {
            Self::Morning => "Sáng",
            Self::Afternoon => "Chiều",
            Self::Evening => "Tối",
        }
    }
}

fn is_exam(row: &Value) -> bool {
    row["kind"] == EXAM_KIND
}

fn place_of(row: &Value) -> String {
    match row["room"].as_str().unwrap_or_default() {
        ONLINE_ROOM if has(row, "link") => {
            format!("học trực tuyến ({})", show(row, "link"))
        }
        ONLINE_ROOM => "học trực tuyến".to_owned(),
        UNASSIGNED_ROOM => "chưa xếp phòng".to_owned(),
        room => format!("phòng {}", regex!(r"^phòng ", "i").replace(room, "")),
    }
}

fn session_line(row: &Value, with_day: bool) -> String {
    let day = if with_day {
        format!(
            "{}, {}, ",
            show(row, "weekday"),
            day_text(&show(row, "day"))
        )
    } else {
        String::new()
    };
    let exam = if is_exam(row) { "thi " } else { "" };
    let teacher = if has(row, "teacher") {
        format!(", giảng viên {}", show(row, "teacher"))
    } else {
        String::new()
    };
    let days_left = if is_exam(row) && number_or_zero(&row["daysFromToday"]) > 0.0 {
        format!(", còn {} ngày", show(row, "daysFromToday"))
    } else {
        String::new()
    };
    format!(
        "{day}{}: {exam}{}, {}{teacher}{days_left}",
        show(row, "time"),
        show(row, "subject"),
        place_of(row)
    )
}

fn dated_line(row: &Value) -> String {
    format!("{}{}", session_line(row, true), ended_note(row))
}

fn ended_note(row: &Value) -> &'static str {
    if has(row, "ended") { " (đã qua)" } else { "" }
}

fn count_text(rows: &[&Value]) -> String {
    let exams = rows.iter().filter(|row| is_exam(row)).count();
    let classes = rows.len() - exams;
    [(classes, "buổi học"), (exams, "buổi thi")]
        .into_iter()
        .filter(|(count, _)| *count > 0)
        .map(|(count, name)| format!("{count} {name}"))
        .collect::<Vec<_>>()
        .join(" và ")
}

fn course_of(result: &Value) -> String {
    if has(result, "query") {
        format!(" môn {}", show(result, "query"))
    } else {
        String::new()
    }
}

fn span_of(result: &Value) -> String {
    if result["from"] == result["to"] {
        format!(
            "{}, {}",
            show(result, "weekday"),
            day_text(&show(result, "from"))
        )
    } else if has(result, "days") {
        days_text(&result["days"])
    } else {
        format!(
            "Từ {} đến {}",
            day_text(&show(result, "from")),
            day_text(&show(result, "to"))
        )
    }
}

fn free_days_text(days: &[Value]) -> String {
    if days.is_empty() {
        return "Khoảng này không có ngày nào trống lịch.".to_owned();
    }
    let days: Vec<String> = days
        .iter()
        .map(|day| regex!(r"(\d{4})-(\d\d)-(\d\d)").replace(&js::text(day), "$3/$2/$1"))
        .collect();
    format!("Ngày trống lịch: {}.", days.join(", "))
}

fn missing_weeks_text(result: &Value) -> String {
    if has(result, "missingWeeks") {
        format!(
            "Chưa có dữ liệu lịch các tuần bắt đầu từ {}.",
            days_text(&result["missingWeeks"])
        )
    } else {
        String::new()
    }
}

pub fn sessions(result: &Value, question: &str, part: Option<DayPart>) -> String {
    if has(result, "error") {
        return show(result, "error");
    }
    let course = course_of(result);
    let asks_next = regex!(r"\b(?:tiep theo|sap toi|gan nhat)\b").test(question);
    if asks_next && !has(result, "days") {
        return if has(result, "next") {
            format!("Buổi sắp tới{course}: {}.", dated_line(&result["next"]))
        } else {
            format!("Không còn buổi nào{course} trong lịch đã tải.")
        };
    }
    let is_one_day = result["from"] == result["to"];
    let span = span_of(result);
    let missing = missing_weeks_text(result);
    let total = number_or_zero(&result["totalFound"]) as usize;
    if total == 0 {
        return paragraphs([
            format!("{span}: không có lịch học hay lịch thi{course}."),
            missing,
        ]);
    }

    let asks_remaining = has(result, "query") && regex!(r"\bcon\b").test(question);
    let rows: Vec<&Value> = js::items(&result["items"])
        .iter()
        .filter(|row| !asks_remaining || !has(row, "ended"))
        .collect();
    if rows.is_empty() {
        return format!(
            "Môn {} không còn buổi nào trong lịch đã tải.",
            show(result, "query")
        );
    }
    let count = if !asks_remaining && total > rows.len() {
        format!("{total} buổi, dưới đây là {} buổi đầu", rows.len())
    } else {
        count_text(&rows)
    };
    let heading = if asks_remaining {
        format!("Môn {} còn {count}:", show(result, "query"))
    } else {
        format!("{span} có {count}:")
    };
    let free_part = part.map(DayPart::session).filter(|part| {
        is_one_day
            && rows
                .iter()
                .all(|row| has(row, "session") && row["session"] != *part)
    });
    let asks_free = !is_one_day && regex!(r"\b(?:ranh|trong|nghi)\b").test(question);
    paragraphs([
        free_part.map_or_else(String::new, |part| {
            format!("Buổi {} không có lịch.", part.to_lowercase())
        }),
        if asks_free {
            free_days_text(js::items(&result["daysWithoutClass"]))
        } else {
            String::new()
        },
        bulleted(
            &heading,
            rows.iter()
                .map(|row| format!("{}{}", session_line(row, !is_one_day), ended_note(row))),
        ),
        missing,
    ])
}

fn exam_span(result: &Value) -> String {
    if !has(result, "from") {
        return String::new();
    }
    let from = day_text(&show(result, "from"));
    if result["from"] == result["to"] {
        format!(" ngày {from}")
    } else {
        format!(" từ {from} đến {}", day_text(&show(result, "to")))
    }
}

pub fn exams(result: &Value, question: &str) -> String {
    if has(result, "error") {
        return show(result, "error");
    }
    let (upcoming, past): (Vec<&Value>, Vec<&Value>) = js::items(&result["exams"])
        .iter()
        .partition(|row| row["status"] == UPCOMING);
    let scope = format!("{}{}", course_of(result), exam_span(result));
    if upcoming.is_empty() && past.is_empty() {
        return format!("Không có lịch thi{scope} trong lịch đã tải.");
    }
    let asks_next = regex!(r"\b(?:next|tiep theo|gan nhat)\b").test(question);
    if let Some(next) = upcoming.first().filter(|_| asks_next) {
        return format!("Buổi thi gần nhất: {}.", dated_line(next));
    }
    let only_upcoming = !has(result, "query") && regex!(r"\b(?:con|sap|sau|toi)\b").test(question);
    let past_part = if only_upcoming {
        String::new()
    } else {
        let heading = if scope.is_empty() {
            "Các buổi thi gần đây:"
        } else {
            "Đã thi:"
        };
        bulleted(
            heading,
            past.iter().rev().map(|row| session_line(row, true)),
        )
    };
    if !upcoming.is_empty() {
        let heading = format!("Còn {} buổi thi{scope}:", show(result, "upcomingCount"));
        let rows = upcoming.iter().map(|row| dated_line(row));
        paragraphs([bulleted(&heading, rows), past_part])
    } else if past_part.is_empty() {
        format!("Không còn buổi thi nào sắp tới{scope} trong lịch đã tải.")
    } else {
        past_part
    }
}
