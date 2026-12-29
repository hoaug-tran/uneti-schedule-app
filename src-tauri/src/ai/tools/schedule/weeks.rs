use chrono::NaiveDate;
use serde_json::Value;

use crate::{
    ai::dates::shift,
    core::{date::parse_ymd, js},
    uneti::schedule::{Weeks, free_week_between},
};

const DAYS_PER_WEEK: i64 = 7;

pub struct SavedWeeks<'a> {
    pub rows: Vec<&'a Value>,
    pub missing: Vec<&'a str>,
    pub is_stale: bool,
    pub updated_at: Value,
}

fn is_busy(entry: &Value) -> bool {
    !js::items(&entry["data"]).is_empty()
}

pub fn last_saved_day(weeks: &Weeks) -> Option<NaiveDate> {
    let last = weeks
        .iter()
        .filter(|(_, entry)| is_busy(entry))
        .map(|(key, _)| key)
        .max()?;
    Some(shift(parse_ymd(last)?, DAYS_PER_WEEK - 1))
}

pub fn all_rows(weeks: &Weeks) -> Vec<&Value> {
    weeks
        .values()
        .flat_map(|entry| js::items(&entry["data"]))
        .collect()
}

pub fn read_weeks<'a>(weeks: &'a Weeks, keys: &'a [String]) -> SavedWeeks<'a> {
    let busy = || {
        weeks
            .iter()
            .filter(|(_, entry)| is_busy(entry))
            .map(|(key, _)| key)
    };
    let (first, last) = (busy().min(), busy().max());
    let mut saved = SavedWeeks {
        rows: Vec::new(),
        missing: Vec::new(),
        is_stale: false,
        updated_at: Value::Null,
    };
    for key in keys {
        let is_after_sync = last.is_some_and(|last| key > last);
        let is_between = first.is_some_and(|first| first < key) && !is_after_sync;
        let free_week = || free_week_between(weeks, key);
        let (data, details) = match weeks.get(key) {
            Some(entry) => (js::items(&entry["data"]), Some(entry.clone())),
            None => (&[][..], free_week()),
        };
        match details.filter(|_| !data.is_empty() || !is_after_sync) {
            Some(details) => {
                saved.rows.extend(data);
                saved.is_stale |= js::truthy(&details["stale"]);
                let is_newer = js::number_or_zero(&details["updated_at"])
                    > js::number_or_zero(&saved.updated_at);
                if is_newer {
                    saved.updated_at = details["updated_at"].clone();
                }
            }
            None if !is_between || last.is_some_and(|last| key == last) => {
                saved.missing.push(key);
            }
            None => {}
        }
    }
    saved
}
