use serde_json::Value;

use super::{bulleted, paragraphs};
use crate::{
    ai::{
        rules::rank_asked,
        tools::{
            self, Tool,
            common::{gpa_text, has, joined, show},
        },
    },
    core::{
        format::number_of,
        js::{self, RegexExt, number_or_zero, regex},
    },
};

const DOWNGRADED_FROM_GPA: f64 = 3.2;

fn graduation_line(result: &Value, plan: &Value) -> String {
    let target = show(result, "target");
    let credits = show(plan, "remainingCredits");
    let max_gpa = show(plan, "maxFinalGpa");
    if has(plan, "possibleWithoutImprovingPast") {
        format!(
            "Vẫn có thể ra trường với GPA {target} ({}): {credits} tín chỉ còn lại phải trung bình từ {}/4. GPA hiện tại là {}, tối đa khi ra trường là {max_gpa}.",
            show(result, "targetRank"),
            show(plan, "averageNeededOverRemaining"),
            show(result, "currentGpa")
        )
    } else {
        format!(
            "Chỉ với {credits} tín chỉ còn lại thì không thể ra trường với GPA {target}: tối đa là {max_gpa}. Phải học cải thiện thêm môn cũ."
        )
    }
}

fn this_semester_line(plan: &Value) -> String {
    let count = show(plan, "pendingCoursesCount");
    if has(plan, "possibleInCurrentSemester") {
        format!(
            "Để đạt ngay kỳ này, {count} môn chờ điểm phải trung bình từ {}/4. Nếu các môn khác được B+ thì cần ít nhất {} môn A.",
            show(plan, "neededSemesterGpa"),
            show(plan, "minACoursesIfOthersBPlus")
        )
    } else {
        format!(
            "Ngay kỳ này thì chưa đạt được: {count} môn chờ điểm đều A cũng chỉ lên {}.",
            show(plan, "maxPossibleCumulativeGpa")
        )
    }
}

fn past_courses_list(plan: &Value) -> String {
    let heading = format!(
        "Cách khác là học lại hoặc cải thiện môn cũ, đủ các môn sau thì GPA khoảng {}:",
        show(plan, "projectedGpa")
    );
    let rows = js::items(&plan["suggestions"]).iter().map(|row| {
        format!(
            "{}: từ {}/4 lên {}, {} tín chỉ",
            show(row, "subject"),
            show(row, "currentPoint4"),
            show(row, "improveToPoint4"),
            show(row, "credits")
        )
    });
    bulleted(&heading, rows)
}

fn downgrade_note(limit: &Value) -> String {
    let reason = if has(limit, "overLimit") {
        format!("bạn đã học lại {} tín chỉ", show(limit, "retakenCredits"))
    } else {
        format!(
            "học lại {} thì tổng là {} tín chỉ học lại",
            joined(&limit["failedNotYetRetaken"], ", "),
            show(limit, "creditsIfThoseAreRetaken")
        )
    };
    format!(
        "Lưu ý: {reason}, vượt mốc {}, nên dù đủ GPA thì bằng Giỏi hoặc Xuất sắc vẫn bị hạ một bậc.",
        show(limit, "limitCredits")
    )
}

fn plan_text(result: &Value, question: &str) -> String {
    if has(result, "error") {
        return show(result, "error");
    }
    if has(result, "achieved") {
        return format!(
            "GPA hiện tại {} đã đạt mức {}.",
            show(result, "currentGpa"),
            show(result, "target")
        );
    }
    let graduation = &result["graduationPlan"];
    let mut lines = vec![if graduation.is_null() {
        format!(
            "GPA hiện tại là {}, mục tiêu {}.",
            show(result, "currentGpa"),
            show(result, "target")
        )
    } else {
        graduation_line(result, graduation)
    }];
    let this_semester = &result["currentSemesterPlan"];
    let asks_graduation = regex!(r"\b(?:ra truong|tot nghiep|bang|cuoi)\b").test(question);
    if !this_semester.is_null() && !asks_graduation {
        lines.push(this_semester_line(this_semester));
    }
    let past_courses = &result["pastImprovementPlan"];
    if has(past_courses, "possible") {
        lines.push(past_courses_list(past_courses));
    }
    let limit = &result["retakeLimit"];
    let is_downgraded = has(limit, "overLimit") || has(limit, "overLimitIfThoseAreRetaken");
    if number_or_zero(&result["target"]) >= DOWNGRADED_FROM_GPA && is_downgraded {
        lines.push(downgrade_note(limit));
    }
    paragraphs(lines)
}

fn courses_text(result: &Value) -> String {
    let heading = format!(
        "GPA tích lũy từ {} thành {} ({}), trên {} tín chỉ tính GPA.",
        show(result, "currentGpa"),
        show(result, "projectedGpa"),
        show(result, "projectedRank"),
        show(result, "gpaCreditsAfter")
    );
    let rows = js::items(&result["items"]).iter().map(|row| {
        format!(
            "{}, {} tín chỉ: {} thành {}",
            show(row, "subject"),
            show(row, "credits"),
            show(row, "oldLetter"),
            show(row, "newLetter")
        )
    });
    bulleted(&heading, rows)
}

pub fn simulation(tool: Tool, result: &Value, question: &str) -> String {
    if tool == Tool::Plan {
        return plan_text(result, question);
    }
    let is_complete_list = result["scope"] == "multi_course" && !has(result, "partialErrors");
    let mut lines = if is_complete_list {
        vec![courses_text(result)]
    } else {
        tools::facts(tool, result)
    };
    let projected = number_of(&result["projectedGpa"]);
    if let (Some(rank), Some(projected)) = (rank_asked(question), projected) {
        lines.push(format!(
            "Mức {} cần từ {}, nên {}.",
            rank.name,
            gpa_text(rank.minimum),
            if projected >= rank.minimum {
                "đạt"
            } else {
                "chưa đạt"
            }
        ));
    }
    paragraphs(lines)
}
