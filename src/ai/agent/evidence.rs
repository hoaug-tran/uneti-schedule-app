use indexmap::{IndexMap, IndexSet};
use serde_json::Value;

use super::topic::Topic;
use crate::{
    ai::{
        limits::SOURCES,
        tools::{Call, Run, Tool, common::has},
    },
    core::{i18n::t, js},
};

const MAX_FACTS: usize = 20;

#[derive(Default)]
pub struct Evidence {
    pub runs: Vec<Run>,
    pub topic: Topic,
    pub updated_at: Option<i64>,
    facts: IndexSet<String>,
    sources: IndexMap<String, Value>,
    notices: IndexSet<String>,
}

fn stale_notice(tool: Tool) -> &'static str {
    match tool {
        Tool::Schedule | Tool::Exams => "aiStaleSchedule",
        _ => "aiStaleTranscript",
    }
}

impl Evidence {
    pub fn add(&mut self, run: Run) {
        self.topic.follow(&run);
        self.facts.extend(run.facts());
        for source in js::items(&run.result["sources"]) {
            self.sources
                .entry(js::text(&source["id"]))
                .or_insert_with(|| source.clone());
        }
        let updated_at = run.result["updatedAt"].as_f64().map(|time| time as i64);
        self.updated_at = self.updated_at.max(updated_at);
        if has(&run.result, "stale") {
            self.notices.insert(t(stale_notice(run.tool())));
        }
        self.runs.push(run);
    }

    pub fn has_run(&self, tool: Tool) -> bool {
        self.runs.iter().any(|run| run.tool() == tool)
    }

    pub fn result_of(&self, call: &Call) -> Option<&Value> {
        self.runs
            .iter()
            .find(|run| run.call == *call)
            .map(|run| &run.result)
    }

    pub fn has_only_empty_searches(&self) -> bool {
        !self.runs.is_empty()
            && self
                .runs
                .iter()
                .all(|run| run.tool() == Tool::Regulations && !has(&run.result, "totalFound"))
    }

    pub fn main_facts(&self) -> Vec<String> {
        self.facts.iter().take(MAX_FACTS).cloned().collect()
    }

    pub fn main_sources(&self, only: Option<&str>) -> Vec<Value> {
        self.sources
            .iter()
            .filter(|(id, _)| only.is_none_or(|only| *id == only))
            .map(|(_, source)| source.clone())
            .take(SOURCES)
            .collect()
    }

    pub fn notice(&self) -> Option<String> {
        let notices: Vec<&str> = self.notices.iter().map(String::as_str).collect();
        (!notices.is_empty()).then(|| notices.join(" "))
    }
}
