use indexmap::IndexSet;
use serde_json::Value;

use super::{bulleted, paragraphs};
use crate::{
    ai::tools::common::{has, joined, show},
    core::js::{self, RegexExt, number_or_zero, number_text, regex, text_or_empty},
};

fn ban_text(row: &Value, current: &Value) -> String {
    if has(row, "banned") {
        "quá 50% nên bị cấm thi".to_owned()
    } else if row["semester"] != *current {
        "không bị cấm thi".to_owned()
    } else if has(row, "periodsLeftBeforeBan") {
        format!(
            "chưa bị cấm thi, còn được vắng tối đa {} tiết",
            show(row, "periodsLeftBeforeBan")
        )
    } else {
        "chưa bị cấm thi, nhưng vắng thêm 1 tiết nữa là bị cấm".to_owned()
    }
}

fn absence_line(row: &Value, current: &Value) -> String {
    let subject = show(row, "subjectName");
    if !has(row, "absentPeriods") {
        return format!("{subject}: không vắng tiết nào");
    }
    let has_percent = !row["percent"].is_null();
    let sessions = number_or_zero(&row["excused"]) + number_or_zero(&row["unexcused"]);
    format!(
        "{subject}: vắng {}/{} tiết{}, {} buổi ({} có phép, {} không phép); {}",
        show(row, "absentPeriods"),
        show(row, "totalPeriods"),
        if has_percent {
            format!(" ({}%)", show(row, "percent"))
        } else {
            String::new()
        },
        number_text(sessions),
        show(row, "excused"),
        show(row, "unexcused"),
        if has_percent {
            ban_text(row, current)
        } else {
            String::new()
        }
    )
}

pub fn attendance(results: &[Value], question: &str) -> String {
    let first = &results[0];
    if !has(first, "loaded") {
        return show(first, "message");
    }
    let rows: Vec<&Value> = results
        .iter()
        .flat_map(|result| js::items(&result["items"]))
        .collect();
    if rows.is_empty() {
        return "Không có dữ liệu điểm danh khớp với câu hỏi.".to_owned();
    }
    let current = &first["currentSemester"];
    if has(first, "query") {
        return paragraphs(
            rows.iter()
                .map(|row| format!("{}.", absence_line(row, current))),
        );
    }
    let place = if js::items(&first["semesters"]).is_empty() {
        "Tất cả các kỳ".to_owned()
    } else {
        format!("Kỳ {}", joined(&first["semesters"], ", "))
    };
    let mut missed = rows;
    missed.retain(|row| number_or_zero(&row["absentPeriods"]) > 0.0);
    missed.sort_by(|a, b| number_or_zero(&b["percent"]).total_cmp(&number_or_zero(&a["percent"])));
    let Some(most) = missed.first() else {
        return format!("{place}: bạn không vắng tiết nào.");
    };
    if regex!(r"\bnhieu nhat\b").test(question) {
        return format!(
            "{place}, môn vắng nhiều nhất là {}.",
            absence_line(most, current)
        );
    }
    let banned: Vec<String> = missed
        .iter()
        .filter(|row| has(row, "banned"))
        .map(|row| show(row, "subjectName"))
        .collect();
    let asks_ban = regex!(r"\b(?:cam thi|nguy co|sap)\b").test(question);
    let verdict = match (asks_ban, banned.is_empty()) {
        (false, _) => String::new(),
        (true, true) => "Chưa có môn nào bị cấm thi vì vắng quá 50% số tiết.".to_owned(),
        (true, false) => format!("Bị cấm thi vì vắng quá 50%: {}.", banned.join(", ")),
    };
    let periods: f64 = missed
        .iter()
        .map(|row| number_or_zero(&row["absentPeriods"]))
        .sum();
    let heading = format!(
        "{place}, bạn vắng {} tiết ở {} môn:",
        number_text(periods),
        missed.len()
    );
    paragraphs([
        verdict,
        bulleted(
            &heading,
            missed.iter().map(|row| absence_line(row, current)),
        ),
    ])
}

fn lecturers_in(result: &Value) -> impl Iterator<Item = String> + '_ {
    let teachers = js::items(&result["items"])
        .iter()
        .map(|row| js::first_set(row, &["lecturer", "teacher"]));
    teachers
        .chain(js::items(&result["pastTeachers"]))
        .map(text_or_empty)
        .filter(|name| !name.is_empty())
}

pub fn lecturers(names: &[Value], results: &[Value]) -> String {
    let lines = names.iter().map(|name| {
        let found: IndexSet<String> = results
            .iter()
            .filter(|result| result["query"] == *name)
            .flat_map(lecturers_in)
            .collect();
        let name = js::text(name);
        if found.is_empty() {
            format!("Dữ liệu đã tải không có tên giảng viên môn {name}.")
        } else {
            let found = Vec::from_iter(found);
            format!("Giảng viên môn {name}: {}.", found.join(", "))
        }
    });
    paragraphs(lines)
}
