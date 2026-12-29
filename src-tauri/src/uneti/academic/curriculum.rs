use std::collections::HashSet;

use indexmap::IndexMap;
use serde_json::{Value, json};

use super::{fields::curriculum as field, profile::clean_text};
use crate::{
    core::{
        format::normalize_text,
        js::{self, num},
    },
    gpa::matches_non_gpa_pattern,
};

const SPECIALIZATION_CATEGORY: &str = "chuyen nganh rieng";
const REPLACEMENT_ROLE: &str = "thay the";
const DEFAULT_TRACK: &str = "Mặc định";
const SHORT_CODE_CHARS: usize = 6;

type Courses = IndexMap<String, Course>;

#[derive(Clone)]
struct Course {
    id: String,
    name: String,
    credits: f64,
    in_gpa: bool,
    category: Option<String>,
    track: Option<String>,
    role: Option<String>,
    mandatory: Option<bool>,
    semester: Value,
}

impl Course {
    fn parse(row: &Value) -> Option<Self> {
        let label = |keys: &[&str]| clean_text(js::first_truthy(row, keys));
        let id = label(&[field::COURSE_ID, "MaHocPhan"])?;
        let name = label(&[field::COURSE_NAME, "TenHocPhan", "TenMonHoc"]).unwrap_or_default();
        let in_gpa = js::first_set(row, &[field::IN_GPA, "IsTinhTBC"]);
        let mandatory = js::first_set(row, &[field::MANDATORY, "BatBuoc"]);
        Some(Self {
            credits: js::number_or_zero(js::first_set(row, &[field::CREDITS, "SoTinChi"])),
            in_gpa: if in_gpa.is_null() {
                !matches_non_gpa_pattern(&name) && !matches_non_gpa_pattern(&id)
            } else {
                js::is_yes(in_gpa)
            },
            category: label(&[field::CATEGORY, "LoaiHocPhan"]),
            track: label(&[field::TRACK, "LoaiNganhHoc"]),
            role: label(&[field::ROLE, "LoaiMonHoc"]),
            mandatory: (!mandatory.is_null()).then(|| js::is_yes(mandatory)),
            semester: js::first_truthy(row, &["HocKy", "KyHoc"]).clone(),
            id,
            name,
        })
    }

    fn key(&self) -> String {
        self.id.to_lowercase()
    }

    fn is_specialization(&self) -> bool {
        normalized(self.category.as_deref()) == SPECIALIZATION_CATEGORY
    }

    fn is_replacement(&self) -> bool {
        normalized(self.role.as_deref()).contains(REPLACEMENT_ROLE)
    }

    fn to_json(&self) -> Value {
        json!({
            "courseId": self.id,
            "courseName": self.name,
            "credits": num(self.credits),
            "isGpa": self.in_gpa,
            "category": self.category,
            "track": self.track,
            "role": self.role,
            "mandatory": self.mandatory,
            "semester": self.semester,
        })
    }
}

fn normalized(text: Option<&str>) -> String {
    normalize_text(&text.into())
}

pub struct CurriculumInput<'a> {
    pub student_rows: &'a [Value],
    pub major_rows: &'a [Value],
    pub profile: &'a Value,
    pub subjects: &'a [Value],
}

#[derive(Default)]
struct Plan {
    common: Courses,
    tracks: IndexMap<String, Courses>,
}

impl Plan {
    fn build(student: Vec<Course>, major: Vec<Course>) -> Self {
        let mut plan = Self::default();
        let has_student_rows = !student.is_empty();
        for course in student {
            plan.add(course);
        }
        let has_student_tracks = !plan.tracks.is_empty();
        for course in major {
            let fills_a_gap = !has_student_tracks && course.is_specialization();
            if !has_student_rows || fills_a_gap {
                plan.add(course);
            }
        }
        plan
    }

    fn add(&mut self, course: Course) {
        let courses = if course.is_specialization() {
            let track = course.track.clone().unwrap_or(DEFAULT_TRACK.into());
            self.tracks.entry(track).or_default()
        } else {
            &mut self.common
        };
        courses.entry(course.key()).or_insert(course);
    }

    fn choose_track(&self, wanted: Option<&str>, subjects: &[Value]) -> Option<&str> {
        let names = || self.tracks.keys().map(String::as_str);
        wanted
            .and_then(|wanted| {
                let wanted = normalized(Some(wanted));
                names().find(|name| {
                    let name = normalized(Some(name));
                    name.contains(&wanted) || wanted.contains(&name)
                })
            })
            .or_else(|| self.track_with_most_overlap(subjects))
            .or_else(|| names().next())
    }

    fn track_with_most_overlap(&self, subjects: &[Value]) -> Option<&str> {
        let taken = TakenCourses::from(subjects);
        let mut best = (0, None);
        for (name, courses) in &self.tracks {
            let overlap = courses.values().filter(|course| taken.has(course)).count();
            if overlap > best.0 {
                best = (overlap, Some(name.as_str()));
            }
        }
        best.1
    }

    fn active_courses(&self, track: Option<&str>) -> Vec<&Course> {
        let mut active: Vec<&Course> = self.common.values().collect();
        let Some(track) = track.and_then(|track| self.tracks.get(track)) else {
            return active;
        };
        let has_thesis = track.values().any(|course| !course.is_replacement());
        active.extend(track.iter().filter_map(|(key, course)| {
            let is_extra = has_thesis && course.is_replacement();
            (!is_extra && !self.common.contains_key(key)).then_some(course)
        }));
        active
    }
}

struct TakenCourses {
    codes: HashSet<String>,
    names: HashSet<String>,
}

impl TakenCourses {
    fn from(subjects: &[Value]) -> Self {
        let code_of = |value: &Value| js::text(value).trim().to_lowercase();
        let mut codes = HashSet::new();
        let mut names = HashSet::new();
        for subject in subjects {
            if js::truthy(&subject["subjectId"]) {
                codes.insert(code_of(&subject["subjectId"]));
            }
            if js::truthy(&subject["courseId"]) {
                let code = code_of(&subject["courseId"]);
                if let Some((start, _)) = code.char_indices().nth_back(SHORT_CODE_CHARS - 1) {
                    codes.insert(code[start..].to_owned());
                }
                codes.insert(code);
            }
            if js::truthy(&subject["subjectName"]) {
                names.insert(normalize_text(&subject["subjectName"]));
            }
        }
        Self { codes, names }
    }

    fn has(&self, course: &Course) -> bool {
        self.codes.contains(&course.key())
            || self.names.contains(&normalized(Some(&course.name)))
    }
}

pub fn summarize(input: CurriculumInput) -> Value {
    let parse = |rows: &[Value]| rows.iter().filter_map(Course::parse).collect::<Vec<_>>();
    let student = parse(input.student_rows);
    let major = parse(input.major_rows);
    let from_first_row = |field: &str, profile_key: &str| {
        [input.student_rows, input.major_rows]
            .into_iter()
            .filter_map(|rows| rows.first())
            .find_map(|row| clean_text(&row[field]))
            .or_else(|| clean_text(&input.profile[profile_key]))
    };
    let cohort = from_first_row(field::COHORT, "cohort");
    let major_name = from_first_row(field::MAJOR, "major");
    if student.is_empty() && major.is_empty() && cohort.is_none() && major_name.is_none() {
        return Value::Null;
    }

    let plan = Plan::build(student, major);
    let wanted = input.profile["specialization"].as_str();
    let track = plan.choose_track(wanted, input.subjects);
    let specialization = wanted.or(track.filter(|track| *track != DEFAULT_TRACK));
    let active = plan.active_courses(track);
    let credits_where = |in_gpa: bool| {
        active
            .iter()
            .filter(|course| course.in_gpa == in_gpa)
            .fold(0.0, |total, course| total + course.credits)
    };
    let gpa_credits = credits_where(true);
    let other_credits = credits_where(false);
    let positive = |credits: f64| (credits != 0.0).then(|| num(credits));
    let tracks: Vec<&String> = plan.tracks.keys().collect();

    json!({
        "cohort": cohort,
        "major": major_name,
        "specialization": specialization,
        "availableSpecializations": (tracks.len() > 1).then_some(tracks),
        "totalRequiredCredits": positive(gpa_credits),
        "nonGpaCredits": num(other_credits),
        "totalProgramCredits": positive(gpa_credits + other_credits),
        "totalCourses": active.len(),
        "courses": active.iter().map(|course| course.to_json()).collect::<Vec<_>>(),
    })
}
