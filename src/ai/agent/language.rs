use std::collections::HashSet;

use crate::{
    ai::client::without_thinking,
    core::{
        i18n::Lang,
        js::{RegexExt, regex},
    },
};

const MIN_ENGLISH_WORDS: usize = 2;
const REDACTED: &str = "[REDACTED]";

pub fn language_of(message: &str, fallback: Lang) -> Lang {
    if regex!(r"[À-ÖØ-ỹ]").test(message) {
        return Lang::Vi;
    }
    let message = message.to_lowercase();
    let words: HashSet<&str> = regex!(
        r"\b(?:what|when|which|where|how|who|why|is|are|does|did|my|have|many|much|should|will|for|and|there|any|this|next|week|exam|class|course|credits?|grades?|scores?|get|show)\b"
    )
    .find_iter(&message)
    .map(|found| &message[found.range()])
    .collect();
    if words.len() >= MIN_ENGLISH_WORDS {
        Lang::En
    } else {
        fallback
    }
}

pub fn language_name(lang: Lang) -> &'static str {
    match lang {
        Lang::Vi => "Vietnamese",
        Lang::En => "English",
    }
}

pub fn has_foreign_script(text: &str) -> bool {
    regex!(r"[\u3400-\u9fff]").test(text)
}

pub fn clean_text(text: &str) -> String {
    let text = without_thinking(text)
        .replace(['•', '·', '—', '–'], "-")
        .replace(">=", "≥")
        .replace("<=", "≤");
    let text =
        regex!(r"\b(?:Bearer\s+[A-Za-z0-9._-]{12,}|sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,})\b")
            .replace_all(&text, REDACTED);
    regex!(
        r"\b(?:password|passwd|api[_-]?key|access[_-]?token)\s*[:=]\s*\S+",
        "i"
    )
    .replace_all(&text, REDACTED)
}
