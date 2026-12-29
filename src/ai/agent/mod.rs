mod evidence;
mod language;
mod plan;
mod prompt;
mod required;
mod snapshot;
mod topic;

use std::{collections::HashSet, sync::Arc};

use serde::Serialize;
use serde_json::{Value, json};
use tauri::async_runtime::spawn_blocking;

use self::{evidence::Evidence, language::has_foreign_script, plan::Plan};
pub use self::{
    language::clean_text,
    prompt::View,
    topic::{Intent, Previous, Topic},
};
#[cfg(test)]
pub use self::{language::language_of, required::required_calls};
use super::{
    answers::{bulleted, direct::direct_answer},
    client::{Client, Format, Message, Request, ToolRequest, Turn, function_tools},
    knowledge::{REGULATION_MATCH_SCORE, best_match},
    progress::{Listener, Phase, Update},
    router::{self, Route, is_thanks},
    rules::is_injection,
    text::fold,
    tools::{self, Call, Context, Moment, Records, Run, Tool},
    verifier::unsupported_claims,
};
use crate::core::{
    date::ymd,
    error::{Error, Result},
    i18n::{self, Lang, t},
    js::{self, RegexExt, regex, shared_json},
};

const CLEAR_RULE_SCORE: f64 = 25.0;
const PLAN_TOKENS: u32 = 512;
const ANSWER_TOKENS: u32 = 512;
const PLAN_TEMPERATURE: f64 = 0.0;
const ANSWER_TEMPERATURE: f64 = 0.15;
const MAX_TOOL_STEPS: usize = 3;
const CALLS_PER_STEP: usize = 4;
const RECENT_MESSAGES: usize = 4;
const MAX_FALLBACK_FACTS: usize = 12;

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

enum Gathered {
    Reply(Intent, String),
    Evidence { draft: String },
}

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

fn is_background(tool: Tool) -> bool {
    matches!(tool, Tool::Summary | Tool::Curriculum | Tool::Debts)
}

fn phase_of(requests: &[ToolRequest]) -> Phase {
    let has = |wanted: &[Tool]| {
        requests
            .iter()
            .filter_map(|request| Tool::parse(&request.name))
            .any(|tool| wanted.contains(&tool))
    };
    if has(&[Tool::Regulations]) {
        Phase::Retrieving
    } else if has(&[Tool::Simulate, Tool::Plan]) {
        Phase::Simulating
    } else if has(&[Tool::Schedule, Tool::Exams]) {
        Phase::CheckingSchedule
    } else {
        Phase::Context
    }
}

fn run_all(calls: Vec<Call>, records: &Records, message: &str, now: Moment) -> Vec<Run> {
    let tools: Vec<Tool> = calls.iter().map(|call| call.tool).collect();
    calls
        .into_iter()
        .map(|call| {
            let context = Context {
                message,
                is_only_call: tools.iter().filter(|tool| **tool == call.tool).count() == 1,
                now,
            };
            let result = tools::run(call.tool, &call.args, records, &context)
                .unwrap_or_else(|error| json!({ "tool": call.tool.name(), "error": error }));
            Run { call, result }
        })
        .collect()
}

fn requests_for<'c>(calls: impl IntoIterator<Item = &'c Call>) -> Vec<ToolRequest> {
    calls
        .into_iter()
        .map(|call| ToolRequest {
            id: String::new(),
            name: call.tool.name().to_owned(),
            args: call.args.clone(),
        })
        .collect()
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

    async fn execute(&mut self, requests: Vec<ToolRequest>) -> Result<Vec<(ToolRequest, Value)>> {
        let mut batch = Vec::new();
        for request in requests.into_iter().take(CALLS_PER_STEP) {
            match Tool::parse(&request.name) {
                None => self.refused_tool = true,
                Some(_) => {
                    let is_new = self
                        .asked
                        .insert(format!("{}:{}", request.name, request.args));
                    if !is_new {
                        continue;
                    }
                }
            }
            batch.push(request);
        }
        if batch.is_empty() {
            return Ok(Vec::new());
        }
        self.report(phase_of(&batch));
        let calls: Vec<Call> = batch
            .iter()
            .filter_map(|request| {
                Some(Call::new(Tool::parse(&request.name)?, request.args.clone()))
            })
            .collect();
        let records = self.inquiry.records.clone();
        let message = self.inquiry.question.to_owned();
        let now = self.inquiry.now;
        let runs = spawn_blocking(move || run_all(calls, &records, &message, now)).await?;
        let mut runs = runs.into_iter();
        Ok(batch
            .into_iter()
            .map(|request| {
                let result = match Tool::parse(&request.name).and_then(|_| runs.next()) {
                    Some(run) => {
                        let result = run.result.clone();
                        self.evidence.add(run);
                        result
                    }
                    None => json!({
                        "error": format!(
                            "Tool \"{}\" is not allowed. Only read-only study tools are permitted.",
                            request.name
                        ),
                    }),
                };
                (request, result)
            })
            .collect())
    }

    fn matches_rule(&self) -> bool {
        self.rule_score >= REGULATION_MATCH_SCORE
    }

    fn is_clearly_a_rule(&self) -> bool {
        self.rule_score >= CLEAR_RULE_SCORE && !self.is_personal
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

    async fn ask_for_plan(&self, messages: &[Message], format: Format<'_>) -> Result<Turn> {
        let request = Request {
            messages,
            format,
            max_tokens: PLAN_TOKENS,
            temperature: Some(PLAN_TEMPERATURE),
        };
        self.client.turn(&request, self.listener).await
    }

    async fn gather(&mut self) -> Result<Gathered> {
        let messages = self.messages(
            prompt::planner(&self.ambient),
            self.recent_history(),
            self.inquiry.question.to_owned(),
        );
        let turn = self.ask_for_plan(&messages, Format::Json).await?;
        let mut draft = String::new();
        if turn.requests.is_empty() {
            let plan = Plan::read(&turn.content);
            if let Some((intent, text)) = self.reply_without_tools(&plan) {
                return Ok(Gathered::Reply(intent, text));
            }
            if !plan.requests.is_empty() {
                let requests = self.relevant(plan.requests);
                self.execute(requests).await?;
            } else if plan.wants_tools() {
                draft = self.let_model_use_tools().await?;
            }
        } else {
            self.execute(turn.requests).await?;
        }
        if !self.refused_tool && self.add_missing_evidence().await? {
            draft.clear();
        }
        Ok(Gathered::Evidence { draft })
    }

    fn reply_without_tools(&self, plan: &Plan) -> Option<(Intent, String)> {
        let question = self.inquiry.question;
        let is_coding = regex!(r"\b(code|python|javascript|sql|java|lap trinh|bai tap)\b")
            .test(&fold(question));
        match plan.action.as_str() {
            "out_of_scope" if is_coding || !self.matches_rule() => {
                Some((Intent::OutOfScope, t("aiOutOfScope")))
            }
            "greeting" => Some((Intent::Greeting, t("aiGreeting"))),
            "clarify" if !self.matches_rule() => {
                let text = plan
                    .clarification
                    .clone()
                    .filter(|text| {
                        !has_foreign_script(text) && unsupported_claims(text, question).is_empty()
                    })
                    .unwrap_or_else(|| t("aiClarifyRequest"));
                Some((Intent::Clarify, text))
            }
            _ => None,
        }
    }

    fn relevant(&self, requests: Vec<ToolRequest>) -> Vec<ToolRequest> {
        let question = self.inquiry.question;
        let today = self.inquiry.now.local.date();
        let is_rule = self.is_clearly_a_rule();
        let has_dates = super::dates::resolve_dates(question, today).is_some();
        let asks_exam = required::asks_exam_dates(question, today);
        requests
            .into_iter()
            .filter(|request| match Tool::parse(&request.name) {
                Some(tool) if is_background(tool) => !is_rule,
                Some(Tool::Schedule) => !is_rule || has_dates,
                Some(Tool::Courses) => !asks_exam || js::truthy(&request.args["query"]),
                _ => true,
            })
            .collect()
    }

    async fn let_model_use_tools(&mut self) -> Result<String> {
        let definitions = function_tools(shared_json!("ai/tools.json"));
        let mut messages = self.messages(
            prompt::system(&self.ambient),
            self.inquiry.history,
            self.inquiry.question.to_owned(),
        );
        for _ in 0..MAX_TOOL_STEPS {
            let turn = self
                .client
                .tool_turn(&messages, &definitions, ANSWER_TOKENS, self.listener)
                .await?;
            let Some(turn) = turn else {
                messages[0] = Message::System(prompt::planner(&self.ambient));
                let schema = Format::Schema(shared_json!("ai/plan-schema.json"));
                let plan = self.ask_for_plan(&messages, schema).await?;
                self.execute(Plan::read(&plan.content).requests).await?;
                break;
            };
            if turn.requests.is_empty() {
                return Ok(turn.content);
            }
            let results = self.execute(turn.requests).await?;
            if results.is_empty() {
                return Ok(turn.content);
            }
            let (requests, answers): (Vec<_>, Vec<_>) = results
                .into_iter()
                .map(|(request, result)| {
                    let answer = Message::Tool {
                        id: request.id.clone(),
                        name: request.name.clone(),
                        content: result.to_string(),
                    };
                    (request, answer)
                })
                .unzip();
            messages.push(Message::Assistant {
                content: turn.content,
                requests,
            });
            messages.extend(answers);
        }
        Ok(String::new())
    }

    async fn add_missing_evidence(&mut self) -> Result<bool> {
        let question = self.inquiry.question;
        let mut missing = required::required_calls(
            question,
            &self.inquiry.records,
            self.inquiry.now.local.date(),
        );
        missing.retain(|call| {
            let is_simulated = call.tool == Tool::Courses && self.evidence.has_run(Tool::Simulate);
            !is_simulated && !self.evidence.has_run(call.tool)
        });
        let mut has_added = !missing.is_empty();
        self.execute(requests_for(&missing)).await?;
        let runs = &self.evidence.runs;
        let lacks_rule = if runs.is_empty() {
            self.matches_rule()
        } else {
            self.is_clearly_a_rule() && runs.iter().all(|run| is_background(run.tool()))
        };
        if lacks_rule {
            let search = Call::new(Tool::Regulations, json!({ "query": question }));
            self.execute(requests_for([&search])).await?;
            has_added = true;
        }
        Ok(has_added)
    }

    async fn compose(self, route: Option<&Route>, draft: String) -> Answer {
        let answer = self.with_evidence(route.and_then(|route| route.source));
        (self.listener)(Update::Evidence(json!({
            "facts": answer.facts,
            "sources": answer.sources,
            "updatedAt": answer.updated_at,
            "notice": answer.notice,
            "intent": answer.intent,
        })));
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
