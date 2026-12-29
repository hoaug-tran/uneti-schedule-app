use serde_json::{Value, json};

use super::{
    rows::{
        Today, course_asked, day_of, describe, distance_text, is_exam, line_of, rows_of_course,
        sort_by_time,
    },
    weeks::{all_rows, last_saved_day, read_weeks},
};
use crate::{
    ai::{
        dates::resolve_dates,
        text::fold_value,
        tools::{
            Context, Moment, Records,
            common::{has, show},
        },
    },
    core::{
        date::{parse_ymd, week_key, ymd},
        error::Result,
        js,
    },
    uneti::schedule::Weeks,
};

const MAX_UPCOMING: usize = 20;
const MAX_PAST: usize = 3;
const MAX_ASKED_PAST: usize = 10;
const MAX_LISTED: usize = 15;
pub const UPCOMING: &str = "sắp thi";
const PAST: &str = "đã qua";
const NO_SCHEDULE: &str = "Chưa có dữ liệu lịch thi trong bộ nhớ đệm. Hãy làm mới lịch trong app.";

pub fn exam_dates(weeks: &Weeks, courses: &[&Value], now: Moment) -> Vec<Value> {
    let today = ymd(now.local.date());
    let mut exams = all_rows(weeks);
    exams.retain(|row| is_exam(row));
    sort_by_time(&mut exams);
    courses
        .iter()
        .map(|name| {
            let name = fold_value(name);
            let own = || {
                exams
                    .iter()
                    .filter(|row| fold_value(&row["subject"]) == name)
            };
            own()
                .find(|row| day_of(row) >= today.as_str())
                .or_else(|| own().next_back())
                .map_or(
                    Value::Null,
                    |row| json!({ "day": row["day"], "done": day_of(row) < today.as_str() }),
                )
        })
        .collect()
}

pub fn exams(args: &Value, records: &Records, context: &Context) -> Result<Value> {
    let today = Today::new(context.now.local);
    let course = course_asked(&args["courseQuery"], today.date);
    let mut keys: Vec<String> = records.weeks.keys().cloned().collect();
    keys.sort_unstable();
    if keys.is_empty() {
        keys.push(week_key(today.date));
    }
    let saved = read_weeks(&records.weeks, &keys);
    if saved.missing.len() == keys.len() {
        return Ok(json!({ "cacheAvailable": false, "query": course, "error": NO_SCHEDULE }));
    }

    let range = context
        .is_only_call
        .then(|| resolve_dates(context.message, today.date))
        .flatten();
    let mut exams = saved.rows;
    exams.retain(|row| is_exam(row));
    if let Some(course) = &course {
        exams = rows_of_course(exams, course);
    }
    if let Some(range) = &range {
        exams.retain(|row| {
            parse_ymd(day_of(row)).is_some_and(|day| (range.from..=range.to).contains(&day))
        });
    }
    sort_by_time(&mut exams);

    let total = exams.len();
    let first_upcoming = exams.partition_point(|row| day_of(row) < today.day.as_str());
    let (past, upcoming) = exams.split_at(first_upcoming);
    let max_past = if course.is_some() || range.is_some() {
        MAX_ASKED_PAST
    } else {
        MAX_PAST
    };
    let listed = upcoming
        .iter()
        .take(MAX_UPCOMING)
        .chain(past.iter().rev().take(max_past));
    let rows: Vec<Value> = listed
        .map(|row| {
            let mut described = describe(row, &today.at_midnight(), false);
            let is_upcoming = day_of(row) >= today.day.as_str();
            described["status"] = if is_upcoming { UPCOMING } else { PAST }.into();
            described
        })
        .collect();
    let mut result = json!({
        "cacheAvailable": true,
        "today": today.label(),
        "query": course,
        "scheduleKnownUntil": last_saved_day(&records.weeks).map(ymd),
        "totalFound": total,
        "upcomingCount": upcoming.len(),
        "pastCount": past.len(),
        "exams": rows,
        "stale": saved.is_stale,
        "updatedAt": saved.updated_at,
    });
    if let Some(range) = range {
        result["from"] = ymd(range.from).into();
        result["to"] = ymd(range.to).into();
    }
    Ok(result)
}

pub fn facts(result: &Value) -> Vec<String> {
    if has(result, "error") {
        return vec![show(result, "error")];
    }
    let exams = js::items(&result["exams"]);
    if exams.is_empty() {
        return vec![if has(result, "query") {
            format!(
                "Không tìm thấy lịch thi cho \"{}\" trong dữ liệu đã lưu.",
                show(result, "query")
            )
        } else {
            "Không có lịch thi trong dữ liệu đã lưu.".to_owned()
        }];
    }
    let heading = if has(result, "from") {
        format!(
            "Lịch thi từ {} đến {}: {} buổi, gồm ",
            show(result, "from"),
            show(result, "to"),
            show(result, "totalFound")
        )
    } else {
        "Lịch thi: ".to_owned()
    };
    let mut facts = vec![format!(
        "{heading}{} buổi sắp tới, {} buổi đã qua.",
        show(result, "upcomingCount"),
        show(result, "pastCount")
    )];
    facts.extend(exams.iter().take(MAX_LISTED).map(|row| {
        format!(
            "{}, {}.",
            line_of(row),
            distance_text(&row["daysFromToday"])
        )
    }));
    facts
}
