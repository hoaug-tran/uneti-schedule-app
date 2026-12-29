use serde_json::Value;

use super::{
    choices::{Choices, Target},
    transcript::Transcript,
};
use crate::{
    core::{
        error::Result,
        format::{Rank, number_of, rank_for, rank_named},
        i18n::{Lang, lang, t, t_with},
        js::{self, num},
    },
    gpa::{self, PASS_SCORE},
};

const GPA_DIGITS: usize = 2;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Outlook {
    Ungraded,
    Achieved,
    Reached { credits: f64, gpa: f64 },
    Unplanned { missing: f64 },
    Short { credits: f64, missing: f64 },
}

impl Outlook {
    fn of(plan: &Value, planned: usize) -> Self {
        let figure = |field: &str| number_of(&plan[field]).unwrap_or(0.0);
        let credits = js::items(&plan["suggestions"])
            .iter()
            .filter_map(|suggestion| number_of(&suggestion["credit"]))
            .sum();
        let missing = figure("additionalCreditsNeeded");
        if plan["achieved"] == true {
            Self::Achieved
        } else if plan["possible"] == true {
            Self::Reached {
                credits,
                gpa: figure("projectedGpa"),
            }
        } else if planned == 0 {
            Self::Unplanned { missing }
        } else {
            Self::Short { credits, missing }
        }
    }

    pub fn describe(self, target: Target, planned: usize) -> String {
        let selected = |credits: f64| {
            t_with(
                "gpaCustomSelected",
                &[("count", &planned.into()), ("credits", &num(credits))],
            )
        };
        match self {
            Self::Ungraded => t("gpaPlanUngraded"),
            Self::Achieved => t_with("gpaPlanAchieved", &[("target", &target.label().into())]),
            Self::Reached { credits, gpa } => {
                let gpa = two_digits(gpa).into();
                let reached = t_with("gpaCustomTargetAchieved", &[("gpa", &gpa)]);
                format!("{} - {reached}", selected(credits))
            }
            Self::Unplanned { missing } => t_with(
                "gpaPlanMinimum",
                &[
                    ("credits", &num(missing)),
                    ("target", &target.label().into()),
                ],
            ),
            Self::Short { credits, missing } => {
                let missing = t_with("gpaCustomNeedMore", &[("credits", &num(missing))]);
                format!("{} - {missing}", selected(credits))
            }
        }
    }
}

pub fn two_digits(value: f64) -> String {
    js::to_fixed(value, GPA_DIGITS)
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Change {
    None,
    Up(f64),
    Down(f64),
}

impl Change {
    fn between(before: f64, after: f64) -> Self {
        let difference = js::round_to(after - before, GPA_DIGITS as i32);
        if difference > 0.0 {
            Self::Up(difference)
        } else if difference < 0.0 {
            Self::Down(difference)
        } else {
            Self::None
        }
    }
}

pub struct Projection {
    pub outlook: Outlook,
    pub local_gpa: Option<f64>,
    pub gpa: Option<f64>,
    pub gpa10: Option<f64>,
    pub gpa_change: Change,
    pub gpa10_change: Change,
    pub credits: f64,
    pub added_credits: f64,
    pub rank: Option<String>,
    pub projected_rank: Option<String>,
    pub rank_change: Change,
}

impl Projection {
    pub fn of(transcript: &Transcript, choices: &Choices) -> Result<Self> {
        let plan = gpa::solve_custom_gpa_plan(
            &transcript.subjects,
            &choices.target.name().into(),
            &choices.planned_keys(),
            &choices.grades_json(),
        )?;
        let simulation = gpa::simulate_gpa(&transcript.subjects, &choices.scores_json())?;
        let official = &transcript.official;
        let graded_credits = number_of(&plan["credits"]).unwrap_or(0.0);
        let local_gpa = number_of(&plan["gpa"]).filter(|_| graded_credits > 0.0);
        let current_gpa = official.gpa.or(local_gpa);
        let (gpa, gpa10) = if choices.is_empty() {
            (current_gpa, official.gpa10)
        } else {
            (Some(simulation.gpa), simulation.gpa10)
        };
        let current_rank = official
            .rank
            .clone()
            .or_else(|| Some(rank_for(current_gpa?).name.into()));
        let projected_rank = gpa.map(rank_for);
        Ok(Self {
            outlook: match gpa {
                Some(_) => Outlook::of(&plan, choices.planned()),
                None => Outlook::Ungraded,
            },
            local_gpa,
            gpa,
            gpa10,
            gpa_change: change(official.gpa, gpa),
            gpa10_change: change(official.gpa10, gpa10),
            credits: official.credits.unwrap_or(graded_credits),
            added_credits: added_credits(transcript, choices),
            rank_change: current_rank
                .as_deref()
                .zip(projected_rank)
                .map_or(Change::None, |(current, projected)| {
                    rank_change(current, projected)
                }),
            rank: current_rank.as_deref().map(rank_label),
            projected_rank: projected_rank.map(|rank| rank_label(rank.name)),
        })
    }
}

fn change(before: Option<f64>, after: Option<f64>) -> Change {
    before.zip(after).map_or(Change::None, |(before, after)| {
        Change::between(before, after)
    })
}

fn added_credits(transcript: &Transcript, choices: &Choices) -> f64 {
    transcript
        .courses()
        .filter(|course| course.is_counted && !course.has_passed())
        .filter(|course| {
            choices
                .score(&course.key)
                .is_some_and(|score| score >= PASS_SCORE)
        })
        .filter_map(|course| course.credits)
        .sum()
}

fn rank_change(current: &str, projected: &Rank) -> Change {
    let floor = rank_named(current).map_or(0.0, |rank| rank.min);
    if current == projected.name {
        Change::None
    } else {
        Change::between(floor, projected.min)
    }
}

fn rank_label(name: &str) -> String {
    match (lang(), rank_named(name)) {
        (Lang::En, Some(rank)) => rank.english.into(),
        _ => name.into(),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        super::{choices::Goal, transcript::tests::sample},
        *,
    };
    use crate::core::format::RANKS;

    fn aim(choices: &mut Choices, key: &str) {
        let goal = Goal::above(0.0).next().expect("goal");
        choices.aim(&key.to_owned().into(), goal);
    }

    #[test]
    fn keeps_the_official_figures_without_choices() {
        let projection = Projection::of(&sample(), &Choices::default()).expect("projection");
        assert_eq!((projection.gpa, projection.credits), (Some(2.8), 5.0));
        assert_eq!(projection.gpa_change, Change::None);
        assert_eq!(projection.rank_change, Change::None);
        assert!(matches!(projection.outlook, Outlook::Unplanned { .. }));
    }

    #[test]
    fn a_passed_retake_adds_credits_and_raises_the_rank() {
        let mut choices = Choices::default();
        aim(&mut choices, "m1");
        aim(&mut choices, "m3");
        let projection = Projection::of(&sample(), &choices).expect("projection");
        assert_eq!(projection.gpa, Some(4.0));
        assert_eq!(projection.added_credits, 4.0);
        assert_eq!(projection.gpa_change, Change::Up(1.2));
        assert!(matches!(projection.rank_change, Change::Up(_)));
        assert_eq!(
            projection.outlook,
            Outlook::Reached {
                credits: 7.0,
                gpa: 4.0
            }
        );
    }

    #[test]
    fn a_failed_prediction_adds_no_credits() {
        let transcript = sample();
        let mut choices = Choices::default();
        choices.predict(transcript.course("m4").expect("course"), Some(3.0));
        let projection = Projection::of(&transcript, &choices).expect("projection");
        assert_eq!(projection.added_credits, 0.0);
    }

    #[test]
    fn has_no_gpa_or_rank_before_the_first_grade() {
        let transcript = Transcript::of(&json!({
            "subjects": [{ "courseId": "m1", "subjectName": "Course", "credits": 3 }],
        }))
        .expect("transcript");
        let projection = Projection::of(&transcript, &Choices::default()).expect("projection");
        assert_eq!((projection.gpa, projection.rank), (None, None));
        assert_eq!(projection.outlook, Outlook::Ungraded);

        let mut choices = Choices::default();
        choices.predict(transcript.course("m1").expect("course"), Some(9.0));
        let projection = Projection::of(&transcript, &choices).expect("projection");
        assert_eq!(projection.gpa, Some(4.0));
        assert_ne!(projection.outlook, Outlook::Ungraded);
    }

    #[test]
    fn compares_ranks_by_their_floor() {
        let good = &RANKS[1];
        assert!(matches!(rank_change("Khá", good), Change::Up(_)));
        assert!(matches!(rank_change("Xuất sắc", good), Change::Down(_)));
        assert_eq!(rank_change("Giỏi", good), Change::None);
    }
}
