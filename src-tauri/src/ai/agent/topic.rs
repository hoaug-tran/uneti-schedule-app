use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{
    ai::tools::{Run, Tool, common::has},
    core::{
        format::number_of,
        js::{self, opt_num},
    },
};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Intent {
    #[default]
    Conversation,
    Academic,
    Clarify,
    Consent,
    Greeting,
    Multi,
    OutOfScope,
    Plan,
    Policy,
    Schedule,
    Simulate,
}

impl Intent {
    fn of(tool: Tool) -> Self {
        match tool {
            Tool::Schedule | Tool::Exams => Self::Schedule,
            Tool::Simulate => Self::Simulate,
            Tool::Plan => Self::Plan,
            Tool::Regulations => Self::Policy,
            Tool::Summary
            | Tool::Courses
            | Tool::Debts
            | Tool::Curriculum
            | Tool::Trend
            | Tool::Attendance => Self::Academic,
        }
    }

    pub fn of_all(runs: &[Run]) -> Self {
        let mut intents = runs.iter().map(|run| Self::of(run.tool()));
        match intents.next() {
            None => Self::Conversation,
            Some(first) if intents.all(|intent| intent == first) => first,
            Some(_) => Self::Multi,
        }
    }

    pub fn needs_records(self) -> bool {
        matches!(
            self,
            Self::Academic | Self::Simulate | Self::Plan | Self::Multi
        )
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Topic {
    pub intent: Option<Intent>,
    pub subject: Option<String>,
    pub scope: Option<String>,
    pub score: Option<Value>,
    pub target: Option<Value>,
}

fn present(value: &Value) -> Option<Value> {
    (!value.is_null()).then(|| value.clone())
}

fn text_of(value: &Value) -> Option<String> {
    js::truthy(value).then(|| js::text(value))
}

impl Topic {
    pub fn follow(&mut self, run: &Run) {
        let result = &run.result;
        if has(result, "error") {
            return;
        }
        let intent = Intent::of(run.tool());
        match run.tool() {
            Tool::Simulate => {
                self.intent = Some(intent);
                self.update(Self {
                    subject: text_of(js::first_truthy(result, &["code", "subject"])),
                    scope: text_of(&result["scope"]),
                    score: present(&result["score"]),
                    ..Self::default()
                });
            }
            Tool::Plan => {
                self.intent = Some(intent);
                self.target =
                    present(&opt_num(number_of(&result["target"]))).or_else(|| self.target.take());
            }
            _ => {
                self.intent.get_or_insert(intent);
            }
        }
    }

    pub fn update(&mut self, newer: Self) {
        let older = std::mem::take(self);
        *self = Self {
            intent: newer.intent.or(older.intent),
            subject: newer.subject.or(older.subject),
            scope: newer.scope.or(older.scope),
            score: newer.score.or(older.score),
            target: newer.target.or(older.target),
        };
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Previous {
    #[serde(rename = "lastQuestion")]
    pub question: String,
    #[serde(flatten)]
    pub topic: Topic,
}
