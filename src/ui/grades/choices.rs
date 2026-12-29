use std::collections::BTreeMap;

use gpui::SharedString;
use serde_json::{Map, Value};

use super::transcript::Course;
use crate::{
    core::{
        i18n::t,
        js::{self, num},
    },
    gpa::{grade_of_score, letter_point},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Target {
    Excellent,
    #[default]
    Good,
    Fair,
}

impl Target {
    pub const ALL: [Self; 3] = [Self::Excellent, Self::Good, Self::Fair];

    pub fn name(self) -> &'static str {
        match self {
            Self::Excellent => "excellent",
            Self::Good => "good",
            Self::Fair => "fair",
        }
    }

    pub fn label(self) -> String {
        t(match self {
            Self::Excellent => "gpaTargetExcellent",
            Self::Good => "gpaTargetGood",
            Self::Fair => "gpaTargetFair",
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Goal {
    pub letter: &'static str,
    score: f64,
}

const GOALS: [Goal; 3] = [
    Goal {
        letter: "A",
        score: 8.5,
    },
    Goal {
        letter: "B+",
        score: 8.0,
    },
    Goal {
        letter: "B",
        score: 7.0,
    },
];

impl Goal {
    pub fn above(point: f64) -> impl Iterator<Item = Self> {
        GOALS
            .into_iter()
            .filter(move |goal| letter_point(goal.letter).is_some_and(|goal| goal > point))
    }

    fn named(letter: &str) -> Self {
        GOALS
            .into_iter()
            .find(|goal| goal.letter == letter)
            .unwrap_or(GOALS[0])
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Choices {
    pub target: Target,
    scores: BTreeMap<SharedString, f64>,
    grades: BTreeMap<SharedString, &'static str>,
}

impl Choices {
    pub fn is_empty(&self) -> bool {
        self.scores.is_empty()
    }

    pub fn score(&self, key: &str) -> Option<f64> {
        self.scores.get(key).copied()
    }

    pub fn grade(&self, key: &str) -> Option<&'static str> {
        self.grades.get(key).copied()
    }

    pub fn planned(&self) -> usize {
        self.grades.len()
    }

    pub fn planned_keys(&self) -> Vec<String> {
        self.grades.keys().map(ToString::to_string).collect()
    }

    pub fn aim(&mut self, key: &SharedString, goal: Goal) {
        self.scores.insert(key.clone(), goal.score);
        self.grades.insert(key.clone(), goal.letter);
    }

    pub fn remove(&mut self, key: &str) {
        self.scores.remove(key);
        self.grades.remove(key);
    }

    pub fn predict(&mut self, course: &Course, score: Option<f64>) {
        let Some((score, grade)) = score.and_then(|score| Some((score, grade_of_score(score)?)))
        else {
            self.remove(&course.key);
            return;
        };
        self.scores.insert(course.key.clone(), score);
        if course.is_pending {
            return;
        }
        if grade.point > course.current_point() {
            self.grades.insert(course.key.clone(), grade.letter);
        } else {
            self.grades.remove(&course.key);
        }
    }

    pub fn clear(&mut self) {
        self.scores.clear();
        self.grades.clear();
    }

    pub fn follow(&mut self, suggestions: &[Value]) {
        self.clear();
        for suggestion in suggestions {
            let key = js::text_or_empty(&suggestion["key"]).into();
            let letter = suggestion["improveTo"].as_str().unwrap_or_default();
            self.aim(&key, Goal::named(letter));
        }
    }

    pub fn keep_only(&mut self, is_known: impl Fn(&str) -> bool) {
        self.scores.retain(|key, _| is_known(key));
        self.grades.retain(|key, _| is_known(key));
    }

    pub fn scores_json(&self) -> Value {
        object(self.scores.iter().map(|(key, score)| (key, num(*score))))
    }

    pub fn grades_json(&self) -> Value {
        object(
            self.grades
                .iter()
                .map(|(key, letter)| (key, (*letter).into())),
        )
    }
}

fn object<'a>(entries: impl Iterator<Item = (&'a SharedString, Value)>) -> Value {
    entries
        .map(|(key, value)| (key.to_string(), value))
        .collect::<Map<_, _>>()
        .into()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{super::transcript::tests::sample, *};

    fn state(choices: &Choices, key: &str) -> (Option<f64>, Option<&'static str>) {
        (choices.score(key), choices.grade(key))
    }

    #[test]
    fn offers_only_better_grades() {
        let letters = |point| {
            Goal::above(point)
                .map(|goal| goal.letter)
                .collect::<Vec<_>>()
        };
        assert_eq!(letters(2.0), ["A", "B+", "B"]);
        assert_eq!(letters(3.0), ["A", "B+"]);
        assert!(letters(4.0).is_empty());
    }

    #[test]
    fn a_better_score_also_sets_the_goal() {
        let transcript = sample();
        let course = transcript.course("m1").expect("course");
        let mut choices = Choices::default();
        choices.predict(course, Some(8.0));
        assert_eq!(state(&choices, "m1"), (Some(8.0), Some("B+")));
        choices.predict(course, Some(5.0));
        assert_eq!(state(&choices, "m1"), (Some(5.0), None));
        choices.predict(course, None);
        assert!(choices.is_empty());
    }

    #[test]
    fn a_course_in_progress_has_a_score_but_no_goal() {
        let transcript = sample();
        let mut choices = Choices::default();
        choices.predict(transcript.course("m4").expect("course"), Some(9.0));
        assert_eq!(state(&choices, "m4"), (Some(9.0), None));
    }

    #[test]
    fn suggestions_replace_earlier_choices() {
        let mut choices = Choices::default();
        choices.aim(&"m1".into(), Goal::named("A"));
        choices.follow(&[json!({ "key": "m3", "improveTo": "B" })]);
        assert_eq!(state(&choices, "m1"), (None, None));
        assert_eq!(state(&choices, "m3"), (Some(7.0), Some("B")));
        choices.keep_only(|key| key != "m3");
        assert!(choices.is_empty());
    }
}
