use std::ops::ControlFlow;

use indexmap::IndexSet;
use serde_json::json;

use super::{
    Call, Topic,
    question::{Question, course_ref},
};
use crate::{
    ai::{
        answers::{
            courses::{
                DebtTopics, Extreme, bounded, course_results, debts, extremes, perfect, semesters,
                with_letters,
            },
            totals::trend,
        },
        tools::Tool,
    },
    core::{
        format::parse_decimal,
        js::{RegexExt, num, regex},
    },
    gpa::GRADE_BANDS,
};

const MAX_SCORE: f64 = 10.0;
const SCORE_STEP: f64 = 0.01;
const DONE: ControlFlow<()> = ControlFlow::Break(());

pub fn add(question: &Question, topics: &mut Vec<Topic>) -> ControlFlow<()> {
    if !question.courses.is_empty() {
        topics.extend(named_courses_topic(question));
        return DONE;
    }
    if question.asks_exam() {
        return DONE;
    }
    let steps = [
        semester_trend,
        letters,
        perfect_scores,
        score_bound,
        extreme_scores,
        unfinished_courses,
        whole_semesters,
    ];
    for step in steps {
        if let Step::Covered(topic) = step(question) {
            topics.extend(topic);
            return DONE;
        }
    }
    ControlFlow::Continue(())
}

enum Step {
    Covered(Option<Topic>),
    NotAsked,
}

impl Step {
    fn found(topic: Topic) -> Self {
        Self::Covered(Some(topic))
    }
}

fn find(args: serde_json::Value, render: impl Fn(&serde_json::Value) -> String + 'static) -> Topic {
    Topic::about(Tool::Courses, args, move |result| Some(render(result)))
}

fn named_courses_topic(question: &Question) -> Option<Topic> {
    let asks_result = question.says(regex!(
        r"\b(?:diem|duoc (?:may|bao nhieu|[abcdf] (?:khong|chua))|co qua|qua (?:chua|mon)|dau chua|pass|truot|qua trinh|hoc may lan|bi may)\b"
    ));
    asks_result.then(|| {
        let calls = question
            .courses
            .iter()
            .map(|row| Call::new(Tool::Courses, json!({ "query": course_ref(row) })))
            .collect();
        Topic::new(calls, |results| Some(course_results(results)))
    })
}

fn semester_trend(question: &Question) -> Step {
    let asks_each = question.says(regex!(r"\bky nao\b"))
        || (question.says(regex!(r"\b(?:cac|tung) ky\b")) && question.semesters().is_empty());
    if !asks_each {
        return Step::NotAsked;
    }
    let asks_trend = question.says(regex!(
        r"\b(?:gpa|ren luyen|diem trung binh)\b|\bky nao\b.*\bhoc\b.* nhat\b"
    )) && !question.says(regex!(r"\bmon\b"));
    let text = question.text.clone();
    Step::Covered(
        asks_trend
            .then(|| Topic::about(Tool::Trend, json!({}), move |result| trend(result, &text))),
    )
}

fn letters_in(question: &Question) -> IndexSet<String> {
    let upper = regex!(r"(?<![\p{L}\d])([ABCDF]\+?)(?![\p{L}\d+])", "u");
    let lower = regex!(r"\b(?:diem|bi|duoc|dat) ([abcdf]\+?)(?![\w+])");
    let mut letters: IndexSet<String> = [(upper, question.message), (lower, &question.text)]
        .into_iter()
        .flat_map(|(pattern, text)| {
            pattern
                .find_iter(text)
                .filter_map(|found| Some(text[found.group(1)?].to_uppercase()))
        })
        .collect();
    if letters.contains("F") {
        letters.insert("F+".to_owned());
    }
    letters
}

fn lowest_score(letter: &str) -> f64 {
    let band = GRADE_BANDS.iter().find(|band| band.letter == letter);
    band.map_or(0.0, |band| band.score)
}

fn highest_score(letter: &str) -> f64 {
    let better = GRADE_BANDS
        .iter()
        .take_while(|band| band.letter != letter)
        .last();
    better.map_or(MAX_SCORE, |band| band.score - SCORE_STEP)
}

fn letters(question: &Question) -> Step {
    let letters = letters_in(question);
    let Some(first) = letters.first() else {
        return Step::NotAsked;
    };
    if question.says(regex!(r"\b(?:tu|la|bang) (?:may|bao nhieu)\b")) {
        return Step::Covered(None);
    }
    if !question.asks_count() && !question.asks_course_list() {
        return Step::NotAsked;
    }
    let (args, heading) = if question.says(regex!(r"\btro xuong\b|\bduoi\b")) {
        (
            json!({ "maxScore": highest_score(first) }),
            format!("{first} trở xuống"),
        )
    } else if question.says(regex!(r"\btro len\b|\btren\b")) {
        (
            json!({ "minScore": lowest_score(first) }),
            format!("{first} trở lên"),
        )
    } else {
        let all = Vec::from_iter(letters.iter().map(String::as_str));
        (json!({ "letterGrade": all.join(",") }), all.join(", "))
    };
    Step::found(find(args, move |result| with_letters(result, &heading)))
}

fn perfect_scores(question: &Question) -> Step {
    if !question.says(regex!(r"\bmon nao\b.*\b(?:duoc|dat) 10\b")) {
        return Step::NotAsked;
    }
    Step::found(find(json!({ "minScore": MAX_SCORE }), perfect))
}

fn score_bound(question: &Question) -> Step {
    let bound = regex!(r"\bmon\b.*\b(tren|duoi) (\d+(?:[.,]\d+)?)\b").find(&question.text);
    let bound = bound.filter(|_| !question.says(regex!(r"\bgpa\b|\btin\b")));
    let read = bound.and_then(|found| {
        let is_below = &question.text[found.group(1)?] == "duoi";
        Some((is_below, parse_decimal(&question.text[found.group(2)?])?))
    });
    let Some((is_below, score)) = read else {
        return Step::NotAsked;
    };
    let args = if is_below {
        json!({ "maxScore": num(score - SCORE_STEP) })
    } else {
        json!({ "minScore": num(score + SCORE_STEP) })
    };
    Step::found(find(args, move |result| bounded(result, is_below, score)))
}

fn extreme_scores(question: &Question) -> Step {
    let extreme = question.finds(regex!(r"\b(cao|thap|tot|te|kem)(?: diem)? nhat\b"));
    let is_about_courses = question.says(regex!(r"\b(?:mon|diem)\b"))
        && !question.says(regex!(r"\b(?:gpa|ren luyen)\b"));
    let Some(extreme) = extreme.filter(|_| is_about_courses).map(Extreme::parse) else {
        return Step::NotAsked;
    };
    let asks_total = question.says(regex!(r"\b(?:may|bao nhieu) mon\b"));
    Step::found(find(json!({}), move |result| {
        extremes(result, extreme, asks_total)
    }))
}

fn unfinished_courses(question: &Question) -> Step {
    let wanted = DebtTopics {
        pending: question.says(regex!(r"\b(?:chua co diem|cho diem|chua thi)\b")),
        failed: question.says(regex!(r"\b(?:no|truot|chua dat|chua qua)\b")),
        retaken: question.says(regex!(r"\b(?:hoc|thi) lai\b"))
            && question.says(regex!(r"\b(?:roi|da)\b")),
        semesters: question.semesters(),
    };
    let is_asked = wanted.pending || wanted.failed || wanted.retaken;
    if !is_asked || !question.says(regex!(r"\bmon\b")) {
        return Step::NotAsked;
    }
    Step::found(Topic::about(Tool::Debts, json!({}), move |result| {
        Some(debts(result, &wanted))
    }))
}

fn whole_semesters(question: &Question) -> Step {
    if question.semesters().is_empty() {
        return Step::NotAsked;
    }
    let wants_courses = question.asks_course_list()
        || question.says(regex!(
            r"\bdiem\b(?! (?:trung binh|ren luyen))|\b(?:may|bao nhieu) tin\b|\bhoc (?:nhung )?gi\b"
        ));
    let is_asked = wants_courses || question.asks_gpa() || question.says(regex!(r"\bren luyen\b"));
    Step::Covered(is_asked.then(|| find(json!({}), move |result| semesters(result, wants_courses))))
}
