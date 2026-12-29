use std::sync::Arc;

use gpui::SharedString;
use serde_json::Value;

use super::markdown::{self, Block};
use crate::{
    ai::{self, ChatMessage, Intent, Phase, Role, Thread, Update},
    core::{error::Error, i18n::t_with, js},
};

const SHOWN_FACTS: usize = 2;
const THINKING: [&str; 3] = ["aiThinkStep1", "aiThinkStep2", "aiThinkStep3"];

pub struct Entry {
    pub id: usize,
    pub content: Content,
}

pub enum Content {
    Question(SharedString),
    Answer(Arc<Answer>),
    Stopped,
    Failed {
        question: SharedString,
        error: SharedString,
    },
}

impl Content {
    pub fn failed(question: SharedString, error: &Error) -> Self {
        Self::Failed {
            question,
            error: error.to_string().into(),
        }
    }

    pub fn of_thread(thread: &Thread) -> Vec<Self> {
        thread
            .messages
            .iter()
            .map(|message| match message.role {
                Role::User => Self::Question(message.content.clone().into()),
                Role::Assistant => Self::Answer(Answer::of_message(message).into()),
            })
            .collect()
    }
}

#[derive(Clone)]
pub struct Pending {
    pub label: &'static str,
    pub draft: Vec<Block>,
    text: String,
    step: usize,
}

impl Default for Pending {
    fn default() -> Self {
        Self {
            label: "aiSending",
            draft: Vec::new(),
            text: String::new(),
            step: 0,
        }
    }
}

impl Pending {
    pub fn follow(&mut self, update: Update) {
        match update {
            Update::Phase(phase) => self.label = label_of(phase),
            Update::Text(text) => {
                self.label = label_of(Phase::Generating);
                self.text.push_str(&text);
                self.draft = markdown::parse(&self.text);
            }
        }
    }

    pub fn wait(&mut self) -> bool {
        if !self.draft.is_empty() {
            return false;
        }
        self.step = (self.step + 1) % THINKING.len();
        self.label = THINKING[self.step];
        true
    }
}

fn label_of(phase: Phase) -> &'static str {
    match phase {
        Phase::Understanding => "aiUnderstanding",
        Phase::Connecting => "aiConnecting",
        Phase::Queued => "aiQueued",
        Phase::Processing => "aiProcessing",
        Phase::Generating => "aiGenerating",
        Phase::Retrieving => "aiRetrieving",
        Phase::Simulating => "aiSimulating",
        Phase::CheckingSchedule => "aiCheckingSchedule",
        Phase::Context => "aiContext",
        Phase::Synthesizing => "aiSynthesizing",
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Source {
    pub title: SharedString,
    pub url: SharedString,
    page: Option<f64>,
    scope: String,
}

impl Source {
    pub fn of(source: &Value) -> Self {
        let text = |key: &str| js::text_or_empty(&source[key]);
        Self {
            title: text("title").into(),
            url: text("url").into(),
            page: source["page"].as_f64(),
            scope: text("scope"),
        }
    }

    pub fn place(&self) -> String {
        match self.page {
            Some(page) => t_with(
                "aiSourcePage",
                &[
                    ("page", &js::num(page)),
                    ("scope", &self.scope.as_str().into()),
                ],
            ),
            None => self.scope.clone(),
        }
    }
}

#[derive(Debug, Default, PartialEq)]
pub struct Answer {
    pub text: SharedString,
    pub blocks: Vec<Block>,
    pub facts: Vec<SharedString>,
    pub sources: Vec<Source>,
    pub notice: Option<SharedString>,
    pub retry: Option<Retry>,
}

#[derive(Debug, PartialEq)]
pub struct Retry {
    pub question: SharedString,
    pub reason: SharedString,
}

fn shown_facts(
    facts: &[String],
    intent: Intent,
    is_written: bool,
    is_verified: bool,
) -> Vec<SharedString> {
    if intent == Intent::Policy || is_written || is_verified {
        return Vec::new();
    }
    facts
        .iter()
        .take(SHOWN_FACTS)
        .map(|fact| fact.clone().into())
        .collect()
}

impl Answer {
    pub fn of(answer: &ai::Answer) -> Self {
        let retry = answer
            .warning
            .as_ref()
            .filter(|_| answer.model.is_none())
            .map(|warning| Retry {
                question: answer.question.clone().into(),
                reason: warning.clone().into(),
            });
        Self {
            blocks: markdown::parse(&answer.text),
            text: answer.text.clone().into(),
            facts: shown_facts(
                &answer.facts,
                answer.intent,
                answer.model.is_some(),
                answer.verified,
            ),
            sources: answer.sources.iter().map(Source::of).collect(),
            notice: answer.notice.clone().map(Into::into),
            retry,
        }
    }

    fn of_message(message: &ChatMessage) -> Self {
        Self {
            blocks: markdown::parse(&message.content),
            text: message.content.clone().into(),
            facts: shown_facts(
                &message.facts,
                message.intent.unwrap_or_default(),
                message.model.is_some(),
                message.verified.unwrap_or(true),
            ),
            sources: message.sources.iter().map(Source::of).collect(),
            notice: message.notice.clone().map(Into::into),
            retry: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn answer() -> ai::Answer {
        ai::Answer {
            question: "GPA?".into(),
            text: "**2.75**".into(),
            facts: vec!["a".into(), "b".into(), "c".into()],
            ..ai::Answer::default()
        }
    }

    #[test]
    fn shows_facts_and_a_retry_when_the_model_did_not_answer() {
        let failed = Answer::of(&ai::Answer {
            warning: Some("busy".into()),
            ..answer()
        });
        assert_eq!(failed.facts, ["a", "b"]);
        assert_eq!(failed.retry.unwrap().question, "GPA?");

        let written = Answer::of(&ai::Answer {
            model: Some("qwen".into()),
            warning: Some("busy".into()),
            ..answer()
        });
        assert!(written.facts.is_empty() && written.retry.is_none());

        let verified = Answer::of(&ai::Answer {
            verified: true,
            ..answer()
        });
        assert!(verified.facts.is_empty());
    }

    #[test]
    fn follows_the_phases_then_the_draft() {
        let mut pending = Pending::default();
        pending.follow(Update::Phase(Phase::Context));
        assert_eq!(pending.label, "aiContext");
        assert!(pending.wait());
        assert_eq!(pending.label, "aiThinkStep2");
        pending.follow(Update::Text("GPA >".into()));
        pending.follow(Update::Text("= 3".into()));
        assert_eq!(pending.draft, markdown::parse("GPA >= 3"));
        assert_eq!(pending.label, "aiGenerating");
        assert!(!pending.wait());
    }

    #[test]
    fn names_the_page_of_a_source() {
        let source = Source::of(&json!({ "title": "QĐ 832", "page": 12, "scope": "Điều 25" }));
        assert!(source.place().contains("12") && source.place().contains("Điều 25"));
        assert_eq!(Source::of(&json!({ "scope": "Điều 3" })).place(), "Điều 3");
    }
}
