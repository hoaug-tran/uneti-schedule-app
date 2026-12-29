mod checks;
mod index;
mod scales;
mod search;

use std::sync::LazyLock;

use serde::Deserialize;
use serde_json::{Value, json};

pub use self::{
    checks::{Thoroughness, regulation_checks, training_score_in},
    scales::{attendance_result, scholarship_level},
    search::{Match, REGULATION_MATCH_SCORE, best_match, search},
};

#[derive(Deserialize)]
pub struct Entry {
    pub id: String,
    pub title: String,
    pub text: String,
    pub keywords: String,
    pub page: Option<u32>,
    pub url: String,
    pub source: String,
    pub scope: String,
}

impl Entry {
    pub fn to_json(&self) -> Value {
        json!({
            "id": self.id,
            "title": self.title,
            "page": self.page,
            "url": self.url,
            "source": self.source,
            "scope": self.scope,
            "text": self.text,
        })
    }
}

#[derive(Deserialize)]
pub struct Library {
    pub sources: Value,
    pub entries: Vec<Entry>,
}

static LIBRARY: LazyLock<Library> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../resources/ai/knowledge.json"))
        .expect("valid knowledge")
});

pub fn library() -> &'static Library {
    &LIBRARY
}

pub fn title_of(id: &str) -> &str {
    library()
        .entries
        .iter()
        .find(|entry| entry.id == id)
        .map_or(id, |entry| &entry.title)
}
