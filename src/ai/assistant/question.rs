use serde::Deserialize;
use serde_json::Value;

use crate::{
    ai::{agent::View, limits::QUESTION_CHARS},
    core::{
        error::{Error, Result},
        i18n::t,
        js::{RegexExt, regex, utf16_len},
    },
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Question {
    pub message: String,
    pub share_data: bool,
    #[serde(default)]
    pub view: View,
    pub request_id: Option<u32>,
}

fn has_credentials(message: &str) -> bool {
    regex!(
        r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|(?:\bBearer\s+[a-zA-Z0-9._-]{12,}|\bsk-[a-zA-Z0-9_-]{16,}|\bghp_[a-zA-Z0-9]{20,}|\bAIza[0-9A-Za-z_-]{20,}|(?:password|passwd|api[_ -]?key|access[_ -]?token|secret[_ -]?key)\s*[:=]\s*\S{6,})",
        "i"
    )
    .test(message)
}

impl Question {
    pub fn parse(request: Value) -> Result<Self> {
        let mut question: Self = serde_json::from_value(request)
            .ok()
            .filter(|question: &Self| {
                !question.message.trim().is_empty()
                    && utf16_len(&question.message) <= QUESTION_CHARS
            })
            .ok_or_else(|| Error::new(t("aiInvalidQuestion")))?;
        if has_credentials(&question.message) {
            return Err(Error::new(t("aiCredentialsInQuestion")));
        }
        question.message = question.message.trim().to_owned();
        Ok(question)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn error_of(request: Value) -> String {
        Question::parse(request).unwrap_err().to_string()
    }

    #[test]
    fn accepts_only_well_formed_questions() {
        let question =
            Question::parse(json!({ "message": " Mai học gì? ", "shareData": true })).unwrap();
        assert_eq!(question.message, "Mai học gì?");
        assert_eq!(question.view, View::Schedule);

        for request in [
            json!({ "message": " ", "shareData": true }),
            json!({ "message": "x", "shareData": "yes" }),
            json!({ "message": "x", "shareData": true, "view": "other" }),
            json!({ "message": "x", "shareData": true, "requestId": -1 }),
            json!({ "message": "x", "shareData": true, "admin": true }),
            json!({ "message": "x".repeat(QUESTION_CHARS + 1), "shareData": true }),
            json!(null),
        ] {
            assert_eq!(error_of(request), t("aiInvalidQuestion"));
        }
    }

    #[test]
    fn refuses_to_send_credentials() {
        for message in [
            "password: hunter22",
            "Bearer abcdefghijklmnop",
            "-----BEGIN RSA PRIVATE KEY-----",
        ] {
            let request = json!({ "message": message, "shareData": true });
            assert_eq!(error_of(request), t("aiCredentialsInQuestion"));
        }
    }
}
