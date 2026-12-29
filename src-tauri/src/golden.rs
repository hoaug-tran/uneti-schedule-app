use std::{fs, path::PathBuf};

use serde_json::Value;

use crate::core::error::{Error, Result};

pub const NOW: i64 = 1_762_918_200_000;
const FLOAT_TOLERANCE: f64 = 1e-9;
const MAX_REPORTED: usize = 5;

pub fn load(name: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests/golden")
        .join(format!("{name}.json"));
    serde_json::from_slice(&fs::read(path).expect("golden file")).expect("golden json")
}

pub fn difference(path: &str, expected: &Value, actual: &Value) -> Option<String> {
    match (expected, actual) {
        (Value::Number(a), Value::Number(b)) => {
            let (a, b) = (a.as_f64()?, b.as_f64()?);
            ((a - b).abs() > FLOAT_TOLERANCE * a.abs().max(1.0))
                .then(|| format!("{path}: expected {a}, got {b}"))
        }
        (Value::Array(a), Value::Array(b)) if a.len() == b.len() => a
            .iter()
            .zip(b)
            .enumerate()
            .find_map(|(index, (a, b))| difference(&format!("{path}[{index}]"), a, b)),
        (Value::Object(a), Value::Object(b)) => a
            .keys()
            .chain(b.keys())
            .find_map(|key| difference(&format!("{path}.{key}"), &expected[key], &actual[key])),
        _ => (expected != actual).then(|| format!("{path}: expected {expected}, got {actual}")),
    }
}

pub fn assert_same(name: &str, expected: &Value, actual: &Value) {
    if let Some(difference) = difference(name, expected, actual) {
        panic!("{difference}");
    }
}

pub fn check(file: &str, run: impl Fn(&str, &[Value]) -> Result<Value>) {
    check_cases(load(file).as_array().expect("cases"), run);
}

pub fn check_cases(cases: &[Value], run: impl Fn(&str, &[Value]) -> Result<Value>) {
    let failures: Vec<String> = cases
        .iter()
        .enumerate()
        .filter_map(|(index, case)| {
            let name = case["name"].as_str().expect("case name");
            let args = case["args"].as_array().expect("case args");
            let label = format!("#{index} {name}");
            let problem = match (run(name, args), case["error"].as_str()) {
                (Ok(actual), None) => difference(&label, &case["result"], &actual),
                (Err(error), Some(expected)) => (error.to_string() != expected)
                    .then(|| format!("{label}: expected error {expected}, got {error}")),
                (Ok(actual), Some(error)) => {
                    Some(format!("{label}: expected error {error}, got {actual}"))
                }
                (Err(error), None) => Some(format!("{label}: unexpected error {error}")),
            };
            problem.map(|problem| {
                let args = Value::from(args.to_vec()).to_string();
                format!(
                    "{problem}\n    args {}",
                    &args[..args.floor_char_boundary(1500)]
                )
            })
        })
        .collect();
    assert!(
        failures.is_empty(),
        "{} of {} cases differ\n{}",
        failures.len(),
        cases.len(),
        failures[..failures.len().min(MAX_REPORTED)].join("\n")
    );
}

pub fn unsupported(name: &str) -> Error {
    Error::new(format!("unsupported case {name}"))
}
