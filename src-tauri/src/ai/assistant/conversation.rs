use tokio_util::sync::CancellationToken;

use super::chats::{Role, Thread};
use crate::{
    ai::{
        agent::{Answer, Previous},
        client::Message,
        limits::{HISTORY_CHARS, HISTORY_MESSAGES, HISTORY_REPLY_CHARS},
    },
    core::js::{utf16_len, utf16_prefix},
};

#[derive(Default)]
pub struct Conversation {
    pub thread: Option<String>,
    pub history: Vec<Message>,
    pub previous: Option<Previous>,
    generation: u64,
    running: Option<CancellationToken>,
}

fn shortened(text: &str) -> String {
    utf16_prefix(text, HISTORY_REPLY_CHARS).to_owned()
}

impl Conversation {
    pub fn follow_session(&mut self, generation: u64) {
        if self.generation != generation {
            self.reset();
            self.generation = generation;
        }
    }

    pub fn start(&mut self) -> Option<CancellationToken> {
        if self.running.is_some() {
            return None;
        }
        Some(self.running.insert(CancellationToken::new()).clone())
    }

    pub fn finish(&mut self, request: &CancellationToken) {
        if !request.is_cancelled() {
            self.running = None;
        }
    }

    pub fn stop(&mut self) {
        if let Some(request) = self.running.take() {
            request.cancel();
        }
    }

    pub fn reset(&mut self) {
        self.stop();
        *self = Self {
            generation: self.generation,
            ..Self::default()
        };
    }

    pub fn forget(&mut self) {
        self.previous = None;
        self.history.clear();
    }

    pub fn remember(&mut self, answer: &Answer) {
        self.previous = Some(answer.as_previous());
        self.history.push(Message::User(answer.question.clone()));
        self.history
            .push(Message::assistant(shortened(&answer.text)));
        while self.is_too_long() {
            self.history.drain(..2);
        }
    }

    fn is_too_long(&self) -> bool {
        let size: usize = self
            .history
            .iter()
            .map(|message| utf16_len(message.content()))
            .sum();
        self.history.len() > HISTORY_MESSAGES || size > HISTORY_CHARS
    }

    pub fn resume(&mut self, thread: &Thread) {
        self.reset();
        self.thread = Some(thread.id.clone());
        let recent = thread.messages.len().saturating_sub(HISTORY_MESSAGES);
        self.history = thread.messages[recent..]
            .iter()
            .map(|message| match message.role {
                Role::User => Message::User(shortened(&message.content)),
                Role::Assistant => Message::assistant(shortened(&message.content)),
            })
            .collect();
        let previous = &thread.previous;
        self.previous = (!previous.question.is_empty()).then(|| previous.clone());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answer(text: String) -> Answer {
        Answer {
            question: "Hỏi".into(),
            text,
            ..Answer::default()
        }
    }

    #[test]
    fn keeps_a_short_history() {
        let mut conversation = Conversation::default();
        for _ in 0..HISTORY_MESSAGES {
            conversation.remember(&answer("Đáp".into()));
        }
        assert_eq!(conversation.history.len(), HISTORY_MESSAGES);
        for _ in 0..HISTORY_MESSAGES {
            conversation.remember(&answer("x".repeat(HISTORY_REPLY_CHARS * 2)));
        }
        let size: usize = conversation
            .history
            .iter()
            .map(|message| message.content().len())
            .sum();
        assert!(size <= HISTORY_CHARS);
    }

    #[test]
    fn answers_one_question_at_a_time() {
        let mut conversation = Conversation::default();
        let first = conversation.start().unwrap();
        assert!(conversation.start().is_none());
        conversation.stop();
        assert!(first.is_cancelled());
        let second = conversation.start().unwrap();
        conversation.finish(&first);
        assert!(conversation.start().is_none());
        conversation.finish(&second);
        assert!(conversation.start().is_some());
    }

    #[test]
    fn forgets_everything_when_the_session_changes() {
        let mut conversation = Conversation::default();
        conversation.remember(&answer("Đáp".into()));
        conversation.follow_session(0);
        assert!(conversation.previous.is_some());
        conversation.follow_session(1);
        assert!(conversation.previous.is_none() && conversation.history.is_empty());
    }
}
