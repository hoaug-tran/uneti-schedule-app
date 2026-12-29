use serde_json::{Value, json};

use super::{Topic, question::Question};
use crate::{
    ai::{
        answers::{
            attendance::{attendance, lecturers},
            schedule::{DayPart, exams, sessions},
        },
        dates::shift,
        tools::{Call, Tool},
    },
    core::{
        date::ymd,
        js::{RegexExt, regex},
    },
};

const NEXT_SESSION_DAYS: i64 = 60;

fn day_part_in(question: &Question) -> Option<DayPart> {
    if regex!(r"tối (?:nay|mai|qua|thứ|hôm)", "i").test(question.message) {
        return Some(DayPart::Evening);
    }
    match question.finds(regex!(r"\b(sang|chieu) (?:nay|mai|qua|thu|hom|chu)\b"))? {
        "sang" => Some(DayPart::Morning),
        _ => Some(DayPart::Afternoon),
    }
}

fn joined(results: &[Value], render: impl Fn(&Value) -> String) -> Option<String> {
    Some(results.iter().map(render).collect::<Vec<_>>().join("\n"))
}

fn per_course(tool: Tool, names: Vec<Value>, extra: Value) -> Vec<Call> {
    if names.is_empty() {
        return vec![Call::new(tool, extra)];
    }
    names
        .into_iter()
        .map(|name| {
            let mut args = extra.clone();
            args["courseQuery"] = name;
            Call::new(tool, args)
        })
        .collect()
}

fn exam_topic(question: &Question) -> Topic {
    let text = question.text.clone();
    let calls = per_course(Tool::Exams, question.course_names(), json!({}));
    Topic::new(calls, move |results| {
        joined(results, |result| exams(result, &text))
    })
}

fn class_topic(question: &Question) -> Topic {
    let text = question.text.clone();
    let part = day_part_in(question);
    let names = question.course_names();
    let extra = match (&question.dates, names.is_empty()) {
        (Some(_), _) => json!({}),
        (None, false) => json!({ "type": "class" }),
        (None, true) => {
            let today = question.now.date();
            json!({ "from": ymd(today), "to": ymd(shift(today, NEXT_SESSION_DAYS)) })
        }
    };
    Topic::new(per_course(Tool::Schedule, names, extra), move |results| {
        joined(results, |result| sessions(result, &text, part))
    })
}

fn attendance_topic(question: &Question) -> Topic {
    let text = question.text.clone();
    let names = question.course_names();
    let asks_all = question.says(regex!(r"\btu truoc\b|\bcac ky\b|\btat ca\b"));
    let extra = if names.is_empty() && asks_all {
        json!({ "semester": "all" })
    } else {
        json!({})
    };
    Topic::new(per_course(Tool::Attendance, names, extra), move |results| {
        Some(attendance(results, &text))
    })
}

fn lecturer_topic(question: &Question) -> Topic {
    let names = question.course_names();
    let calls = names
        .iter()
        .flat_map(|name| {
            [Tool::Schedule, Tool::Attendance]
                .map(|tool| Call::new(tool, json!({ "courseQuery": name })))
        })
        .collect();
    Topic::new(calls, move |results| Some(lecturers(&names, results)))
}

pub fn add(question: &Question, topics: &mut Vec<Topic>) {
    let (asks_exam, asks_class) = (question.asks_exam(), question.asks_class());
    if asks_exam {
        topics.push(exam_topic(question));
    } else if asks_class {
        topics.push(class_topic(question));
    }
    if question.asks_attendance() {
        topics.push(attendance_topic(question));
    }
    let names_course = !question.courses.is_empty();
    if question.asks_lecturer() && names_course && !asks_exam && !asks_class {
        topics.push(lecturer_topic(question));
    }
}
