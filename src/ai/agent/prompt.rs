use chrono::NaiveDateTime;
use serde::Deserialize;
use serde_json::{Map, Value};

use super::{evidence::Evidence, language::language_name, topic::Previous};
use crate::{
    ai::{
        dates::{resolve_dates, shift},
        tools::{
            Tool,
            common::{has, show},
            schedule::weekday_of,
        },
    },
    core::{
        date::{start_of_week, week_key, ymd},
        i18n::Lang,
        js::{self, utf16_prefix},
    },
};

const SYSTEM: &str = include_str!("../../../resources/ai/prompts/system.txt");
const PLANNER: &str = include_str!("../../../resources/ai/prompts/planner.txt");
const SYNTHESIS: &str = include_str!("../../../resources/ai/prompts/synthesis.txt");
const CORRECTION: &str = include_str!("../../../resources/ai/prompts/correction.txt");
const CALENDAR_DAYS: i64 = 14;
const PREVIOUS_QUESTION_CHARS: usize = 200;
const MAX_WRITER_FACTS: usize = 60;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum View {
    #[default]
    Schedule,
    Academic,
}

impl View {
    fn name(self) -> &'static str {
        match self {
            Self::Schedule => "schedule",
            Self::Academic => "academic",
        }
    }
}

fn calendar(now: NaiveDateTime) -> String {
    let monday = start_of_week(now.date());
    (0..CALENDAR_DAYS)
        .map(|days| shift(monday, days).format("%a %Y-%m-%d").to_string())
        .collect::<Vec<_>>()
        .join(", ")
}

fn dates_line(question: &str, now: NaiveDateTime) -> Option<String> {
    let dates = resolve_dates(question, now.date())?;
    let text = match dates.days {
        Some(days) => days.into_iter().map(ymd).collect::<Vec<_>>().join(", "),
        None => format!("{} to {}", ymd(dates.from), ymd(dates.to)),
    };
    Some(format!("dates_in_question: {text}"))
}

fn previous_line(previous: &Previous) -> Option<String> {
    let topic = &previous.topic;
    let question = utf16_prefix(&previous.question, PREVIOUS_QUESTION_CHARS);
    let context: Map<String, Value> = [
        (
            "lastQuestion",
            (!question.is_empty()).then(|| question.into()),
        ),
        (
            "lastIntent",
            topic
                .intent
                .and_then(|intent| serde_json::to_value(intent).ok()),
        ),
        ("activeCourse", topic.subject.clone().map(Value::from)),
        ("activeScope", topic.scope.clone().map(Value::from)),
        ("activeScore", topic.score.clone()),
        ("activeTargetGpa", topic.target.clone()),
    ]
    .into_iter()
    .filter_map(|(key, value)| Some((key.to_owned(), value?)))
    .collect();
    (!context.is_empty()).then(|| format!("previous_context: {}", Value::from(context)))
}

pub fn ambient(
    question: &str,
    view: View,
    previous: Option<&Previous>,
    now: NaiveDateTime,
    lang: Lang,
) -> String {
    let mut lines = vec![
        "<ambient_context>".to_owned(),
        format!(
            "today: {} ({} / {})",
            ymd(now.date()),
            weekday_of(now.date()),
            now.format("%A")
        ),
        format!("current_time: {}", now.format("%H:%M")),
        format!("current_week_start: {}", week_key(now.date())),
        format!("this_and_next_week: {}", calendar(now)),
        format!("active_view: {}", view.name()),
        format!("response_language: {}", language_name(lang)),
    ];
    lines.extend(dates_line(question, now));
    lines.extend(previous.and_then(previous_line));
    lines.push("</ambient_context>".to_owned());
    lines.join("\n")
}

pub fn planner(ambient: &str) -> String {
    PLANNER.replace("{ambient}", ambient)
}

pub fn system(ambient: &str) -> String {
    format!("{SYSTEM}\n\n{ambient}")
}

pub fn writer(system: &str, snapshot: Option<&str>, lang: Lang) -> String {
    let snapshot = snapshot
        .map(|snapshot| format!("\n\n{snapshot}"))
        .unwrap_or_default();
    let instructions = SYNTHESIS.replace("{language}", language_name(lang));
    format!("{system}{snapshot}\n{instructions}")
}

pub fn correction(system: &str, problem: &str, lang: Lang) -> String {
    let instructions = CORRECTION
        .replace("{language}", language_name(lang))
        .replace("{problem}", problem);
    format!("{system}\n{instructions}")
}

fn escaped(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn asked(question: &str) -> String {
    format!("<user_question>{}</user_question>", escaped(question))
}

fn section(tag: &str, lines: &[String]) -> Option<String> {
    (!lines.is_empty()).then(|| format!("<{tag}>\n{}\n</{tag}>", escaped(&lines.join("\n"))))
}

fn facts_for_writer(evidence: &Evidence) -> Vec<String> {
    let checks = evidence
        .runs
        .iter()
        .flat_map(|run| js::items(&run.result["checks"]))
        .map(js::text);
    let (simulations, others): (Vec<_>, Vec<_>) = evidence
        .runs
        .iter()
        .filter(|run| run.tool() != Tool::Regulations)
        .partition(|run| run.tool() == Tool::Simulate);
    let computed = simulations
        .into_iter()
        .chain(others)
        .flat_map(|run| run.facts())
        .take(MAX_WRITER_FACTS);
    checks.chain(computed).collect()
}

pub fn question_with_evidence(question: &str, evidence: &Evidence, sources: &[Value]) -> String {
    let regulations: Vec<String> = sources
        .iter()
        .map(|source| {
            let page = if has(source, "page") {
                format!(" - Trang {}", show(source, "page"))
            } else {
                String::new()
            };
            format!(
                "[{}{page}]: {}",
                show(source, "title"),
                show(source, "text")
            )
        })
        .collect();
    [
        Some(asked(question)),
        section("computed_facts", &facts_for_writer(evidence)),
        section("regulations", &regulations),
    ]
    .into_iter()
    .flatten()
    .collect::<Vec<_>>()
    .join("\n\n")
}

pub fn question_with_draft(question: &str, facts: &[String], draft: &str) -> String {
    format!(
        "{}\n<verified_facts>\n{}\n</verified_facts>\n<previous_draft>\n{}\n</previous_draft>",
        asked(question),
        escaped(&facts.join("\n")),
        escaped(draft)
    )
}
