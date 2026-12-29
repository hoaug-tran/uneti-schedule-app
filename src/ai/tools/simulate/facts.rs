use serde_json::Value;

use crate::{
    ai::tools::common::{has, joined, list, show},
    core::{
        format::number_of,
        js::{self, number_or_zero},
    },
};

const PASSING_POINT: f64 = 1.0;

pub fn facts(result: &Value) -> Vec<String> {
    if has(result, "error") {
        return vec![show(result, "error")];
    }
    match result["scope"].as_str().unwrap_or_default() {
        "exam" => exam_facts(result),
        "semesterGpa" | "extraCredits" => vec![credits_fact(result)],
        "multi_course" => courses_facts(result),
        "currentSemester" => vec![semester_fact(result)],
        _ => course_facts(result),
    }
}

fn projection(result: &Value) -> String {
    format!(
        "GPA tích lũy từ {} thành {}",
        show(result, "currentGpa"),
        show(result, "projectedGpa")
    )
}

fn ranked_projection(result: &Value) -> String {
    format!("{} ({})", projection(result), show(result, "projectedRank"))
}

fn exam_facts(result: &Value) -> Vec<String> {
    let process = show(result, "processScore");
    if !result["finalScore"].is_null() {
        let subject = if has(result, "subject") {
            format!("{}: ", show(result, "subject"))
        } else {
            String::new()
        };
        let gpa = if has(result, "projectedGpa") {
            format!("; {}", projection(result))
        } else {
            String::new()
        };
        return vec![format!(
            "{subject}Quá trình {process}, thi {} thì điểm học phần {} ({}), {}{gpa}.",
            show(result, "examScore"),
            show(result, "finalScore"),
            show(result, "letter"),
            if has(result, "passed") {
                "đạt"
            } else {
                "không đạt"
            }
        )];
    }
    let needed = &result["examScoreNeeded"];
    let mut facts = Vec::new();
    let target = js::text_or_empty(&result["targetGrade"]);
    match &needed[&target] {
        Value::Null => {}
        Value::Number(score) => facts.push(format!(
            "Muốn được {target} với điểm quá trình {process} thì phải thi ít nhất {} điểm.",
            js::text(&Value::Number(score.clone()))
        )),
        _ => facts.push(format!(
            "Với điểm quá trình {process} thì không thể đạt {target}."
        )),
    }
    let by_letter = needed
        .as_object()
        .into_iter()
        .flatten()
        .map(|(letter, score)| format!("{letter}: {}", js::text(score)))
        .collect::<Vec<_>>()
        .join("; ");
    let subject = if has(result, "subject") {
        format!("{}, điểm", show(result, "subject"))
    } else {
        "Điểm".to_owned()
    };
    facts.push(format!(
        "{subject} quá trình {process}: điểm thi tối thiểu cho từng mức là {by_letter}."
    ));
    facts
}

fn credits_fact(result: &Value) -> String {
    let source = if result["scope"] == "semesterGpa" {
        "của kỳ này"
    } else {
        "học thêm"
    };
    format!(
        "Giả định {} tín chỉ {source} đạt GPA {}: {}.",
        show(result, "assumedCredits"),
        show(result, "assumedGpa"),
        ranked_projection(result)
    )
}

fn courses_facts(result: &Value) -> Vec<String> {
    let items = js::items(&result["items"]);
    let courses = list(items, "; ", |row| {
        let old_point = if row["oldPoint"].is_null() {
            String::new()
        } else {
            format!("={}", show(row, "oldPoint"))
        };
        format!(
            "{} ({} TC: {}{old_point} -> {}={})",
            show(row, "subject"),
            show(row, "credits"),
            show(row, "oldLetter"),
            show(row, "newLetter"),
            show(row, "newPoint")
        )
    });
    let after = show(result, "gpaCreditsAfter");
    let credits = if number_or_zero(&result["creditsAdded"]) == 0.0 {
        format!(
            "tổng tín chỉ tính GPA giữ nguyên {after} TC (học cải thiện thay thế điểm cũ, không cộng thêm tín chỉ)"
        )
    } else {
        format!(
            "tổng tín chỉ tính GPA từ {} thành {after} TC",
            show(result, "gpaCreditsBefore")
        )
    };
    let mut facts = vec![format!(
        "Mô phỏng gộp {} môn [{courses}]: {}; {credits}.",
        items.len(),
        ranked_projection(result)
    )];
    if has(result, "partialErrors") {
        facts.push(format!("Lưu ý: {}", joined(&result["partialErrors"], " ")));
    }
    facts
}

fn semester_fact(result: &Value) -> String {
    format!(
        "Mô phỏng kỳ {} với {} môn chưa có điểm ({}; {} TC) đều đạt {}/10 ({}): GPA kỳ {}; {}, tổng {} TC tính GPA.",
        show(result, "semester"),
        js::items(&result["simulatedCourses"]).len(),
        joined(&result["simulatedCourses"], ", "),
        show(result, "simulatedCredits"),
        show(result, "score"),
        show(result, "letter"),
        show(result, "termGpa"),
        ranked_projection(result),
        show(result, "gpaCreditsAfter")
    )
}

fn course_facts(result: &Value) -> Vec<String> {
    let credits = show(result, "credits");
    let after = show(result, "gpaCreditsAfter");
    let old_point = number_of(&result["oldPoint"]);
    let change = if has(result, "oldLetter") && old_point.is_some() {
        format!(
            " (từ {}={} lên {}={}, {credits} TC; tổng tín chỉ tính GPA {after} TC)",
            show(result, "oldLetter"),
            show(result, "oldPoint"),
            show(result, "letter"),
            show(result, "newPoint")
        )
    } else {
        format!(" ({credits} TC, tổng {after} TC tính GPA)")
    };
    let mut facts = vec![format!(
        "Mô phỏng {} ({}) đạt {}/10 ({}){change}: {}.",
        show(result, "subject"),
        show(result, "code"),
        show(result, "score"),
        show(result, "letter"),
        ranked_projection(result)
    )];
    if result["currentGpa"] == result["projectedGpa"] {
        let is_now_passed = old_point.is_some_and(|point| point < PASSING_POINT)
            && number_or_zero(&result["newPoint"]) >= PASSING_POINT;
        let debt = if is_now_passed {
            format!(" Môn chuyển từ chưa đạt sang đạt, bớt {credits} tín chỉ nợ.")
        } else {
            String::new()
        };
        facts.push(format!(
            "GPA gần như không đổi vì môn này chỉ chiếm {credits}/{after} tín chỉ tính GPA.{debt}"
        ));
    }
    facts
}
