use std::{collections::HashSet, rc::Rc};

use indexmap::IndexMap;
use serde_json::{Value, json};

use super::{
    scale::{MAX_POINT, letter_point},
    subject::is_blank,
    summary::{
        Gpa, Subject, calculate_cumulative_gpa, calculate_gpa, checked_overrides, deduplicated,
    },
};
use crate::core::{
    error::{Error, Result},
    format::number_of,
    js::{self, num},
};

const TARGET_EXCELLENT: f64 = 3.6;
const TARGET_GOOD: f64 = 3.2;
const TARGET_FAIR: f64 = 2.5;
const GAIN_PER_POINT: f64 = 2.0;
const GAIN_TOLERANCE: f64 = 1e-9;
const EXTRA_COURSE_GAIN: f64 = 4.0;

const IMPROVEMENT_GRADES: [(f64, &str); 3] = [(4.0, "A"), (3.5, "B+"), (3.0, "B")];

fn validate_target_grades(overrides: &Value) -> Result<()> {
    let Some(map) = checked_overrides(overrides, "Target grade overrides")? else {
        return Ok(());
    };
    match map.iter().find(|(_, grade)| {
        !is_blank(grade) && letter_point(&js::text(grade).trim().to_uppercase()).is_none()
    }) {
        Some((key, _)) => Err(Error::new(format!(
            "Invalid target grade override for {key}"
        ))),
        None => Ok(()),
    }
}

pub fn target_of(target: &Value) -> Result<f64> {
    let value = match target.as_str() {
        Some("excellent") => Some(TARGET_EXCELLENT),
        Some("good") => Some(TARGET_GOOD),
        Some("fair") => Some(TARGET_FAIR),
        _ => number_of(target),
    };
    value
        .filter(|value| (0.0..=MAX_POINT).contains(value))
        .ok_or_else(|| Error::new("Invalid GPA target"))
}

#[derive(Clone)]
struct Choice<'a> {
    subject: &'a Subject,
    point: f64,
    letter: Value,
    gain: i64,
}

#[derive(Clone, Default)]
struct Path<'a> {
    len: usize,
    points: f64,
    last: Option<Rc<Step<'a>>>,
}

struct Step<'a> {
    choice: Choice<'a>,
    previous: Option<Rc<Step<'a>>>,
}

impl<'a> Path<'a> {
    fn with(&self, choice: Choice<'a>) -> Self {
        Self {
            len: self.len + 1,
            points: self.points + choice.point,
            last: Some(Rc::new(Step {
                choice,
                previous: self.last.clone(),
            })),
        }
    }

    fn choices(&self) -> Vec<Choice<'a>> {
        let mut choices = Vec::with_capacity(self.len);
        let mut step = self.last.as_ref();
        while let Some(current) = step {
            choices.push(current.choice.clone());
            step = current.previous.as_ref();
        }
        choices.reverse();
        choices
    }
}

type States<'a> = IndexMap<i64, Path<'a>>;

fn keep_shorter<'a>(states: &mut States<'a>, gain: i64, path: &Path<'a>, choice: Choice<'a>) {
    let is_shorter = states
        .get(&gain)
        .is_none_or(|existing| path.len + 1 < existing.len);
    if is_shorter {
        states.insert(gain, path.with(choice));
    }
}

fn gain_between(from: f64, to: f64, credit: f64) -> i64 {
    js::round((to - from) * credit * GAIN_PER_POINT) as i64
}

fn improvements(subject: &Subject) -> Vec<Choice<'_>> {
    IMPROVEMENT_GRADES
        .iter()
        .filter(|(point, _)| *point > subject.point)
        .map(|(point, letter)| Choice {
            subject,
            point: *point,
            letter: (*letter).into(),
            gain: gain_between(subject.point, *point, subject.credit),
        })
        .collect()
}

fn required_gain(target: f64, base: &Gpa) -> i64 {
    ((target * base.credits - base.gpa * base.credits).max(0.0) * GAIN_PER_POINT - GAIN_TOLERANCE)
        .ceil() as i64
}

fn course_reference(subject: &Subject) -> Value {
    let row = &subject.row;
    let label = |keys: &[&str]| match js::first_set(row, keys) {
        Value::Null => "".into(),
        value => value.clone(),
    };
    json!({
        "index": row["sourceIndex"],
        "key": subject.key,
        "subjectCode": label(&["courseId", "subjectCode"]),
        "subjectName": label(&["subjectName", "name"]),
    })
}

fn suggestion(choice: &Choice, is_custom: bool) -> Value {
    Value::Object(js::merged(
        &course_reference(choice.subject),
        json!({
            "credit": num(choice.subject.credit),
            "point": num(choice.subject.point),
            "improveTo": choice.letter,
            "improveToPoint": num(choice.point),
            "isCustom": is_custom,
        }),
    ))
}

pub fn plan_gpa(subjects: &[Value], target: &Value) -> Result<Value> {
    let target = target_of(target)?;
    let official = calculate_cumulative_gpa(subjects)?;
    let base = if official.credits != 0.0 && official.gpa >= target {
        official.clone()
    } else {
        calculate_gpa(subjects)?
    };
    let result =
        |achieved: bool, possible: bool, projected: f64, suggestions: Value, groups: Value| {
            json!({
                "target": num(target),
                "credits": num(official.credits),
                "gpa": num(official.gpa),
                "achieved": achieved,
                "possible": possible,
                "customMode": false,
                "suggestions": suggestions,
                "equivalentGroups": groups,
                "projectedGpa": num(projected),
            })
        };
    let required = required_gain(target, &base);
    if required == 0 {
        return Ok(result(true, true, official.gpa, json!([]), json!([])));
    }

    let mut states = States::from([(0, Path::default())]);
    for subject in &base.subjects {
        let mut next = states.clone();
        for (gain, path) in &states {
            for choice in improvements(subject) {
                keep_shorter(&mut next, gain + choice.gain, path, choice);
            }
        }
        states = next;
    }
    let Some((_, path)) = states
        .iter()
        .filter(|(gain, _)| **gain >= required)
        .min_by_key(|(gain, path)| (path.len, **gain))
    else {
        return Ok(result(false, false, official.gpa, json!([]), json!([])));
    };
    let choices = path.choices();
    let mut projected = base.subjects.clone();
    for subject in &mut projected {
        if let Some(choice) = choices.iter().find(|c| c.subject.key == subject.key) {
            subject.point = choice.point;
        }
    }
    projected.retain(Subject::is_passed);
    let groups: Vec<Value> = choices
        .iter()
        .map(|choice| {
            let gain = gain_between(choice.subject.point, choice.point, choice.subject.credit);
            let alternatives: Vec<Value> = base
                .subjects
                .iter()
                .filter(|subject| subject.key != choice.subject.key)
                .filter(|subject| gain_between(subject.point, choice.point, subject.credit) == gain)
                .map(course_reference)
                .collect();
            json!({ "improveTo": choice.letter, "alternatives": alternatives })
        })
        .filter(|group| group["alternatives"] != json!([]))
        .collect();
    let suggestions = choices
        .iter()
        .map(|choice| suggestion(choice, false))
        .collect();
    Ok(result(
        false,
        true,
        Gpa::of(projected).gpa,
        suggestions,
        groups.into(),
    ))
}

pub fn solve_custom_gpa_plan(
    subjects: &[Value],
    target_key: &Value,
    selected_keys: &[String],
    target_grades: &Value,
) -> Result<Value> {
    let target = target_of(target_key)?;
    validate_target_grades(target_grades)?;
    let chosen: HashSet<String> = selected_keys
        .iter()
        .map(|key| key.trim().to_lowercase())
        .filter(|key| !key.is_empty())
        .collect();
    let mut selected = deduplicated(subjects, &Value::Null)?;
    selected.retain(|subject| subject.is_passed() || chosen.contains(&subject.key));
    let base = Gpa::of(selected);
    let required = required_gain(target, &base);
    let result = |outcome: Outcome| {
        json!({
            "target": num(target),
            "credits": num(base.credits),
            "gpa": num(base.gpa),
            "achieved": outcome.achieved,
            "possible": outcome.possible,
            "customMode": outcome.custom_mode,
            "suggestions": outcome.suggestions,
            "projectedGpa": num(outcome.projected),
            "deficit": num(outcome.missing_gain as f64 / GAIN_PER_POINT),
            "additionalCreditsNeeded":
                num((outcome.missing_gain as f64 / EXTRA_COURSE_GAIN).ceil()),
        })
    };
    if required == 0 {
        return Ok(result(Outcome {
            achieved: true,
            possible: true,
            custom_mode: !selected_keys.is_empty(),
            projected: base.gpa,
            ..Outcome::default()
        }));
    }
    if chosen.is_empty() && !selected_keys.is_empty() {
        return plan_gpa(subjects, target_key);
    }
    let targets: Vec<&Subject> = base
        .subjects
        .iter()
        .filter(|subject| chosen.contains(&subject.key))
        .collect();
    if targets.is_empty() {
        return Ok(result(Outcome {
            custom_mode: true,
            projected: base.gpa,
            missing_gain: required,
            ..Outcome::default()
        }));
    }

    let mut states = States::from([(0, Path::default())]);
    for subject in targets {
        let candidates = target_choices(subject, target_grades);
        let mut next = States::new();
        for (gain, path) in &states {
            for choice in &candidates {
                keep_shorter(&mut next, gain + choice.gain, path, choice.clone());
            }
        }
        states = next;
    }
    let projected =
        |gain: i64| (base.gpa * base.credits + gain as f64 / GAIN_PER_POINT) / base.credits;
    let suggestions = |path: &Path| {
        path.choices()
            .iter()
            .map(|choice| suggestion(choice, true))
            .collect::<Vec<_>>()
    };
    let cheapest = states
        .iter()
        .filter(|(gain, _)| **gain >= required)
        .min_by(|(gain_a, a), (gain_b, b)| a.points.total_cmp(&b.points).then(gain_a.cmp(gain_b)));
    if let Some((gain, path)) = cheapest {
        return Ok(result(Outcome {
            possible: true,
            custom_mode: true,
            suggestions: suggestions(path),
            projected: projected(*gain),
            ..Outcome::default()
        }));
    }
    let (gain, path) = states
        .iter()
        .max_by_key(|(gain, _)| **gain)
        .expect("a chosen course always leaves a state");
    Ok(result(Outcome {
        custom_mode: true,
        suggestions: suggestions(path),
        projected: projected(*gain),
        missing_gain: required - gain,
        ..Outcome::default()
    }))
}

#[derive(Default)]
struct Outcome {
    achieved: bool,
    possible: bool,
    custom_mode: bool,
    suggestions: Vec<Value>,
    projected: f64,
    missing_gain: i64,
}

fn target_choices<'a>(subject: &'a Subject, target_grades: &Value) -> Vec<Choice<'a>> {
    let wanted = js::text_or_empty(&target_grades[&subject.key])
        .trim()
        .to_uppercase();
    if let Some(point) = letter_point(&wanted).filter(|point| *point > subject.point) {
        return vec![Choice {
            subject,
            point,
            letter: wanted.into(),
            gain: gain_between(subject.point, point, subject.credit),
        }];
    }
    let candidates = improvements(subject);
    if !candidates.is_empty() {
        return candidates;
    }
    vec![Choice {
        subject,
        point: subject.point,
        letter: subject.row["letter"].clone(),
        gain: 0,
    }]
}
