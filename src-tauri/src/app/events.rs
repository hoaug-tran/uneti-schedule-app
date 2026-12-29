use serde::Serialize;
use tauri::{AppHandle, Emitter};

use super::window;
use crate::core::logger;

#[derive(Debug, Clone, Copy)]
pub enum Event {
    AiEvidence,
    AiProgress,
    LoginRequired,
    LoginSuccess,
    Reload,
    UpdateAvailable,
    UpdateDownloaded,
    UpdateError,
    UpdateProgress,
}

impl Event {
    fn name(self) -> &'static str {
        match self {
            Self::AiEvidence => "ai:evidence",
            Self::AiProgress => "ai:progress",
            Self::LoginRequired => "login-required",
            Self::LoginSuccess => "login-success",
            Self::Reload => "reload",
            Self::UpdateAvailable => "toast-update",
            Self::UpdateDownloaded => "update:downloaded",
            Self::UpdateError => "update:error",
            Self::UpdateProgress => "update:progress",
        }
    }
}

pub fn notify(app: &AppHandle, event: Event) {
    send(app, event, ());
}

pub fn send(app: &AppHandle, event: Event, payload: impl Serialize + Clone) {
    if let Err(error) = app.emit_to(window::MAIN, event.name(), payload) {
        logger::warn(format!("[events] {} was not sent: {error}", event.name()));
    }
}
