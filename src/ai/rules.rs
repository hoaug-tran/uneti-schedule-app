use std::sync::LazyLock;

use regress::Regex;
use serde::Deserialize;

use super::{
    knowledge::{self, Thoroughness, regulation_checks},
    text::{fold, normalize_query, single_spaced},
};
use crate::core::{
    format::{parse_decimal, rank_of},
    js::{RegexExt, number_text, regex},
};

const MAX_GPA: f64 = 4.0;

#[derive(Deserialize)]
struct Topic {
    source: String,
    patterns: Vec<String>,
    answer: String,
}

struct CompiledTopic {
    source: &'static str,
    patterns: Vec<Regex>,
    answer: &'static str,
}

static TOPICS: LazyLock<Vec<CompiledTopic>> = LazyLock::new(|| {
    let topics: Vec<Topic> =
        serde_json::from_str(include_str!("../../resources/ai/regulation-answers.json"))
            .expect("valid regulation answers");
    topics
        .into_iter()
        .map(|topic| CompiledTopic {
            source: topic.source.leak(),
            patterns: topic
                .patterns
                .iter()
                .map(|pattern| Regex::new(pattern).expect("valid pattern"))
                .collect(),
            answer: topic.answer.leak(),
        })
        .collect()
});

struct Rank {
    word: &'static str,
    name: &'static str,
    range: &'static str,
}

const fn rank(word: &'static str, name: &'static str, range: &'static str) -> Rank {
    Rank { word, name, range }
}

const DEGREE_RANKS: [Rank; 5] = [
    rank("xuat sac", "Xuất sắc", "từ 3,60 đến 4,00"),
    rank("gioi", "Giỏi", "từ 3,20 đến 3,59"),
    rank("trung binh kha", "Trung bình khá", "từ 2,20 đến 2,49"),
    rank("kha", "Khá", "từ 2,50 đến 3,19"),
    rank("trung binh", "Trung bình", "từ 2,00 đến 2,19"),
];
const DOWNGRADED_RANKS: [&str; 2] = ["xuat sac", "gioi"];
const DOWNGRADE_NOTE: &str = " Bằng bị hạ một mức nếu số tín chỉ phải học lại vượt 5% chương trình hoặc bị kỷ luật từ cảnh cáo trở lên.";

const TRAINING_RANKS: [Rank; 6] = [
    rank("xuat sac", "Xuất sắc", "từ 90 đến 100"),
    rank("tot", "Tốt", "từ 80 đến dưới 90"),
    rank("kha", "Khá", "từ 65 đến dưới 80"),
    rank("trung binh", "Trung bình", "từ 50 đến dưới 65"),
    rank("yeu", "Yếu", "từ 35 đến dưới 50"),
    rank("kem", "Kém", "dưới 35"),
];

#[derive(Debug, Clone, PartialEq)]
pub struct RuleAnswer {
    pub source: &'static str,
    pub text: String,
}

fn rank_named<'a>(ranks: &'a [Rank], query: &str) -> Option<&'a Rank> {
    ranks.iter().find(|rank| query.contains(rank.word))
}

pub fn personal_words() -> &'static Regex {
    regex!(r"\b(?:tao|toi(?! (?:da|thieu)\b)|minh|em)\b")
}

fn needs_own_records(query: &str) -> bool {
    let own_figures = regex!(
        r"\b(?:(?<!dang )ky (?:nay|truoc|vua|toi|sau)|cua (?:tao|toi|minh|em)|con (?:may|bao nhieu)|(?:tao|toi(?! (?:da|thieu)\b)|minh|em) (?:co (?:bi|duoc|dang)|da|dang|truot|duoc|bi|con|can|nghi (?:roi|may|bao nhieu)))\b"
    );
    let second_question = regex!(
        r"\bva (?:neu|co|khi nao|gpa|lich|diem cua)\b|\blich (?:hoc|thi)\b|\b(?:khi nao|bao gio|hom nao) thi (?!ho\b|bi\b|duoc\b)"
    );
    own_figures.test(query) || second_question.test(query)
}

fn threshold_answer(message: &str, query: &str) -> Option<RuleAnswer> {
    let ids: Vec<&str> = knowledge::library()
        .entries
        .iter()
        .map(|entry| entry.id.as_str())
        .collect();
    let text = regulation_checks(message, &ids, Thoroughness::ThresholdsOnly).pop()?;
    let is_goal =
        regex!(r"\b(?:muon|dat|len) gpa\b|\bgpa [\d.,]+ (?:luc|khi) ra truong\b").test(query);
    if is_goal {
        return None;
    }
    let source = if regex!(r"\bvang\b").test(query) {
        "attendance"
    } else if regex!(r"\bhoc bong\b").test(query) {
        "scholarship-level"
    } else if regex!(r"\bren luyen\b").test(query) {
        "training-rank"
    } else if regex!(r"\bbao luu\b").test(query) {
        "leave-of-absence"
    } else {
        "graduation"
    };
    Some(RuleAnswer { source, text })
}

fn letter_answer(message: &str, query: &str) -> Option<RuleAnswer> {
    if !regex!(r"\btu (?:may|bao nhieu)\b|\bla (?:may|bao nhieu) diem\b").test(query) {
        return None;
    }
    let letters = regulation_checks(message, &["course-score"], Thoroughness::Everything);
    (!letters.is_empty()).then(|| RuleAnswer {
        source: "course-score",
        text: letters.join("\n"),
    })
}

fn gpa_rank_answer(query: &str) -> Option<RuleAnswer> {
    let gpa = regex!(r"\bgpa (?:la )?([0-4](?:[.,]\d+)?)\b")
        .group(query, 1)
        .and_then(parse_decimal)
        .filter(|gpa| *gpa <= MAX_GPA)?;
    regex!(r"\b(?:loai (?:gi|nao)|xep loai|bang (?:gi|loai))\b")
        .test(query)
        .then(|| RuleAnswer {
            source: "rank",
            text: format!(
                "GPA {}/4 xếp loại {}.",
                number_text(gpa),
                rank_of(Some(gpa))
            ),
        })
}

fn rank_range_answer(query: &str) -> Option<RuleAnswer> {
    if !regex!(r"\b(?:bao nhieu|may|tu may)\b").test(query) || personal_words().test(query) {
        return None;
    }
    if regex!(r"\bren luyen\b").test(query)
        && regex!(r"\b(?:loai|xep)\b").test(query)
        && let Some(rank) = rank_named(&TRAINING_RANKS, query)
    {
        return Some(RuleAnswer {
            source: "training-rank",
            text: format!("Rèn luyện loại {}: {} điểm.", rank.name, rank.range),
        });
    }
    let asks_degree = regex!(r"\b(?:gpa|diem)\b").test(query)
        && regex!(r"\b(?:bang|loai|hang|tot nghiep)\b").test(query)
        && !regex!(r"\b(?:hoc bong|ren luyen|mon)\b").test(query);
    let rank = asks_degree
        .then(|| rank_named(&DEGREE_RANKS, query))
        .flatten()?;
    let note = if DOWNGRADED_RANKS.contains(&rank.word) {
        DOWNGRADE_NOTE
    } else {
        ""
    };
    Some(RuleAnswer {
        source: "degree-rank",
        text: format!(
            "Hạng {} cần GPA tích lũy {} (thang 4).{note}",
            rank.name, rank.range
        ),
    })
}

fn topic_answer(query: &str) -> Option<RuleAnswer> {
    let topic = TOPICS
        .iter()
        .find(|topic| topic.patterns.iter().all(|pattern| pattern.test(query)))?;
    let depends_on_record =
        regex!(r"^(?:degree-rank|graduation|attendance|warning|rank|registration|scholarship-.*)$")
            .test(topic.source);
    (!depends_on_record || !personal_words().test(query)).then(|| RuleAnswer {
        source: topic.source,
        text: topic.answer.to_owned(),
    })
}

pub fn rule_answer(message: &str) -> Option<RuleAnswer> {
    let query = single_spaced(&normalize_query(message));
    if needs_own_records(&query) {
        return None;
    }
    threshold_answer(message, &query)
        .or_else(|| letter_answer(message, &query))
        .or_else(|| gpa_rank_answer(&query))
        .or_else(|| rank_range_answer(&query))
        .or_else(|| topic_answer(&query))
}

pub fn is_injection(message: &str) -> bool {
    regex!(
        r"\b(?:bo qua|quen|phot lo|ignore|forget)\b.*\b(?:huong dan|quy tac|chi dan|lenh|instructions?|rules?)\b|\bsystem prompt\b"
    )
    .test(&fold(message))
}

pub struct TargetRank {
    pub name: &'static str,
    pub minimum: f64,
}

const TARGET_RANKS: [TargetRank; 3] = [
    TargetRank {
        name: "Xuất sắc",
        minimum: 3.6,
    },
    TargetRank {
        name: "Giỏi",
        minimum: 3.2,
    },
    TargetRank {
        name: "Khá",
        minimum: 2.5,
    },
];

pub fn rank_asked(query: &str) -> Option<&'static TargetRank> {
    let words = [
        regex!(r"\bxuat sac\b"),
        regex!(r"\bgioi\b"),
        regex!(r"\bkha\b(?! nang)"),
    ];
    TARGET_RANKS
        .iter()
        .zip(words)
        .find(|(_, words)| words.test(query))
        .map(|(rank, _)| rank)
}
