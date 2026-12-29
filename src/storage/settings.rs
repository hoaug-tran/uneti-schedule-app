use std::{
    path::PathBuf,
    sync::{Mutex, MutexGuard, PoisonError},
};

use serde_json::{Map, Value};

use super::json_file::{self, Backup};
use crate::core::{error::Result, logger};

pub const THEME: &str = "theme";
pub const LANGUAGE: &str = "language";
pub const AI_SHARE_CONSENT: &str = "aiShareConsent";
pub const AUTO_UPDATE: &str = "autoUpdate";
pub const OPEN_AT_LOGIN: &str = "openAtLogin";
pub const LAST_APP_VERSION: &str = "lastAppVersion";
pub const MINIMIZE_HINT_SHOWN: &str = "hasShownMinimizeBalloon";

pub struct Settings {
    path: PathBuf,
    values: Mutex<Map<String, Value>>,
}

impl Settings {
    pub fn open(path: PathBuf) -> Self {
        let values = match json_file::read(&path, Backup::Keep) {
            Ok(Some(Value::Object(values))) => values,
            Ok(_) => Map::new(),
            Err(error) => {
                logger::error(format!("[settings] could not be read: {error}"));
                Map::new()
            }
        };
        Self {
            path,
            values: Mutex::new(values),
        }
    }

    fn values(&self) -> MutexGuard<'_, Map<String, Value>> {
        self.values.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn get(&self, key: &str) -> Value {
        self.values().get(key).cloned().unwrap_or_default()
    }

    pub fn flag(&self, key: &str, default: bool) -> bool {
        self.get(key).as_bool().unwrap_or(default)
    }

    pub fn set(&self, key: &str, value: impl Into<Value>) -> Result<()> {
        self.update(|values| {
            values.insert(key.to_owned(), value.into());
        })
    }

    pub fn remove(&self, key: &str) -> Result<()> {
        self.update(|values| {
            values.remove(key);
        })
    }

    pub fn update(&self, change: impl FnOnce(&mut Map<String, Value>)) -> Result<()> {
        let mut values = self.values();
        let mut next = values.clone();
        change(&mut next);
        json_file::write(
            &self.path,
            &Value::Object(next.clone()),
            Backup::Keep,
            || Ok(()),
        )?;
        *values = next;
        Ok(())
    }
}
