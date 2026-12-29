mod details;
mod plan;
mod process;
mod records;
mod scale;
mod subject;
mod summary;

pub use details::extract_course_score_details;
pub use plan::{plan_gpa, solve_custom_gpa_plan, target_of};
pub use process::{
    course_final_score, estimate_process_score, is_practice_course, required_exam_score,
};
pub use records::{CourseRecords, resolve_course_records};
pub use scale::{GRADE_BANDS, Grade, grade_of_score};
pub use subject::{
    grade_point_of, is_attempt_pending, is_gpa_subject, matches_non_gpa_pattern,
    parse_semester_order,
};
pub use summary::{
    Gpa, Simulation, Subject, calculate_cumulative_gpa, calculate_gpa, simulate_gpa,
};

#[cfg(test)]
mod tests;
