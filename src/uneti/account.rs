use std::{path::PathBuf, sync::Arc};

use serde_json::{Value, json};

use super::session::{Session, Snapshot};
use crate::{
    core::{
        date,
        error::{Error, Result},
        js,
    },
    storage::json_file::{self, Backup},
};

pub struct AccountStore {
    path: PathBuf,
    session: Arc<Session>,
}

pub fn student_id_of(profile: &Value) -> Option<String> {
    let id = match js::first_truthy(profile, &["MaSinhVien", "studentId", "username"]) {
        Value::Null => &profile["user"]["MaSinhVien"],
        id => id,
    };
    js::truthy(id).then(|| js::text(id))
}

impl AccountStore {
    pub fn new(path: PathBuf, session: Arc<Session>) -> Self {
        Self { path, session }
    }

    pub fn save(&self, profile: &Value) -> Result<Snapshot> {
        if student_id_of(profile).is_none() {
            return Err(Error::new("Missing student ID"));
        }
        let snapshot = self.session.invalidate();
        let profile = js::merged(profile, json!({ "updated_at": date::now_ms() }));
        json_file::write(&self.path, &Value::Object(profile), Backup::None, || {
            snapshot.ensure_active()
        })?;
        Ok(snapshot)
    }

    pub fn load(&self) -> Result<Value> {
        Ok(json_file::read(&self.path, Backup::None)?.unwrap_or_default())
    }

    pub fn student_id(&self) -> Result<Option<String>> {
        Ok(student_id_of(&self.load()?))
    }

    pub fn ensure_owner(&self, owner: &str) -> Result<()> {
        if self.student_id()?.as_deref() == Some(owner) {
            Ok(())
        } else {
            Err(Error::new("Session owner changed"))
        }
    }

    pub fn clear(&self) -> Result<()> {
        self.session.invalidate();
        json_file::erase(&self.path)
    }
}
