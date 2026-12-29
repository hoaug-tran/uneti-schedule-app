use std::{collections::HashSet, time::Duration};

use chrono::{NaiveDate, NaiveTime};
use serde_json::Value;
use tauri::AppHandle;
use tokio::time;

use super::{notifications, state::state};
use crate::{
    core::{
        date,
        i18n::{t, t_with},
        js, logger,
    },
    uneti::schedule::TYPE_EXAM,
};

const CHECK_INTERVAL: Duration = Duration::from_secs(2 * 60);
const NOTICE_MS: i64 = 20 * 60 * 1000;

#[derive(Debug, PartialEq)]
struct Reminder {
    title: String,
    body: String,
}

#[derive(Default)]
struct Reminders {
    day: Option<NaiveDate>,
    sent: HashSet<String>,
}

pub async fn watch(app: AppHandle) {
    let mut reminders = Reminders::default();
    loop {
        let now = date::now_ms();
        let week = date::week_key(date::vietnam_at(now).date());
        match state(&app).uneti.schedule.store.week(&week) {
            Ok(Some(week)) => {
                for reminder in reminders.due(week["data"].as_array(), now) {
                    notifications::show(&app, &reminder.title, &reminder.body);
                    logger::info("[reminders] sent a class reminder");
                }
            }
            Ok(None) => {}
            Err(error) => logger::warn(format!("[reminders] check failed: {error}")),
        }
        time::sleep(CHECK_INTERVAL).await;
    }
}

impl Reminders {
    fn due(&mut self, items: Option<&Vec<Value>>, now: i64) -> Vec<Reminder> {
        let today = date::vietnam_at(now).date();
        if self.day != Some(today) {
            self.day = Some(today);
            self.sent.clear();
        }
        items
            .into_iter()
            .flatten()
            .filter(|item| item["day"] == date::ymd(today))
            .filter_map(|item| {
                let first_period = &item["periods"][0];
                let start = date::period_start(first_period)?;
                let starts_at = NaiveTime::parse_from_str(start, "%H:%M").ok()?;
                let wait = date::vietnam_time_ms(today, starts_at) - now;
                let key = format!("{}:{first_period}", js::text(&item["subject"]));
                let is_due = wait > 0 && wait <= NOTICE_MS && self.sent.insert(key);
                is_due.then(|| describe(item, start))
            })
            .collect()
    }
}

fn describe(item: &Value, start: &str) -> Reminder {
    let is_exam = item["type"] == TYPE_EXAM;
    let has_room = js::truthy(&item["room"]);
    Reminder {
        title: t(if is_exam {
            "reminderExam"
        } else {
            "reminderClass"
        }),
        body: t_with(
            if has_room {
                "reminderBodyRoom"
            } else {
                "reminderBody"
            },
            &[
                ("subject", &item["subject"]),
                ("periods", &date::period_span(&item["periods"]).into()),
                ("room", &item["room"]),
                ("time", &start.into()),
            ],
        ),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    const MINUTE_MS: i64 = 60 * 1000;

    #[test]
    fn reminds_once_shortly_before_a_class_starts() {
        let today = NaiveDate::from_ymd_opt(2025, 11, 12).unwrap();
        let class = |subject: &str, day: &str, kind: &str| json!({ "subject": subject, "day": day, "periods": [1, 2, 3], "room": "A101", "type": kind });
        let items = vec![
            class("Mạng", "2025-11-12", "LT"),
            class("Toán", "2025-11-12", "Thi"),
            class("Hôm sau", "2025-11-13", "LT"),
        ];
        let start = date::vietnam_time_ms(today, NaiveTime::from_hms_opt(7, 0, 0).unwrap());
        let mut reminders = Reminders::default();
        assert!(
            reminders
                .due(Some(&items), start - 21 * MINUTE_MS)
                .is_empty()
        );
        let due = reminders.due(Some(&items), start - 20 * MINUTE_MS);
        assert_eq!(due.len(), 2);
        assert_eq!(due[0].title, t("reminderClass"));
        assert_eq!(due[1].title, t("reminderExam"));
        for part in ["Mạng", "1 - 3", "A101", "07:00"] {
            assert!(due[0].body.contains(part), "{}", due[0].body);
        }
        assert!(reminders.due(Some(&items), start - MINUTE_MS).is_empty());
        assert!(Reminders::default().due(Some(&items), start).is_empty());
    }
}
