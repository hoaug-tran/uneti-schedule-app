mod agent;

use chrono::NaiveDateTime;
use serde_json::{Value, json};

use super::{
    agent::{clean_text, language_of},
    answers::direct::direct_answer,
    courses::{courses_named_in, match_courses, resolve_semesters},
    dates::{DateRange, resolve_dates},
    knowledge::{self, Thoroughness, regulation_checks, search, training_score_in},
    router::{is_thanks, route},
    rules::{is_injection, rule_answer},
    text::normalize_query,
    tools::{self, Call, Context, Moment, Records, Run, Tool},
};
use crate::{
    core::{date::ymd, i18n::Lang, js},
    golden::{self, assert_same},
    gpa::resolve_course_records,
    uneti::schedule::usable_weeks,
};

const QUESTION_TIME: &str = "2026-12-28T21:30:00";

fn time_of(text: &str) -> NaiveDateTime {
    text.parse().expect("golden time")
}

fn report(failures: Vec<String>, total: usize) {
    assert!(
        failures.is_empty(),
        "{} of {total} differ\n{}",
        failures.len(),
        failures[..failures.len().min(8)].join("\n")
    );
}

fn compare(cases: &[Value], actual: impl Fn(&Value) -> Value) {
    let failures = cases
        .iter()
        .filter_map(|case| {
            let actual = actual(case);
            let expected: Value = actual
                .as_object()?
                .keys()
                .map(|key| (key.clone(), case[key].clone()))
                .collect::<serde_json::Map<_, _>>()
                .into();
            golden::difference(
                &format!("{} / {}", case["fixture"], case["question"]),
                &expected,
                &actual,
            )
        })
        .collect();
    report(failures, cases.len());
}

fn call_json(call: &Call) -> Value {
    json!({ "name": call.tool.name(), "arguments": call.args })
}

fn own_cases(cases: &Value, fixture: &str) -> Vec<Value> {
    js::items(cases)
        .iter()
        .filter(|case| case["fixture"] == fixture)
        .cloned()
        .collect()
}

fn range_json(range: Option<DateRange>) -> Value {
    range.map_or(Value::Null, |range| {
        json!({
            "from": ymd(range.from),
            "to": ymd(range.to),
            "days": range.days.map(|days| days.into_iter().map(ymd).collect::<Vec<_>>()),
        })
    })
}

#[test]
fn understands_questions_like_the_javascript_app() {
    let ids: Vec<&str> = knowledge::library()
        .entries
        .iter()
        .map(|entry| entry.id.as_str())
        .collect();
    let today = time_of(QUESTION_TIME).date();
    let cases = golden::load("ai-questions");
    compare(js::items(&cases), |case| {
        let question = case["question"].as_str().expect("question");
        let found = search(question, 3);
        json!({
            "normalized": normalize_query(question),
            "dates": range_json(resolve_dates(question, today)),
            "knowledge": found.iter().map(|m| json!([m.entry.id, m.score])).collect::<Vec<_>>(),
            "checks": regulation_checks(question, &ids, Thoroughness::Everything),
            "thresholds": regulation_checks(question, &ids, Thoroughness::ThresholdsOnly),
            "training": training_score_in(question),
            "rule": rule_answer(question).map(|rule| json!({ "id": rule.source, "text": rule.text })),
            "isInjection": is_injection(question),
            "isThanks": is_thanks(question),
            "language": language_of(question, Lang::Vi).code(),
            "cleaned": clean_text(question),
        })
    });
}

#[test]
fn finds_courses_and_semesters_like_the_javascript_app() {
    let fixtures = golden::load("ai-fixtures");
    let cases = golden::load("ai-courses");
    for (fixture, data) in fixtures.as_object().expect("fixtures") {
        let courses = resolve_course_records(js::items(&data["academic"]["subjects"])).courses;
        let ids = |rows: Vec<&Value>| -> Vec<Value> {
            rows.iter().map(|row| row["courseId"].clone()).collect()
        };
        let own = own_cases(&cases, fixture);
        compare(&own, |case| {
            let question = case["question"].as_str().expect("question");
            json!({
                "named": ids(courses_named_in(question, &courses)),
                "matched": ids(match_courses(&courses, question)),
                "semesters": resolve_semesters(question, &data["academic"]),
            })
        });
    }
    assert_same(
        "fixtures",
        &json!(4),
        &json!(fixtures.as_object().map(|map| map.len())),
    );
}

fn records_of(fixture: &Value) -> Records {
    Records {
        academic: fixture["academic"].clone(),
        weeks: usable_weeks(
            serde_json::from_value(fixture["weeks"].clone()).expect("weeks"),
            golden::NOW,
        ),
    }
}

fn moment_of(fixture: &Value) -> Moment {
    Moment {
        local: time_of(fixture["now"].as_str().expect("time")),
        ms: golden::NOW,
    }
}

#[test]
fn runs_tools_like_the_javascript_app() {
    let fixtures = golden::load("ai-fixtures");
    let cases = golden::load("ai-tools");
    let failures: Vec<String> = js::items(&cases)
        .iter()
        .filter_map(|case| {
            let fixture = &fixtures[case["fixture"].as_str()?];
            let tool = Tool::parse(case["name"].as_str()?).expect("known tool");
            let context = Context {
                message: case["message"].as_str()?,
                is_only_call: case["singleCall"] == true,
                now: moment_of(fixture),
            };
            let mut result = tools::run(tool, &case["args"], &records_of(fixture), &context)
                .expect("tool result");
            if js::truthy(&result["error"]) {
                result["updatedAt"] = case["result"]["updatedAt"].clone();
            }
            let label = format!("{} {} {}", case["fixture"], case["name"], case["args"]);
            golden::difference(&label, &case["result"], &result).or_else(|| {
                let facts = json!(tools::facts(tool, &case["result"]));
                golden::difference(&format!("facts {label}"), &case["facts"], &facts)
            })
        })
        .collect();
    report(failures, js::items(&cases).len());
}

#[test]
fn routes_and_answers_questions_like_the_javascript_app() {
    let fixtures = golden::load("ai-fixtures");
    let cases = golden::load("ai-routes");
    for (name, fixture) in fixtures.as_object().expect("fixtures") {
        let records = records_of(fixture);
        let own = own_cases(&cases, name);
        compare(&own, |case| {
            let question = case["question"].as_str().expect("question");
            let now = moment_of(fixture);
            let Some(route) = route(question, &records, now.local) else {
                return json!({ "route": null });
            };
            let calls: Vec<_> = route.calls().collect();
            let results: Vec<Value> = calls
                .iter()
                .map(|call| {
                    let is_only_call =
                        calls.iter().filter(|other| other.tool == call.tool).count() == 1;
                    let context = Context {
                        message: question,
                        is_only_call,
                        now,
                    };
                    tools::run(call.tool, &call.args, &records, &context).expect("tool result")
                })
                .collect();
            let runs: Vec<Run> = calls
                .iter()
                .zip(&results)
                .map(|(call, result)| Run {
                    call: (*call).clone(),
                    result: result.clone(),
                })
                .collect();
            json!({
                "route": {
                    "calls": calls.iter().copied().map(call_json).collect::<Vec<_>>(),
                    "sourceId": route.source,
                    "text": route.render(&results),
                },
                "direct": direct_answer(question, &runs),
            })
        });
    }
}
