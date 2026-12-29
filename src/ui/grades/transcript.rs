use std::sync::Arc;

use gpui::SharedString;
use indexmap::IndexMap;
use serde_json::Value;

use crate::{
    core::{
        format::number_of,
        i18n::t,
        js::{self, regex},
    },
    gpa::{self, CourseRecords, CourseStats, PASS_POINT, parse_semester_order},
};

const RAW_FIELD: &str = "raw";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Resolution {
    Passed,
    Improved,
    Retaken,
    Retaking,
    Improving,
    Failed,
    Excluded,
    Pending,
}

impl Resolution {
    fn parse(name: &str) -> Self {
        match name {
            "improved" => Self::Improved,
            "retaken_passed" => Self::Retaken,
            "retaking" => Self::Retaking,
            "improving" => Self::Improving,
            "failed" => Self::Failed,
            "excluded" => Self::Excluded,
            "pending" => Self::Pending,
            _ => Self::Passed,
        }
    }

    pub fn label(self) -> String {
        t(match self {
            Self::Passed => "gpaBadgePassed",
            Self::Improved => "gpaBadgeImproved",
            Self::Retaken => "gpaBadgeRetaken",
            Self::Retaking => "gpaBadgeRetaking",
            Self::Improving => "gpaBadgeImproving",
            Self::Failed => "gpaBadgeFailed",
            Self::Excluded => "gpaTagNoGpa",
            Self::Pending => "gpaStudying",
        })
    }

    pub fn is_remarkable(self) -> bool {
        !matches!(self, Self::Passed | Self::Excluded | Self::Pending)
    }
}

pub struct Attempt {
    pub number: u64,
    pub is_effective: bool,
    pub is_failed: bool,
    pub details: Value,
}

impl Attempt {
    fn of(record: &Value) -> Self {
        Self {
            number: record["attemptNumber"].as_u64().unwrap_or_default(),
            is_effective: record["isEffective"] == true,
            is_failed: record["isFailed"] == true,
            details: record["details"].clone(),
        }
    }
}

pub struct Course {
    pub key: SharedString,
    pub name: SharedString,
    pub credits: Option<f64>,
    pub letter: SharedString,
    pub score: Option<f64>,
    pub point: f64,
    pub best_point: Option<f64>,
    pub is_counted: bool,
    pub is_pending: bool,
    pub resolution: Resolution,
    pub improvement: Option<SharedString>,
    pub details: Value,
    pub previous: Vec<Attempt>,
}

impl Course {
    fn of(record: &Value) -> Self {
        let text = |field: &str| js::text_or_empty(&record[field]).trim().to_owned();
        let score = number_of(&record["finalScore"]);
        let point = number_of(js::first_set(record, &["gradePoint", "point"]));
        let letter = text("letter");
        let key = text("courseKey");
        Self {
            name: text("subjectName").into(),
            credits: number_of(&record["credits"]),
            score,
            point: point.unwrap_or(0.0),
            best_point: number_of(&record["bestGraded"]["gradePoint"]),
            is_counted: record["excludedFromGpa"] != true && !key.is_empty(),
            is_pending: record["isPending"] == true
                || (letter.is_empty() && point.is_none() && score.is_none()),
            resolution: Resolution::parse(record["resolution"].as_str().unwrap_or_default()),
            improvement: improvement(record),
            details: record["details"].clone(),
            previous: js::items(&record["previousAttempts"])
                .iter()
                .map(Attempt::of)
                .collect(),
            key: key.into(),
            letter: letter.into(),
        }
    }

    pub fn has_passed(&self) -> bool {
        self.best_point.is_some_and(|point| point >= PASS_POINT)
    }

    pub fn current_point(&self) -> f64 {
        self.best_point.unwrap_or(self.point)
    }
}

fn improvement(record: &Value) -> Option<SharedString> {
    let letter = |attempt: &str| record[attempt]["letter"].as_str().filter(|l| !l.is_empty());
    let (from, to) = letter("firstGraded").zip(letter("bestGraded"))?;
    (from != to).then(|| format!("{from} → {to}").into())
}

pub struct Semester {
    name: String,
    pub is_current: bool,
    pub gpa: f64,
    pub earned: f64,
    pub registered: f64,
    pub courses: Vec<Course>,
}

impl Semester {
    fn of(name: String, courses: Vec<Course>, official: &Value) -> Self {
        let credits = |course: &Course| course.credits.unwrap_or(0.0);
        let (gpa, earned) = match number_of(&official["semGpa4"]) {
            Some(gpa) => (
                gpa,
                number_of(&official["accumulatedCredits"]).unwrap_or(0.0),
            ),
            None => average(&courses),
        };
        Self {
            is_current: courses.iter().all(|course| course.is_pending),
            registered: courses.iter().map(credits).sum(),
            name,
            gpa,
            earned,
            courses,
        }
    }

    pub fn title(&self) -> String {
        semester_title(&self.name)
    }
}

fn average(courses: &[Course]) -> (f64, f64) {
    let (weighted, credits) = courses
        .iter()
        .filter(|course| course.is_counted && !course.is_pending)
        .filter_map(|course| Some((course.point, course.credits?)))
        .fold((0.0, 0.0), |(weighted, total), (point, credits)| {
            (weighted + point * credits, total + credits)
        });
    let gpa = if credits == 0.0 {
        0.0
    } else {
        weighted / credits
    };
    (gpa, credits)
}

pub fn semester_title(name: &str) -> String {
    if name.trim().is_empty() {
        return t("unknownSemester");
    }
    regex!(r"^Hockyphu", "i").replace(name, &t("gpaSummerSemester"))
}

pub struct Official {
    pub gpa: Option<f64>,
    pub gpa10: Option<f64>,
    pub credits: Option<f64>,
    pub rank: Option<String>,
}

impl Official {
    fn of(summary: &Value) -> Self {
        Self {
            gpa: number_of(&summary["cumGpa4"]),
            gpa10: number_of(&summary["cumGpa10"]),
            credits: number_of(&summary["accumulatedCredits"]),
            rank: Some(js::text_or_empty(&summary["academicRank"])).filter(|rank| !rank.is_empty()),
        }
    }
}

pub struct Transcript {
    pub subjects: Arc<Vec<Value>>,
    pub semesters: Vec<Semester>,
    pub stats: CourseStats,
    pub official: Official,
    pub required_credits: Option<f64>,
}

impl Transcript {
    pub fn of(results: &Value) -> Option<Self> {
        let subjects = js::items(&results["subjects"]);
        if subjects.is_empty() {
            return None;
        }
        let CourseRecords { courses, stats } = gpa::resolve_course_records(subjects);
        Some(Self {
            semesters: semesters(&courses, &results["semesterSummaries"]),
            stats,
            official: Official::of(&results["summary"]),
            required_credits: required_credits(&results["curriculum"]),
            subjects: Arc::new(subjects.iter().map(without_raw).collect()),
        })
    }

    pub fn courses(&self) -> impl Iterator<Item = &Course> {
        self.semesters.iter().flat_map(|semester| &semester.courses)
    }

    pub fn course(&self, key: &str) -> Option<&Course> {
        self.courses().find(|course| course.key == key)
    }
}

fn without_raw(subject: &Value) -> Value {
    let mut subject = subject.clone();
    if let Some(fields) = subject.as_object_mut() {
        fields.shift_remove(RAW_FIELD);
    }
    subject
}

fn semesters(records: &[Value], summaries: &Value) -> Vec<Semester> {
    let mut grouped: IndexMap<String, Vec<Course>> = IndexMap::new();
    for record in records {
        grouped
            .entry(js::text_or_empty(&record["semester"]))
            .or_default()
            .push(Course::of(record));
    }
    let mut semesters: Vec<Semester> = grouped
        .into_iter()
        .map(|(name, courses)| {
            let summary = &summaries[name.as_str()];
            Semester::of(name, courses, summary)
        })
        .collect();
    semesters.sort_by_cached_key(|semester| {
        let order = parse_semester_order(&semester.name.as_str().into());
        (!semester.is_current, -order)
    });
    semesters
}

fn required_credits(curriculum: &Value) -> Option<f64> {
    let courses = js::items(&curriculum["courses"]);
    let is_detailed = !curriculum["totalProgramCredits"].is_null()
        || courses.is_empty()
        || courses.iter().any(|course| js::truthy(&course["category"]));
    number_of(&curriculum["totalRequiredCredits"]).filter(|credits| is_detailed && *credits > 0.0)
}

#[cfg(test)]
pub mod tests {
    use serde_json::json;

    use super::*;

    pub fn sample() -> Transcript {
        let subject =
            |id: &str, semester: &str, credits: u32, letter: &str, point: Value, score: Value| {
                json!({
                    "courseId": id, "subjectName": format!("Course {id}"), "semester": semester,
                    "credits": credits, "letter": letter, "gradePoint": point, "finalScore": score,
                    "raw": { "secret": true },
                })
            };
        Transcript::of(&json!({
            "subjects": [
                subject("m1", "Học kỳ 1 (2024 - 2025)", 3, "C", json!(2.0), json!(5.6)),
                subject("m2", "Học kỳ 1 (2024 - 2025)", 2, "A", json!(4.0), json!(9.0)),
                subject("m3", "Học kỳ 2 (2024 - 2025)", 4, "F", json!(0.0), json!(2.0)),
                subject("m4", "Học kỳ 1 (2025 - 2026)", 3, "", Value::Null, Value::Null),
            ],
            "semesterSummaries": {
                "Học kỳ 1 (2024 - 2025)": { "semGpa4": 2.8, "accumulatedCredits": 5 },
            },
            "summary": { "cumGpa4": 2.8, "accumulatedCredits": 5, "academicRank": "Khá" },
            "curriculum": { "totalRequiredCredits": 120, "courses": [] },
        }))
        .expect("transcript")
    }

    #[test]
    fn puts_the_current_semester_first_then_the_newest() {
        let transcript = sample();
        let titles: Vec<String> = transcript.semesters.iter().map(Semester::title).collect();
        assert_eq!(
            titles,
            [
                "Học kỳ 1 (2025 - 2026)",
                "Học kỳ 2 (2024 - 2025)",
                "Học kỳ 1 (2024 - 2025)",
            ]
        );
        assert!(transcript.semesters[0].is_current);
        assert_eq!(transcript.semesters[0].registered, 3.0);
    }

    #[test]
    fn prefers_the_official_semester_gpa() {
        let transcript = sample();
        let figures = |index: usize| {
            let semester = &transcript.semesters[index];
            (semester.gpa, semester.earned)
        };
        assert_eq!(figures(2), (2.8, 5.0));
        assert_eq!(figures(1), (0.0, 4.0));
    }

    #[test]
    fn drops_the_raw_portal_rows() {
        assert!(
            sample()
                .subjects
                .iter()
                .all(|subject| subject.get(RAW_FIELD).is_none())
        );
    }

    #[test]
    fn is_absent_without_subjects() {
        assert!(Transcript::of(&json!({ "subjects": [] })).is_none());
        assert!(Transcript::of(&Value::Null).is_none());
    }
}
