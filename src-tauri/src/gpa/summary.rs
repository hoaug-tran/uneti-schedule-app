use indexmap::{IndexMap, map::Entry};
use serde_json::{Map, Value, json};

use super::{
    records::Attempt,
    scale::{Grade, MAX_POINT, MAX_SCORE, PASS_POINT, grade_of_score},
    subject::{
        credits_of, final_score_of, grade_point_field, grade_point_of, is_blank, is_gpa_subject,
        letter_field, source_index,
    },
};
use crate::core::{
    error::{Error, Result},
    format::{course_key_of, number_of},
    js::{self, num, opt_num},
};

const MAX_SUBJECTS: usize = 500;
const MAX_SUBJECT_CREDIT: f64 = 30.0;
const MAX_TOTAL_CREDITS: f64 = 600.0;

pub(super) fn checked_overrides<'a>(
    overrides: &'a Value,
    label: &str,
) -> Result<Option<&'a Map<String, Value>>> {
    match overrides {
        Value::Object(map) => Ok(Some(map)),
        value if !js::truthy(value) => Ok(None),
        _ => Err(Error::new(format!("{label} must be an object"))),
    }
}

fn validate_overrides(overrides: &Value) -> Result<()> {
    let Some(map) = checked_overrides(overrides, "Overrides")? else {
        return Ok(());
    };
    match map
        .iter()
        .find(|(_, raw)| !is_blank(raw) && number_of(raw).and_then(grade_of_score).is_none())
    {
        Some((key, _)) => Err(Error::new(format!("Invalid predicted score for {key}"))),
        None => Ok(()),
    }
}

fn in_range(value: &Value, max: f64) -> bool {
    is_blank(value) || number_of(value).is_some_and(|n| (0.0..=max).contains(&n))
}

fn validate_subjects(subjects: &[Value]) -> Result<()> {
    if subjects.len() > MAX_SUBJECTS {
        return Err(Error::new(format!(
            "Subject count exceeds limit of {MAX_SUBJECTS}"
        )));
    }
    for (index, row) in subjects
        .iter()
        .enumerate()
        .filter(|(_, row)| row.is_object())
    {
        let label = || match course_key_of(row) {
            key if key.is_empty() => format!("row_{index}"),
            key => key,
        };
        let credits = js::first_set(row, &["credits", "soTinChi", "tinChi"]);
        if !in_range(credits, MAX_SUBJECT_CREDIT) {
            return Err(Error::new(format!("Invalid credits for {}", label())));
        }
        if !is_gpa_subject(row) {
            continue;
        }
        if !in_range(final_score_of(row), MAX_SCORE) {
            return Err(Error::new(format!("Invalid final score for {}", label())));
        }
        if !in_range(grade_point_field(row), MAX_POINT) {
            return Err(Error::new(format!("Invalid grade point for {}", label())));
        }
    }
    Ok(())
}

#[derive(Debug, Clone)]
pub struct Subject {
    pub key: String,
    pub credit: f64,
    pub point: f64,
    pub row: Value,
}

impl Subject {
    pub(super) fn is_passed(&self) -> bool {
        self.point >= PASS_POINT
    }

    fn set_grade(&mut self, grade: Grade) {
        self.point = grade.point;
        self.row["finalScore"] = num(grade.score);
        self.row["point"] = num(grade.point);
        self.row["letter"] = grade.letter.into();
    }
}

#[derive(Debug, Clone)]
pub struct Gpa {
    pub credits: f64,
    pub gpa: f64,
    pub subjects: Vec<Subject>,
}

impl Gpa {
    pub(super) fn of(subjects: Vec<Subject>) -> Self {
        let credits = subjects.iter().map(|s| s.credit).sum::<f64>() + 0.0;
        let weighted = subjects.iter().map(|s| s.credit * s.point).sum::<f64>();
        Self {
            credits,
            gpa: if credits == 0.0 {
                0.0
            } else {
                weighted / credits
            },
            subjects,
        }
    }

    pub fn to_json(&self) -> Value {
        json!({
            "credits": num(self.credits),
            "gpa": num(self.gpa),
            "subjects": rows_of(&self.subjects),
        })
    }
}

fn rows_of(subjects: &[Subject]) -> Vec<Value> {
    subjects.iter().map(|s| s.row.clone()).collect()
}

fn override_grade(overrides: &Value, key: &str) -> Option<Grade> {
    number_of(&overrides[key]).and_then(grade_of_score)
}

pub(super) fn deduplicated(subjects: &[Value], overrides: &Value) -> Result<Vec<Subject>> {
    validate_subjects(subjects)?;
    validate_overrides(overrides)?;
    let mut selected: IndexMap<String, (Attempt, Subject)> = IndexMap::new();
    for (index, row) in subjects.iter().enumerate() {
        let key = course_key_of(row);
        let Some(credit) = credits_of(row).filter(|credit| *credit > 0.0) else {
            continue;
        };
        if key.is_empty() || !is_gpa_subject(row) {
            continue;
        }
        let grade = override_grade(overrides, &key);
        let Some(point) = grade
            .map(|grade| grade.point)
            .or_else(|| grade_point_of(row))
        else {
            continue;
        };
        let letter = match letter_field(row) {
            Value::Null => "".into(),
            letter => letter.clone(),
        };
        let mut subject = Subject {
            credit,
            point,
            row: Value::Object(js::merged(
                row,
                json!({
                    "credit": num(credit),
                    "point": num(point),
                    "finalScore": final_score_of(row),
                    "letter": letter,
                    "courseKey": key,
                    "sourceIndex": source_index(row, index),
                }),
            )),
            key: key.clone(),
        };
        if let Some(grade) = grade {
            subject.set_grade(grade);
        }
        let candidate = Attempt::new(subject.row.clone());
        match selected.entry(key) {
            Entry::Vacant(slot) => {
                slot.insert((candidate, subject));
            }
            Entry::Occupied(mut slot) => {
                if candidate.compare_grade(&slot.get().0).is_gt() {
                    slot.insert((candidate, subject));
                }
            }
        }
    }
    let subjects: Vec<Subject> = selected.into_values().map(|(_, subject)| subject).collect();
    if subjects.iter().map(|subject| subject.credit).sum::<f64>() > MAX_TOTAL_CREDITS {
        return Err(Error::new(format!(
            "Total credits exceed limit of {MAX_TOTAL_CREDITS}"
        )));
    }
    Ok(subjects)
}

pub fn calculate_gpa(subjects: &[Value]) -> Result<Gpa> {
    Ok(Gpa::of(deduplicated(subjects, &Value::Null)?))
}

pub fn calculate_cumulative_gpa(subjects: &[Value]) -> Result<Gpa> {
    let mut selected = deduplicated(subjects, &Value::Null)?;
    selected.retain(Subject::is_passed);
    Ok(Gpa::of(selected))
}

pub struct Simulation {
    pub credits: f64,
    pub gpa: f64,
    pub gpa10: Option<f64>,
    pub subjects: Vec<Subject>,
}

impl Simulation {
    pub fn to_json(&self) -> Value {
        json!({
            "credits": num(self.credits),
            "gpa": num(self.gpa),
            "gpa10": opt_num(self.gpa10),
            "subjects": rows_of(&self.subjects),
        })
    }
}

pub fn simulate_gpa(subjects: &[Value], overrides: &Value) -> Result<Simulation> {
    let mut simulated = deduplicated(subjects, overrides)?;
    for subject in &mut simulated {
        if let Some(grade) = override_grade(overrides, &subject.key) {
            subject.set_grade(grade);
        }
    }
    let counted = Gpa::of(
        simulated
            .iter()
            .filter(|s| s.is_passed())
            .cloned()
            .collect(),
    );
    let (weighted, credits) = counted
        .subjects
        .iter()
        .filter_map(|subject| Some((number_of(&subject.row["finalScore"])?, subject.credit)))
        .fold((0.0, 0.0), |(sum, total), (score, credit)| {
            (sum + credit * score, total + credit)
        });
    Ok(Simulation {
        credits: counted.credits,
        gpa: counted.gpa,
        gpa10: (credits != 0.0).then(|| weighted / credits),
        subjects: simulated,
    })
}
