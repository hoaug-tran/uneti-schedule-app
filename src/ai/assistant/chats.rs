use std::{
    path::PathBuf,
    sync::{Mutex, MutexGuard, PoisonError},
};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};

use crate::{
    ai::{
        agent::{Answer, Intent, Previous},
        limits::ANSWER_CHARS,
        text::single_spaced,
    },
    core::{
        date,
        error::{Error, Result},
        js::{utf16_len, utf16_prefix},
        logger,
    },
    storage::{
        json_file::{self, Backup},
        secret,
    },
};

const OWNER_SALT: &str = "uneti-ai-chat:";
const OWNER_HASH_BYTES: usize = 16;
const MAX_THREADS: usize = 30;
const MAX_MESSAGES: usize = 60;
const MAX_TITLE_CHARS: usize = 80;
const MAX_FACTS: usize = 15;
const MAX_FACT_CHARS: usize = 400;
const ELLIPSIS: &str = "...";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    User,
    Assistant,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub role: Role,
    pub content: String,
    #[serde(default)]
    pub timestamp: i64,
    pub intent: Option<Intent>,
    #[serde(default)]
    pub facts: Vec<String>,
    #[serde(default)]
    pub sources: Vec<Value>,
    pub updated_at: Option<i64>,
    pub notice: Option<String>,
    pub model: Option<String>,
    pub verified: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Thread {
    pub id: String,
    pub title: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub messages: Vec<ChatMessage>,
    #[serde(default, rename = "entities")]
    pub previous: Previous,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadSummary {
    pub id: String,
    pub title: String,
    pub updated_at: i64,
    pub message_count: usize,
}

impl ChatMessage {
    fn question(text: &str, now: i64) -> Self {
        Self {
            role: Role::User,
            content: text.to_owned(),
            timestamp: now,
            intent: None,
            facts: Vec::new(),
            sources: Vec::new(),
            updated_at: None,
            notice: None,
            model: None,
            verified: None,
        }
    }

    fn answer(answer: &Answer, now: i64) -> Self {
        Self {
            role: Role::Assistant,
            content: utf16_prefix(&answer.text, ANSWER_CHARS).to_owned(),
            timestamp: now,
            intent: Some(answer.intent),
            facts: answer
                .facts
                .iter()
                .take(MAX_FACTS)
                .map(|fact| utf16_prefix(fact, MAX_FACT_CHARS).to_owned())
                .collect(),
            sources: answer.sources.iter().map(without_text).collect(),
            updated_at: answer.updated_at,
            notice: answer.notice.clone(),
            model: answer.model.clone(),
            verified: Some(answer.verified),
        }
    }
}

fn without_text(source: &Value) -> Value {
    ["id", "title", "page", "url", "scope"]
        .into_iter()
        .map(|key| (key.to_owned(), source[key].clone()))
        .collect::<Map<_, _>>()
        .into()
}

fn title_of(question: &str) -> String {
    let title = single_spaced(question);
    if utf16_len(&title) <= MAX_TITLE_CHARS {
        return title;
    }
    let start = utf16_prefix(&title, MAX_TITLE_CHARS - ELLIPSIS.len());
    format!("{start}{ELLIPSIS}")
}

fn key_of(owner: &str) -> String {
    Sha256::digest(format!("{OWNER_SALT}{owner}"))
        .iter()
        .take(OWNER_HASH_BYTES)
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

pub struct ChatStore {
    path: PathBuf,
    changing: Mutex<()>,
}

impl ChatStore {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            changing: Mutex::default(),
        }
    }

    fn owners(&self) -> Result<Map<String, Value>> {
        Ok(match json_file::read(&self.path, Backup::None)? {
            Some(Value::Object(owners)) => owners,
            _ => Map::new(),
        })
    }

    fn threads(&self, owner: &str) -> Result<Vec<Thread>> {
        let owners = self.owners()?;
        let Some(sealed) = owners.get(&key_of(owner)) else {
            return Ok(Vec::new());
        };
        let sealed = sealed
            .as_str()
            .ok_or_else(|| Error::new("Chats are damaged"))?;
        let threads: Vec<Value> = serde_json::from_str(&secret::decrypt(sealed)?)?;
        Ok(threads
            .into_iter()
            .filter_map(|thread| serde_json::from_value(thread).ok())
            .collect())
    }

    fn lock(&self) -> MutexGuard<'_, ()> {
        self.changing.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn save(&self, owner: &str, threads: &[Thread], guard: impl Fn() -> Result<()>) -> Result<()> {
        let mut owners = self.owners()?;
        let key = key_of(owner);
        if threads.is_empty() {
            owners.shift_remove(&key);
        } else {
            let sealed = secret::encrypt(&serde_json::to_string(threads)?)?;
            owners.insert(key, sealed.into());
        }
        if owners.is_empty() {
            return json_file::erase(&self.path);
        }
        json_file::write(&self.path, &owners.into(), Backup::None, guard)
    }

    pub fn list(&self, owner: &str) -> Vec<ThreadSummary> {
        let mut threads: Vec<ThreadSummary> = self
            .threads(owner)
            .unwrap_or_else(|error| {
                logger::warn(format!("[ai] chats could not be read: {error}"));
                Vec::new()
            })
            .into_iter()
            .map(|thread| ThreadSummary {
                id: thread.id,
                title: thread.title,
                updated_at: thread.updated_at,
                message_count: thread.messages.len(),
            })
            .collect();
        threads.sort_by_key(|thread| std::cmp::Reverse(thread.updated_at));
        threads
    }

    pub fn thread(&self, owner: &str, id: &str) -> Result<Option<Thread>> {
        let threads = self.threads(owner)?;
        Ok(threads.into_iter().find(|thread| thread.id == id))
    }

    pub fn append(
        &self,
        owner: &str,
        id: Option<&str>,
        answer: &Answer,
        guard: impl Fn() -> Result<()>,
    ) -> Result<String> {
        let _changing = self.lock();
        let mut threads = self.threads(owner)?;
        let now = date::now_ms();
        let known = threads
            .iter()
            .position(|thread| Some(thread.id.as_str()) == id);
        let mut thread = match known {
            Some(index) => threads.remove(index),
            None => Thread {
                id: id.map_or_else(|| format!("chat_{now}"), str::to_owned),
                title: title_of(&answer.question),
                created_at: now,
                updated_at: now,
                messages: Vec::new(),
                previous: Previous::default(),
            },
        };
        thread.updated_at = now;
        thread
            .messages
            .push(ChatMessage::question(&answer.question, now));
        thread.messages.push(ChatMessage::answer(answer, now));
        let extra = thread.messages.len().saturating_sub(MAX_MESSAGES);
        thread.messages.drain(..extra);
        thread.previous = answer.as_previous();
        let id = thread.id.clone();
        threads.insert(0, thread);
        threads.truncate(MAX_THREADS);
        self.save(owner, &threads, guard)?;
        Ok(id)
    }

    pub fn delete(&self, owner: &str, id: &str) -> Result<bool> {
        let _changing = self.lock();
        let mut threads = self.threads(owner)?;
        let count = threads.len();
        threads.retain(|thread| thread.id != id);
        if threads.len() == count {
            return Ok(false);
        }
        self.save(owner, &threads, || Ok(()))?;
        Ok(true)
    }

    pub fn clear(&self, owner: &str) -> Result<()> {
        let _changing = self.lock();
        self.save(owner, &[], || Ok(()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::TempDir;

    const OWNER: &str = "student-1";

    fn always() -> Result<()> {
        Ok(())
    }

    fn answer(question: &str, text: &str) -> Answer {
        Answer {
            question: question.into(),
            text: text.into(),
            verified: true,
            ..Answer::default()
        }
    }

    #[test]
    fn keeps_chats_encrypted_and_separate_for_each_student() {
        let dir = TempDir::new();
        let store = ChatStore::new(dir.path().join("chats.json"));
        let id = store
            .append(OWNER, None, &answer("Mai học gì?", "Toán"), always)
            .unwrap();
        store
            .append(OWNER, Some(&id), &answer("Phòng nào?", "A1"), always)
            .unwrap();

        let saved = std::fs::read_to_string(dir.path().join("chats.json")).unwrap();
        assert!(!saved.contains("Toán") && !saved.contains(OWNER));
        let thread = store.thread(OWNER, &id).unwrap().unwrap();
        assert_eq!(thread.title, "Mai học gì?");
        assert_eq!(thread.messages.len(), 4);
        assert_eq!(thread.previous.question, "Phòng nào?");
        assert!(store.list("student-2").is_empty());

        store
            .append("student-2", None, &answer("GPA?", "3.2"), always)
            .unwrap();
        store.clear(OWNER).unwrap();
        assert!(store.list(OWNER).is_empty());
        assert_eq!(store.list("student-2").len(), 1);
        store.clear("student-2").unwrap();
        assert!(!dir.path().join("chats.json").exists());
    }

    #[test]
    fn limits_what_is_kept() {
        let dir = TempDir::new();
        let store = ChatStore::new(dir.path().join("chats.json"));
        for index in 0..MAX_THREADS + 2 {
            let id = format!("chat_{index}");
            store
                .append(OWNER, Some(&id), &answer("Hỏi", "Đáp"), always)
                .unwrap();
        }
        assert_eq!(store.list(OWNER).len(), MAX_THREADS);
        for _ in 0..MAX_MESSAGES {
            store
                .append(OWNER, Some("chat_9"), &answer("Hỏi", "Đáp"), always)
                .unwrap();
        }
        let thread = store.thread(OWNER, "chat_9").unwrap().unwrap();
        assert_eq!(thread.messages.len(), MAX_MESSAGES);
        assert!(store.delete(OWNER, "chat_9").unwrap());
        assert!(!store.delete(OWNER, "chat_9").unwrap());
        assert_eq!(utf16_len(&title_of(&"dài ".repeat(50))), MAX_TITLE_CHARS);
    }

    #[test]
    fn does_not_save_after_the_session_ends() {
        let dir = TempDir::new();
        let store = ChatStore::new(dir.path().join("chats.json"));
        let saved = store.append(OWNER, None, &answer("Hỏi", "Đáp"), || {
            Err(Error::SessionChanged)
        });
        assert_eq!(saved, Err(Error::SessionChanged));
        assert!(store.list(OWNER).is_empty());
    }

    #[test]
    fn never_overwrites_chats_it_cannot_read() {
        let dir = TempDir::new();
        let path = dir.path().join("chats.json");
        let damaged = serde_json::json!({ key_of(OWNER): "v2:AAAA" }).to_string();
        std::fs::write(&path, &damaged).unwrap();
        let store = ChatStore::new(path.clone());
        assert!(
            store
                .append(OWNER, None, &answer("Hỏi", "Đáp"), always)
                .is_err()
        );
        assert_eq!(std::fs::read_to_string(path).unwrap(), damaged);
    }
}
