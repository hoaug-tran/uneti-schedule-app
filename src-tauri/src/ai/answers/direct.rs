use serde_json::Value;

use super::{bulleted, paragraphs};
use crate::{
    ai::{
        knowledge::{Thoroughness, regulation_checks},
        text::fold,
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

const MAX_COURSES_FOR_MODEL: f64 = 5.0;
const DOWNGRADE_SCOPE: &str =
    "Hạng Khá trở xuống không bị hạ. Học cải thiện môn đã đạt không tính vào mốc này.";

pub struct ToolRun {
    pub tool: Tool,
    pub result: Value,
}

fn downgrade_answer(limit: &Value) -> String {
    let (retaken, maximum) = (show(limit, "retakenCredits"), show(limit, "limitCredits"));
    let is_over = has(limit, "overLimit");
    let current = if is_over {
        format!(
            "Bạn đã học lại {retaken} tín chỉ, vượt mốc {maximum} tín chỉ, nên hạng Giỏi hoặc Xuất sắc sẽ bị hạ một bậc."
        )
    } else {
        format!("Hiện bạn chưa bị hạ: đã học lại {retaken} tín chỉ, mốc là {maximum} tín chỉ.")
    };
    let later = if is_over || !has(limit, "creditsIfThoseAreRetaken") {
        String::new()
    } else {
        let courses = joined(&limit["failedNotYetRetaken"], ", ");
        let total = show(limit, "creditsIfThoseAreRetaken");
        if has(limit, "overLimitIfThoseAreRetaken") {
            format!(
                "Nhưng nếu học lại {courses} thì tổng là {total} tín chỉ, vượt mốc: hạng Giỏi hoặc Xuất sắc sẽ bị hạ một bậc."
            )
        } else {
            format!("Học lại {courses} thì tổng là {total} tín chỉ, vẫn chưa vượt mốc.")
        }
    };
    paragraphs([current, later, DOWNGRADE_SCOPE.to_owned()])
}

fn compare_semesters(first: &Value, second: &Value) -> Option<String> {
    let gap = number_of(&first["gpa"])? - number_of(&second["gpa"])?;
    let name = |row: &Value| show(row, "semester");
    let mut sentences = vec![format!(
        "GPA kỳ {} là {}, kỳ {} là {}.",
        name(first),
        show(first, "gpa"),
        name(second),
        show(second, "gpa")
    )];
    sentences.push(if gap == 0.0 {
        "Hai kỳ bằng nhau.".to_owned()
    } else {
        let better = if gap > 0.0 { first } else { second };
        format!("Kỳ {} cao hơn {}.", name(better), gpa_text(gap.abs()))
    });
    sentences.extend(
        [first, second]
            .into_iter()
            .filter(|row| has(row, "inProgress"))
            .map(|row| format!("Kỳ {} chưa đủ điểm.", name(row))),
    );
    Some(sentences.join(" "))
}

fn is_background(tool: Tool) -> bool {
    matches!(
        tool,
        Tool::Summary | Tool::Curriculum | Tool::Debts | Tool::Courses
    )
}

fn simulation_answer(question: &str, runs: &[ToolRun]) -> Option<String> {
    let mut simulations = runs.iter().filter(|run| run.tool == Tool::Simulate);
    let only = simulations
        .next()
        .filter(|_| simulations.next().is_none())?;
    let is_answer = !has(&only.result, "error")
        && runs
            .iter()
            .all(|run| run.tool == Tool::Simulate || is_background(run.tool))
        && !regex!(r"\b(?:nen|vi sao|tai sao|hoc bong)\b").test(question);
    is_answer.then(|| tools::facts(only.tool, &only.result).join("\n"))
}

fn course_list_answer(question: &str, runs: &[ToolRun]) -> Option<String> {
    let [run] = runs else {
        return None;
    };
    let is_answer = run.tool == Tool::Courses
        && number_or_zero(&run.result["totalFound"]) > MAX_COURSES_FOR_MODEL
        && regex!(r"\b(?:(?:may|bao nhieu|nhung|cac) mon|mon nao|liet ke|danh sach|tin chi nao)\b")
            .test(question)
        && !regex!(r"\b(?:nhat|so sanh|vi sao|tai sao|nen|neu|trung binh|the nao|lam sao)\b")
            .test(question);
    is_answer.then(|| {
        let mut facts = tools::facts(run.tool, &run.result).into_iter();
        let heading = facts.next().unwrap_or_default();
        bulleted(&heading, facts)
    })
}

pub fn direct_answer(message: &str, runs: &[ToolRun]) -> Option<String> {
    let question = fold(message);
    let result_of = |tool: Tool| {
        runs.iter()
            .find(|run| run.tool == tool)
            .map_or(&Value::Null, |run| &run.result)
    };
    let limit = &result_of(Tool::Summary)["retakeLimit"];
    if regex!(r"\bha (?:bac|bang|hang)\b").test(&question) && !limit.is_null() {
        return Some(downgrade_answer(limit));
    }
    let compared = js::items(&result_of(Tool::Trend)["askedSemesters"]);
    if let [first, second] = compared
        && regex!(r"\bso sanh\b|\b(?:hon|kem)\b").test(&question)
    {
        return compare_semesters(first, second);
    }
    simulation_answer(&question, runs)
        .or_else(|| course_list_answer(&question, runs))
        .or_else(|| {
            let sources: Vec<&str> = runs
                .iter()
                .flat_map(|run| js::items(&run.result["sources"]))
                .filter_map(|source| source["id"].as_str())
                .collect();
            regulation_checks(message, &sources, Thoroughness::ThresholdsOnly).pop()
        })
}
