mod attendance;
mod checks;
pub mod common;
mod curriculum;
mod debts;
mod find;
mod plan;
mod regulations;
pub mod schedule;
mod simulate;
mod summary;
mod trend;

use chrono::NaiveDateTime;
use serde_json::{Value, json};

use crate::{
    core::{date, error::Result, js},
    uneti::schedule::Weeks,
};

macro_rules! tools {
    ($($tool:ident => $name:literal),+ $(,)?) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
        pub enum Tool {
            $($tool),+
        }

        impl Tool {
            pub fn parse(name: &str) -> Option<Self> {
                match name {
                    $($name => Some(Self::$tool),)+
                    _ => None,
                }
            }

            pub fn name(self) -> &'static str {
                match self {
                    $(Self::$tool => $name),+
                }
            }
        }
    };
}

tools! {
    Schedule => "get_schedule",
    Exams => "search_exams",
    Summary => "get_academic_summary",
    Courses => "find_courses",
    Debts => "get_failed_or_pending_courses",
    Simulate => "simulate_gpa",
    Plan => "plan_gpa",
    Curriculum => "get_curriculum_progress",
    Trend => "get_learning_trend",
    Attendance => "get_attendance",
    Regulations => "search_regulations",
}

#[derive(Debug, Clone, PartialEq)]
pub struct Call {
    pub tool: Tool,
    pub args: Value,
}

impl Call {
    pub fn new(tool: Tool, args: Value) -> Self {
        Self { tool, args }
    }
}

pub struct Run {
    pub call: Call,
    pub result: Value,
}

impl Run {
    pub fn tool(&self) -> Tool {
        self.call.tool
    }

    pub fn facts(&self) -> Vec<String> {
        facts(self.call.tool, &self.result)
    }
}

#[derive(Clone, Copy)]
pub struct Moment {
    pub local: NaiveDateTime,
    pub ms: i64,
}

impl Moment {
    pub fn now() -> Self {
        let ms = date::now_ms();
        Self {
            local: date::vietnam_at(ms),
            ms,
        }
    }
}

#[derive(Default)]
pub struct Records {
    pub academic: Value,
    pub weeks: Weeks,
}

impl Records {
    pub fn subjects(&self) -> &[Value] {
        js::items(&self.academic["subjects"])
    }
}

pub struct Context<'a> {
    pub message: &'a str,
    pub is_only_call: bool,
    pub now: Moment,
}

pub fn run(tool: Tool, args: &Value, records: &Records, context: &Context) -> Result<Value> {
    let result = match tool {
        Tool::Schedule => schedule::lookup(args, records, context),
        Tool::Exams => schedule::exams(args, records, context),
        Tool::Summary => summary::run(records, context),
        Tool::Courses => find::run(args, records, context),
        Tool::Debts => debts::run(records, context),
        Tool::Simulate => simulate::run(args, records, context),
        Tool::Plan => plan::run(args, records, context),
        Tool::Curriculum => curriculum::run(records),
        Tool::Trend => trend::run(records, context),
        Tool::Attendance => attendance::run(args, records, context),
        Tool::Regulations => Ok(regulations::run(args, context)),
    }?;
    Ok(named(tool, result))
}

fn named(tool: Tool, result: Value) -> Value {
    Value::Object(js::merged(&json!({ "tool": tool.name() }), result))
}

pub fn facts(tool: Tool, result: &Value) -> Vec<String> {
    let mut facts: Vec<String> = js::items(&result["askedSemesters"])
        .iter()
        .map(common::semester_fact)
        .collect();
    facts.extend(match tool {
        Tool::Schedule => schedule::lookup_facts(result),
        Tool::Exams => schedule::exam_facts(result),
        Tool::Summary => summary::facts(result),
        Tool::Courses => find::facts(result),
        Tool::Debts => debts::facts(result),
        Tool::Simulate => simulate::facts(result),
        Tool::Plan => plan::facts(result),
        Tool::Curriculum => curriculum::facts(result),
        Tool::Trend => trend::facts(result),
        Tool::Attendance => attendance::facts(result),
        Tool::Regulations => regulations::facts(result),
    });
    facts
}
