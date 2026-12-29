use chrono::NaiveDate;
use regress::Regex;
use serde_json::{Value, json};

use crate::{
    ai::{
        courses::{courses_named_in, lecturer_words},
        dates::resolve_dates,
        knowledge::training_score_in,
        rules::rank_asked,
        text::fold,
        tools::{Call, Records, Tool},
    },
    core::js::{RegexExt, num, regex},
};

const MAX_NAMED_COURSES: usize = 2;

pub fn personal_words() -> &'static Regex {
    regex!(r"\b(tao|toi|minh|em|t|tui|cua|my|nguy co|hien tai|ky nay|ky truoc)\b")
}

pub fn asks_exam_dates(message: &str, today: NaiveDate) -> bool {
    regex!(r"(?:^|\s)(?:lịch )?thi(?=[\s?.,!]|$)", "i").test(message)
        && !regex!(r"\b(?:diem|qua trinh|duoc may|hoc phan|quy dinh|cam thi)\b")
            .test(&fold(message))
        && resolve_dates(message, today).is_some()
}

fn degree_plan(query: &str) -> Option<Call> {
    let rank = rank_asked(query)?;
    let is_goal = regex!(r"\b(tot nghiep|ra truong|bang|len|dat)\b").test(query)
        && !regex!(r"\b(ha bac|ha bang|bi ha|hoc bong|ren luyen)\b").test(query);
    is_goal.then(|| Call::new(Tool::Plan, json!({ "target": num(rank.minimum) })))
}

fn pending_simulation(query: &str) -> Option<Call> {
    let is_hypothesis = regex!(r"\b(?:neu|gia su|gia dinh)\b").test(query)
        && regex!(r"\b(?:con lai|cho diem|chua co diem|ky nay)\b").test(query);
    let letter = regex!(r"\b(?:toan|deu|tat ca|ca \d mon)\b.{0,20}?\b([abcd](?:\+|\b))(?!\w)")
        .group(query, 1)
        .filter(|_| is_hypothesis)?;
    Some(Call::new(
        Tool::Simulate,
        json!({ "scope": "currentSemester", "letterGrade": letter.to_uppercase() }),
    ))
}

fn asks_attendance(query: &str) -> bool {
    regex!(r"\b(?:vang|nghi|bung|cup|diem danh|chuyen can|cam thi)\b").test(query)
        && !regex!(r"\d+ ?(?:%|phan tram)").test(query)
        && regex!(r"\b(?:may|bao nhieu|nao|chua|so buoi|co bi|nguy co|sap)\b").test(query)
        && !regex!(r"\b(?:lich|tru|quy dinh|tet|le)\b").test(query)
}

fn asks_scores(query: &str) -> bool {
    regex!(r"\b(?:diem|qua trinh|qua chua|qua mon|dau chua|truot|rot|pass)\b").test(query)
}

fn course_calls(message: &str, query: &str, records: &Records) -> Vec<Call> {
    let mut named = courses_named_in(message, records.subjects());
    named.truncate(MAX_NAMED_COURSES);
    let by_name =
        |tool: Tool, row: &Value| Call::new(tool, json!({ "courseQuery": row["subjectName"] }));
    if lecturer_words().test(query) {
        return named
            .into_iter()
            .flat_map(|row| [Tool::Schedule, Tool::Attendance].map(|tool| by_name(tool, row)))
            .collect();
    }
    if asks_attendance(query) {
        if named.is_empty() {
            return vec![Call::new(Tool::Attendance, json!({}))];
        }
        return named
            .into_iter()
            .map(|row| by_name(Tool::Attendance, row))
            .collect();
    }
    if asks_scores(query) {
        return named
            .into_iter()
            .map(|row| Call::new(Tool::Courses, json!({ "query": row["courseId"] })))
            .collect();
    }
    Vec::new()
}

pub fn required_calls(message: &str, records: &Records, today: NaiveDate) -> Vec<Call> {
    let query = fold(message);
    let mut calls = Vec::new();
    if asks_exam_dates(message, today) {
        calls.push(Call::new(Tool::Exams, json!({})));
    }
    if training_score_in(message).is_some() {
        calls.push(Call::new(Tool::Regulations, json!({ "query": message })));
    }
    if !personal_words().test(&query) {
        return calls;
    }
    calls.extend(degree_plan(&query));
    calls.extend(pending_simulation(&query));
    if regex!(r"\bso sanh\b").test(&query) && regex!(r"\bky\b").test(&query) {
        calls.push(Call::new(Tool::Trend, json!({})));
    }
    calls.extend(course_calls(message, &query, records));
    if regex!(r"\bnam (?:thu )?may\b|\bha (?:bac|bang|hang)\b").test(&query) {
        calls.push(Call::new(Tool::Summary, json!({})));
    }
    calls
}
