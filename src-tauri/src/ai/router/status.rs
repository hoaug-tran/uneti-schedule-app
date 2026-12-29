use std::ops::ControlFlow;

use serde_json::json;

use super::{Topic, question::Question};
use crate::{
    ai::{
        answers::totals::{CreditTopics, credits, scholarship, summary, trend, warning},
        rules::rank_asked,
        tools::{Call, Tool},
    },
    core::js::{RegexExt, regex},
};

fn summary_topic(render: fn(&serde_json::Value) -> Option<String>) -> Topic {
    Topic::about(Tool::Summary, json!({}), render)
}

pub fn add_checks(question: &Question, topics: &mut Vec<Topic>) -> ControlFlow<()> {
    let has_digit = question.says(regex!(r"\d"));
    let asks_comparison = question.asks_comparison();
    if asks_comparison && question.semesters().len() == 2 {
        topics.push(Topic::about(Tool::Trend, json!({}), |_| None));
    }
    if question.is_personal {
        let asks_downgrade = question.says(regex!(r"\bha (?:bac|bang|hang)\b"))
            && !question.says(regex!(r"\bbao nhieu tin\b|\bcai thien\b"));
        if asks_downgrade {
            topics.push(summary_topic(|_| None));
        }
        let asks_scholarship = !question.is_hypothetical
            && question.says(regex!(r"\bhoc bong\b"))
            && question.says(regex!(r"\bco (?:duoc|du|dat)\b|\bdu dieu kien\b"))
            && !question.says(regex!(r"\bky (?:nay|sau|toi)\b|\d"));
        if asks_scholarship {
            topics.push(summary_topic(scholarship));
        }
        let asks_warning = !question.is_hypothetical
            && question.says(regex!(r"\bcanh bao\b"))
            && question.says(regex!(r"\b(?:co bi|bi|nguy co)\b"))
            && !question.says(regex!(r"\d|\bkhi nao\b|\bbao nhieu\b"));
        if asks_warning {
            topics.push(summary_topic(warning));
        }
        let asks_graduation = !has_digit
            && question.says(regex!(r"\b(?:tot nghiep|ra truong)\b.*\bchua\b"))
            && question.says(regex!(r"\b(?:duoc|du)\b"));
        if asks_graduation {
            let wanted = CreditTopics {
                left: true,
                courses: true,
                ..CreditTopics::default()
            };
            topics.push(Topic::new(
                vec![Call::new(Tool::Curriculum, json!({}))],
                move |results| credits(&results[0], None, &wanted),
            ));
        }
    }
    let is_covered = question.is_about_rules
        || question.is_hypothetical
        || question.asks_attendance()
        || question.asks_class()
        || asks_comparison;
    if is_covered {
        ControlFlow::Break(())
    } else {
        ControlFlow::Continue(())
    }
}

fn credit_topics(question: &Question) -> CreditTopics {
    let retaken = question.says(regex!(
        r"\bhoc lai (?:bao nhieu|may) tin\b|\btin(?: chi)?\b.*\bda hoc lai\b"
    ));
    CreditTopics {
        retaken,
        left: question.says(regex!(
            r"\b(?:con|thieu)(?: thieu| phai hoc| can)* (?:bao nhieu|may) (?:nua )?tin\b"
        )),
        total: question.says(regex!(r"\bnganh\b.*\btin\b"))
            || (!retaken
                && question.says(regex!(
                    r"\btong (?:so |cong |bao nhieu |may |la )*tin(?! chi (?:tich|no))"
                ))),
        earned: question.says(regex!(
            r"\btin(?: chi)?(?: \w+)? tich luy\b|\bphan tram\b.*\bchuong trinh\b|\btich luy (?:duoc )?(?:bao nhieu|may) tin\b"
        )),
        debt: question.says(regex!(
            r"\bno (?:bao nhieu |may )?tin\b|\btin(?: chi)? (?:dang |con )*no\b"
        )),
        courses: question.says(regex!(
            r"\bmon\b.*\bchua hoc\b|\b(?:con|thieu)\b.*\bmon\b.*\b(?:chuong trinh|ra truong|tot nghiep)\b"
        )),
    }
}

pub fn add_totals(question: &Question, topics: &mut Vec<Topic>) {
    let without_scales =
        regex!(r"\b(?:he|thang)(?: diem)? (?:10|4)\b").replace_all(&question.text, "");
    if regex!(r"\d").test(&without_scales) {
        return;
    }
    let asks_training = question.says(regex!(r"\bren luyen\b"))
        && question.says(regex!(r"\b(?:cua|tao|toi|minh|em)\b"));
    if asks_training {
        let text = question.text.clone();
        topics.push(Topic::about(Tool::Trend, json!({}), move |result| {
            trend(result, &text)
        }));
    }
    let wanted = credit_topics(question);
    if wanted.any() {
        let calls = [Tool::Curriculum, Tool::Summary].map(|tool| Call::new(tool, json!({})));
        topics.push(Topic::new(calls.into(), move |results| {
            credits(&results[0], Some(&results[1]), &wanted)
        }));
    }
    let asks_gpa = question.asks_gpa();
    let asks_year = question.says(regex!(r"\bnam (?:thu )?may\b"));
    let asks_own_gpa = asks_gpa
        && rank_asked(&question.text).is_none()
        && !question.says(regex!(r"\b(?:bao nhieu|may) thi\b"))
        && question.says(regex!(
            r"\b(?:hien tai|bay gio|bao nhieu|may|cua|tao|toi|xem|gi)\b"
        ));
    if asks_own_gpa || asks_year {
        topics.push(Topic::about(Tool::Summary, json!({}), move |result| {
            summary(result, asks_gpa, asks_year)
        }));
    }
}

impl Question<'_> {
    pub fn asks_gpa(&self) -> bool {
        self.says(regex!(
            r"\b(?:gpa|diem trung binh|xep loai)\b|\btong ket he 10\b"
        ))
    }
}
