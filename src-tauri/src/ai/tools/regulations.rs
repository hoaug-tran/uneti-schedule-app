use serde_json::{Value, json};

use super::{
    Context,
    common::{has, show},
};
use crate::{
    ai::knowledge::{
        Match, REGULATION_MATCH_SCORE, Thoroughness, best_match, regulation_checks, search,
    },
    core::js,
};

const MAX_SOURCES: usize = 3;
const NOTHING_FOUND: &str =
    "Không tìm thấy quy định liên quan trong các văn bản của Trường có sẵn trong app.";

fn put_first(found: &mut Vec<Match>, best: Match) {
    if found
        .first()
        .is_some_and(|first| first.entry.id == best.entry.id)
    {
        return;
    }
    found.retain(|other| other.entry.id != best.entry.id);
    found.insert(0, best);
    found.truncate(MAX_SOURCES);
}

pub fn run(args: &Value, context: &Context) -> Value {
    let query = js::text_or_empty(&args["query"]);
    let query = query.trim();
    let mut found = search(query, MAX_SOURCES);
    let direct = best_match(context.message).filter(|best| best.score >= REGULATION_MATCH_SCORE);
    if let Some(best) = direct {
        put_first(&mut found, best);
    }
    let question = if context.message.is_empty() {
        query
    } else {
        context.message
    };
    let ids: Vec<&str> = found.iter().map(|m| m.entry.id.as_str()).collect();
    let sources: Vec<Value> = found
        .iter()
        .map(|Match { entry, .. }| {
            json!({
                "id": entry.id,
                "title": entry.title,
                "page": entry.page,
                "url": entry.url,
                "source": entry.source,
                "scope": entry.scope,
                "text": entry.text,
            })
        })
        .collect();
    json!({
        "query": query,
        "totalFound": found.len(),
        "checks": regulation_checks(question, &ids, Thoroughness::Everything),
        "sources": sources,
    })
}

pub fn facts(result: &Value) -> Vec<String> {
    let mut facts: Vec<String> = js::items(&result["checks"]).iter().map(js::text).collect();
    let sources = js::items(&result["sources"]);
    if sources.is_empty() {
        facts.push(NOTHING_FOUND.to_owned());
    }
    facts.extend(sources.iter().map(|source| {
        let page = if has(source, "page") {
            format!(" (Trang {})", show(source, "page"))
        } else {
            String::new()
        };
        format!("{}{page}: {}", show(source, "title"), show(source, "text"))
    }));
    facts
}
