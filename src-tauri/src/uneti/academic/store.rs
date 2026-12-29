use std::{path::PathBuf, sync::Arc};

use serde_json::{Value, json};

use crate::{
    core::{date, error::Result, js},
    storage::json_file::{self, Backup},
    uneti::{
        account::AccountStore,
        session::{Session, Snapshot},
    },
};

const MAX_AGE_MS: i64 = 30 * 24 * 60 * 60 * 1000;

pub struct AcademicStore {
    path: PathBuf,
    session: Arc<Session>,
    account: Arc<AccountStore>,
}

impl AcademicStore {
    pub fn new(path: PathBuf, session: Arc<Session>, account: Arc<AccountStore>) -> Self {
        Self {
            path,
            session,
            account,
        }
    }

    pub fn save(&self, results: &Value, owner: &str, snapshot: &Snapshot) -> Result<()> {
        snapshot.ensure_active()?;
        self.account.ensure_owner(owner)?;
        let saved = js::merged(
            results,
            json!({ "owner": owner, "updated_at": date::now_ms() }),
        );
        json_file::write(&self.path, &Value::Object(saved), Backup::Keep, || {
            snapshot.ensure_active()
        })
    }

    pub fn load(&self) -> Result<Option<Value>> {
        let snapshot = self.session.capture();
        let owner = self.account.student_id()?;
        let saved = json_file::read(&self.path, Backup::Keep)?;
        snapshot.ensure_active()?;
        Ok(saved.filter(|results| {
            let updated_at = results["updated_at"].as_f64().unwrap_or(0.0) as i64;
            owner.is_some()
                && results["owner"].as_str() == owner.as_deref()
                && date::now_ms() - updated_at <= MAX_AGE_MS
        }))
    }

    pub fn subjects(&self) -> Result<Vec<Value>> {
        Ok(self
            .load()?
            .and_then(|results| results["subjects"].as_array().cloned())
            .unwrap_or_default())
    }

    pub fn clear(&self) -> Result<()> {
        json_file::erase(&self.path)
    }
}
