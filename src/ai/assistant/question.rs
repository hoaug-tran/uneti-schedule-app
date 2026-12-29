use crate::{
    ai::{agent::View, limits::QUESTION_CHARS},
    core::{
        error::{Error, Result},
        i18n::t,
        js::{RegexExt, regex, utf16_len},
    },
};

#[derive(Debug)]
pub struct Question {
    pub message: String,
    pub share_data: bool,
    pub view: View,
}

fn has_credentials(message: &str) -> bool {
    regex!(
        r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|(?:\bBearer\s+[a-zA-Z0-9._-]{12,}|\bsk-[a-zA-Z0-9_-]{16,}|\bghp_[a-zA-Z0-9]{20,}|\bAIza[0-9A-Za-z_-]{20,}|(?:password|passwd|api[_ -]?key|access[_ -]?token|secret[_ -]?key)\s*[:=]\s*\S{6,})",
        "i"
    )
    .test(message)
}

impl Question {
    pub fn new(message: &str, share_data: bool, view: View) -> Result<Self> {
        let message = message.trim();
        if message.is_empty() || utf16_len(message) > QUESTION_CHARS {
            return Err(Error::new(t("aiInvalidQuestion")));
        }
        if has_credentials(message) {
            return Err(Error::new(t("aiCredentialsInQuestion")));
        }
        Ok(Self {
            message: message.to_owned(),
            share_data,
            view,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn error_of(message: &str) -> String {
        Question::new(message, true, View::Schedule)
            .unwrap_err()
            .to_string()
    }

    #[test]
    fn accepts_only_questions_of_a_sensible_length() {
        let question = Question::new(" Mai học gì? ", true, View::Schedule).unwrap();
        assert_eq!(question.message, "Mai học gì?");
        for message in [" ".to_owned(), "x".repeat(QUESTION_CHARS + 1)] {
            assert_eq!(error_of(&message), t("aiInvalidQuestion"));
        }
    }

    #[test]
    fn refuses_to_send_credentials() {
        for message in [
            "password: hunter22",
            "Bearer abcdefghijklmnop",
            "-----BEGIN RSA PRIVATE KEY-----",
        ] {
            assert_eq!(error_of(message), t("aiCredentialsInQuestion"));
        }
    }
}
