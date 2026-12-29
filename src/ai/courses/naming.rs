use serde_json::Value;

use super::matching::{first_letters, name_words, unique_by_key};
use crate::{
    ai::text::words_of,
    core::js::{RegexExt, regex},
};

const MIN_FULL_NAME_LENGTH: usize = 6;
const MIN_WORD_LENGTH: usize = 8;
const MIN_PHRASE_LENGTH: usize = 6;
const MAX_PHRASE_WORDS: usize = 4;

struct Course<'a> {
    row: &'a Value,
    words: Vec<String>,
    name: String,
}

pub fn courses_named_in<'a>(message: &str, courses: &'a [Value]) -> Vec<&'a Value> {
    let courses: Vec<Course> = unique_by_key(courses)
        .into_iter()
        .map(|row| {
            let words = name_words(row);
            let name = words.join(" ");
            Course { row, words, name }
        })
        .collect();
    let mut text = padded(&words_of(message).join(" "));
    let mentioned: Vec<&Course> = courses
        .iter()
        .filter(|course| course.name.len() >= MIN_FULL_NAME_LENGTH)
        .filter(|course| text.contains(&padded(&course.name)))
        .collect();
    let mut found: Vec<&Value> = Vec::new();
    for course in &mentioned {
        let is_part_of_another = mentioned
            .iter()
            .any(|other| other.name != course.name && other.name.contains(&course.name));
        if !is_part_of_another {
            text = text.replace(&padded(&course.name), " | ");
            found.push(course.row);
        }
    }
    for row in partly_named(&text, &courses) {
        if !found.iter().any(|known| std::ptr::eq(*known, row)) {
            found.push(row);
        }
    }
    found
}

fn padded(text: &str) -> String {
    format!(" {text} ")
}

fn is_distinctive(phrase: &str, word_count: usize) -> bool {
    let is_short_name = regex!(r"^(?:python|linux|logic)$").test(phrase);
    let min_length = if word_count == 1 {
        MIN_WORD_LENGTH
    } else {
        MIN_PHRASE_LENGTH
    };
    let is_common = regex!(
        r"^(?:tot nghiep|tin chi|hoc phan|chuyen nganh|sinh vien|thuc tap|hoc tap|mon hoc|ky nang)$"
    )
    .test(phrase);
    let is_filler = regex!(r"^(?:\S+ (?:va|cac|cua|co)|(?:va|cac|cua|co) \S+)$").test(phrase);
    (phrase.len() >= min_length || is_short_name) && !is_common && !is_filler
}

fn is_mentioned_alone(course: &Course, courses: &[Course], text: &str) -> bool {
    (1..=MAX_PHRASE_WORDS.min(course.words.len())).any(|size| {
        course.words.windows(size).any(|words| {
            let phrase = words.join(" ");
            let owners = || {
                courses
                    .iter()
                    .filter(|other| padded(&other.name).contains(&padded(&phrase)))
                    .count()
            };
            is_distinctive(&phrase, size) && text.contains(&padded(&phrase)) && owners() == 1
        })
    })
}

fn partly_named<'a>(text: &str, courses: &[Course<'a>]) -> Vec<&'a Value> {
    let rows = |is_named: &dyn Fn(&Course) -> bool| -> Vec<&'a Value> {
        courses
            .iter()
            .filter(|course| is_named(course))
            .map(|course| course.row)
            .collect()
    };
    let found = rows(&|course| is_mentioned_alone(course, courses, text));
    if !found.is_empty() {
        return found;
    }
    let short_names: Vec<&str> = [
        regex!(r" mon (?!khong )([a-z]{5,}) "),
        regex!(r" ([b-df-hj-np-tv-xz]{3,6}) "),
    ]
    .into_iter()
    .flat_map(|pattern| pattern.find_iter(text))
    .filter_map(|found| Some(&text[found.group(1)?]))
    .collect();
    rows(&|course| {
        short_names.iter().any(|name| {
            let owns = |course: &Course| {
                course.words.iter().any(|word| word == name)
                    || first_letters(&course.words) == *name
            };
            owns(course) && courses.iter().filter(|other| owns(other)).count() == 1
        })
    })
}
