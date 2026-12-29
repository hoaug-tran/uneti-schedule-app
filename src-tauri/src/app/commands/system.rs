use serde_json::Value;
use tauri::{AppHandle, State};

use crate::{
    app::{
        events::{self, Event},
        external,
        state::AppState,
        tray,
    },
    core::{
        error::Result,
        i18n::{self, Lang},
        logger::{self, Level},
    },
    electron::PENDING_PREFERENCES,
};

const MAX_LOG_MESSAGE: usize = 4000;
const MAX_LOG_CONTEXT: usize = 16_000;

#[tauri::command]
pub fn ui_ready(app: AppHandle, state: State<'_, AppState>) {
    if !state.settings.get(PENDING_PREFERENCES).is_null()
        && let Err(error) = state.settings.remove(PENDING_PREFERENCES)
    {
        logger::warn(format!("[import] preferences stay pending: {error}"));
    }
    events::notify(&app, Event::Reload);
    if state.account.needs_login() || is_session_lost(&state) {
        events::notify(&app, Event::LoginRequired);
    }
}

fn is_session_lost(state: &AppState) -> bool {
    let has_signed_in = matches!(state.uneti.account.student_id(), Ok(Some(_)));
    has_signed_in && !state.uneti.cookies.has_valid()
}

#[tauri::command]
pub fn app_get_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub fn app_open_external(url: &str) -> Result<bool> {
    external::open_allowed_url(url).map(|()| true)
}

#[tauri::command]
pub fn i18n_set_lang(app: AppHandle, lang: &str) {
    if let Some(lang) = Lang::parse(lang) {
        i18n::set_lang(lang);
        tray::refresh_menu(&app);
    }
}

#[tauri::command(async)]
pub fn logger_log(level: &str, message: &str, context: Option<Value>) {
    let context = context.unwrap_or_default();
    let is_too_long =
        message.len() > MAX_LOG_MESSAGE || context.to_string().len() > MAX_LOG_CONTEXT;
    if let Some(level) = Level::parse(level).filter(|_| !is_too_long) {
        logger::log(level, &format!("[renderer] {message}"), &context);
    }
}
