use serde_json::{Map, Value};
use tokio::task::spawn_blocking;

use super::{account, backend::Backend};
use crate::{
    core::{
        error::{Error, Result},
        logger,
    },
    gpa,
};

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

    pub async fn plan_gpa(&self, target: Value) -> Result<Value> {
        self.calculate(move |subjects| gpa::plan_gpa(subjects, &target))
            .await
    }

    pub async fn simulate_gpa(&self, overrides: Map<String, Value>) -> Result<Value> {
        self.calculate(move |subjects| {
            gpa::simulate_gpa(subjects, &overrides.into()).map(|result| result.to_json())
        })
        .await
    }

    pub async fn plan_custom_gpa(
        &self,
        target: Value,
        courses: Vec<String>,
        grades: Map<String, Value>,
    ) -> Result<Value> {
        self.calculate(move |subjects| {
            gpa::solve_custom_gpa_plan(subjects, &target, &courses, &grades.into())
        })
        .await
    }

    async fn calculate(
        &self,
        work: impl FnOnce(&[Value]) -> Result<Value> + Send + 'static,
    ) -> Result<Value> {
        let session = self.uneti.session.capture();
        let subjects = self.uneti.academic.store.subjects()?;
        if subjects.is_empty() {
            return Err(Error::new("No academic results"));
        }
        let result = spawn_blocking(move || work(&subjects)).await?;
        session.ensure_active()?;
        result.inspect_err(|error| logger::warn(format!("[gpa] calculation failed: {error}")))
    }
}
