mod mapping;
mod store;

use std::sync::Arc;

use chrono::{Days, NaiveDate};
use tokio::sync::Mutex;

#[cfg(test)]
pub use self::store::usable_weeks;
pub use self::{
    mapping::{TYPE_EXAM, TYPE_LECTURE, TYPE_ONLINE, TYPE_PRACTICE, Weeks},
    store::{ScheduleStore, free_week_between},
};
use super::{
    account::AccountStore,
    api::Api,
    endpoint::{Endpoint, STUDENT_PARAM},
    session::Session,
};
use crate::core::{
    date,
    error::{Error, Result},
    logger,
};

const MAX_ITEMS: usize = 50_000;
const DAYS_PER_WEEK: u64 = 7;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Freshness {
    Live,
    Cached,
    AuthExpired,
}

pub struct ScheduleService {
    api: Arc<Api>,
    session: Arc<Session>,
    account: Arc<AccountStore>,
    pub store: ScheduleStore,
    in_flight: Mutex<()>,
}

impl ScheduleService {
    pub fn new(
        api: Arc<Api>,
        session: Arc<Session>,
        account: Arc<AccountStore>,
        store: ScheduleStore,
    ) -> Self {
        Self {
            api,
            session,
            account,
            store,
            in_flight: Mutex::new(()),
        }
    }

    pub async fn refresh_current(&self) -> Result<Freshness> {
        let monday = date::start_of_week(date::vietnam_now().date());
        self.refresh(&[monday, monday + Days::new(DAYS_PER_WEEK)])
            .await
    }

    pub async fn refresh(&self, mondays: &[NaiveDate]) -> Result<Freshness> {
        let _turn = self.in_flight.lock().await;
        let snapshot = self.session.capture();
        let is_saved = self.has_saved(mondays)?;
        let Err(error) = self.download(mondays).await else {
            return Ok(Freshness::Live);
        };
        snapshot.ensure_active()?;
        if !is_saved {
            return Err(error);
        }
        logger::info(format!("[schedule] using saved weeks: {error}"));
        Ok(if error.is_auth() {
            Freshness::AuthExpired
        } else {
            Freshness::Cached
        })
    }

    fn has_saved(&self, mondays: &[NaiveDate]) -> Result<bool> {
        for monday in mondays {
            if self.store.week(&date::ymd(*monday))?.is_none() {
                return Ok(false);
            }
        }
        Ok(true)
    }

    async fn download(&self, mondays: &[NaiveDate]) -> Result<()> {
        let snapshot = self.session.capture();
        let owner = self
            .account
            .student_id()?
            .ok_or_else(|| Error::AuthExpired("Session expired: no student logged in".into()))?;
        let params = [(STUDENT_PARAM, owner.as_str())];
        let (classes, exams) = tokio::try_join!(
            self.api.get(Endpoint::Schedule, &params, &snapshot),
            self.api.get(Endpoint::Exams, &params, &snapshot),
        )?;
        let (Some(classes), Some(exams)) = (classes["body"].as_array(), exams["body"].as_array())
        else {
            return Err(Error::new("Invalid schedule response"));
        };
        if classes.len() + exams.len() > MAX_ITEMS {
            return Err(Error::new("Schedule response too large"));
        }
        let now = date::now_ms();
        let mut weeks = mapping::group_by_week(classes, exams, now);
        for monday in mondays {
            weeks
                .entry(date::ymd(*monday))
                .or_insert_with(|| mapping::week_entry(*monday, Vec::new(), now));
        }
        self.store.replace(&weeks, &owner, &snapshot)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    use super::*;
    use crate::golden;

    fn without_start(mut week: Value) -> Value {
        if let Some(week) = week.as_object_mut() {
            week.remove("week_start");
            week.remove("weekStart");
        }
        week
    }

    #[test]
    fn groups_api_rows_like_the_javascript_version() {
        let golden = golden::load("uneti");
        let rows = |name: &str| golden["api"][name].as_array().unwrap().clone();
        let mut weeks = mapping::group_by_week(&rows("schedule"), &rows("exams"), golden::NOW);
        let monday = NaiveDate::from_ymd_opt(2025, 12, 1).unwrap();
        weeks
            .entry(date::ymd(monday))
            .or_insert_with(|| mapping::week_entry(monday, Vec::new(), golden::NOW));
        let actual: Value = weeks
            .into_iter()
            .map(|(key, week)| (key, without_start(week)))
            .collect::<serde_json::Map<_, _>>()
            .into();
        golden::assert_same("weeks", &golden["weeks"], &actual);
    }
}
