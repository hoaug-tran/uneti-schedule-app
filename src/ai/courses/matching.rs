use indexmap::IndexMap;
use serde_json::Value;

use crate::{
    ai::text::{fold_value, words_of},
    core::{
        format::course_key_of,
        js::{regex, text_or},
    },
};

const MIN_QUERY_LENGTH: usize = 2;
const MIN_ABBREVIATION_LENGTH: usize = 3;
const MIN_FULL_NAME_LENGTH: usize = 4;

pub fn name_words(row: &Value) -> Vec<String> {
    words_of(&text_or(&row["subjectName"], ""))
}

pub fn first_letters(words: &[String]) -> String {
    words
        .iter()
        .filter_map(|word| word.chars().next())
        .collect()
}

fn abbreviation_of(words: &[String]) -> String {
    words
        .iter()
        .map(|word| match word.chars().next() {
            Some(first) if !first.is_ascii_digit() => first.to_string(),
            _ => word.clone(),
        })
        .collect()
}

fn covers_words(words: &[String], name: &[String]) -> bool {
    let initials = first_letters(name);
    words.iter().all(|word| {
        name.contains(word)
            || (word.len() >= MIN_ABBREVIATION_LENGTH && initials.contains(word.as_str()))
    })
}

pub fn matches_name(query: &str, name: &str) -> bool {
    let words = words_of(query);
    let name_words = words_of(name);
    let (query, target) = (words.join(" "), name_words.join(" "));
    if query.len() < MIN_QUERY_LENGTH || target.is_empty() {
        return false;
    }
    target.contains(&query)
        || (target.len() >= MIN_FULL_NAME_LENGTH && query.contains(&target))
        || covers_words(&words, &name_words)
        || (words.len() == 1
            && query.len() >= MIN_ABBREVIATION_LENGTH
            && abbreviation_of(&name_words).starts_with(&query))
}

pub fn unique_by_key<'a>(rows: impl IntoIterator<Item = &'a Value>) -> Vec<&'a Value> {
    rows.into_iter()
        .map(|row| (course_key_of(row), row))
        .collect::<IndexMap<_, _>>()
        .into_values()
        .collect()
}

struct Candidate<'a> {
    row: &'a Value,
    code: String,
    words: Vec<String>,
    name: String,
    abbreviation: String,
}

impl<'a> Candidate<'a> {
    fn new(row: &'a Value) -> Self {
        let words = name_words(row);
        Self {
            row,
            code: fold_value(&row["courseId"]).trim().to_owned(),
            name: words.join(" "),
            abbreviation: abbreviation_of(&words),
            words,
        }
    }
}

pub fn match_courses<'a>(subjects: &'a [Value], query: &str) -> Vec<&'a Value> {
    let candidates: Vec<Candidate> = subjects.iter().map(Candidate::new).collect();
    let mut words = words_of(query);
    words.retain(|word| word != "mon");
    let found = match_words(&candidates, &words);
    if !found.is_empty() {
        return found;
    }
    let query = words.join(" ");
    let without_scores =
        regex!(r"\b(?:diem|qua trinh|thuong ky|cuoi ky|ket thuc|tong ket|thi lai|hoc lai|thi)\b")
            .replace_all(&query, " ");
    let name = without_scores.trim();
    if name.is_empty() || name == query {
        Vec::new()
    } else {
        match_courses(subjects, name)
    }
}

fn match_words<'a>(candidates: &[Candidate<'a>], words: &[String]) -> Vec<&'a Value> {
    let query = words.join(" ");
    if query.is_empty() {
        return Vec::new();
    }
    let joined = words.concat();
    let is_abbreviation = query.len() >= MIN_ABBREVIATION_LENGTH;
    let steps: [&dyn Fn(&Candidate) -> bool; 8] = [
        &|course| {
            course.code.len() >= MIN_QUERY_LENGTH
                && (course.code == query || words.contains(&course.code))
        },
        &|course| course.name == query,
        &|course| query.len() >= MIN_QUERY_LENGTH && course.name.contains(&query),
        &|course| course.name.len() >= MIN_ABBREVIATION_LENGTH && query.contains(&course.name),
        &|course| covers_words(words, &course.words),
        &|course| {
            words
                .iter()
                .all(|word| word.len() >= MIN_QUERY_LENGTH && course.name.contains(word.as_str()))
        },
        &|course| is_abbreviation && course.abbreviation == joined,
        &|course| is_abbreviation && course.abbreviation.starts_with(&joined),
    ];
    steps
        .iter()
        .map(|matches| {
            let found = candidates.iter().filter(|course| matches(course));
            unique_by_key(found.map(|course| course.row))
        })
        .find(|found| !found.is_empty())
        .unwrap_or_default()
}
