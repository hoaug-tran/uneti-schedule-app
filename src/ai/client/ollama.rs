use serde_json::{Value, json};

use super::{
    connection::Connection,
    message::{Format, Message, Request},
};

pub const CHAT_ROUTE: &str = "/api/chat";
pub const MODELS_ROUTE: &str = "/api/tags";

const KEEP_ALIVE: &str = "15m";
const CONTEXT_TOKENS: u32 = 8192;
const TEXT_TEMPERATURE: f64 = 0.15;
const EXACT_TEMPERATURE: f64 = 0.0;

fn message(message: &Message) -> Value {
    match message {
        Message::System(content) => json!({ "role": "system", "content": content }),
        Message::User(content) => json!({ "role": "user", "content": content }),
        Message::Assistant { content, requests } if requests.is_empty() => {
            json!({ "role": "assistant", "content": content })
        }
        Message::Assistant { content, requests } => {
            let calls: Vec<Value> = requests
                .iter()
                .map(|request| {
                    json!({ "function": { "name": request.name, "arguments": request.args } })
                })
                .collect();
            json!({ "role": "assistant", "content": content, "tool_calls": calls })
        }
        Message::Tool { name, content, .. } => {
            json!({ "role": "tool", "tool_name": name, "content": content })
        }
    }
}

pub fn body(connection: &Connection, request: &Request) -> Value {
    let messages: Vec<Value> = request.messages.iter().map(message).collect();
    let usual_temperature = match request.format {
        Format::Text | Format::Stream => TEXT_TEMPERATURE,
        Format::Json | Format::Schema(_) | Format::Tools(_) => EXACT_TEMPERATURE,
    };
    let mut body = json!({
        "model": connection.model,
        "messages": messages,
        "stream": request.format.is_stream(),
        "keep_alive": KEEP_ALIVE,
        "options": {
            "temperature": request.temperature.unwrap_or(usual_temperature),
            "num_ctx": CONTEXT_TOKENS,
            "num_predict": request.max_tokens,
        },
    });
    match request.format {
        Format::Json => body["format"] = "json".into(),
        Format::Schema(schema) => body["format"] = schema.clone(),
        Format::Tools(tools) => body["tools"] = tools.clone(),
        Format::Text | Format::Stream => {}
    }
    body
}
