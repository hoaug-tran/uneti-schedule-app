use serde_json::{Value, json};
use tokio::task::spawn_blocking;

use super::{
    ANSWER_TOKENS, Agent, Intent, PLAN_TEMPERATURE, language::has_foreign_script, plan::Plan,
    prompt, required,
};
use crate::{
    ai::{
        client::{Format, Message, Request, ToolRequest, Turn, function_tools},
        dates::resolve_dates,
        knowledge::REGULATION_MATCH_SCORE,
        progress::Phase,
        text::fold,
        tools::{self, Call, Context, Moment, Records, Run, Tool},
        verifier::unsupported_claims,
    },
    core::{
        error::Result,
        i18n::t,
        js::{self, RegexExt, regex, shared_json},
    },
};

const CLEAR_RULE_SCORE: f64 = 25.0;
const PLAN_TOKENS: u32 = 512;
const MAX_TOOL_STEPS: usize = 3;
const CALLS_PER_STEP: usize = 4;

pub(super) enum Gathered {
    Reply(Intent, String),
    Evidence { draft: String },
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

pub(super) fn requests_for<'c>(calls: impl IntoIterator<Item = &'c Call>) -> Vec<ToolRequest> {
    calls
        .into_iter()
        .map(|call| ToolRequest {
            id: String::new(),
            name: call.tool.name().to_owned(),
            args: call.args.clone(),
        })
        .collect()
}

impl Agent<'_> {
    pub(super) async fn execute(
        &mut self,
        requests: Vec<ToolRequest>,
    ) -> Result<Vec<(ToolRequest, Value)>> {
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

    async fn ask_for_plan(&self, messages: &[Message], format: Format<'_>) -> Result<Turn> {
        let request = Request {
            messages,
            format,
            max_tokens: PLAN_TOKENS,
            temperature: Some(PLAN_TEMPERATURE),
        };
        self.client.turn(&request, self.listener).await
    }

    pub(super) async fn gather(&mut self) -> Result<Gathered> {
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
        let has_dates = resolve_dates(question, today).is_some();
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
}
