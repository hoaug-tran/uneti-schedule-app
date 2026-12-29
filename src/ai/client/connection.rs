use regress::Regex;
use reqwest::Url;
use serde::Serialize;
use serde_json::{Map, Value};

use crate::core::{
    error::{Error, Result},
    i18n::t,
    js::{RegexExt, regex, utf16_len},
};

const DEFAULT_ENDPOINT: &str = "https://ai.trkhoang.com/v1";
const DEFAULT_MODEL: &str = "qwen3:8b";
const OPENAI_PATH: &str = "/v1";
const OLLAMA_PORTS: [u16; 2] = [11434, 11435];
const LOOPBACK_HOSTS: [&str; 3] = ["localhost", "127.0.0.1", "[::1]"];
const CONNECTION_FIELDS: [&str; 4] = ["endpoint", "model", "provider", "apiKey"];
const MAX_ENDPOINT_CHARS: usize = 500;
const MAX_MODEL_CHARS: usize = 160;
const MAX_API_KEY_CHARS: usize = 8192;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    OpenAi,
    Ollama,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Connection {
    pub provider: Provider,
    pub endpoint: String,
    pub model: String,
    #[serde(skip)]
    pub api_key: Option<String>,
}

pub enum Configuration {
    Server,
    Custom {
        connection: Connection,
        clear_key: bool,
    },
}

fn invalid(key: &str) -> Error {
    Error::new(t(key))
}

fn text_within(value: &Value, max: usize) -> Option<&str> {
    value.as_str().filter(|text| utf16_len(text) <= max)
}

impl Connection {
    pub fn server() -> Self {
        Self {
            provider: Provider::OpenAi,
            endpoint: DEFAULT_ENDPOINT.to_owned(),
            model: DEFAULT_MODEL.to_owned(),
            api_key: None,
        }
    }

    pub fn is_server(&self) -> bool {
        self.endpoint == DEFAULT_ENDPOINT
    }

    pub fn parse(value: &Value) -> Result<Self> {
        let fields = value
            .as_object()
            .filter(|fields| {
                fields
                    .keys()
                    .all(|key| CONNECTION_FIELDS.contains(&key.as_str()))
            })
            .ok_or_else(|| invalid("aiInvalidConnection"))?;
        let field = |key: &str| fields.get(key).unwrap_or(&Value::Null);
        let endpoint = text_within(field("endpoint"), MAX_ENDPOINT_CHARS);
        let model = text_within(field("model"), MAX_MODEL_CHARS)
            .map(str::trim)
            .filter(|model| !model.is_empty() && !regex!(r"[\s\x00-\x1f]").test(model));
        let (Some(endpoint), Some(model)) = (endpoint, model) else {
            return Err(invalid("aiMissingConnection"));
        };
        let api_key = parse_api_key(field("apiKey"))?;
        let mut url = Url::parse(endpoint.trim()).map_err(|_| invalid("aiInvalidConnection"))?;
        check_url(&url)?;
        let provider = parse_provider(field("provider"), &url)?;
        url.set_path(&base_path(url.path(), provider));
        url.set_query(None);
        url.set_fragment(None);
        Ok(Self {
            provider,
            endpoint: url.as_str().trim_end_matches('/').to_owned(),
            model: model.to_owned(),
            api_key,
        })
    }
}

fn parse_api_key(value: &Value) -> Result<Option<String>> {
    if value.is_null() {
        return Ok(None);
    }
    let key = text_within(value, MAX_API_KEY_CHARS)
        .filter(|key| !regex!(r"[\x00-\x1f\x7f]").test(key))
        .ok_or_else(|| invalid("aiInvalidKey"))?;
    Ok((!key.is_empty()).then(|| key.to_owned()))
}

fn check_url(url: &Url) -> Result<()> {
    let is_local = url
        .host_str()
        .is_some_and(|host| LOOPBACK_HOSTS.contains(&host));
    let is_protected = url.scheme() == "https" || (url.scheme() == "http" && is_local);
    let has_extras = !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some_and(|query| !query.is_empty())
        || url.fragment().is_some_and(|fragment| !fragment.is_empty());
    if is_protected && !has_extras {
        Ok(())
    } else {
        Err(invalid("aiHttpsRequired"))
    }
}

fn parse_provider(value: &Value, url: &Url) -> Result<Provider> {
    match value.as_str().unwrap_or_default() {
        "openai" => Ok(Provider::OpenAi),
        "ollama" => Ok(Provider::Ollama),
        "" | "auto" => {
            let is_ollama = regex!(r"\/api(?:\/|$)").test(url.path())
                || url.port().is_some_and(|port| OLLAMA_PORTS.contains(&port));
            Ok(if is_ollama {
                Provider::Ollama
            } else {
                Provider::OpenAi
            })
        }
        _ => Err(invalid("aiInvalidProvider")),
    }
}

fn base_path(path: &str, provider: Provider) -> String {
    let without = |path: &str, suffix: &Regex| suffix.replace(path, "");
    let path = without(
        path,
        regex!(r"\/(?:chat\/completions|models|api\/(?:chat|tags))\/?$"),
    );
    let path = without(&path, regex!(r"\/$"));
    match provider {
        Provider::OpenAi if path.is_empty() => OPENAI_PATH.to_owned(),
        Provider::OpenAi => path,
        Provider::Ollama => without(&path, regex!(r"\/api$")),
    }
}

impl Configuration {
    pub fn parse(value: &Value) -> Result<Self> {
        let mut fields: Map<String, Value> = value
            .as_object()
            .cloned()
            .ok_or_else(|| invalid("aiInvalidSettings"))?;
        let mode = fields.remove("mode").unwrap_or_else(|| "custom".into());
        let clear_key = fields.remove("clearKey").unwrap_or(Value::Bool(false));
        match (mode.as_str(), clear_key) {
            (Some("server"), Value::Bool(_)) if fields.is_empty() => Ok(Self::Server),
            (Some("server"), Value::Bool(_)) => Err(invalid("aiDefaultConfiguration")),
            (Some("custom"), Value::Bool(clear_key)) => Ok(Self::Custom {
                connection: Connection::parse(&fields.into())?,
                clear_key,
            }),
            _ => Err(invalid("aiChooseMode")),
        }
    }
}
