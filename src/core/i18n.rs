use std::sync::{
    LazyLock,
    atomic::{AtomicBool, Ordering},
};

use serde_json::Value;

use super::js;

static TRANSLATIONS: LazyLock<Value> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../resources/i18n.json")).expect("valid translations")
});
static ENGLISH: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Lang {
    Vi,
    En,
}

impl Lang {
    pub fn parse(code: &str) -> Option<Self> {
        match code {
            "vi" => Some(Self::Vi),
            "en" => Some(Self::En),
            _ => None,
        }
    }

    pub fn code(self) -> &'static str {
        match self {
            Self::Vi => "vi",
            Self::En => "en",
        }
    }

    pub fn is_en(self) -> bool {
        self == Self::En
    }
}

pub fn set_lang(lang: Lang) {
    ENGLISH.store(lang.is_en(), Ordering::Relaxed);
}

pub fn lang() -> Lang {
    if ENGLISH.load(Ordering::Relaxed) {
        Lang::En
    } else {
        Lang::Vi
    }
}

pub fn t(key: &str) -> String {
    t_in(lang(), key).to_owned()
}

pub fn t_in(lang: Lang, key: &str) -> &str {
    TRANSLATIONS[lang.code()][key].as_str().unwrap_or(key)
}

pub fn t_with(key: &str, params: &[(&str, &Value)]) -> String {
    params.iter().fold(t(key), |text, (name, value)| {
        text.replace(&format!("{{{name}}}"), &js::text(value))
    })
}
