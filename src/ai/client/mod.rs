mod connection;
mod message;
mod ollama;
mod openai;
mod reply;
mod stream;

use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};

use reqwest::{RequestBuilder, Response, StatusCode, header::CONTENT_TYPE, redirect::Policy};
use serde_json::Value;

pub use self::{
    connection::{Configuration, Connection, Provider},
    message::{Format, Message, Request, ToolRequest, Turn},
    reply::{unfenced, without_thinking},
};
use self::{openai::Accepted, stream::StreamReader};
use super::{
    limits::ANSWER_CHARS,
    progress::{Listener, Phase, Update},
};
use crate::core::{
    error::{Error, Result},
    i18n::t,
    js::{self, RegexExt, regex, utf16_len},
};

const CLIENT_HEADER: &str = "X-Uneti-Client";
const CLIENT_NAME: &str = "uneti-schedule-desktop";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(90);
const HEALTH_TIMEOUT: Duration = Duration::from_secs(12);
const MAX_RESPONSE_BYTES: usize = 1024 * 1024;
const TRANSPORT_ATTEMPTS: u32 = 2;
const SLOW_REPLY_MS: u64 = 3500;
const EXPLAINED_STATUSES: [u16; 8] = [400, 401, 403, 404, 429, 502, 503, 504];

enum Failure {
    Rejected(Error),
    Other(Error),
}

impl From<Error> for Failure {
    fn from(error: Error) -> Self {
        Self::Other(error)
    }
}

impl From<Failure> for Error {
    fn from(failure: Failure) -> Self {
        match failure {
            Failure::Rejected(error) | Failure::Other(error) => error,
        }
    }
}

enum Reply {
    Streamed(String),
    Whole(Value),
}

#[derive(Debug)]
pub struct Health {
    pub model: String,
    pub models: Vec<String>,
    pub is_listed: bool,
    pub latency_ms: u64,
}

impl Health {
    pub fn is_degraded(&self) -> bool {
        !self.is_listed || self.latency_ms > SLOW_REPLY_MS
    }
}

pub struct Client {
    http: reqwest::Client,
    connection: Connection,
    accepts_tools: AtomicBool,
    accepts_json_mode: AtomicBool,
    accepts_temperature: AtomicBool,
}

impl Client {
    pub fn new(connection: Connection) -> Self {
        Self {
            http: reqwest::Client::builder()
                .redirect(Policy::none())
                .build()
                .expect("http client"),
            connection,
            accepts_tools: AtomicBool::new(true),
            accepts_json_mode: AtomicBool::new(true),
            accepts_temperature: AtomicBool::new(true),
        }
    }

    pub fn connection(&self) -> &Connection {
        &self.connection
    }

    pub async fn health(&self) -> Result<Health> {
        let started = Instant::now();
        let (route, list, name) = match self.connection.provider {
            Provider::OpenAi => (openai::MODELS_ROUTE, "data", "id"),
            Provider::Ollama => (ollama::MODELS_ROUTE, "models", "name"),
        };
        let request = self.http.get(self.url(route)).timeout(HEALTH_TIMEOUT);
        let response = self.send(request, TRANSPORT_ATTEMPTS).await?;
        let reply = read_json(response).await?;
        let models: Vec<String> = reply[list]
            .as_array()
            .ok_or_else(|| Error::new(t("aiInvalidModels")))?
            .iter()
            .filter_map(|row| row[name].as_str().map(str::to_owned))
            .collect();
        Ok(Health {
            is_listed: models.contains(&self.connection.model),
            model: self.connection.model.clone(),
            models,
            latency_ms: started.elapsed().as_millis() as u64,
        })
    }

    pub async fn turn(&self, request: &Request<'_>, listener: Listener<'_>) -> Result<Turn> {
        Ok(self.exchange(request, listener).await?)
    }

    pub async fn tool_turn(
        &self,
        messages: &[Message],
        tools: &Value,
        max_tokens: u32,
        listener: Listener<'_>,
    ) -> Result<Option<Turn>> {
        if !self.accepts_tools.load(Ordering::Relaxed) {
            return Ok(None);
        }
        let request = Request {
            messages,
            format: Format::Tools(tools),
            max_tokens,
            temperature: None,
        };
        match self.exchange(&request, listener).await {
            Ok(turn) => Ok(Some(turn)),
            Err(Failure::Rejected(_)) => {
                self.accepts_tools.store(false, Ordering::Relaxed);
                Ok(None)
            }
            Err(Failure::Other(error)) => Err(error),
        }
    }

    async fn exchange(
        &self,
        request: &Request<'_>,
        listener: Listener<'_>,
    ) -> Result<Turn, Failure> {
        let reply = match self.connection.provider {
            Provider::OpenAi => self.ask_openai(request, listener).await?,
            Provider::Ollama => {
                let body = ollama::body(&self.connection, request);
                self.post(ollama::CHAT_ROUTE, &body, listener).await?
            }
        };
        let turn = match reply {
            Reply::Streamed(content) => {
                return Ok(Turn {
                    content: content.trim().to_owned(),
                    ..Turn::default()
                });
            }
            Reply::Whole(reply) => {
                reply::read(self.connection.provider, &reply, request.format.is_json())
            }
        };
        if utf16_len(&turn.content) > ANSWER_CHARS {
            return Err(Error::new(t("aiAnswerLimit")).into());
        }
        if request.format.is_stream() && !turn.content.is_empty() {
            listener(Update::Phase(Phase::Generating));
            listener(Update::Text(turn.content.clone()));
        }
        Ok(turn)
    }

    async fn ask_openai(
        &self,
        request: &Request<'_>,
        listener: Listener<'_>,
    ) -> Result<Reply, Failure> {
        let accepted = Accepted {
            json_mode: self.accepts_json_mode.load(Ordering::Relaxed),
            temperature: self.accepts_temperature.load(Ordering::Relaxed),
        };
        let body = openai::body(&self.connection, request, accepted);
        match self.post(openai::CHAT_ROUTE, &body, listener).await {
            Err(Failure::Rejected(error)) => {
                let simpler = self
                    .simpler_body(request, body)
                    .ok_or(Failure::Rejected(error))?;
                self.post(openai::CHAT_ROUTE, &simpler, listener).await
            }
            reply => reply,
        }
    }

    fn simpler_body(&self, request: &Request<'_>, mut body: Value) -> Option<Value> {
        match request.format {
            Format::Tools(_) => None,
            Format::Text | Format::Stream => {
                body.as_object_mut()?.shift_remove("temperature")?;
                self.accepts_temperature.store(false, Ordering::Relaxed);
                Some(body)
            }
            Format::Json | Format::Schema(_) => {
                if matches!(request.format, Format::Json) {
                    self.accepts_json_mode.store(false, Ordering::Relaxed);
                }
                Some(openai::plain_json_body(&self.connection, request))
            }
        }
    }

    fn url(&self, route: &str) -> String {
        format!("{}{route}", self.connection.endpoint)
    }

    async fn post(
        &self,
        route: &str,
        body: &Value,
        listener: Listener<'_>,
    ) -> Result<Reply, Failure> {
        let attempts = if self.connection.is_server() {
            TRANSPORT_ATTEMPTS
        } else {
            1
        };
        listener(Update::Phase(Phase::Connecting));
        let request = self
            .http
            .post(self.url(route))
            .timeout(REQUEST_TIMEOUT)
            .json(body);
        let response = self.send(request, attempts).await?;
        if body["stream"] == true && is_event_stream(&response) {
            return Ok(Reply::Streamed(self.read_stream(response, listener).await?));
        }
        listener(Update::Phase(Phase::Processing));
        Ok(Reply::Whole(read_json(response).await?))
    }

    async fn send(&self, request: RequestBuilder, attempts: u32) -> Result<Response, Failure> {
        let request = if self.connection.is_server() {
            request.header(CLIENT_HEADER, CLIENT_NAME)
        } else {
            request
        };
        let request = match &self.connection.api_key {
            Some(key) => request.bearer_auth(key),
            None => request,
        };
        let request = request.build().map_err(describe)?;
        let mut attempts_left = attempts;
        loop {
            attempts_left -= 1;
            let copy = request.try_clone().expect("the body is in memory");
            match self.http.execute(copy).await {
                Ok(response) => return check_status(response),
                Err(error) if attempts_left > 0 && was_dropped(&error) => {}
                Err(error) => return Err(describe(error).into()),
            }
        }
    }

    async fn read_stream(&self, mut response: Response, listener: Listener<'_>) -> Result<String> {
        let mut reader = StreamReader::new(self.connection.provider, listener);
        let mut size = 0;
        while let Some(chunk) = response.chunk().await.map_err(describe)? {
            check_size(&mut size, chunk.len())?;
            reader.push(&chunk)?;
        }
        reader.finish()
    }
}

fn was_dropped(error: &reqwest::Error) -> bool {
    error.is_request() && !error.is_connect() && !error.is_timeout()
}

fn describe(error: reqwest::Error) -> Error {
    Error::new(t(if error.is_timeout() {
        "aiTimeout"
    } else {
        "aiOffline"
    }))
}

fn check_status(response: Response) -> Result<Response, Failure> {
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    let code = status.as_u16();
    let reason = if EXPLAINED_STATUSES.contains(&code) {
        t(&format!("aiHttp{code}"))
    } else {
        t("aiRequestFailed")
    };
    let error = Error::new(format!("{reason} (HTTP {code})."));
    Err(match status {
        StatusCode::BAD_REQUEST | StatusCode::UNPROCESSABLE_ENTITY => Failure::Rejected(error),
        _ => Failure::Other(error),
    })
}

fn is_event_stream(response: &Response) -> bool {
    response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| regex!(r"event-stream|ndjson", "i").test(value))
}

fn check_size(size: &mut usize, added: usize) -> Result<()> {
    *size += added;
    if *size > MAX_RESPONSE_BYTES {
        Err(Error::new(t("aiResponseTooLarge")))
    } else {
        Ok(())
    }
}

async fn read_json(mut response: Response) -> Result<Value> {
    let mut body = Vec::new();
    let mut size = 0;
    while let Some(chunk) = response.chunk().await.map_err(describe)? {
        check_size(&mut size, chunk.len())?;
        body.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&body).map_err(|_| Error::new(t("aiInvalidJson")))
}

pub fn function_tools(tools: &Value) -> Value {
    js::items(tools)
        .iter()
        .map(|tool| serde_json::json!({ "type": "function", "function": tool }))
        .collect()
}
