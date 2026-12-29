use std::sync::LazyLock;

use regress::Regex;

use super::scales::{attendance_result, scholarship_level, training_rank};
use crate::{
    ai::text::fold,
    core::{
        format::{parse_decimal, rank_of},
        js::{RegexExt, number_text, regex, to_fixed},
    },
};

const MAX_PERCENT: f64 = 100.0;
const MAX_GPA: f64 = 4.0;
const PASSING_POINT: f64 = 1.0;
const SCHOLARSHIP_TOPIC: &str = "scholarship-conditions";

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Thoroughness {
    Everything,
    ThresholdsOnly,
}

struct Letter {
    name: &'static str,
    low: &'static str,
    high: &'static str,
    point: f64,
}

const fn letter(low: &'static str, high: &'static str, point: f64, name: &'static str) -> Letter {
    Letter {
        name,
        low,
        high,
        point,
    }
}

const LETTERS: [Letter; 9] = [
    letter("8,5", "10", 4.0, "A"),
    letter("7,8", "8,4", 3.5, "B+"),
    letter("7,0", "7,7", 3.0, "B"),
    letter("6,3", "6,9", 2.5, "C+"),
    letter("5,5", "6,2", 2.0, "C"),
    letter("4,8", "5,4", 1.5, "D+"),
    letter("4,0", "4,7", 1.0, "D"),
    letter("3,0", "3,9", 0.5, "F+"),
    letter("0", "2,9", 0.0, "F"),
];

static LETTER_PATTERNS: LazyLock<Vec<Regex>> = LazyLock::new(|| {
    LETTERS
        .iter()
        .map(|letter| {
            let name = letter.name.replace('+', r"\+");
            let pattern = format!(r"(?:^|[^\p{{L}}\d]){name}(?![\p{{L}}\d+])");
            Regex::with_flags(&pattern, "u").expect("valid pattern")
        })
        .collect()
});

struct RuleAnswer {
    pattern: &'static str,
    source: &'static str,
    answer: &'static str,
}

const RULE_ANSWERS: [RuleAnswer; 4] = [
    RuleAnswer {
        pattern: r"\b(?:quay cop|gian lan|phao)\b",
        source: "violations",
        answer: "Quay cóp, gian lận khi thi bị xử lý theo quy chế thi; văn bản trong app không ghi mức phạt cụ thể. Mức đình chỉ 1 năm hoặc buộc thôi học chỉ dành cho thi hộ và nhờ thi hộ.",
    },
    RuleAnswer {
        pattern: r"\brut\b",
        source: "withdraw",
        answer: "Hạn rút học phần ở học kỳ chính (kỳ 1, kỳ 2) là hết tuần thứ 2; ở học kỳ phụ là hết tuần thứ 1.",
    },
    RuleAnswer {
        pattern: r"\bthi lai\b",
        source: SCHOLARSHIP_TOPIC,
        answer: "Sinh viên phải thi lại trong kỳ xét thì bị loại khỏi danh sách xét học bổng của kỳ đó, vì học bổng chỉ tính điểm thi lần thứ nhất.",
    },
    RuleAnswer {
        pattern: r"\bha (?:bac|bang|hang)\b",
        source: "degree-rank",
        answer: "Quy định hạ bậc bằng chỉ áp dụng cho hạng Xuất sắc và Giỏi; hạng Khá trở xuống không bị hạ.",
    },
];

static RULE_PATTERNS: LazyLock<Vec<Regex>> = LazyLock::new(|| {
    RULE_ANSWERS
        .iter()
        .map(|rule| Regex::new(rule.pattern).expect("valid pattern"))
        .collect()
});

struct GpaMinimum {
    topic: &'static Regex,
    source: &'static str,
    minimum: f64,
    purpose: &'static str,
}

fn gpa_minimums() -> [GpaMinimum; 3] {
    [
        GpaMinimum {
            topic: regex!(r"\bbao luu\b"),
            source: "leave-of-absence",
            minimum: 2.0,
            purpose: "bảo lưu vì nhu cầu cá nhân",
        },
        GpaMinimum {
            topic: regex!(r"\bhoc bong\b"),
            source: SCHOLARSHIP_TOPIC,
            minimum: 2.5,
            purpose: "xét học bổng khuyến khích học tập",
        },
        GpaMinimum {
            topic: regex!(r"\b(tot nghiep|ra truong)\b"),
            source: "graduation",
            minimum: 2.0,
            purpose: "xét tốt nghiệp",
        },
    ]
}

fn absence_percent_in(query: &str) -> Option<f64> {
    if !regex!(r"\b(nghi|vang|chuyen can)\b").test(query) {
        return None;
    }
    regex!(r"(\d+(?:[.,]\d+)?)\s*(?:%|phan tram)")
        .group(query, 1)
        .and_then(parse_decimal)
        .filter(|percent| *percent <= MAX_PERCENT)
}

pub fn training_score_in(question: &str) -> Option<f64> {
    let query = fold(question);
    let found = regex!(
        r"\b(?:ren luyen|drl)\D{0,20}?(\d{1,3}(?:[.,]\d+)?)|(\d{1,3}(?:[.,]\d+)?)\s*(?:diem )?(?:ren luyen|drl)\b"
    )
    .find(&query)?;
    if regex!(r"\b(?:duoi|tren|hon) (?:\d|diem)").test(&query[found.range()]) {
        return None;
    }
    let digits = found.group(1).or_else(|| found.group(2))?;
    parse_decimal(&query[digits]).filter(|score| training_rank(*score).is_some())
}

fn attendance_check(query: &str) -> Option<String> {
    let percent = absence_percent_in(query)?;
    let result = attendance_result(percent);
    Some(format!(
        "Vắng {}% số tiết: điểm chuyên cần {}, {}.",
        number_text(percent),
        number_text(result.score),
        if result.is_banned {
            "bị cấm thi"
        } else {
            "chưa bị cấm thi"
        }
    ))
}

fn letter_checks(question: &str) -> impl Iterator<Item = String> + '_ {
    LETTERS
        .iter()
        .zip(LETTER_PATTERNS.iter())
        .filter(|(_, pattern)| pattern.test(question))
        .map(|(letter, _)| {
            format!(
                "Điểm {}: từ {} đến {} theo thang 10, bằng {} theo thang 4, {}.",
                letter.name,
                letter.low,
                letter.high,
                number_text(letter.point),
                if letter.point >= PASSING_POINT {
                    "đạt"
                } else {
                    "không đạt"
                }
            )
        })
}

fn gpa_checks(query: &str, cites: &impl Fn(&str) -> bool, training: Option<f64>) -> Vec<String> {
    let topic = gpa_minimums()
        .into_iter()
        .find(|rule| rule.topic.test(query) && cites(rule.source));
    let gpa = regex!(r"\bgpa\D{0,20}?([0-4](?:[.,]\d+)?)(?![\d.,]*\d)")
        .group(query, 1)
        .and_then(parse_decimal)
        .filter(|gpa| *gpa <= MAX_GPA);
    let (Some(rule), Some(gpa)) = (topic, gpa) else {
        return Vec::new();
    };
    let is_enough = gpa >= rule.minimum;
    let shown = number_text(gpa);
    let mut checks = vec![format!(
        "GPA trong câu hỏi là {shown}: {} mức tối thiểu {} để {}{}.",
        if is_enough { "đạt" } else { "không đạt" },
        to_fixed(rule.minimum, 2).replace('.', ","),
        rule.purpose,
        if is_enough {
            "; vẫn cần đủ các điều kiện khác"
        } else {
            ""
        }
    )];
    if let Some(training) = training.filter(|_| rule.source == SCHOLARSHIP_TOPIC) {
        let verdict = match scholarship_level(gpa, training) {
            Some(level) => format!(
                "đạt điều kiện học bổng loại {level} (học tập mức {}, rèn luyện mức {}, xét theo mức thấp hơn)",
                rank_of(Some(gpa)),
                training_rank(training).unwrap_or_default()
            ),
            None => "không đủ điều kiện học bổng".to_owned(),
        };
        checks.push(format!(
            "GPA {shown} và rèn luyện {}: {verdict}.",
            number_text(training)
        ));
    }
    checks
}

pub fn regulation_checks(
    question: &str,
    source_ids: &[&str],
    thoroughness: Thoroughness,
) -> Vec<String> {
    let query = fold(question);
    let cites = |id: &str| source_ids.contains(&id);
    let cites_any = |pattern: &Regex| source_ids.iter().any(|id| pattern.test(id));
    let is_thorough = thoroughness == Thoroughness::Everything;

    let mut checks = Vec::new();
    if cites("attendance") {
        checks.extend(attendance_check(&query));
    }
    let training = cites_any(regex!(r"^(training|scholarship)-"))
        .then(|| training_score_in(question))
        .flatten();
    checks.extend(training.map(|score| {
        format!(
            "Điểm rèn luyện {}: xếp loại {}.",
            number_text(score),
            training_rank(score).unwrap_or_default()
        )
    }));
    if is_thorough && cites_any(regex!(r"^(course-score|gpa|retake)$")) {
        checks.extend(letter_checks(question));
    }
    if is_thorough {
        checks.extend(
            RULE_ANSWERS
                .iter()
                .zip(RULE_PATTERNS.iter())
                .filter(|(rule, pattern)| pattern.test(&query) && cites(rule.source))
                .map(|(rule, _)| rule.answer.to_owned()),
        );
    }
    checks.extend(gpa_checks(&query, &cites, training));
    checks
}
