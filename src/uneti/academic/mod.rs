mod curriculum;
mod fields;
mod profile;
mod store;
mod subjects;
mod summary;

use std::sync::{
    Arc,
    atomic::{AtomicI64, Ordering},
};

use serde_json::{Value, json};
use tokio::sync::Mutex;

pub use self::store::AcademicStore;
use self::{curriculum::CurriculumInput, profile::clean_text, subjects::SubjectInput};
use super::{
    account::AccountStore,
    api::Api,
    endpoint::{CURRICULUM_STUDENT_PARAM, Endpoint, STUDENT_PARAM},
    session::{Session, Snapshot},
};
use crate::core::{
    config, date,
    error::{Error, Result},
    logger,
};

const THROTTLE_MS: i64 = 60 * 1000;
const MAX_ROWS: usize = 10_000;

pub struct AcademicService {
    api: Arc<Api>,
    session: Arc<Session>,
    account: Arc<AccountStore>,
    pub store: AcademicStore,
    in_flight: Mutex<()>,
    last_success: AtomicI64,
}

#[derive(Default)]
struct Responses {
    grades: Vec<Value>,
    semester_gpa: Vec<Value>,
    schedule: Vec<Value>,
    curriculum: Vec<Value>,
    major_curriculum: Vec<Value>,
    attendance: Value,
}

impl AcademicService {
    pub fn new(
        api: Arc<Api>,
        session: Arc<Session>,
        account: Arc<AccountStore>,
        store: AcademicStore,
    ) -> Self {
        Self {
            api,
            session,
            account,
            store,
            in_flight: Mutex::new(()),
            last_success: AtomicI64::new(0),
        }
    }

    pub async fn refresh(&self, force: bool) -> Result<Value> {
        let requested_at = date::now_ms();
        let _turn = self.in_flight.lock().await;
        let reusable_since = if force {
            requested_at
        } else {
            requested_at - THROTTLE_MS
        };
        if self.last_success.load(Ordering::Relaxed) >= reusable_since
            && let Some(saved) = self.store.load()?
        {
            return Ok(saved);
        }
        logger::info("[academic] fetching academic results");
        let snapshot = self.session.capture();
        let owner = self.account.student_id()?.ok_or_else(|| {
            Error::AuthExpired("Student ID not found. Please log in to UNETI Support.".into())
        })?;
        let user = self.account.load()?;
        let safe_profile = profile::safe_profile(&user);
        let responses = self.download(&owner, &safe_profile, &snapshot).await?;
        let results = assemble(&responses, &safe_profile);
        self.store.save(&results, &owner, &snapshot)?;
        self.last_success.store(date::now_ms(), Ordering::Relaxed);
        Ok(results)
    }

    async fn download(
        &self,
        student_id: &str,
        profile: &Value,
        snapshot: &Snapshot,
    ) -> Result<Responses> {
        let params = [(STUDENT_PARAM, student_id)];
        let (grades, semester_gpa, schedule, curriculum, attendance) = tokio::try_join!(
            self.api.get(Endpoint::Grades, &params, snapshot),
            self.api.get(Endpoint::SemesterGpa, &params, snapshot),
            self.api.get_optional(Endpoint::Schedule, &params, snapshot),
            self.curriculum(student_id, snapshot),
            self.api
                .get_optional(Endpoint::Attendance, &params, snapshot),
        )?;
        let curriculum = checked_rows(curriculum)?;
        let major_curriculum = self
            .major_curriculum(&curriculum, profile, snapshot)
            .await?;
        Ok(Responses {
            grades: checked_rows(Some(grades))?,
            semester_gpa: checked_rows(Some(semester_gpa))?,
            schedule: checked_rows(schedule)?,
            curriculum,
            major_curriculum,
            attendance: attendance.unwrap_or_default()["body"].take(),
        })
    }

    async fn curriculum(&self, student_id: &str, snapshot: &Snapshot) -> Result<Option<Value>> {
        let params = [(CURRICULUM_STUDENT_PARAM, student_id)];
        for endpoint in [Endpoint::EquivalentCurriculum, Endpoint::Curriculum] {
            if let Some(rows) = self.api.get_optional(endpoint, &params, snapshot).await? {
                return Ok(Some(rows));
            }
        }
        Ok(None)
    }

    async fn major_curriculum(
        &self,
        curriculum: &[Value],
        profile: &Value,
        snapshot: &Snapshot,
    ) -> Result<Vec<Value>> {
        let first = curriculum.first().unwrap_or(&Value::Null);
        let cohort =
            clean_text(&first[fields::curriculum::COHORT]).or(clean_text(&profile["cohort"]));
        let major = clean_text(&first[fields::curriculum::MAJOR]).or(clean_text(&profile["major"]));
        let (Some(cohort), Some(major)) = (cohort, major) else {
            return Ok(Vec::new());
        };
        let params = [("KhoaHoc", cohort.as_str()), ("NganhHoc", major.as_str())];
        let rows = self
            .api
            .get_optional(Endpoint::MajorCurriculum, &params, snapshot)
            .await?;
        Ok(checked_rows(rows).unwrap_or_default())
    }
}

fn checked_rows(response: Option<Value>) -> Result<Vec<Value>> {
    let rows = match response {
        Some(Value::Array(rows)) => rows,
        Some(mut envelope) => match envelope["body"].take() {
            Value::Array(rows) => rows,
            Value::Null => Vec::new(),
            _ => return Err(Error::new("Invalid academic response")),
        },
        None => Vec::new(),
    };
    if rows.len() > MAX_ROWS || rows.iter().any(|row| !row.is_object()) {
        return Err(Error::new("Invalid academic response"));
    }
    Ok(rows)
}

fn assemble(responses: &Responses, profile: &Value) -> Value {
    let subjects = subjects::collect(SubjectInput {
        grades: &responses.grades,
        schedule: &responses.schedule,
        curriculum: &responses.curriculum,
        major_curriculum: &responses.major_curriculum,
    });
    let curriculum = curriculum::summarize(CurriculumInput {
        student_rows: &responses.curriculum,
        major_rows: &responses.major_curriculum,
        profile,
        subjects: &subjects.rows,
    });
    json!({
        "source_url": config::RESULTS_PAGE,
        "profile": profile,
        "summary": summary::overall(&responses.semester_gpa),
        "semesterSummaries": summary::by_semester(&responses.semester_gpa),
        "currentSemester": subjects.current_semester,
        "curriculum": curriculum,
        "attendance": profile::attendance_rows(&responses.attendance),
        "subjects": subjects.rows,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::golden;

    #[test]
    fn assembles_results_like_the_javascript_version() {
        let golden = golden::load("uneti");
        let rows = |name: &str| golden["api"][name].as_array().unwrap().clone();
        let responses = Responses {
            grades: rows("grades"),
            semester_gpa: rows("gpa"),
            schedule: rows("schedule"),
            curriculum: rows("curriculum"),
            major_curriculum: rows("major"),
            attendance: golden["api"]["attendance"].clone(),
        };
        let profile = profile::safe_profile(&golden["user"]);
        let actual = assemble(&responses, &profile);
        golden::assert_same("academic", &golden["academic"], &actual);
    }

    #[test]
    fn summarizes_the_curriculum_like_the_javascript_version() {
        let golden = golden::load("uneti");
        golden::check_cases(golden["curriculum"].as_array().unwrap(), |_, args| {
            let rows = |name: &str| args[0][name].as_array().cloned().unwrap_or_default();
            Ok(curriculum::summarize(CurriculumInput {
                student_rows: &rows("ctkBody"),
                major_rows: &rows("majorCtkBody"),
                profile: &args[0]["profile"],
                subjects: &rows("subjects"),
            }))
        });
    }

    #[test]
    fn rejects_rows_that_are_not_objects() {
        assert!(checked_rows(Some(json!({ "body": [1] }))).is_err());
        assert!(checked_rows(Some(json!({ "body": "x" }))).is_err());
        assert_eq!(checked_rows(None), Ok(Vec::new()));
    }
}
