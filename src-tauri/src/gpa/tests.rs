use serde_json::{Value, json};

use super::{records::CourseStats, *};
use crate::{
    core::{
        format::number_of,
        js::{num, opt_num},
    },
    golden,
};

fn grade_json(grade: Option<Grade>) -> Value {
    grade.map_or(Value::Null, |grade| {
        json!({ "score": num(grade.score), "point": num(grade.point), "letter": grade.letter })
    })
}

fn stats_json(stats: &CourseStats) -> Value {
    json!({
        "retakeCredits": num(stats.retake_credits),
        "failedCredits": num(stats.failed_credits),
        "improvedCount": stats.improved,
        "retakenPassedCount": stats.retaken_passed,
        "pendingCount": stats.pending,
    })
}

fn gpa_json(gpa: &Gpa) -> Value {
    json!({
        "credits": num(gpa.credits),
        "gpa": num(gpa.gpa),
        "subjects": gpa.subjects.iter().map(|subject| &subject.row).collect::<Vec<_>>(),
    })
}

#[test]
fn matches_the_javascript_results() {
    golden::check("gpa", |name, args| {
        let rows = args[0].as_array().cloned().unwrap_or_default();
        Ok(match name {
            "parseSemesterOrder" => parse_semester_order(&args[0]).into(),
            "gradeOfScore10" => grade_json(number_of(&args[0]).and_then(grade_of_score)),
            "targetOf" => num(target_of(&args[0])?),
            "calculateGpa" => gpa_json(&calculate_gpa(&rows)?),
            "calculateCumulativeGpa" => gpa_json(&calculate_cumulative_gpa(&rows)?),
            "resolveCourseRecords" => {
                let CourseRecords { courses, stats } = resolve_course_records(&rows);
                json!({ "courses": courses, "stats": stats_json(&stats) })
            }
            "simulateGpa" => simulate_gpa(&rows, &args[1])?.to_json(),
            "planGpa" => plan_gpa(&rows, &args[1])?,
            "solveCustomGpaPlan" => {
                let keys: Vec<String> = serde_json::from_value(args[2].clone())?;
                solve_custom_gpa_plan(&rows, &args[1], &keys, &args[3])?
            }
            "detectCourseGradingMode" => if is_practice_course(&args[0]) {
                "practice"
            } else {
                "theory_40_60"
            }
            .into(),
            "estimateProcessScore" => {
                let score = estimate_process_score(&args[0]);
                json!({ "value": opt_num(score.value), "source": score.source })
            }
            "computeCourseFinalScore" => number_of(&args[0])
                .zip(number_of(&args[1]))
                .and_then(|(process, exam)| course_final_score(process, exam))
                .map_or(Value::Null, |grade| {
                    json!({
                        "finalScore": num(grade.score),
                        "point": num(grade.point),
                        "letter": grade.letter,
                        "passed": grade.score >= 4.0,
                    })
                }),
            "requiredExamScoreForTarget" => {
                let score = number_of(&args[0])
                    .zip(number_of(&args[1]))
                    .and_then(|(process, target)| required_exam_score(process, target));
                json!({ "examScore": opt_num(score), "achievable": score.is_some() })
            }
            _ => return Err(golden::unsupported(name)),
        })
    });
}
