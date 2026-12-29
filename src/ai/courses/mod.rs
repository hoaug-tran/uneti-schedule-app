mod matching;
mod naming;
mod semesters;
mod stats;

use regress::Regex;

pub use self::{
    matching::{match_courses, matches_name},
    naming::courses_named_in,
    semesters::{course_in_semesters, resolve_semesters},
    stats::{best_score, course_stats},
};
use crate::core::js::regex;

pub fn lecturer_words() -> &'static Regex {
    regex!(r"\b(?:giang vien|giao vien|thay co|thay giao|co giao|ai day|gv|(?:thay|co) nao day)\b")
}
