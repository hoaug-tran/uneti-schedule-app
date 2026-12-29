use chrono::{
    DateTime, Datelike, Days, FixedOffset, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone,
    Utc,
};
use serde_json::Value;

use super::js;

const VIETNAM_OFFSET_SECONDS: i32 = 7 * 3600;

const PERIODS: [(&str, &str); 12] = [
    ("07:00", "07:45"),
    ("07:50", "08:35"),
    ("08:40", "09:25"),
    ("09:30", "10:15"),
    ("10:20", "11:05"),
    ("11:10", "11:55"),
    ("12:30", "13:15"),
    ("13:20", "14:05"),
    ("14:10", "14:55"),
    ("15:00", "15:45"),
    ("15:50", "16:35"),
    ("16:40", "17:25"),
];

pub fn now_ms() -> i64 {
    Utc::now().timestamp_millis()
}

pub fn vietnam_at(ms: i64) -> NaiveDateTime {
    let zone = FixedOffset::east_opt(VIETNAM_OFFSET_SECONDS).expect("valid offset");
    zone.timestamp_millis_opt(ms)
        .single()
        .unwrap_or_default()
        .naive_local()
}

pub fn vietnam_now() -> NaiveDateTime {
    vietnam_at(now_ms())
}

pub fn vietnam_time_ms(day: NaiveDate, time: NaiveTime) -> i64 {
    day.and_time(time).and_utc().timestamp_millis() - i64::from(VIETNAM_OFFSET_SECONDS) * 1000
}

pub fn start_of_week(day: NaiveDate) -> NaiveDate {
    day - Days::new(day.weekday().num_days_from_monday().into())
}

pub fn ymd(day: NaiveDate) -> String {
    day.format("%Y-%m-%d").to_string()
}

pub fn parse_ymd(text: &str) -> Option<NaiveDate> {
    (text.len() == 10)
        .then(|| NaiveDate::parse_from_str(text, "%Y-%m-%d").ok())
        .flatten()
}

pub fn week_key(day: NaiveDate) -> String {
    ymd(start_of_week(day))
}

pub fn parse_js_date(text: &str) -> Option<DateTime<Local>> {
    if let Some(day) = parse_ymd(text) {
        return Some(day.and_time(NaiveTime::MIN).and_utc().with_timezone(&Local));
    }
    if let Ok(instant) = DateTime::parse_from_rfc3339(text) {
        return Some(instant.with_timezone(&Local));
    }
    ["%Y-%m-%dT%H:%M:%S%.f", "%Y-%m-%dT%H:%M"]
        .iter()
        .find_map(|format| NaiveDateTime::parse_from_str(text, format).ok())
        .and_then(|local| Local.from_local_datetime(&local).earliest())
}

pub fn local_midnight_iso(day: NaiveDate) -> String {
    Local
        .from_local_datetime(&day.and_time(NaiveTime::MIN))
        .earliest()
        .map_or_else(
            || day.and_time(NaiveTime::MIN).and_utc(),
            |local| local.to_utc(),
        )
        .format("%Y-%m-%dT%H:%M:%S%.3fZ")
        .to_string()
}

fn period_index(period: &Value) -> Option<usize> {
    let period = js::text(period).parse::<usize>().ok()?;
    (1..=PERIODS.len()).contains(&period).then(|| period - 1)
}

pub fn period_start(period: &Value) -> Option<&'static str> {
    period_index(period).map(|index| PERIODS[index].0)
}

pub fn period_end(period: &Value) -> Option<&'static str> {
    period_index(period).map(|index| PERIODS[index].1)
}

pub fn period_time(periods: &Value) -> String {
    let Some(periods) = periods.as_array() else {
        return String::new();
    };
    let start = periods.first().and_then(period_start);
    let end = periods.last().and_then(period_end);
    match (start, end) {
        (Some(start), Some(end)) => format!("{start} - {end}"),
        _ => String::new(),
    }
}

pub fn period_span(periods: &Value) -> String {
    match periods.as_array().map(Vec::as_slice) {
        Some([only]) => js::text(only),
        Some([first, .., last]) => format!("{} - {}", js::text(first), js::text(last)),
        _ => String::new(),
    }
}
