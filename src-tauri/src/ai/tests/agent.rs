use std::sync::{Arc, Mutex};

use serde_json::{Value, json};

use super::{call_json, compare, moment_of, own_cases, records_of, report};
use crate::{
    ai::{
        agent::{self, Inquiry, Previous, View, required_calls},
        client::{Client, Configuration, Connection, Message, Provider},
        progress::Update,
        tools::{Moment, Records},
        verifier::unsupported_claims,
    },
    core::js,
    golden,
    testing::{FakeServer, Response},
};

#[test]
fn adds_the_calls_a_question_cannot_do_without() {
    let cases = golden::load("ai-routes");
    for (name, fixture) in golden::load("ai-fixtures").as_object().expect("fixtures") {
        let records = records_of(fixture);
        let today = moment_of(fixture).local.date();
        compare(&own_cases(&cases, name), |case| {
            let question = case["question"].as_str().expect("question");
            let calls = required_calls(question, &records, today);
            json!({ "required": calls.iter().map(call_json).collect::<Vec<_>>() })
        });
    }
}

fn known_text(context: &Value) -> String {
    let sources = js::items(&context["sources"]).iter().map(|source| {
        ["title", "text", "page"]
            .map(|key| js::text_or_empty(&source[key]))
            .join(" ")
    });
    std::iter::once(js::text_or_empty(&context["question"]))
        .chain(js::items(&context["facts"]).iter().map(js::text))
        .chain(sources)
        .collect::<Vec<_>>()
        .join(" ")
}

#[test]
fn verifies_answers_like_the_javascript_app() {
    let cases = golden::load("ai-verifier");
    let failures = js::items(&cases)
        .iter()
        .filter_map(|case| {
            let text = case["text"].as_str().expect("text");
            let claims = unsupported_claims(text, &known_text(&case["context"]));
            let expected: Vec<String> = js::items(&case["result"]["unsupportedNumbers"])
                .iter()
                .map(js::text)
                .collect();
            (claims != expected).then(|| format!("{text}: expected {expected:?}, got {claims:?}"))
        })
        .collect();
    report(failures, js::items(&cases).len());
}

fn configuration_json(value: &Value) -> Value {
    match Configuration::parse(value) {
        Ok(Configuration::Server) => json!({ "result": { "mode": "server" } }),
        Ok(Configuration::Custom {
            connection,
            clear_key,
        }) => {
            let mut result = json!(connection);
            result["mode"] = "custom".into();
            result["clearKey"] = clear_key.into();
            result["apiKey"] = connection.api_key.into();
            json!({ "result": result })
        }
        Err(error) => json!({ "error": error }),
    }
}

#[test]
fn accepts_the_same_connections_as_the_javascript_app() {
    let golden = golden::load("ai-agent");
    let cases = js::items(&golden["configurations"]);
    let failures = cases
        .iter()
        .filter_map(|case| {
            let expected = json!({ "result": case["result"], "error": case["error"] });
            let actual = configuration_json(&case["value"]);
            golden::difference(&case["value"].to_string(), &expected, &actual)
        })
        .collect();
    report(failures, cases.len());
}

fn model_reply(reply: &Value) -> Response {
    let message = match reply {
        Value::Number(status) => {
            let status = status.as_u64().expect("status") as u16;
            return Response::json(status, &json!({}));
        }
        Value::Object(message) => {
            let mut message = message.clone();
            message.insert("content".into(), "".into());
            Value::Object(message)
        }
        text => json!({ "content": text }),
    };
    Response::json(200, &json!({ "choices": [{ "message": message }] }))
}

fn history_of(case: &Value) -> Vec<Message> {
    js::items(&case["history"])
        .iter()
        .map(|message| {
            let content = js::text(&message["content"]);
            if message["role"] == "user" {
                Message::User(content)
            } else {
                Message::assistant(content)
            }
        })
        .collect()
}

fn previous_of(case: &Value) -> Option<Previous> {
    let mut previous = case["previous"].as_object()?.clone();
    let question = previous.remove("question").expect("previous question");
    previous.insert("lastQuestion".into(), question);
    serde_json::from_value(previous.into()).ok()
}

fn comparable(answer: &Value) -> Value {
    let mut answer = answer.as_object().expect("answer").clone();
    answer.shift_remove("contextQuestion");
    let is_by_model = js::truthy(&answer["model"]);
    answer.insert("model".into(), is_by_model.into());
    if let Some(conversation) = answer["conversation"].as_object_mut() {
        conversation.shift_remove("toolSummary");
    }
    answer.into()
}

fn comparable_request(request: &Value) -> Value {
    let mut request = request.clone();
    for message in request["messages"].as_array_mut().expect("messages") {
        if message["role"] == "tool" {
            let result = message["content"].as_str().expect("tool result");
            let mut result: Value = serde_json::from_str(result).expect("json result");
            if let Some(result) = result.as_object_mut() {
                result.shift_remove("elapsedMs");
            }
            message["content"] = result;
        }
    }
    request
}

fn comparable_requests<'r>(requests: impl IntoIterator<Item = &'r Value>) -> Value {
    requests.into_iter().map(comparable_request).collect()
}

async fn hold(case: &Value, records: Arc<Records>, now: Moment) -> Option<String> {
    let requests = js::items(&case["requests"]);
    let silence = Value::from("");
    let replies = js::items(&case["replies"])
        .iter()
        .chain(std::iter::repeat(&silence))
        .take(requests.len())
        .map(model_reply)
        .collect();
    let server = FakeServer::start(replies).await;
    let client = Client::new(Connection {
        provider: Provider::OpenAi,
        endpoint: format!("{}/v1", server.address),
        model: "test".into(),
        api_key: None,
    });
    let phases = Mutex::new(Vec::new());
    let texts = Mutex::new(Vec::new());
    let listener = |update: Update| match update {
        Update::Phase(phase) => phases.lock().unwrap().push(json!(phase)),
        Update::Text(text) => texts.lock().unwrap().push(text),
        Update::Evidence(_) => {}
    };
    let (history, previous) = (history_of(case), previous_of(case));
    let inquiry = Inquiry {
        question: case["question"].as_str().expect("question"),
        view: View::Schedule,
        history: &history,
        previous: previous.as_ref(),
        records,
        now,
    };
    let answer = agent::answer(&client, inquiry, &listener).await;
    let mut answer_json = json!(answer);
    answer_json["conversation"] = json!(answer.topic);

    let mut phases = phases.into_inner().unwrap();
    phases.dedup();
    let mut expected_phases = js::items(&case["progress"]).to_vec();
    expected_phases.dedup();
    let expected = json!({
        "answer": comparable(&case["answer"]),
        "requests": comparable_requests(requests),
        "progress": expected_phases,
        "deltas": case["deltas"],
    });
    let actual = json!({
        "answer": comparable(&answer_json),
        "requests": comparable_requests(&server.requests()),
        "progress": phases,
        "deltas": texts.into_inner().unwrap(),
    });
    golden::difference(&case["question"].to_string(), &expected, &actual)
}

#[tokio::test(flavor = "multi_thread")]
async fn holds_conversations_like_the_javascript_app() {
    let fixtures = golden::load("ai-fixtures");
    let golden = golden::load("ai-agent");
    let cases = js::items(&golden["conversations"]);
    let mut failures = Vec::new();
    for case in cases {
        let fixture = &fixtures[case["fixture"].as_str().expect("fixture")];
        let records = Arc::new(records_of(fixture));
        failures.extend(hold(case, records, moment_of(fixture)).await);
    }
    report(failures, cases.len());
}
