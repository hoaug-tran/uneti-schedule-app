use serde_json::Value;

use super::{
    ANSWER_TOKENS, Agent, Answer, Intent, PLAN_TEMPERATURE, language::has_foreign_script, prompt,
    snapshot,
};
use crate::{
    ai::{
        answers::{bulleted, direct::direct_answer},
        client::{Format, Request},
        progress::{Phase, Update},
        router::Route,
        tools::{Run, Tool},
        verifier::unsupported_claims,
    },
    core::{
        date::ymd,
        error::{Error, Result},
        i18n::t,
        js,
    },
};

const ANSWER_TEMPERATURE: f64 = 0.15;
const MAX_FALLBACK_FACTS: usize = 12;

struct Problem {
    message: String,
    claims: Vec<String>,
}

impl Problem {
    fn new(key: &str) -> Self {
        Self {
            message: t(key),
            claims: Vec::new(),
        }
    }

    fn describe(&self) -> String {
        if self.claims.is_empty() {
            self.message.clone()
        } else {
            format!("{}: {}", self.message, self.claims.join(", "))
        }
    }
}

impl Agent<'_> {
    pub(super) async fn compose(self, route: Option<&Route>, draft: String) -> Answer {
        let answer = self.with_evidence(route.and_then(|route| route.source));
        let mut topic = answer.topic.clone();
        topic.intent.get_or_insert(answer.intent);
        let answer = Answer { topic, ..answer };
        if let Some(text) = self.known_answer(route) {
            (self.listener)(Update::Text(text.clone()));
            return Answer {
                text,
                verified: true,
                ..answer
            };
        }
        match self.write(&answer, draft).await {
            Ok(text) => {
                if !answer.facts.is_empty() {
                    (self.listener)(Update::Text(text.clone()));
                }
                Answer {
                    text,
                    verified: true,
                    model: Some(self.client.connection().model.clone()),
                    ..answer
                }
            }
            Err(error) => Answer {
                text: self.fallback_text(&answer.sources),
                warning: Some(error.to_string()),
                ..answer
            },
        }
    }

    fn known_answer(&self, route: Option<&Route>) -> Option<String> {
        if self.lang.is_en() {
            return None;
        }
        route
            .and_then(|route| {
                let results: Option<Vec<Value>> = route
                    .calls()
                    .map(|call| self.evidence.result_of(call).cloned())
                    .collect();
                route.render(&results?)
            })
            .filter(|text| !text.is_empty())
            .or_else(|| direct_answer(self.inquiry.question, &self.evidence.runs))
    }

    fn snapshot(&self) -> Option<String> {
        let runs = &self.evidence.runs;
        let is_needed = if runs.is_empty() {
            self.inquiry
                .previous
                .and_then(|previous| previous.topic.intent)
                .is_some_and(Intent::needs_records)
        } else {
            runs.iter().any(|run| {
                !matches!(
                    run.tool(),
                    Tool::Schedule | Tool::Exams | Tool::Attendance | Tool::Regulations
                )
            })
        };
        is_needed
            .then(|| snapshot::describe(&self.inquiry.records).ok().flatten())
            .flatten()
    }

    async fn write(&self, answer: &Answer, draft: String) -> Result<String> {
        let snapshot = self.snapshot();
        let system = prompt::system(&self.ambient);
        let draft = if draft.is_empty() {
            self.draft(answer, &system, snapshot.as_deref()).await?
        } else {
            draft
        };
        let known = self.known_text(answer, snapshot.as_deref());
        let Err(problem) = check(&draft, answer, &known) else {
            return Ok(draft.trim().to_owned());
        };
        if !answer.facts.is_empty() {
            let corrected = self.corrected(answer, &system, &draft, &problem).await?;
            if check(&corrected, answer, &known).is_ok() {
                return Ok(corrected);
            }
        }
        Err(Error::new(problem.message))
    }

    async fn draft(&self, answer: &Answer, system: &str, snapshot: Option<&str>) -> Result<String> {
        self.report(Phase::Synthesizing);
        let messages = self.messages(
            prompt::writer(system, snapshot, self.lang),
            self.inquiry.history,
            prompt::question_with_evidence(self.inquiry.question, &self.evidence, &answer.sources),
        );
        let request = Request {
            messages: &messages,
            format: Format::Stream,
            max_tokens: ANSWER_TOKENS,
            temperature: Some(ANSWER_TEMPERATURE),
        };
        let must_be_checked = !answer.facts.is_empty();
        let listener = |update| match update {
            Update::Text(_) if must_be_checked => {}
            update => (self.listener)(update),
        };
        Ok(self.client.turn(&request, &listener).await?.content)
    }

    async fn corrected(
        &self,
        answer: &Answer,
        system: &str,
        draft: &str,
        problem: &Problem,
    ) -> Result<String> {
        let messages = self.messages(
            prompt::correction(system, &problem.describe(), self.lang),
            &[],
            prompt::question_with_draft(self.inquiry.question, &answer.facts, draft),
        );
        let request = Request {
            messages: &messages,
            format: Format::Text,
            max_tokens: ANSWER_TOKENS,
            temperature: Some(PLAN_TEMPERATURE),
        };
        Ok(self.client.turn(&request, self.listener).await?.content)
    }

    fn known_text(&self, answer: &Answer, snapshot: Option<&str>) -> String {
        let previous = self
            .inquiry
            .previous
            .map(|previous| previous.question.as_str());
        let mut parts = vec![
            self.inquiry.question.to_owned(),
            previous.unwrap_or_default().to_owned(),
            ymd(self.inquiry.now.local.date()),
            snapshot.unwrap_or_default().to_owned(),
        ];
        parts.extend(
            self.recent_history()
                .iter()
                .map(|message| message.content().to_owned()),
        );
        parts.extend(answer.facts.iter().cloned());
        parts.extend(self.evidence.runs.iter().map(|run| run.result.to_string()));
        parts.extend(answer.sources.iter().map(|source| {
            ["title", "text", "page"]
                .map(|key| js::text_or_empty(&source[key]))
                .join(" ")
        }));
        parts.join(" ")
    }

    fn fallback_text(&self, sources: &[Value]) -> String {
        let facts: Vec<String> = self
            .evidence
            .runs
            .iter()
            .filter(|run| run.tool() != Tool::Regulations)
            .flat_map(Run::facts)
            .take(MAX_FALLBACK_FACTS)
            .collect();
        match (facts.is_empty(), sources.first()) {
            (true, None) => t("aiNoContext"),
            _ if self.lang.is_en() => t("aiFallback"),
            (true, Some(source)) => {
                format!(
                    "{}: {}",
                    js::text(&source["title"]),
                    js::text(&source["text"])
                )
            }
            (false, _) => bulleted("", facts).trim_start().to_owned(),
        }
    }
}

fn check(text: &str, answer: &Answer, known: &str) -> Result<(), Problem> {
    if text.trim().is_empty() {
        return Err(Problem::new("aiEmptyModel"));
    }
    if has_foreign_script(text) {
        return Err(Problem::new("aiWrongLanguage"));
    }
    if answer.facts.is_empty() {
        return Ok(());
    }
    let claims = unsupported_claims(text, known);
    if claims.is_empty() {
        Ok(())
    } else {
        Err(Problem {
            claims,
            ..Problem::new("aiUnsupportedNumber")
        })
    }
}
