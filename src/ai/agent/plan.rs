use serde_json::{Map, Value, json};

use crate::{
    ai::client::{ToolRequest, unfenced},
    core::js,
};

#[derive(Default)]
pub struct Plan {
    pub action: String,
    pub clarification: Option<String>,
    pub requests: Vec<ToolRequest>,
}

fn read_json(text: &str) -> Option<Value> {
    let text = unfenced(text.trim());
    serde_json::from_str(text).ok().or_else(|| {
        let object = text.get(text.find('{')?..=text.rfind('}')?)?;
        serde_json::from_str(object).ok()
    })
}

fn loose_args(entry: &Map<String, Value>) -> Value {
    entry
        .iter()
        .filter(|(key, value)| {
            !matches!(key.as_str(), "name" | "id") && !value.is_null() && *value != ""
        })
        .map(|(key, value)| (key.clone(), value.clone()))
        .collect::<Map<_, _>>()
        .into()
}

fn request_of(entry: &Value) -> Option<ToolRequest> {
    let entry = entry.as_object()?;
    let name = entry.get("name")?.as_str()?.trim();
    let args = match (entry.get("arguments"), entry.get("arguments_json")) {
        (Some(args @ Value::Object(_)), _) => args.clone(),
        (_, Some(Value::String(args))) => read_json(args).unwrap_or_else(|| json!({})),
        _ => loose_args(entry),
    };
    (!name.is_empty()).then(|| ToolRequest {
        id: String::new(),
        name: name.to_owned(),
        args,
    })
}

impl Plan {
    pub fn read(text: &str) -> Self {
        let Some(plan) = read_json(text) else {
            return Self::default();
        };
        let tools = ["tools", "tool_calls"]
            .into_iter()
            .find_map(|key| plan[key].as_array())
            .map_or(&[][..], Vec::as_slice);
        Self {
            action: js::text_or_empty(js::first_truthy(&plan, &["action", "category"])),
            clarification: plan["clarifyQuestion"]
                .as_str()
                .map(str::trim)
                .filter(|question| !question.is_empty())
                .map(str::to_owned),
            requests: tools.iter().filter_map(request_of).collect(),
        }
    }

    pub fn wants_tools(&self) -> bool {
        matches!(self.action.as_str(), "study" | "call_tools")
    }
}
