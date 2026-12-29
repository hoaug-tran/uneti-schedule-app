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

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;

    fn placeholders(text: &str) -> BTreeSet<&str> {
        text.split('{')
            .skip(1)
            .filter_map(|part| Some(part.split_once('}')?.0))
            .collect()
    }

    #[test]
    fn both_languages_say_the_same_things() {
        let languages = [Lang::Vi, Lang::En].map(|lang| TRANSLATIONS[lang.code()].as_object());
        let [Some(vi), Some(en)] = languages else {
            panic!("both languages are translated");
        };
        assert!(vi.keys().eq(en.keys()));
        for key in vi.keys() {
            let (vi, en) = (t_in(Lang::Vi, key), t_in(Lang::En, key));
            assert!(!vi.is_empty() && !en.is_empty(), "{key}");
            assert_eq!(placeholders(vi), placeholders(en), "{key}");
        }
    }
}
