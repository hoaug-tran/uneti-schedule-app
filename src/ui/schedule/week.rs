use chrono::{DateTime, Days, Local, NaiveDate, TimeZone};
use gpui::SharedString;
use serde_json::Value;

use crate::{
    core::{
        date::{self, period_span, period_time},
        js::{self, regex},
    },
    uneti::schedule::{TYPE_EXAM, TYPE_ONLINE, TYPE_PRACTICE},
};

pub const DAYS: usize = 7;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LessonKind {
    Lecture,
    Practice,
    Online,
    Exam,
}

impl LessonKind {
    fn parse(name: &str) -> Self {
        match name {
            TYPE_PRACTICE => Self::Practice,
            TYPE_ONLINE => Self::Online,
            TYPE_EXAM => Self::Exam,
            _ => Self::Lecture,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Lesson {
    pub subject: SharedString,
    pub periods: SharedString,
    pub time: SharedString,
    pub session: SharedString,
    pub kind: LessonKind,
    pub label: SharedString,
    pub room: SharedString,
    pub teacher: SharedString,
}

impl Lesson {
    fn parse(item: &Value) -> Self {
        let text = |key: &str| js::text_or_empty(&item[key]);
        let label = text("type");
        Self {
            subject: text("subject").into(),
            periods: period_span(&item["periods"]).into(),
            time: period_time(&item["periods"]).into(),
            session: text("session").into(),
            kind: LessonKind::parse(&label),
            label: label.into(),
            room: short_room(&text("room")).into(),
            teacher: text("teacher").into(),
        }
    }
}

fn short_room(room: &str) -> String {
    let room = regex!(r"^Phòng học\/", "i").replace(room, "");
    regex!(r"^Phòng hiệu năng cao\s*", "i").replace(&room, "")
}

#[derive(Debug, Clone, PartialEq)]
pub struct Week {
    pub monday: NaiveDate,
    pub updated_at: DateTime<Local>,
    pub is_stale: bool,
    pub days: [Vec<Lesson>; DAYS],
}

impl Week {
    pub fn parse(monday: NaiveDate, entry: &Value) -> Option<Self> {
        let updated_at = entry["updated_at"].as_f64()? as i64;
        let mut days = <[Vec<Lesson>; DAYS]>::default();
        for item in entry["data"].as_array()? {
            let day = item["day"].as_str().and_then(date::parse_ymd);
            let index = day.and_then(|day| usize::try_from((day - monday).num_days()).ok());
            if let Some(lessons) = index.and_then(|index| days.get_mut(index)) {
                lessons.push(Lesson::parse(item));
            }
        }
        Some(Self {
            monday,
            updated_at: Local.timestamp_millis_opt(updated_at).single()?,
            is_stale: entry["stale"].as_bool().unwrap_or_default(),
            days,
        })
    }

    pub fn sunday(&self) -> NaiveDate {
        day_of(self.monday, DAYS - 1)
    }
}

pub fn day_of(monday: NaiveDate, index: usize) -> NaiveDate {
    monday + Days::new(index as u64)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn puts_lessons_on_their_days() {
        let monday = NaiveDate::from_ymd_opt(2026, 12, 28).unwrap();
        let lesson = |day: &str, kind: &str| {
            json!({
                "day": day,
                "subject": "An toàn thông tin",
                "periods": [4, 5, 6],
                "session": "Sáng",
                "type": kind,
                "room": "Phòng học/HA8.201",
                "teacher": "",
            })
        };
        let entry = json!({
            "updated_at": 1_798_534_861_000_i64,
            "stale": true,
            "data": [
                lesson("2026-12-28", "LT"),
                lesson("2027-01-03", "Thi"),
                lesson("2027-01-04", "TH"),
                lesson("not a day", "TH"),
            ],
        });
        let week = Week::parse(monday, &entry).unwrap();
        let counts: Vec<_> = week.days.iter().map(Vec::len).collect();
        assert_eq!(counts, [1, 0, 0, 0, 0, 0, 1]);
        assert_eq!(week.days[6][0].kind, LessonKind::Exam);
        assert!(week.is_stale);

        let first = &week.days[0][0];
        assert_eq!(first.periods, "4 - 6");
        assert_eq!(first.time, "09:30 - 11:55");
        assert_eq!(first.room, "HA8.201");
        assert!(Week::parse(monday, &json!({ "data": [] })).is_none());
    }
}
