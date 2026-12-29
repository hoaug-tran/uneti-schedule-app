pub mod attendance;
pub mod courses;
pub mod direct;
pub mod schedule;
pub mod simulation;
pub mod totals;

use serde_json::Value;

use super::tools::common::{in_brackets, show, show_or};
use crate::core::js::{self, regex};

fn day_text(day: &str) -> String {
    let mut parts: Vec<&str> = day.split('-').collect();
    parts.reverse();
    parts.join("/")
}

fn days_text(days: &Value) -> String {
    let days: Vec<String> = js::items(days)
        .iter()
        .map(|day| day_text(&js::text(day)))
        .collect();
    days.join(", ")
}

fn semester_name(name: &Value) -> String {
    regex!(r"^Hockyphu", "i").replace(&js::text_or(name, "?"), "phụ")
}

fn score_text(row: &Value) -> String {
    if row["score"].is_null() && !js::truthy(&row["letter"]) {
        return "chưa có điểm".to_owned();
    }
    format!(
        "{} ({})",
        show_or(row, "score", "?"),
        show_or(row, "letter", "?")
    )
}

fn semester_line(row: &Value) -> String {
    let note = if js::truthy(&row["inProgress"]) {
        " (chưa đủ điểm)".to_owned()
    } else {
        in_brackets(&row["rank"])
    };
    format!(
        "Kỳ {}: GPA {}{note}, điểm rèn luyện {}{}",
        show(row, "semester"),
        show_or(row, "gpa", "chưa có"),
        show_or(row, "trainingPoint", "chưa có"),
        in_brackets(&row["trainingRank"])
    )
}

pub fn bulleted(heading: &str, rows: impl IntoIterator<Item = String>) -> String {
    let rows: String = rows.into_iter().map(|row| format!("\n- {row}")).collect();
    if rows.is_empty() {
        rows
    } else {
        format!("{heading}{rows}")
    }
}

fn paragraphs(parts: impl IntoIterator<Item = String>) -> String {
    parts
        .into_iter()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}
