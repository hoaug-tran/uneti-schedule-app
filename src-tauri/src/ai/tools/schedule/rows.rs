use chrono::{Datelike, NaiveDate, NaiveDateTime};
use indexmap::IndexMap;
use serde_json::{Value, json};

use crate::{
    ai::{
        courses::matches_name,
        dates::resolve_dates,
        text::{fold, fold_value},
        tools::common::{has, or_null, show},
    },
    core::{
        date::{parse_ymd, period_span, period_time, ymd},
        js::{self, RegexExt, regex, text_or, text_or_empty},
    },
    uneti::schedule::{TYPE_EXAM, TYPE_LECTURE, TYPE_ONLINE, TYPE_PRACTICE},
};

pub const ONLINE_ROOM: &str = "Trực tuyến";
pub const UNASSIGNED_ROOM: &str = "Chưa xếp phòng";
const NO_TIME: &str = "Không rõ giờ";
const DEFAULT_KIND: &str = "Học";
const DAY_END: &str = "24";
const CLOCK_LENGTH: usize = 5;
const MIN_QUERY_LENGTH: usize = 2;
const WEEKDAYS: [&str; 7] = [
    "Chủ nhật",
    "Thứ 2",
    "Thứ 3",
    "Thứ 4",
    "Thứ 5",
    "Thứ 6",
    "Thứ 7",
];

#[derive(Clone)]
pub struct Today {
    pub date: NaiveDate,
    pub day: String,
    pub clock: String,
}

impl Today {
    pub fn new(now: NaiveDateTime) -> Self {
        Self {
            date: now.date(),
            day: ymd(now.date()),
            clock: now.format("%H:%M").to_string(),
        }
    }

    pub fn at_midnight(&self) -> Self {
        Self {
            clock: "00:00".to_owned(),
            ..self.clone()
        }
    }

    pub fn label(&self) -> String {
        day_label(self.date)
    }
}

pub fn weekday_of(date: NaiveDate) -> &'static str {
    WEEKDAYS[date.weekday().num_days_from_sunday() as usize]
}

pub fn day_label(date: NaiveDate) -> String {
    format!("{} {}", weekday_of(date), ymd(date))
}

pub fn day_of(row: &Value) -> &str {
    row["day"].as_str().unwrap_or_default()
}

pub fn is_exam(row: &Value) -> bool {
    row["type"] == TYPE_EXAM
}

pub fn kind_of(row: &Value) -> String {
    let kind = text_or_empty(&row["type"]);
    match kind.as_str() {
        TYPE_EXAM => "Thi",
        TYPE_LECTURE => "Lý thuyết",
        TYPE_PRACTICE => "Thực hành",
        TYPE_ONLINE => "Học trực tuyến",
        "" => DEFAULT_KIND,
        other => other,
    }
    .to_owned()
}

fn link_in(room: &Value) -> Option<String> {
    let room = text_or_empty(room);
    regex!(r"^https?:\/\/", "i").test(&room).then_some(room)
}

pub fn sort_by_time(rows: &mut [&Value]) {
    let first_period = |row: &Value| js::number_or_zero(&row["periods"][0]);
    rows.sort_by(|a, b| {
        day_of(a)
            .cmp(day_of(b))
            .then(first_period(a).total_cmp(&first_period(b)))
    });
}

pub fn has_ended(row: &Value, today: &Today) -> bool {
    let day = day_of(row);
    if day != today.day {
        return day < today.day.as_str();
    }
    let time = period_time(&row["periods"]);
    let end = match time.len().checked_sub(CLOCK_LENGTH) {
        Some(start) => &time[start..],
        None => DAY_END,
    };
    end <= today.clock.as_str()
}

pub fn describe(row: &Value, today: &Today, with_link: bool) -> Value {
    let date = parse_ymd(day_of(row));
    let link = link_in(&row["room"]);
    let time = match period_time(&row["periods"]) {
        time if !time.is_empty() => time,
        _ if has(row, "session") => show(row, "session"),
        _ => NO_TIME.to_owned(),
    };
    let room = match &link {
        Some(_) => ONLINE_ROOM.to_owned(),
        None if has(row, "room") => show(row, "room"),
        None => UNASSIGNED_ROOM.to_owned(),
    };
    let mut described = json!({
        "day": row["day"],
        "weekday": date.map(weekday_of),
        "daysFromToday": date.map(|date| (date - today.date).num_days()),
        "kind": kind_of(row),
        "subject": row["subject"],
        "session": or_null(&row["session"]),
        "periods": or_null(&period_span(&row["periods"]).into()),
        "time": time,
        "room": room,
    });
    if has_ended(row, today) {
        described["ended"] = true.into();
    }
    if let Some(link) = link.filter(|_| with_link) {
        described["link"] = link.into();
    }
    if has(row, "teacher") {
        described["teacher"] = row["teacher"].clone();
    }
    described
}

pub fn course_asked(query: &Value, today: NaiveDate) -> Option<String> {
    let query = text_or_empty(query);
    let is_generic =
        regex!(r"^(?:(?:tat ca|all|lich|buoi|ky|cac|mon|hoc|thi|exams?|class(?:es)?) ?)+$")
            .test(fold(&query).trim());
    let names_course = !query.is_empty() && !is_generic && resolve_dates(&query, today).is_none();
    names_course.then_some(query)
}

fn matches_row(row: &Value, query: &str) -> bool {
    let folded = regex!(r"^(?:mon|phong|thay|co)\s+").replace(&fold(query), "");
    let query = folded.trim();
    query.len() < MIN_QUERY_LENGTH
        || matches_name(query, &text_or(&row["subject"], ""))
        || fold_value(&row["room"]).contains(query)
        || fold_value(&row["teacher"]).contains(query)
}

pub fn rows_of_course<'a>(rows: Vec<&'a Value>, query: &str) -> Vec<&'a Value> {
    let name = fold(query);
    let exact: Vec<&Value> = rows
        .iter()
        .copied()
        .filter(|row| fold_value(&row["subject"]) == name)
        .collect();
    if !exact.is_empty() {
        return exact;
    }
    rows.into_iter()
        .filter(|row| matches_row(row, query))
        .collect()
}

pub fn count_by(rows: &[&Value], key_of: impl Fn(&Value) -> String) -> IndexMap<String, usize> {
    let mut counts = IndexMap::new();
    for row in rows {
        *counts.entry(key_of(row)).or_default() += 1;
    }
    counts
}

pub fn distance_text(days: &Value) -> String {
    match days.as_i64() {
        Some(0) => "hôm nay".to_owned(),
        Some(days) if days > 0 => format!("còn {days} ngày"),
        _ => "đã qua".to_owned(),
    }
}

pub fn line_of(row: &Value) -> String {
    let room = if row["room"] == ONLINE_ROOM {
        "trực tuyến".to_owned()
    } else {
        format!("phòng {}", show(row, "room"))
    };
    let optional = |label: &str, key: &str| {
        if has(row, key) {
            format!(", {label} {}", show(row, key))
        } else {
            String::new()
        }
    };
    format!(
        "{} {}: {} {} ({}, {room}{}{})",
        show(row, "weekday"),
        show(row, "day"),
        show(row, "kind"),
        show(row, "subject"),
        show(row, "time"),
        optional("GV", "teacher"),
        optional("link", "link"),
    )
}
