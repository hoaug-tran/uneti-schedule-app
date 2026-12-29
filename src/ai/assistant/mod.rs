mod chats;
mod connections;
mod conversation;
mod question;

use std::{
    path::PathBuf,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
};

use serde::Serialize;
use serde_json::{Value, json};
use tauri::async_runtime::spawn_blocking;

use self::{chats::ChatStore, connections::Connections, conversation::Conversation};
pub use self::{
    chats::{Thread, ThreadSummary},
    question::Question,
};
use super::{
    agent::{self, Answer, Inquiry, Intent},
    client::{Client, Connection, Format, Health, Message, Request},
    knowledge::{library, search},
    limits::SOURCES,
    progress::Listener,
    tools::{Moment, Records},
};
use crate::{
    core::{
        error::{Error, Result},
        i18n::t,
        logger,
    },
    storage::settings::Settings,
    uneti::{Uneti, session::Snapshot},
};

const SLOW_REPLY_MS: u64 = 3500;
const PROBE: &str = "Reply with OK only.";
const PROBE_TOKENS: u32 = 128;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reply {
    #[serde(flatten)]
    answer: Answer,
    thread_id: Option<String>,
}

pub struct Assistant {
    uneti: Arc<Uneti>,
    connections: Connections,
    chats: Arc<ChatStore>,
    conversation: Mutex<Conversation>,
    client: Mutex<Option<Arc<Client>>>,
}

fn lock<T>(value: &Mutex<T>) -> MutexGuard<'_, T> {
    value.lock().unwrap_or_else(PoisonError::into_inner)
}

fn load_records(uneti: &Uneti) -> Records {
    let academic = uneti.academic.store.load().unwrap_or_else(|error| {
        logger::warn(format!("[ai] results could not be read: {error}"));
        None
    });
    let weeks = uneti.schedule.store.all_weeks().unwrap_or_else(|error| {
        logger::warn(format!("[ai] schedule could not be read: {error}"));
        Default::default()
    });
    Records {
        academic: academic.unwrap_or_default(),
        weeks,
    }
}

fn answer_without_records(question: &str) -> Answer {
    let found = search(question, SOURCES);
    let text = match found.first() {
        Some(best) => format!("{}\n\n({})", best.entry.text, t("aiShareRequired")),
        None => t("aiShareRequired"),
    };
    Answer {
        question: question.to_owned(),
        text,
        facts: found
            .iter()
            .map(|found| format!("{}: {}", found.entry.title, found.entry.text))
            .collect(),
        sources: found.iter().map(|found| found.entry.to_json()).collect(),
        intent: if found.is_empty() {
            Intent::Consent
        } else {
            Intent::Policy
        },
        ..Answer::default()
    }
}

impl Assistant {
    pub fn new(settings: Arc<Settings>, uneti: Arc<Uneti>, chats: PathBuf) -> Self {
        Self {
            uneti,
            connections: Connections::new(settings),
            chats: Arc::new(ChatStore::new(chats)),
            conversation: Mutex::default(),
            client: Mutex::default(),
        }
    }

    fn conversation(&self) -> MutexGuard<'_, Conversation> {
        lock(&self.conversation)
    }

    fn client_for(&self, connection: Connection) -> Arc<Client> {
        let mut client = lock(&self.client);
        match client
            .as_ref()
            .filter(|client| *client.connection() == connection)
        {
            Some(client) => client.clone(),
            None => client.insert(Arc::new(Client::new(connection))).clone(),
        }
    }

    pub fn settings(&self) -> Value {
        json!({
            "mode": self.connections.mode(),
            "custom": self.connections.custom(),
            "hasApiKey": self.connections.has_api_key(),
            "historyProtected": true,
            "sources": library().sources,
        })
    }

    pub fn configure(&self, configuration: &Value) -> Result<Value> {
        self.connections.save(configuration)?;
        self.conversation().reset();
        Ok(self.settings())
    }

    pub async fn check(&self, draft: &Value) -> Result<Health> {
        let client = Client::new(self.connections.draft(draft)?);
        let health = client.health().await?;
        let request = Request {
            messages: &[Message::User(PROBE.to_owned())],
            format: Format::Text,
            max_tokens: PROBE_TOKENS,
            temperature: None,
        };
        let turn = client.turn(&request, &|_| {}).await?;
        if turn.content.is_empty() {
            return Err(Error::new(t("aiEmptyModel")));
        }
        Ok(health)
    }

    pub async fn ping(&self) -> Result<Value> {
        if !self.connections.is_configured() {
            return Ok(json!({ "state": "idle", "model": "" }));
        }
        let client = self.client_for(self.connections.current()?);
        let health = client.health().await?;
        let is_degraded = !health.listed || health.latency_ms > SLOW_REPLY_MS;
        Ok(json!({
            "state": if is_degraded { "degraded" } else { "ready" },
            "model": health.model,
            "latencyMs": health.latency_ms,
        }))
    }

    pub async fn ask(&self, question: &Question, listener: Listener<'_>) -> Result<Reply> {
        let session = self.uneti.session.capture();
        let stop = {
            let mut conversation = self.conversation();
            conversation.follow_session(session.generation());
            conversation
                .start()
                .ok_or_else(|| Error::new(t("aiBusy")))?
        };
        let result = tokio::select! {
            () = stop.cancelled() => Err(Error::new(t("aiStopped"))),
            () = session.cancelled() => Err(Error::SessionChanged),
            result = self.answer(question, &session, listener) => result,
        };
        self.conversation().finish(&stop);
        result
    }

    async fn answer(
        &self,
        question: &Question,
        session: &Snapshot,
        listener: Listener<'_>,
    ) -> Result<Reply> {
        if !question.share_data {
            self.conversation().forget();
            return Ok(self.reply(answer_without_records(&question.message)));
        }
        let client = self.client_for(self.connections.current()?);
        let uneti = self.uneti.clone();
        let records = spawn_blocking(move || load_records(&uneti)).await?;
        let (history, previous) = {
            let conversation = self.conversation();
            (conversation.history.clone(), conversation.previous.clone())
        };
        let inquiry = Inquiry {
            question: &question.message,
            view: question.view,
            history: &history,
            previous: previous.as_ref(),
            records: Arc::new(records),
            now: Moment::now(),
        };
        let answer = agent::answer(&client, inquiry, listener).await;
        if answer.intent != Intent::OutOfScope {
            self.remember(&answer, session).await?;
        }
        Ok(self.reply(answer))
    }

    fn reply(&self, answer: Answer) -> Reply {
        Reply {
            answer,
            thread_id: self.conversation().thread.clone(),
        }
    }

    async fn remember(&self, answer: &Answer, session: &Snapshot) -> Result<()> {
        let thread = {
            let mut conversation = self.conversation();
            conversation.remember(answer);
            conversation.thread.clone()
        };
        let Some(owner) = self.uneti.account.student_id()? else {
            return Ok(());
        };
        let (chats, answer, session) = (self.chats.clone(), answer.clone(), session.clone());
        let saved = spawn_blocking(move || {
            chats.append(&owner, thread.as_deref(), &answer, || {
                session.ensure_active()
            })
        })
        .await?;
        match saved {
            Ok(thread) => self.conversation().thread = Some(thread),
            Err(error) => logger::warn(format!("[ai] the chat was not saved: {error}")),
        }
        Ok(())
    }

    pub fn stop(&self) {
        self.conversation().stop();
    }

    pub fn start_over(&self) {
        self.conversation().reset();
    }

    fn owner(&self) -> Result<Option<String>> {
        self.uneti.account.student_id()
    }

    pub fn threads(&self) -> Result<Vec<ThreadSummary>> {
        Ok(self
            .owner()?
            .map(|owner| self.chats.list(&owner))
            .unwrap_or_default())
    }

    pub fn open_thread(&self, id: &str) -> Result<Option<Thread>> {
        let session = self.uneti.session.capture();
        let Some(owner) = self.owner()? else {
            return Ok(None);
        };
        let thread = self.chats.thread(&owner, id)?;
        if let Some(thread) = &thread {
            let mut conversation = self.conversation();
            conversation.follow_session(session.generation());
            conversation.resume(thread);
        }
        Ok(thread)
    }

    pub fn delete_thread(&self, id: &str) -> Result<bool> {
        let Some(owner) = self.owner()? else {
            return Ok(false);
        };
        let is_deleted = self.chats.delete(&owner, id)?;
        let mut conversation = self.conversation();
        if is_deleted && conversation.thread.as_deref() == Some(id) {
            conversation.reset();
        }
        Ok(is_deleted)
    }

    pub fn delete_all_threads(&self) -> Result<()> {
        self.start_over();
        match self.owner()? {
            Some(owner) => self.chats.clear(&owner),
            None => Ok(()),
        }
    }

    pub fn erase(&self) -> Result<()> {
        *lock(&self.client) = None;
        [self.delete_all_threads(), self.connections.forget_api_key()]
            .into_iter()
            .collect()
    }
}
