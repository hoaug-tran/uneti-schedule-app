use std::{collections::HashSet, sync::LazyLock};

use chrono::{Datelike, NaiveDate};
use indexmap::IndexSet;
use regress::Regex;

use crate::core::js::{self, RegexExt, number_text, regex, to_fixed};

const KEY_DIGITS: usize = 2;
const MAX_DERIVED_FROM: usize = 48;
const MAX_DERIVED_VALUE: f64 = 500.0;
const MAX_PRODUCT: f64 = 1000.0;
const MIN_DIVISOR: f64 = 0.5;
const RETAKE_LIMIT_SHARE: f64 = 0.05;
const RANK_THRESHOLDS: [f64; 7] = [1.0, 2.0, 2.2, 2.5, 3.2, 3.6, 4.0];
const EVERYDAY_NUMBERS: [f64; 11] = [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 5.0, 10.0];
const REGULATION_NUMBER: f64 = 832.0;
const FIRST_YEAR: f64 = 2015.0;
const LAST_YEAR: f64 = 2040.0;

const WEEKDAYS: [&str; 7] = [
    "chủ nhật|sunday",
    "thứ (?:2|hai)|monday",
    "thứ (?:3|ba)|tuesday",
    "thứ (?:4|tư)|wednesday",
    "thứ (?:5|năm)|thursday",
    "thứ (?:6|sáu)|friday",
    "thứ (?:7|bảy)|saturday",
];

fn ignoring_case(pattern: &str) -> Regex {
    Regex::with_flags(pattern, "i").expect("valid pattern")
}

static WEEKDAY_NAMES: LazyLock<[Regex; 7]> = LazyLock::new(|| WEEKDAYS.map(ignoring_case));
static DATED_WEEKDAY: LazyLock<Regex> = LazyLock::new(|| {
    ignoring_case(&format!(
        r"({})[^\d\n]{{0,12}}(\d{{4}})-(\d{{2}})-(\d{{2}})",
        WEEKDAYS.join("|")
    ))
});

struct Figure<'a> {
    raw: &'a str,
    value: f64,
}

fn figures_in(text: &str) -> impl Iterator<Item = Figure<'_>> {
    regex!(r"\d+(?:[.,]\d+)?").find_iter(text).map(|found| {
        let raw = &text[found.range()];
        Figure {
            raw,
            value: raw.replace(',', ".").parse().unwrap_or(f64::NAN),
        }
    })
}

fn key_of(value: f64) -> String {
    if !value.is_finite() {
        return String::new();
    }
    let rounded = to_fixed(value, KEY_DIGITS).parse().unwrap_or(value);
    number_text(rounded)
}

struct Evidence {
    stated: HashSet<String>,
    derived: HashSet<String>,
}

impl Evidence {
    fn read(text: &str) -> Self {
        let values: Vec<f64> = figures_in(text).map(|figure| figure.value).collect();
        Self {
            stated: values.iter().copied().map(key_of).collect(),
            derived: derived_from(&values),
        }
    }
}

fn derived_from(values: &[f64]) -> HashSet<String> {
    let values: Vec<f64> = values
        .iter()
        .copied()
        .filter(|value| value.abs() <= MAX_DERIVED_VALUE)
        .take(MAX_DERIVED_FROM)
        .collect();
    let mut derived = Vec::new();
    for (index, &a) in values.iter().enumerate() {
        derived.extend([a, js::round(a), a * RETAKE_LIMIT_SHARE]);
        for &b in &values[index + 1..] {
            derived.extend([(a - b).abs(), a + b]);
            derived.extend((a * b <= MAX_PRODUCT).then_some(a * b));
            derived.extend((b >= MIN_DIVISOR).then(|| a / b));
            derived.extend((a >= MIN_DIVISOR).then(|| b / a));
        }
    }
    derived.into_iter().map(key_of).collect()
}

fn digits_of(text: &str) -> String {
    text.chars().filter(char::is_ascii_digit).collect()
}

fn unsupported_money(text: &str, evidence: &str) -> Vec<String> {
    let known: HashSet<String> = regex!(r"\d[\d.,]*")
        .find_iter(evidence)
        .map(|found| digits_of(&evidence[found.range()]))
        .collect();
    regex!(r"\d[\d.,]*\s*(?:đồng|vnđ|vnd|nghìn|triệu|k\b)", "iu")
        .find_iter(text)
        .map(|found| digits_of(&text[found.range()]))
        .filter(|digits| !known.contains(digits))
        .collect()
}

fn unsupported_names(text: &str, evidence: &str) -> Vec<String> {
    let known = evidence.to_lowercase();
    let lecturers = regex!(
        r"(?:[Tt]hầy|[Cc]ô|[Gg]iảng viên|GV)(?: giáo)?:? ((?:\p{Lu}\p{Ll}*)(?: \p{Lu}\p{Ll}*)+)",
        "u"
    )
    .find_iter(text)
    .filter_map(|found| found.group(1))
    .map(|range| &text[range]);
    let offices = regex!(r"(?:Phòng|Trung tâm|Viện) \p{Lu}[\p{L}&]*(?: \p{L}+)?", "u")
        .find_iter(text)
        .map(|found| &text[found.range()])
        .filter(|name| !name.starts_with("Phòng Đào"));
    lecturers
        .chain(offices)
        .filter(|name| !known.contains(&name.to_lowercase()))
        .map(str::to_owned)
        .collect()
}

fn wrong_weekdays(text: &str) -> Vec<String> {
    DATED_WEEKDAY
        .find_iter(text)
        .filter(|found| {
            let part = |index| found.group(index).map_or("", |range| &text[range]);
            let day = NaiveDate::from_ymd_opt(
                part(2).parse().unwrap_or_default(),
                part(3).parse().unwrap_or_default(),
                part(4).parse().unwrap_or_default(),
            );
            !day.is_some_and(|day| {
                WEEKDAY_NAMES[day.weekday().num_days_from_sunday() as usize].test(part(1))
            })
        })
        .map(|found| text[found.range()].to_owned())
        .collect()
}

struct Claim<'a> {
    text: &'a str,
    raw: String,
    either: String,
    value: f64,
    key: String,
}

impl<'a> Claim<'a> {
    fn new(figure: &Figure, text: &'a str) -> Self {
        let key = key_of(figure.value);
        let raw = figure.raw.replace(['.', ','], "[.,]");
        let either = format!("(?:{raw}|{}0?)", key.replace('.', "[.,]"));
        Self {
            text,
            raw,
            either,
            value: figure.value,
            key,
        }
    }

    fn says(&self, pattern: &str) -> bool {
        ignoring_case(pattern).test(self.text)
    }

    fn follows(&self, words: &str, distance: usize) -> bool {
        self.says(&format!(
            r"(?:{words})[^0-9\n\r]{{0,{distance}}}?{}",
            self.either
        ))
    }

    fn precedes(&self, words: &str, distance: usize) -> bool {
        self.says(&format!(
            r"{}[^0-9\n\r]{{0,{distance}}}?(?:{words})",
            self.either
        ))
    }

    fn is_gpa(&self) -> bool {
        self.says(&format!(
            r"(?:gpa|cpa|điểm trung bình|tích lũy|tbc)[^0-9\n\r]{{0,35}}?{}(?![0-9]|[.,][0-9])",
            self.either
        ))
    }

    fn is_threshold(&self) -> bool {
        RANK_THRESHOLDS.contains(&self.value)
    }

    fn is_supported(&self, evidence: &Evidence) -> bool {
        if self.key.is_empty() {
            return false;
        }
        if evidence.stated.contains(&self.key) {
            return true;
        }
        let is_derived = evidence.derived.contains(&self.key);
        if self.is_gpa() {
            self.is_supported_gpa(is_derived)
        } else {
            is_derived || self.is_known_threshold() || self.is_reference()
        }
    }

    fn is_supported_gpa(&self, is_derived: bool) -> bool {
        let is_difference = is_derived
            && self.follows(
                "tăng|giảm|chênh|thiếu|thêm|cách|diff|increase|decrease|need",
                20,
            );
        let is_goal = self.is_threshold()
            && self.follows(
                "ngưỡng|mức|loại|thang|hệ|tối đa|xuất sắc|giỏi|khá|trung bình|scale|đạt",
                25,
            );
        is_difference || is_goal
    }

    fn is_known_threshold(&self) -> bool {
        const RANK_WORDS: &str = "ngưỡng|xếp loại|loại|xuất sắc|giỏi|khá|trung bình|thang|hệ|mốc";
        self.is_threshold() && (self.follows(RANK_WORDS, 25) || self.precedes(RANK_WORDS, 25))
    }

    fn is_reference(&self) -> bool {
        let raw = &self.raw;
        let is_year = self.value.fract() == 0.0 && (FIRST_YEAR..=LAST_YEAR).contains(&self.value);
        self.value == REGULATION_NUMBER
            || is_year
            || EVERYDAY_NUMBERS.contains(&self.value)
            || [
                format!(r"(?:^|[\n\r])\s*{raw}\s*[.)]"),
                format!(r"(?:Điều|Khoản|QĐ|Nghị định|Trang|Article|Page)\s*{raw}"),
                format!(r"(?:hệ|thang|thang điểm|scale)\s*{raw}"),
                format!(r"(?:lúc|vào|tiết|ca|ngày|năm|tháng|thứ)\s*{raw}"),
                format!(r"\b{raw}\s*(?:h|giờ|phút|bước|lý do)"),
            ]
            .iter()
            .any(|pattern| self.says(pattern))
    }
}

fn unsupported_figures(text: &str, evidence: &str) -> Vec<String> {
    let evidence = Evidence::read(evidence);
    let unsupported: IndexSet<String> = figures_in(text)
        .map(|figure| Claim::new(&figure, text))
        .filter(|claim| !claim.is_supported(&evidence))
        .map(|claim| claim.key)
        .collect();
    Vec::from_iter(unsupported)
}

pub fn unsupported_claims(answer: &str, evidence: &str) -> Vec<String> {
    let checks: [fn(&str, &str) -> Vec<String>; 4] = [
        unsupported_money,
        unsupported_names,
        |answer, _| wrong_weekdays(answer),
        unsupported_figures,
    ];
    checks
        .iter()
        .map(|check| check(answer, evidence))
        .find(|claims| !claims.is_empty())
        .unwrap_or_default()
}
