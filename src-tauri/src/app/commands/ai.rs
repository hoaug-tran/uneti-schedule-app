use std::{
    sync::{Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant},
};

use serde_json::{Value, json};
use tauri::{AppHandle, State};

use crate::{
    ai::{Health, Question, Reply, Thread, ThreadSummary, Update},
    app::{
        events::{self, Event},
        state::{AppState, state},
    },
    core::{
        error::{Error, Result},
        js::{RegexExt, regex},
    },
};

const TEXT_INTERVAL: Duration = Duration::from_millis(40);

struct Pending {
    text: String,
    sent_at: Option<Instant>,
}

struct ReplyEvents<'a> {
    app: &'a AppHandle,
    request_id: Option<u32>,
    pending: Mutex<Pending>,
}

impl<'a> ReplyEvents<'a> {
    fn new(app: &'a AppHandle, request_id: Option<u32>) -> Self {
        Self {
            app,
            request_id,
            pending: Mutex::new(Pending {
                text: String::new(),
                sent_at: None,
            }),
        }
    }

    fn pending(&self) -> MutexGuard<'_, Pending> {
        self.pending.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn send(&self, event: Event, key: &str, value: Value) {
        let payload = json!({ "requestId": self.request_id, key: value });
        events::send(self.app, event, payload);
    }

    fn publish(&self, update: Update) {
        match update {
            Update::Phase(phase) => self.send(Event::AiProgress, "phase", json!(phase)),
            Update::Evidence(evidence) => self.send(Event::AiEvidence, "evidence", evidence),
            Update::Text(text) => {
                let is_due = {
                    let mut pending = self.pending();
                    pending.text.push_str(&text);
                    pending
                        .sent_at
                        .is_none_or(|sent_at| sent_at.elapsed() >= TEXT_INTERVAL)
                };
                if is_due {
                    self.flush();
                }
            }
        }
    }

    fn flush(&self) {
        let text = {
            let mut pending = self.pending();
            pending.sent_at = Some(Instant::now());
            std::mem::take(&mut pending.text)
        };
        if !text.is_empty() {
            self.send(Event::AiProgress, "text", text.into());
        }
    }
}

fn check_thread_id(id: &str) -> Result<()> {
    if regex!(r"^[a-zA-Z0-9_-]{4,64}$").test(id) {
        Ok(())
    } else {
        Err(Error::new("Invalid thread"))
    }
}

#[tauri::command(async)]
pub fn ai_settings(state: State<'_, AppState>) -> Value {
    state.assistant.settings()
}

#[tauri::command(async)]
pub fn ai_configure(state: State<'_, AppState>, configuration: Value) -> Result<Value> {
    state.assistant.configure(&configuration)
}

#[tauri::command]
pub async fn ai_health(app: AppHandle, draft: Value) -> Result<Health> {
    state(&app).assistant.check(&draft).await
}

#[tauri::command]
pub async fn ai_ping(app: AppHandle) -> Result<Value> {
    state(&app).assistant.ping().await
}

#[tauri::command]
pub async fn ai_ask(app: AppHandle, request: Value) -> Result<Reply> {
    let question = Question::parse(request)?;
    let events = ReplyEvents::new(&app, question.request_id);
    let reply = state(&app)
        .assistant
        .ask(&question, &|update| events.publish(update))
        .await?;
    events.flush();
    Ok(reply)
}

#[tauri::command]
pub fn ai_abort(state: State<'_, AppState>) {
    state.assistant.stop();
}

#[tauri::command]
pub fn ai_clear(state: State<'_, AppState>) {
    state.assistant.start_over();
}

#[tauri::command(async)]
pub fn ai_list_threads(state: State<'_, AppState>) -> Result<Vec<ThreadSummary>> {
    state.assistant.threads()
}

#[tauri::command(async)]
pub fn ai_load_thread(state: State<'_, AppState>, id: String) -> Result<Option<Thread>> {
    check_thread_id(&id)?;
    state.assistant.open_thread(&id)
}

#[tauri::command(async)]
pub fn ai_delete_thread(state: State<'_, AppState>, id: String) -> Result<bool> {
    check_thread_id(&id)?;
    state.assistant.delete_thread(&id)
}

#[tauri::command(async)]
pub fn ai_clear_threads(state: State<'_, AppState>) -> Result<()> {
    state.assistant.delete_all_threads()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_generated_thread_ids() {
        assert!(check_thread_id("chat_1762918200000").is_ok());
        for id in ["abc", "../../etc/passwd", "chat 1", &"x".repeat(65)] {
            assert!(check_thread_id(id).is_err(), "{id}");
        }
    }
}
