use serde_json::{Value, json};
use tauri::{AppHandle, State};

use crate::{
    app::{
        account, background,
        events::{self, Event},
        state::{AppState, state},
    },
    core::{
        date,
        error::{Error, Result},
        logger,
    },
    uneti::schedule::{Freshness, monday_from},
};

const MAX_DATE_LENGTH: usize = 40;
const MAX_WEEK_OFFSET: i64 = 520;

fn check_date(date: Option<&str>) -> Result<()> {
    match date {
        Some(text) if text.len() > MAX_DATE_LENGTH || date::parse_js_date(text).is_none() => {
            Err(Error::new("Invalid date"))
        }
        _ => Ok(()),
    }
}

#[tauri::command(async)]
pub fn schedule_cookies_exists(state: State<'_, AppState>) -> bool {
    state.uneti.cookies.has_valid()
}

#[tauri::command(async)]
pub fn schedule_load_file(state: State<'_, AppState>, iso_date: Option<String>) -> Result<Value> {
    check_date(iso_date.as_deref())?;
    let monday = monday_from(0, iso_date.as_deref())?;
    let week = state
        .uneti
        .schedule
        .store
        .week(&date::ymd(monday))
        .unwrap_or_else(|error| {
            logger::error(format!("[schedule] could not be read: {error}"));
            None
        });
    Ok(week.map_or(Value::Null, |week| {
        json!({
            "weekStart": week["week_start"],
            "data": week["data"],
            "updatedAt": week["updated_at"],
            "stale": week["stale"],
        })
    }))
}

#[tauri::command]
pub async fn widget_fetch_week(
    app: AppHandle,
    offset: i64,
    base_iso: Option<String>,
) -> Result<Value> {
    if offset.abs() > MAX_WEEK_OFFSET {
        return Err(Error::new("Invalid week offset"));
    }
    check_date(base_iso.as_deref())?;
    let monday = monday_from(offset, base_iso.as_deref())?;
    let result = state(&app).uneti.schedule.refresh(&[monday]).await;
    background::requires_login(&app, &result);
    let weeks = result.inspect_err(|error| {
        logger::warn(format!("[schedule] week was not loaded: {error}"));
    })?;
    Ok(weeks.first().map(|week| week.to_json()).unwrap_or_default())
}

#[tauri::command]
pub async fn widget_refresh(app: AppHandle) -> Value {
    let uneti = &state(&app).uneti;
    if !uneti.cookies.has_valid() {
        account::require_login(&app, "No valid session when refreshing");
        return json!({ "ok": false, "auth": true });
    }
    let result = uneti.schedule.refresh_current().await;
    if background::requires_login(&app, &result) {
        return json!({ "ok": false, "auth": true });
    }
    events::notify(&app, Event::Reload);
    match result {
        Ok(weeks) => {
            let is_live = weeks.iter().all(|week| week.freshness == Freshness::Live);
            json!({ "ok": is_live, "stale": !is_live })
        }
        Err(error) => {
            logger::warn(format!("[schedule] refresh failed: {error}"));
            json!({ "ok": false, "auth": false, "error": "Schedule refresh failed" })
        }
    }
}
