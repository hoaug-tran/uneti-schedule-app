use serde_json::{Value, json};

use super::{
    connection::Connection,
    message::{Format, Message, Request},
};

pub const CHAT_ROUTE: &str = "/chat/completions";
pub const MODELS_ROUTE: &str = "/models";

const SCHEMA_NAME: &str = "study_assistant";
const JSON_ONLY: &str = "Return one valid JSON object only, without Markdown.";

#[derive(Clone, Copy)]
pub struct Accepted {
    pub json_mode: bool,
    pub temperature: bool,
}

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
                    json!({
                        "id": request.id,
                        "type": "function",
                        "function": {
                            "name": request.name,
                            "arguments": request.args.to_string(),
                        },
                    })
                })
                .collect();
            json!({ "role": "assistant", "content": content, "tool_calls": calls })
        }
        Message::Tool { id, name, content } => {
            json!({ "role": "tool", "tool_call_id": id, "name": name, "content": content })
        }
    }
}

pub fn body(connection: &Connection, request: &Request, accepted: Accepted) -> Value {
    let messages: Vec<Value> = request.messages.iter().map(message).collect();
    let mut body = json!({
        "model": connection.model,
        "messages": messages,
        "stream": request.format.is_stream(),
    });
    if connection.is_server() {
        body["max_tokens"] = request.max_tokens.into();
    } else if let Some(temperature) = request.temperature.filter(|_| accepted.temperature) {
        body["temperature"] = temperature.into();
    }
    match request.format {
        Format::Schema(schema) => {
            body["response_format"] = json!({
                "type": "json_schema",
                "json_schema": { "name": SCHEMA_NAME, "strict": false, "schema": schema },
            });
        }
        Format::Json if accepted.json_mode => {
            body["response_format"] = json!({ "type": "json_object" });
        }
        Format::Tools(tools) => {
            body["tools"] = tools.clone();
            body["tool_choice"] = "auto".into();
        }
        _ => {}
    }
    body
}

pub fn plain_json_body(connection: &Connection, request: &Request) -> Value {
    let instruction = match request.format {
        Format::Schema(schema) => {
            format!("Return one JSON object matching this schema, without Markdown: {schema}")
        }
        _ => JSON_ONLY.to_owned(),
    };
    let mut messages = vec![Message::System(instruction)];
    messages.extend_from_slice(request.messages);
    let plain = Request {
        messages: &messages,
        format: Format::Text,
        max_tokens: request.max_tokens,
        temperature: None,
    };
    let accepted = Accepted {
        json_mode: false,
        temperature: false,
    };
    body(connection, &plain, accepted)
}
