use std::sync::LazyLock;

use regress::Regex;
use serde_json::Value;

use crate::core::{
    format::strip_marks,
    js::{self, regex},
};

const ABBREVIATIONS: [(&str, &str); 49] = [
    (
        r"\bnext (?=monday|tuesday|wednesday|thursday|friday|saturday|sunday)",
        "tuan sau ",
    ),
    (
        r"\blast (?=monday|tuesday|wednesday|thursday|friday|saturday|sunday)",
        "tuan truoc ",
    ),
    (r"\bday after tomorrow\b", "ngay kia"),
    (r"\bnext week\b", "tuan sau"),
    (r"\bthis week\b", "tuan nay"),
    (r"\blast week\b", "tuan truoc"),
    (r"\btomorrow\b", "ngay mai"),
    (r"\byesterday\b", "hom qua"),
    (r"\btoday\b", "hom nay"),
    (r"\bmonday\b", "thu 2"),
    (r"\btuesday\b", "thu 3"),
    (r"\bwednesday\b", "thu 4"),
    (r"\bthursday\b", "thu 5"),
    (r"\bfriday\b", "thu 6"),
    (r"\bsaturday\b", "thu 7"),
    (r"\bsunday\b", "chu nhat"),
    (r"\bgrade improvement\b", "cai thien diem"),
    (r"\bretakes?\b", "hoc lai"),
    (r"\b(regulations?|rules?|policies|policy)\b", "quy dinh"),
    (r"\bgraduation\b", "tot nghiep"),
    (r"\b(?:lowest|worst)\b", "thap nhat"),
    (r"\b(?:highest|best)\b", "cao nhat"),
    (r"\bscores?\b", "diem"),
    (r"\bdowngrade\b", "ha bac"),
    (r"\bscholarships?\b", "hoc bong"),
    (r"\bcredits?\b", "tin chi"),
    (r"\bclasses\b", "hoc"),
    (r"\bschedule\b", "lich"),
    (r"\bexams?\b", "thi"),
    (r"\bgrades?\b", "diem"),
    (r"\bcourses?\b", "mon"),
    (r"\bsimulate\b", "mo phong"),
    (r"\btarget\b", "muc tieu"),
    (r"\btbc\b", "gpa"),
    (r"\btc\b", "tin chi"),
    (r"\bhk\b", "hoc ky"),
    (r"\bsv\b", "sinh vien"),
    (r"\bctk\b", "chuong trinh khung"),
    (r"\bgdtc\b", "giao duc the chat"),
    (r"\bgdqp\b", "giao duc quoc phong"),
    (r"\bbnh\b", "bao nhieu"),
    (r"\bdc\b", "duoc"),
    (r"\bko\b", "khong"),
    (r"\brot\b", "truot"),
    (r"\bthe duc\b", "giao duc the chat"),
    (r"\btriet\b(?! hoc)", "triet hoc"),
    (r"\bcnxh\b", "chu nghia xa hoi"),
    (r"\bki\b", "ky"),
    (r"\bt([2-7])\b(?= (?:tuan|nay|toi|sau))", "thu $1"),
];

static REPLACEMENTS: LazyLock<Vec<(Regex, &str)>> = LazyLock::new(|| {
    ABBREVIATIONS
        .iter()
        .map(|(pattern, replacement)| (Regex::new(pattern).expect("valid pattern"), *replacement))
        .collect()
});

pub fn fold(text: &str) -> String {
    strip_marks(text)
        .replace('đ', "d")
        .replace('Đ', "D")
        .to_lowercase()
}

pub fn fold_value(value: &Value) -> String {
    fold(&js::text_or(value, ""))
}

pub fn normalize_query(text: &str) -> String {
    REPLACEMENTS
        .iter()
        .fold(fold(text), |text, (pattern, replacement)| {
            pattern.replace_all(&text, replacement)
        })
}

pub fn single_spaced(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn words_of(text: &str) -> Vec<String> {
    let folded = fold(text);
    regex!(r"[a-z0-9+#]+")
        .find_iter(&folded)
        .map(|word| folded[word.range()].to_owned())
        .collect()
}
