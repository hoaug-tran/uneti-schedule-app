use serde::Deserialize;
use serde_json::{Map, Value, json};
use tauri::{AppHandle, State, async_runtime::spawn_blocking};

use crate::{
    app::{
        account,
        state::{AppState, state},
    },
    core::{
        error::{Error, Result},
        logger,
    },
    gpa,
};

const MAX_FIELDS: usize = 1000;
const MAX_JSON_LENGTH: usize = 50_000;
const MAX_SELECTED_COURSES: usize = 1000;
const MAX_COURSE_KEY_LENGTH: usize = 128;

#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RefreshOptions {
    #[serde(default)]
    force: bool,
}

fn check_overrides(overrides: &Map<String, Value>) -> Result<()> {
    let is_too_large =
        overrides.len() > MAX_FIELDS || serde_json::to_string(overrides)?.len() > MAX_JSON_LENGTH;
    if is_too_large {
        return Err(Error::new("Invalid parameters"));
    }
    Ok(())
}

fn check_selected_courses(keys: &[String]) -> Result<()> {
    if keys.len() > MAX_SELECTED_COURSES || keys.iter().any(|key| key.len() > MAX_COURSE_KEY_LENGTH)
    {
        return Err(Error::new("Invalid selected courses"));
    }
    Ok(())
}

#[tauri::command(async)]
pub fn academic_load_file(state: State<'_, AppState>) -> Result<Option<Value>> {
    state.uneti.academic.store.load()
}

#[tauri::command]
pub async fn academic_refresh(app: AppHandle, options: Option<RefreshOptions>) -> Value {
    let force = options.unwrap_or_default().force;
    match state(&app).uneti.academic.refresh(force).await {
        Ok(data) => json!({ "ok": true, "data": data }),
        Err(error) => {
            logger::warn(format!("[academic] refresh failed: {error}"));
            if error.is_auth() {
                account::require_login(&app, "Session expired while loading results");
            }
            json!({ "ok": false, "error": error, "auth": error.is_auth() })
        }
    }
}

#[tauri::command]
pub async fn gpa_plan(app: AppHandle, target: Value) -> Result<Value> {
    gpa::target_of(&target)?;
    calculate(&app, move |subjects| gpa::plan_gpa(subjects, &target)).await
}

#[tauri::command]
pub async fn gpa_simulate(app: AppHandle, overrides: Map<String, Value>) -> Result<Value> {
    check_overrides(&overrides)?;
    let overrides = Value::Object(overrides);
    calculate(&app, move |subjects| {
        gpa::simulate_gpa(subjects, &overrides).map(|result| result.to_json())
    })
    .await
}

#[tauri::command]
pub async fn gpa_custom_plan(
    app: AppHandle,
    target: Value,
    selected_keys: Vec<String>,
    target_grade_overrides: Option<Map<String, Value>>,
) -> Result<Value> {
    gpa::target_of(&target)?;
    check_selected_courses(&selected_keys)?;
    let overrides = target_grade_overrides.unwrap_or_default();
    check_overrides(&overrides)?;
    let overrides = Value::Object(overrides);
    calculate(&app, move |subjects| {
        gpa::solve_custom_gpa_plan(subjects, &target, &selected_keys, &overrides)
    })
    .await
}

async fn calculate(
    app: &AppHandle,
    work: impl FnOnce(&[Value]) -> Result<Value> + Send + 'static,
) -> Result<Value> {
    let state = state(app);
    let snapshot = state.uneti.session.capture();
    let subjects = state.uneti.academic.store.subjects()?;
    if subjects.is_empty() {
        return Ok(json!({ "ok": false, "error": "No academic results" }));
    }
    let result = spawn_blocking(move || work(&subjects)).await?;
    snapshot.ensure_active()?;
    Ok(match result {
        Ok(data) => json!({ "ok": true, "data": data }),
        Err(error) => {
            logger::warn(format!("[gpa] calculation failed: {error}"));
            json!({ "ok": false, "error": error })
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limits_what_the_page_may_send() {
        assert!(serde_json::from_value::<RefreshOptions>(json!({ "force": true })).is_ok());
        assert!(serde_json::from_value::<RefreshOptions>(json!({ "url": "x" })).is_err());
        assert!(check_selected_courses(&vec![String::new(); MAX_SELECTED_COURSES + 1]).is_err());
        assert!(check_selected_courses(&["x".repeat(MAX_COURSE_KEY_LENGTH + 1)]).is_err());
        let large = Map::from_iter([("x".into(), "x".repeat(MAX_JSON_LENGTH).into())]);
        assert!(check_overrides(&large).is_err());
        assert!(check_overrides(&Map::new()).is_ok());
    }
}
