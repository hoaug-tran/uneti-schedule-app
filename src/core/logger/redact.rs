use reqwest::Url;
use serde_json::{Map, Value};

use crate::core::js::{self, RegexExt, regex};

const REDACTED: &str = "[REDACTED]";

pub fn redact_text(text: &str) -> String {
    let text = regex!(
        r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)",
        "g"
    )
    .replace_all(text, "[REDACTED_KEY]");
    let text = regex!(r#"(["']authorization["']\s*:\s*["'])[^"']*(["'])"#, "gi")
        .replace_all(&text, "$1[REDACTED]$2");
    let text = regex!(r#"https?:\/\/[^\s"'<>]+"#, "g")
        .replace_all_with(&text, |found| strip_query(found.as_str(&text)));
    let text = regex!(r"\b(Cookie\s*:\s*)[^\r\n]+", "gi").replace_all(&text, "$1[REDACTED]");
    let text = regex!(r"\b(Authorization\s*:\s*)(Bearer\s+)?[^\r\n]+", "gi")
        .replace_all(&text, "$1$2[REDACTED]");
    let text = regex!(
        r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*\b",
        "g"
    )
    .replace_all(&text, "[REDACTED_JWT]");
    let text = regex!(
        r"\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,})\b",
        "g"
    )
    .replace_all(&text, "[REDACTED_KEY]");
    let text =
        regex!(r"(Bearer\s+)(?!\[REDACTED\])[^\s;\[\]]+", "gi").replace_all(&text, "$1[REDACTED]");
    regex!(
        r#"(["']?(?:password|passwd|pwd|api_?key|token|access_token|refresh_token|cookie|cookies|studentId|student_id|maSinhVien|masv|secret|session)["']?\s*[:=]\s*["']?)(?!\[REDACTED(?:_JWT|_KEY)?\])[^"',;\s}\[\]]+(["']?)"#,
        "gi"
    )
    .replace_all(&text, "$1[REDACTED]$2")
}

fn strip_query(address: &str) -> String {
    match Url::parse(address) {
        Ok(url) => format!("{}{}", url.origin().ascii_serialization(), url.path()),
        Err(_) => "[REDACTED_URL]".into(),
    }
}

fn is_sensitive(key: &str) -> bool {
    regex!(
        r"(password|passwd|pwd|api_?key|access_?token|refresh_?token|token|cookies?|secret|student_?id|ma_?sinh_?vien|masv|credential|authorization)",
        "i"
    )
    .test(key)
}

fn redact_value(value: &Value) -> Value {
    match value {
        Value::String(text) => redact_text(text).into(),
        Value::Array(items) => items.iter().map(redact_value).collect(),
        Value::Object(fields) => Value::Object(redact_fields(fields)),
        other => other.clone(),
    }
}

fn redact_fields(fields: &Map<String, Value>) -> Map<String, Value> {
    fields
        .iter()
        .map(|(key, value)| {
            let value = if is_sensitive(key) {
                REDACTED.into()
            } else {
                redact_value(value)
            };
            (key.clone(), value)
        })
        .collect()
}

pub fn describe_context(context: &Value) -> String {
    match context {
        Value::Null => String::new(),
        Value::Object(fields) if fields.is_empty() => String::new(),
        Value::Object(_) | Value::Array(_) => format!(" {}", redact_value(context)),
        other => format!(" {}", redact_text(&js::text(other))),
    }
}
