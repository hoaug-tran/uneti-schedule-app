use serde_json::{Value, json};

use super::{
    connection::Provider,
    message::{ToolRequest, Turn},
};
use crate::core::js::{self, RegexExt, regex};

pub fn without_thinking(text: &str) -> String {
    let text = regex!(r"<think>[\s\S]*?<\/think>", "i").replace_all(text, "");
    regex!(r"<think>[\s\S]*$", "i").replace(&text, "")
}

pub fn unfenced(text: &str) -> &str {
    regex!(r"^```(?:json)?\s*([\s\S]*?)\s*```$", "i")
        .group(text, 1)
        .map_or(text, str::trim)
}

fn content_of(message: &Value) -> String {
    match &message["content"] {
        Value::String(text) => text.clone(),
        Value::Array(parts) => parts
            .iter()
            .filter(|part| part["type"] == "text")
            .map(|part| js::text_or_empty(&part["text"]))
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    }
}

fn args_of(arguments: &Value) -> Value {
    match arguments {
        Value::Object(_) => arguments.clone(),
        Value::String(text) => serde_json::from_str(text)
            .ok()
            .filter(Value::is_object)
            .unwrap_or_else(|| json!({})),
        _ => json!({}),
    }
}

fn tool_requests(message: &Value) -> Vec<ToolRequest> {
    js::items(&message["tool_calls"])
        .iter()
        .enumerate()
        .filter_map(|(index, call)| {
            let function = &call["function"];
            let name = function["name"].as_str()?.trim();
            (!name.is_empty()).then(|| ToolRequest {
                id: match js::text_or_empty(&call["id"]) {
                    id if id.is_empty() => format!("call_{}", index + 1),
                    id => id,
                },
                name: name.to_owned(),
                args: args_of(&function["arguments"]),
            })
        })
        .collect()
}

pub fn read(provider: Provider, reply: &Value, is_json: bool) -> Turn {
    let message = match provider {
        Provider::OpenAi => &reply["choices"][0]["message"],
        Provider::Ollama => &reply["message"],
    };
    let content = without_thinking(&content_of(message));
    let content = content.trim();
    Turn {
        content: if is_json { unfenced(content) } else { content }.to_owned(),
        requests: tool_requests(message),
    }
}
