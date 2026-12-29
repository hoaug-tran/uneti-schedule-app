use std::{path::PathBuf, sync::Arc};

use serde_json::{Value, json};

use super::mapping::Weeks;
use crate::{
    core::{date, error::Result},
    storage::json_file::{self, Backup},
    uneti::{
        account::AccountStore,
        session::{Session, Snapshot},
    },
};

const SCHEMA: i64 = 1;
const HOUR_MS: i64 = 60 * 60 * 1000;
const FRESH_MS: i64 = 6 * HOUR_MS;
const MAX_AGE_MS: i64 = 30 * 24 * HOUR_MS;

pub struct ScheduleStore {
    path: PathBuf,
    session: Arc<Session>,
    account: Arc<AccountStore>,
}

impl ScheduleStore {
    pub fn new(path: PathBuf, session: Arc<Session>, account: Arc<AccountStore>) -> Self {
        Self {
            path,
            session,
            account,
        }
    }

    pub fn week(&self, key: &str) -> Result<Option<Value>> {
        let weeks = self.saved_weeks()?;
        let entry = weeks
            .get(key)
            .cloned()
            .or_else(|| free_week_between(&weeks, key));
        Ok(entry.and_then(|entry| with_age(entry, date::now_ms())))
    }

    pub fn all_weeks(&self) -> Result<Weeks> {
        Ok(usable_weeks(self.saved_weeks()?, date::now_ms()))
    }

    fn saved_weeks(&self) -> Result<Weeks> {
        let snapshot = self.session.capture();
        let Some(owner) = self.account.student_id()? else {
            return Ok(Weeks::new());
        };
        let saved = json_file::read(&self.path, Backup::Keep)?.unwrap_or_default();
        snapshot.ensure_active()?;
        let is_ours = saved["owner"] == owner.as_str() && saved["schema"] == SCHEMA;
        Ok(match &saved["weeks"] {
            Value::Object(weeks) if is_ours => weeks.clone().into_iter().collect(),
            _ => Weeks::new(),
        })
    }

    pub fn replace(&self, weeks: &Weeks, owner: &str, snapshot: &Snapshot) -> Result<()> {
        snapshot.ensure_active()?;
        self.account.ensure_owner(owner)?;
        let saved = json!({ "schema": SCHEMA, "owner": owner, "weeks": weeks });
        json_file::write(&self.path, &saved, Backup::Keep, || {
            snapshot.ensure_active()
        })
    }

    pub fn clear(&self) -> Result<()> {
        self.session.invalidate();
        json_file::erase(&self.path)
    }
}

pub fn usable_weeks(weeks: Weeks, now: i64) -> Weeks {
    weeks
        .into_iter()
        .filter_map(|(key, entry)| Some((key, with_age(entry, now)?)))
        .collect()
}

fn with_age(mut entry: Value, now: i64) -> Option<Value> {
    let age = now - entry["updated_at"].as_f64()? as i64;
    if !entry["data"].is_array() || !(0..=MAX_AGE_MS).contains(&age) {
        return None;
    }
    entry["stale"] = (age > FRESH_MS).into();
    Some(entry)
}

pub fn free_week_between(weeks: &Weeks, key: &str) -> Option<Value> {
    let monday = date::parse_ymd(key)?;
    let is_busy = |entry: &Value| {
        entry["data"]
            .as_array()
            .is_some_and(|data| !data.is_empty())
    };
    let busy = || weeks.iter().filter(|(_, entry)| is_busy(entry));
    let first = busy().map(|(week, _)| week).min()?;
    let (last, newest) = busy().max_by_key(|(week, _)| *week)?;
    (first.as_str() < key && key < last.as_str()).then(|| {
        json!({
            "week_start": date::local_midnight_iso(monday),
            "data": [],
            "updated_at": newest["updated_at"],
            "stale": newest["stale"],
        })
    })
}
