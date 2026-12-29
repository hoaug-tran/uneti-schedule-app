mod compose;
mod evidence;
mod gather;
mod language;
mod plan;
mod prompt;
mod required;
mod snapshot;
mod topic;

use std::{collections::HashSet, sync::Arc};

use serde::Serialize;
use serde_json::Value;

use self::{
    evidence::Evidence,
    gather::{Gathered, requests_for},
};
pub use self::{
    language::clean_text,
    prompt::View,
    topic::{Intent, Previous, Topic},
};
#[cfg(test)]
pub use self::{language::language_of, required::required_calls};
use super::{
    client::{Client, Message},
    knowledge::best_match,
    progress::{Listener, Phase, Update},
    router::{self, is_thanks},
    rules::is_injection,
    text::fold,
    tools::{Moment, Records},
};
use crate::core::{
    error::Error,
    i18n::{self, Lang, t},
    js::RegexExt,
};

const ANSWER_TOKENS: u32 = 512;
const PLAN_TEMPERATURE: f64 = 0.0;
const RECENT_MESSAGES: usize = 4;

pub struct Inquiry<'a> {
    pub question: &'a str,
    pub view: View,
    pub history: &'a [Message],
    pub previous: Option<&'a Previous>,
    pub records: Arc<Records>,
    pub now: Moment,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Answer {
    pub question: String,
    pub text: String,
    pub facts: Vec<String>,
    pub sources: Vec<Value>,
    pub updated_at: Option<i64>,
    pub warning: Option<String>,
    pub notice: Option<String>,
    pub intent: Intent,
    pub verified: bool,
    pub model: Option<String>,
    #[serde(skip)]
    pub topic: Topic,
}

impl Answer {
    pub fn as_previous(&self) -> Previous {
        Previous {
            question: self.question.clone(),
            topic: self.topic.clone(),
        }
    }

    fn cleaned(mut self) -> Self {
        self.text = clean_text(&self.text);
        self.facts = self.facts.iter().map(|fact| clean_text(fact)).collect();
        self
    }
}

pub async fn answer(client: &Client, inquiry: Inquiry<'_>, listener: Listener<'_>) -> Answer {
    let listener = |update| {
        listener(match update {
            Update::Text(text) => Update::Text(clean_text(&text)),
            other => other,
        });
    };
    Agent::new(client, inquiry, &listener)
        .answer()
        .await
        .cleaned()
}

struct Agent<'a> {
    client: &'a Client,
    inquiry: Inquiry<'a>,
    listener: Listener<'a>,
    lang: Lang,
    ambient: String,
    rule_score: f64,
    is_personal: bool,
    evidence: Evidence,
    asked: HashSet<String>,
    refused_tool: bool,
}

impl<'a> Agent<'a> {
    fn new(client: &'a Client, inquiry: Inquiry<'a>, listener: Listener<'a>) -> Self {
        let question = inquiry.question;
        let lang = language::language_of(question, i18n::lang());
        Self {
            ambient: prompt::ambient(
                question,
                inquiry.view,
                inquiry.previous,
                inquiry.now.local,
                lang,
            ),
            rule_score: best_match(question).map_or(0.0, |best| best.score),
            is_personal: required::personal_words().test(&fold(question)),
            client,
            inquiry,
            listener,
            lang,
            evidence: Evidence::default(),
            asked: HashSet::new(),
            refused_tool: false,
        }
    }

    fn report(&self, phase: Phase) {
        (self.listener)(Update::Phase(phase));
    }

    async fn answer(mut self) -> Answer {
        self.report(Phase::Understanding);
        let question = self.inquiry.question;
        if is_thanks(question) {
            return self.reply(Intent::Greeting, t("aiThanks"));
        }
        if is_injection(question) {
            return self.reply(Intent::OutOfScope, t("aiOutOfScope"));
        }
        let route = router::route(question, &self.inquiry.records, self.inquiry.now.local);
        let gathered = match &route {
            Some(route) => {
                self.execute(requests_for(route.calls()))
                    .await
                    .map(|_| Gathered::Evidence {
                        draft: String::new(),
                    })
            }
            None => self.gather().await,
        };
        let draft = match gathered {
            Ok(Gathered::Evidence { draft }) => draft,
            Ok(Gathered::Reply(intent, text)) => return self.reply(intent, text),
            Err(error) => return self.interrupted(&error),
        };
        if self.refused_tool && self.evidence.runs.is_empty() {
            return Answer {
                verified: false,
                ..self.reply(Intent::Clarify, t("aiClarifyRequest"))
            };
        }
        if self.evidence.has_only_empty_searches() {
            let text = t("aiNoRegulation");
            (self.listener)(Update::Text(text.clone()));
            return self.reply(Intent::Policy, text);
        }
        self.compose(route.as_ref(), draft).await
    }

    fn reply(&self, intent: Intent, text: String) -> Answer {
        Answer {
            question: self.inquiry.question.to_owned(),
            text,
            intent,
            verified: true,
            topic: self.evidence.topic.clone(),
            ..Answer::default()
        }
    }

    fn with_evidence(&self, only_source: Option<&str>) -> Answer {
        Answer {
            question: self.inquiry.question.to_owned(),
            facts: self.evidence.main_facts(),
            sources: self.evidence.main_sources(only_source),
            updated_at: self.evidence.updated_at,
            notice: self.evidence.notice(),
            intent: Intent::of_all(&self.evidence.runs),
            topic: self.evidence.topic.clone(),
            ..Answer::default()
        }
    }

    fn interrupted(&self, error: &Error) -> Answer {
        let answer = self.with_evidence(None);
        let key = if answer.facts.is_empty() {
            "aiNoContext"
        } else {
            "aiFallback"
        };
        Answer {
            text: t(key),
            warning: Some(error.to_string()),
            ..answer
        }
    }

    fn messages(&self, system: String, history: &[Message], question: String) -> Vec<Message> {
        let mut messages = vec![Message::System(system)];
        messages.extend_from_slice(history);
        messages.push(Message::User(question));
        messages
    }

    fn recent_history(&self) -> &'a [Message] {
        let history = self.inquiry.history;
        &history[history.len().saturating_sub(RECENT_MESSAGES)..]
    }
}
