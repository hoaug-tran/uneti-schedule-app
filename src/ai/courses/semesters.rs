use indexmap::IndexSet;
use serde_json::{Value, json};

use crate::{
    ai::text::{fold, fold_value, normalize_query},
    core::{
        format::number_of,
        js::{self, RegexExt, opt_num, regex},
    },
    gpa::parse_semester_order,
};

const FIRST_EXTRA_TERM: i64 = 3;
const TERMS_PER_YEAR_CODE: i64 = 10;

struct Semester {
    label: String,
    year: i64,
    term: i64,
}

impl Semester {
    fn new(label: String) -> Self {
        let order = parse_semester_order(&label.as_str().into());
        Self {
            label,
            year: order.div_euclid(TERMS_PER_YEAR_CODE),
            term: order.rem_euclid(TERMS_PER_YEAR_CODE),
        }
    }

    fn is_main(&self) -> bool {
        self.term < FIRST_EXTRA_TERM
    }
}

fn compact(label: &str) -> String {
    fold(label).split_whitespace().collect()
}

fn labels_in(data: &Value) -> Vec<Semester> {
    let summaries = data["semesterSummaries"].as_object();
    let mut semesters: Vec<Semester> = summaries
        .into_iter()
        .flat_map(|summaries| summaries.keys().cloned())
        .chain(
            js::items(&data["subjects"])
                .iter()
                .map(|row| js::text_or_empty(&row["semester"])),
        )
        .filter(|label| !label.is_empty())
        .collect::<IndexSet<_>>()
        .into_iter()
        .map(Semester::new)
        .collect();
    semesters.sort_by_key(|semester| (semester.year, semester.term));
    semesters
}

fn year_number(word: &str) -> Option<usize> {
    match word {
        "nhat" => Some(1),
        "hai" => Some(2),
        "ba" => Some(3),
        "tu" => Some(4),
        "nam" => Some(5),
        digits => digits.parse().ok(),
    }
}

fn asked_year(query: &str, main: &[&Semester]) -> Option<i64> {
    let years = regex!(r"\b(20\d{2})\s*[-/]\s*(20)?\d{2}\b").group(query, 1);
    if let Some(year) = years {
        return year.parse().ok();
    }
    let word = regex!(r"\bnam (?:thu )?(nhat|hai|ba|tu|nam|1|2|3|4|5|6)\b").group(query, 1)?;
    let start_years: IndexSet<i64> = main.iter().map(|semester| semester.year).collect();
    start_years.get_index(year_number(word)? - 1).copied()
}

pub fn resolve_semesters(text: &str, data: &Value) -> Vec<String> {
    let semesters = labels_in(data);
    if semesters.is_empty() {
        return Vec::new();
    }
    let query = regex!(r"\bsemester\b").replace_all(&normalize_query(text), "ky");
    let query = regex!(r"\bhk\s*(\d)").replace_all(&query, "ky $1");
    let query = regex!(r"\bhoc ky\b").replace_all(&query, "ky");
    let labels = |is_asked: &dyn Fn(&Semester) -> bool| -> Vec<String> {
        semesters
            .iter()
            .filter(|semester| is_asked(semester))
            .map(|semester| semester.label.clone())
            .collect()
    };

    let compact_query = compact(&query);
    let named = labels(&|semester| compact_query.contains(&compact(&semester.label)));
    if !named.is_empty() {
        return named;
    }

    let main: Vec<&Semester> = semesters.iter().filter(|s| s.is_main()).collect();
    let terms: Vec<i64> = regex!(r"\bky (?:thu )?([1-9]\d?)\b")
        .find_iter(&query)
        .filter_map(|found| query[found.group(1)?].parse().ok())
        .collect();
    let year = asked_year(&query, &main);
    if regex!(r"\bky (?:he|phu)\b").test(&query) {
        return labels(&|semester| {
            !semester.is_main() && year.is_none_or(|year| semester.year == year)
        });
    }
    if let Some(year) = year {
        return labels(&|semester| {
            semester.year == year && (terms.is_empty() || terms.contains(&semester.term))
        });
    }
    if !terms.is_empty() {
        return terms
            .iter()
            .filter_map(|term| main.get(usize::try_from(*term).ok()? - 1))
            .map(|semester| semester.label.clone())
            .collect();
    }
    relative_semesters(&query, data, &semesters, &main)
}

fn relative_semesters(
    query: &str,
    data: &Value,
    semesters: &[Semester],
    main: &[&Semester],
) -> Vec<String> {
    let current_label = fold_value(&data["currentSemester"]);
    let current = semesters
        .iter()
        .find(|semester| compact(&semester.label) == compact(&current_label))
        .or_else(|| main.last().copied());
    let position = current.and_then(|current| {
        main.iter()
            .position(|semester| semester.label == current.label)
    });
    let before = |count: usize| {
        position
            .and_then(|position| position.checked_sub(count))
            .map(|index| main[index].label.clone())
    };

    let before_last = regex!(r"\bky truoc nua\b");
    let mut found = Vec::new();
    if regex!(r"\bky (?:nay|hien tai)\b|\bthis ky\b|\bcurrent ky\b").test(query) {
        found.extend(current.map(|semester| semester.label.clone()));
    }
    if regex!(r"\bky (?:truoc|vua roi|vua qua|gan nhat)\b|\blast ky\b|\bprevious ky\b")
        .test(&before_last.replace(query, ""))
    {
        found.extend(before(1));
    }
    if before_last.test(query) {
        found.extend(before(2));
    }
    found
}

fn outcome_of(attempt: &Value) -> Value {
    if js::truthy(&attempt["isPending"]) {
        return Value::Null;
    }
    json!({
        "letter": attempt["letter"],
        "gradePoint": attempt["gradePoint"],
        "finalScore": opt_num(number_of(&attempt["finalScore"])),
    })
}

pub fn course_in_semesters(row: &Value, semesters: &[String]) -> Value {
    let attempt = js::items(&row["attempts"]).iter().find(|attempt| {
        semesters
            .iter()
            .any(|semester| attempt["semester"] == **semester)
    });
    match attempt {
        Some(attempt) if attempt["isDisplayed"] != true => {
            let shown = Value::Object(js::merged(row, attempt.clone()));
            Value::Object(js::merged(
                &shown,
                json!({
                    "credits": row["credits"],
                    "bestGraded": outcome_of(attempt),
                    "laterResult": row["bestGraded"],
                    "previousAttempts": [],
                }),
            ))
        }
        _ => row.clone(),
    }
}
