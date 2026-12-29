use serde_json::Value;
use unicode_normalization::UnicodeNormalization;

use super::js;

pub struct Rank {
    pub min: f64,
    pub name: &'static str,
    pub english: &'static str,
}

const fn rank(min: f64, name: &'static str, english: &'static str) -> Rank {
    Rank { min, name, english }
}

const LOWEST_NAMED_RANK: usize = 5;
const GPA_DIGITS: i32 = 2;

pub const RANKS: [Rank; 7] = [
    rank(3.6, "Xuất sắc", "Excellent"),
    rank(3.2, "Giỏi", "Good"),
    rank(2.5, "Khá", "Fair"),
    rank(2.2, "Trung bình khá", "Above average"),
    rank(2.0, "Trung bình", "Average"),
    rank(1.0, "Yếu", "Poor"),
    rank(0.0, "Kém", "Very poor"),
];

pub fn number_of(value: &Value) -> Option<f64> {
    match value {
        Value::Number(number) => number.as_f64().filter(|n| n.is_finite()),
        Value::String(text) => parse_decimal(text),
        _ => None,
    }
}

pub fn parse_decimal(text: &str) -> Option<f64> {
    let text = text.trim();
    let digits = text.strip_prefix(['+', '-']).unwrap_or(text);
    let is_decimal = digits.bytes().any(|b| b.is_ascii_digit())
        && digits
            .bytes()
            .all(|b| b.is_ascii_digit() || matches!(b, b'.' | b','))
        && digits.bytes().filter(|b| !b.is_ascii_digit()).count() <= 1;
    is_decimal
        .then(|| text.replace(',', ".").parse().ok())
        .flatten()
}

pub fn rank_for(gpa: f64) -> &'static Rank {
    let rounded = js::round_to(gpa, GPA_DIGITS);
    RANKS
        .iter()
        .find(|rank| rounded >= rank.min)
        .unwrap_or(&RANKS[LOWEST_NAMED_RANK])
}

pub fn rank_of(gpa: Option<f64>) -> &'static str {
    gpa.map_or("", |gpa| rank_for(gpa).name)
}

pub fn rank_named(name: &str) -> Option<&'static Rank> {
    RANKS.iter().find(|rank| rank.name == name.trim())
}

pub fn strip_marks(text: &str) -> String {
    text.nfd()
        .filter(|c| !('\u{300}'..='\u{36f}').contains(c))
        .collect()
}

pub fn normalize_text(value: &Value) -> String {
    let plain = strip_marks(&js::text_or_empty(value).to_lowercase());
    plain
        .split(|c: char| c.is_whitespace() || c == '-' || c == '_')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn course_key_of(row: &Value) -> String {
    let candidate = js::first_truthy(
        row,
        &[
            "courseKey",
            "courseId",
            "maHocPhan",
            "subjectId",
            "maMonHoc",
            "subjectCode",
            "code",
        ],
    );
    js::text_or_empty(candidate).trim().to_lowercase()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::golden;

    #[test]
    fn matches_the_javascript_results() {
        golden::check("format", |name, args| {
            Ok(match name {
                "numberOf" => js::opt_num(number_of(&args[0])),
                "formatScore" => {
                    let digits = args[1].as_u64().unwrap_or_default() as usize;
                    number_of(&args[0])
                        .map_or(String::new(), |score| js::to_fixed(score, digits))
                        .into()
                }
                "rankOf" => rank_of(number_of(&args[0])).into(),
                "normalizeText" => normalize_text(&args[0]).into(),
                "courseKeyOf" => json!(course_key_of(&args[0])),
                _ => return Err(golden::unsupported(name)),
            })
        });
    }
}
