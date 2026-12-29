use serde_json::Value;

use super::{account, backend::Backend};
use crate::core::{error::Result, logger};

impl Backend {
    pub fn saved_results(&self) -> Option<Value> {
        self.uneti.academic.store.load().unwrap_or_else(|error| {
            logger::error(format!("[academic] results could not be read: {error}"));
            None
        })
    }

    pub async fn refresh_results(&self, force: bool) -> Result<Value> {
        self.uneti
            .academic
            .refresh(force)
            .await
            .inspect_err(|error| {
                logger::warn(format!("[academic] refresh failed: {error}"));
                if error.is_auth() {
                    account::require_login(self, "Session expired while loading results");
                }
            })
    }
}
