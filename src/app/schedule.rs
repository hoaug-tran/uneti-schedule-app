use chrono::NaiveDate;
use serde_json::Value;

use super::{
    account,
    backend::{Backend, Event},
    background,
};
use crate::{
    core::{
        date,
        error::{Error, Result},
        logger,
    },
    uneti::schedule::Freshness,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refresh {
    Live,
    Stale,
    LoginRequired,
    Interrupted,
    Failed,
}

impl Backend {
    pub fn saved_week(&self, monday: NaiveDate) -> Option<Value> {
        self.uneti
            .schedule
            .store
            .week(&date::ymd(monday))
            .unwrap_or_else(|error| {
                logger::error(format!("[schedule] could not be read: {error}"));
                None
            })
    }

    pub async fn load_week(&self, monday: NaiveDate) -> Result<Freshness> {
        let result = self.uneti.schedule.refresh(&[monday]).await;
        background::requires_login(self, &result);
        result.inspect_err(|error| {
            logger::warn(format!("[schedule] week was not loaded: {error}"));
        })
    }

    pub async fn refresh_schedule(&self) -> Refresh {
        if !self.uneti.cookies.has_valid() {
            account::require_login(self, "No valid session when refreshing");
            return Refresh::LoginRequired;
        }
        let result = self.uneti.schedule.refresh_current().await;
        if background::requires_login(self, &result) {
            return Refresh::LoginRequired;
        }
        self.send(Event::Reload);
        match result {
            Ok(Freshness::Live) => Refresh::Live,
            Ok(_) => Refresh::Stale,
            Err(Error::SessionChanged) => Refresh::Interrupted,
            Err(error) => {
                logger::warn(format!("[schedule] refresh failed: {error}"));
                Refresh::Failed
            }
        }
    }
}
