mod courses;
mod question;
mod schedule;
mod simulation;
mod status;

use std::ops::ControlFlow;

use chrono::NaiveDateTime;
use serde_json::{Value, json};

use self::question::{Question, Reading};
use super::{
    knowledge::title_of,
    text::fold,
    tools::{Call, Records, Tool},
};
use crate::core::js::{RegexExt, regex};

const MAX_THANKS_WORDS: usize = 6;

type Render = Box<dyn Fn(&[Value]) -> Option<String> + Send + Sync>;

struct Topic {
    calls: Vec<Call>,
    render: Render,
}

impl Topic {
    fn new(
        calls: Vec<Call>,
        render: impl Fn(&[Value]) -> Option<String> + Send + Sync + 'static,
    ) -> Self {
        Self {
            calls,
            render: Box::new(render),
        }
    }

    fn about(
        tool: Tool,
        args: Value,
        render: impl Fn(&Value) -> Option<String> + Send + Sync + 'static,
    ) -> Self {
        Self::new(vec![Call::new(tool, args)], move |results| {
            render(&results[0])
        })
    }
}

pub struct Route {
    pub source: Option<&'static str>,
    topics: Vec<Topic>,
}

impl Route {
    pub fn calls(&self) -> impl Iterator<Item = &Call> {
        self.topics.iter().flat_map(|topic| &topic.calls)
    }

    pub fn render(&self, results: &[Value]) -> Option<String> {
        let mut rest = results;
        let mut parts = Vec::new();
        for topic in &self.topics {
            let (own, later) = rest.split_at_checked(topic.calls.len())?;
            rest = later;
            parts.push((topic.render)(own).filter(|text| !text.is_empty())?);
        }
        Some(parts.join("\n"))
    }
}

pub fn route(message: &str, records: &Records, now: NaiveDateTime) -> Option<Route> {
    match question::read(message, records, now) {
        Reading::Unclear => None,
        Reading::Regulation(rule) => Some(Route {
            source: Some(rule.source),
            topics: vec![Topic::about(
                Tool::Regulations,
                json!({ "query": title_of(rule.source) }),
                move |_| Some(rule.text.clone()),
            )],
        }),
        Reading::Personal(question) => {
            let mut topics = Vec::new();
            let _ = add_topics(&question, &mut topics);
            (!topics.is_empty()).then_some(Route {
                source: None,
                topics,
            })
        }
    }
}

fn add_topics(question: &Question, topics: &mut Vec<Topic>) -> ControlFlow<()> {
    schedule::add(question, topics);
    simulation::add(question, topics)?;
    status::add_checks(question, topics)?;
    courses::add(question, topics)?;
    status::add_totals(question, topics);
    ControlFlow::Continue(())
}

pub fn is_thanks(message: &str) -> bool {
    let message = fold(message);
    let message = message.trim();
    regex!(r"^(?:(?:da|ok|oke|okay|vang|u|uh) )*(?:cam on|thanks?|thank you|tks)\b").test(message)
        && message.split_whitespace().count() <= MAX_THANKS_WORDS
}
