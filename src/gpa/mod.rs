mod details;
mod plan;
mod process;
mod records;
mod scale;
mod subject;
mod summary;

#[cfg(test)]
pub use plan::target_of;
pub use plan::{plan_gpa, solve_custom_gpa_plan};
pub use process::{
    course_final_score, estimate_process_score, is_practice_course, practice_average,
    practice_scores, required_exam_score, required_practice_score,
};
pub use records::{CourseRecords, CourseStats, resolve_course_records};
pub use scale::{
    GRADE_BANDS, Grade, MAX_SCORE, PASS_POINT, PASS_SCORE, grade_of_score, letter_point,
};
pub use subject::{is_gpa_subject, matches_non_gpa_pattern, parse_semester_order};
pub use summary::{Gpa, calculate_cumulative_gpa, calculate_gpa, simulate_gpa};

#[cfg(test)]
mod tests;
