use serde_json::{Map, Value};

macro_rules! regex {
    ($pattern:literal) => {
        $crate::core::js::regex!($pattern, "")
    };
    ($pattern:literal, $flags:literal) => {{
        static REGEX: std::sync::LazyLock<regress::Regex> = std::sync::LazyLock::new(|| {
            regress::Regex::with_flags($pattern, $flags).expect("valid pattern")
        });
        &*REGEX
    }};
}
pub(crate) use regex;

macro_rules! shared_json {
    ($path:literal) => {{
        static JSON: std::sync::LazyLock<serde_json::Value> = std::sync::LazyLock::new(|| {
            serde_json::from_str(include_str!(concat!(
                env!("CARGO_MANIFEST_DIR"),
                "/resources/",
                $path
            )))
            .expect("valid shared data")
        });
        &*JSON
    }};
}
pub(crate) use shared_json;

pub trait RegexExt {
    fn test(&self, text: &str) -> bool;
    fn group<'t>(&self, text: &'t str, index: usize) -> Option<&'t str>;
}

impl RegexExt for regress::Regex {
    fn test(&self, text: &str) -> bool {
        self.find(text).is_some()
    }

    fn group<'t>(&self, text: &'t str, index: usize) -> Option<&'t str> {
        self.find(text)?.group(index).map(|range| &text[range])
    }
}

const MAX_SAFE_INTEGER: f64 = 9_007_199_254_740_991.0;
const EXACT_DIGITS: usize = 60;

pub fn num(value: f64) -> Value {
    if value.fract() == 0.0 && value.abs() <= MAX_SAFE_INTEGER {
        Value::from(value as i64)
    } else {
        Value::from(value)
    }
}

pub fn opt_num(value: Option<f64>) -> Value {
    value.map_or(Value::Null, num)
}

pub fn truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(flag) => *flag,
        Value::Number(number) => number.as_f64().is_some_and(|n| n != 0.0),
        Value::String(text) => !text.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

pub fn text(value: &Value) -> String {
    match value {
        Value::Null => "null".into(),
        Value::Bool(flag) => flag.to_string(),
        Value::Number(number) => number_text(number.as_f64().unwrap_or(f64::NAN)),
        Value::String(text) => text.clone(),
        Value::Array(items) => items
            .iter()
            .map(|item| {
                if item.is_null() {
                    String::new()
                } else {
                    text(item)
                }
            })
            .collect::<Vec<_>>()
            .join(","),
        Value::Object(_) => "[object Object]".into(),
    }
}

pub fn number_text(value: f64) -> String {
    if value == 0.0 {
        "0".into()
    } else {
        value.to_string()
    }
}

pub fn text_or_empty(value: &Value) -> String {
    if truthy(value) {
        text(value)
    } else {
        String::new()
    }
}

pub fn text_or(value: &Value, fallback: &str) -> String {
    if value.is_null() {
        fallback.to_owned()
    } else {
        text(value)
    }
}

pub fn items(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

pub fn first_set<'a>(row: &'a Value, keys: &[&str]) -> &'a Value {
    keys.iter()
        .map(|key| &row[*key])
        .find(|value| !value.is_null())
        .unwrap_or(&Value::Null)
}

pub fn first_truthy<'a>(row: &'a Value, keys: &[&str]) -> &'a Value {
    keys.iter()
        .map(|key| &row[*key])
        .find(|value| truthy(value))
        .unwrap_or(&Value::Null)
}

pub fn is_yes(value: &Value) -> bool {
    value.as_f64() == Some(1.0)
        || matches!(value.as_str(), Some("1"))
        || text(value).eq_ignore_ascii_case("true")
}

pub fn to_number(value: &Value) -> f64 {
    match value {
        Value::Null => 0.0,
        Value::Bool(flag) => f64::from(*flag),
        Value::Number(number) => number.as_f64().unwrap_or(f64::NAN),
        Value::String(text) if text.trim().is_empty() => 0.0,
        Value::String(text) => text.trim().parse().unwrap_or(f64::NAN),
        Value::Array(_) | Value::Object(_) => f64::NAN,
    }
}

pub fn number_or_zero(value: &Value) -> f64 {
    let number = to_number(value);
    if number.is_nan() { 0.0 } else { number }
}

pub fn round(value: f64) -> f64 {
    let floor = value.floor();
    if value - floor >= 0.5 {
        floor + 1.0
    } else {
        floor
    }
}

pub fn round_to(value: f64, digits: i32) -> f64 {
    let scale = 10f64.powi(digits);
    round((value + f64::EPSILON) * scale) / scale
}

pub fn to_fixed(value: f64, digits: usize) -> String {
    let exact = format!("{:.*}", digits + EXACT_DIGITS, value.abs());
    let (kept, dropped) = exact.split_at(exact.len() - EXACT_DIGITS);
    let mut rounded: Vec<u8> = kept.trim_end_matches('.').bytes().collect();
    if dropped.as_bytes()[0] >= b'5' {
        increment(&mut rounded);
    }
    let rounded = String::from_utf8(rounded).expect("ascii digits");
    if value < 0.0 {
        format!("-{rounded}")
    } else {
        rounded
    }
}

fn increment(digits: &mut Vec<u8>) {
    for digit in digits.iter_mut().rev() {
        match digit {
            b'.' => {}
            b'9' => *digit = b'0',
            _ => {
                *digit += 1;
                return;
            }
        }
    }
    digits.insert(0, b'1');
}

pub fn utf16_len(text: &str) -> usize {
    text.encode_utf16().count()
}

pub fn utf16_prefix(text: &str, max: usize) -> &str {
    let mut used = 0;
    for (index, character) in text.char_indices() {
        used += character.len_utf16();
        if used > max {
            return &text[..index];
        }
    }
    text
}

pub fn merged(base: &Value, extra: Value) -> Map<String, Value> {
    let mut row = base.as_object().cloned().unwrap_or_default();
    if let Value::Object(extra) = extra {
        row.extend(extra);
    }
    row
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rounds_ties_like_javascript() {
        assert_eq!(to_fixed(2.125, 2), "2.13");
        assert_eq!(to_fixed(1.005, 2), "1.00");
        assert_eq!(to_fixed(2.5, 0), "3");
        assert_eq!(to_fixed(9.95, 1), "9.9");
        assert_eq!(to_fixed(-2.5, 0), "-3");
        assert_eq!(to_fixed(9.999, 1), "10.0");
        assert_eq!(round(-2.5), -2.0);
        assert_eq!(round(0.49999999999999994), 0.0);
    }

    #[test]
    fn counts_utf16_units() {
        assert_eq!(utf16_len("a😀"), 3);
        assert_eq!(utf16_prefix("a😀b", 2), "a");
        assert_eq!(utf16_prefix("a😀b", 3), "a😀");
    }
}
