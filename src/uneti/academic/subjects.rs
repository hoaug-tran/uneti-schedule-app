use std::collections::{HashMap, HashSet};

use indexmap::IndexMap;
use serde_json::{Value, json};

use super::{
    fields::{self, curriculum},
    profile::clean_text,
};
use crate::{
    core::{
        format::{course_key_of, normalize_text, number_of},
        js::{self, num},
    },
    gpa::matches_non_gpa_pattern,
};

const UNKNOWN_SEMESTER: &str = "Không rõ học kỳ";
const CURRENT_SEMESTER: &str = "Học kỳ hiện tại";
const COURSE_CODE_IN_SECTION: std::ops::Range<usize> = 4..10;

#[derive(Clone, Copy)]
struct CourseRule {
    credits: f64,
    in_gpa: bool,
}

#[derive(Default)]
struct CourseRules {
    by_code: HashMap<String, CourseRule>,
    by_name: HashMap<String, CourseRule>,
}

impl CourseRules {
    fn add(&mut self, code: &Value, name: &Value, credits: &Value, in_gpa: bool) {
        let rule = CourseRule {
            credits: js::number_or_zero(credits),
            in_gpa,
        };
        if js::truthy(code) {
            self.by_code
                .insert(js::text(code).trim().to_lowercase(), rule);
        }
        if js::truthy(name) {
            self.by_name.insert(normalize_text(name), rule);
        }
    }

    fn find(&self, code: &str, name: &str) -> Option<CourseRule> {
        self.by_code
            .get(&code.to_lowercase())
            .or_else(|| self.by_name.get(&normalize_text(&name.into())))
            .copied()
    }
}

pub struct SubjectInput<'a> {
    pub grades: &'a [Value],
    pub schedule: &'a [Value],
    pub curriculum: &'a [Value],
    pub major_curriculum: &'a [Value],
}

pub struct Subjects {
    pub rows: Vec<Value>,
    pub current_semester: Option<String>,
}

pub fn collect(input: SubjectInput) -> Subjects {
    let mut rules = CourseRules::default();
    for row in input.major_curriculum.iter().chain(input.curriculum) {
        rules.add(
            &row[curriculum::COURSE_ID],
            &row[curriculum::COURSE_NAME],
            &row[curriculum::CREDITS],
            js::is_yes(&row[curriculum::IN_GPA]),
        );
    }
    for row in input.grades {
        rules.add(
            js::first_truthy(row, &[fields::COURSE_ID, fields::SUBJECT_ID]),
            &row[fields::SUBJECT_NAME],
            &row[fields::CREDITS],
            !js::is_yes(&row[fields::EXCLUDED_FROM_GPA]),
        );
    }
    let graded: Vec<Value> = input
        .grades
        .iter()
        .map(|row| graded_subject(row, &rules))
        .collect();
    let current_semester = latest_semester(input.schedule);
    let rows = pending_subjects(input.schedule, current_semester.as_deref(), &graded, &rules)
        .into_iter()
        .chain(graded)
        .enumerate()
        .map(|(index, mut row)| {
            row["sourceIndex"] = index.into();
            row
        })
        .collect();
    Subjects {
        rows,
        current_semester,
    }
}

fn is_excluded(rule: Option<CourseRule>, name: &str, code: &str, credits: f64) -> bool {
    rule.is_some_and(|rule| !rule.in_gpa)
        || matches_non_gpa_pattern(name)
        || matches_non_gpa_pattern(code)
        || credits <= 0.0
}

fn graded_subject(row: &Value, rules: &CourseRules) -> Value {
    let label = |field: &str| js::text_or_empty(&row[field]);
    let subject_id = label(fields::SUBJECT_ID);
    let course_id = label(fields::COURSE_ID);
    let class_section_id = label(fields::CLASS_SECTION_ID);
    let subject_name = label(fields::SUBJECT_NAME);
    let letter = label(fields::LETTER).trim().to_uppercase();
    let (point, final_score) = (&row[fields::GRADE_POINT], &row[fields::FINAL_SCORE]);
    let rule = rules.find(&course_id, &subject_name);
    let credits = match &row[fields::CREDITS] {
        Value::Null => rule.map(|rule| rule.credits),
        credits => number_of(credits),
    }
    .unwrap_or(0.0);
    let is_marked_excluded = js::is_yes(&row[fields::EXCLUDED_FROM_GPA]);
    let semester = match label(fields::SEMESTER) {
        semester if semester.is_empty() => UNKNOWN_SEMESTER.to_owned(),
        semester => semester,
    };
    json!({
        "courseKey": course_key_of(&json!({ "courseId": course_id, "subjectId": subject_id })),
        "excludedFromGpa":
            is_marked_excluded || is_excluded(rule, &subject_name, &course_id, credits),
        "subjectCode": if class_section_id.is_empty() { &course_id } else { &class_section_id },
        "credits": num(credits),
        "isPending": letter.is_empty() && point.is_null() && final_score.is_null(),
        "letter": letter,
        "gradePoint": point,
        "finalScore": final_score,
        "semester": semester,
        "className": label(fields::CLASS_NAME),
        "raw": row,
        "subjectId": subject_id,
        "courseId": course_id,
        "classSectionId": class_section_id,
        "subjectName": subject_name,
    })
}

fn latest_semester(schedule: &[Value]) -> Option<String> {
    let mut seen = Vec::new();
    for semester in schedule
        .iter()
        .map(|row| &row["TenDot"])
        .filter(|semester| js::truthy(semester))
        .map(js::text)
    {
        if !seen.contains(&semester) {
            seen.push(semester);
        }
    }
    seen.pop()
}

fn pending_subjects(
    schedule: &[Value],
    semester: Option<&str>,
    graded: &[Value],
    rules: &CourseRules,
) -> Vec<Value> {
    let graded_sections: HashSet<&str> = graded
        .iter()
        .filter_map(|row| row["classSectionId"].as_str())
        .collect();
    let mut pending: IndexMap<String, Value> = IndexMap::new();
    let current = schedule
        .iter()
        .filter(|row| semester.is_none_or(|semester| js::text(&row["TenDot"]) == semester));
    for row in current {
        let section = js::text_or_empty(js::first_truthy(
            row,
            &["MaLopHocPhan", fields::CLASS_SECTION_ID],
        ));
        let name = js::text_or_empty(js::first_truthy(row, &["TenMonHoc", fields::SUBJECT_NAME]));
        let is_known = section.is_empty()
            || name.is_empty()
            || graded_sections.contains(section.as_str())
            || pending.contains_key(&section);
        if !is_known {
            let subject = pending_subject(row, &section, &name, rules);
            pending.insert(section, subject);
        }
    }
    pending.into_values().collect()
}

fn pending_subject(row: &Value, section: &str, name: &str, rules: &CourseRules) -> Value {
    let label = |keys: &[&str]| js::text_or_empty(js::first_truthy(row, keys));
    let code = match label(&["MaHocPhan", fields::COURSE_ID, "MaMonHoc"]) {
        code if code.is_empty() => section
            .get(COURSE_CODE_IN_SECTION)
            .unwrap_or_default()
            .to_owned(),
        code => code,
    };
    let rule = rules.find(&code, name);
    let credits = rule
        .map(|rule| rule.credits)
        .or_else(|| number_of(js::first_set(row, &["SoTinChi", fields::CREDITS])))
        .unwrap_or(0.0);
    let semester = clean_text(&row["TenDot"]).unwrap_or_else(|| {
        let (term, year) = (label(&["HocKy"]), label(&["NamHoc"]));
        if term.is_empty() || year.is_empty() {
            CURRENT_SEMESTER.into()
        } else {
            format!("{term} ({year})")
        }
    });
    json!({
        "subjectId": label(&["MaMonHoc", fields::SUBJECT_ID]),
        "courseId": if code.is_empty() { section } else { &code },
        "classSectionId": section,
        "courseKey": code.trim().to_lowercase(),
        "excludedFromGpa": is_excluded(rule, name, &code, credits),
        "subjectCode": section,
        "subjectName": name,
        "credits": num(credits),
        "letter": "",
        "gradePoint": null,
        "finalScore": null,
        "isPending": true,
        "semester": semester,
        "className": label(&["TenLopHoc", fields::CLASS_NAME]),
        "raw": row,
    })
}
