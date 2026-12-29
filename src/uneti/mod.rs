pub mod academic;
pub mod account;
mod api;
pub mod cookies;
mod endpoint;
pub mod schedule;
pub mod session;

use std::{path::Path, sync::Arc};

use self::{
    academic::{AcademicService, AcademicStore},
    account::AccountStore,
    api::Api,
    cookies::CookieStore,
    endpoint::{Endpoint, STUDENT_PARAM},
    schedule::{ScheduleService, ScheduleStore},
    session::Session,
};
use crate::core::error::Result;

pub const ACCOUNT_FILE: &str = "user.json";
pub const DATA_FILES: [&str; 2] = [SCHEDULE_FILE, ACADEMIC_FILE];
const COOKIE_FILE: &str = "cookies.dat";
const SCHEDULE_FILE: &str = "schedules.json";
const ACADEMIC_FILE: &str = "academic-results.json";

pub struct Uneti {
    pub session: Arc<Session>,
    pub cookies: Arc<CookieStore>,
    pub account: Arc<AccountStore>,
    pub schedule: ScheduleService,
    pub academic: AcademicService,
    api: Arc<Api>,
}

impl Uneti {
    pub fn open(store_dir: &Path) -> Self {
        let session = Arc::new(Session::default());
        let cookies = Arc::new(CookieStore::new(store_dir.join(COOKIE_FILE)));
        let account = Arc::new(AccountStore::new(
            store_dir.join(ACCOUNT_FILE),
            session.clone(),
        ));
        let api = Arc::new(Api::new(cookies.clone()));
        let schedules = ScheduleStore::new(
            store_dir.join(SCHEDULE_FILE),
            session.clone(),
            account.clone(),
        );
        let results = AcademicStore::new(
            store_dir.join(ACADEMIC_FILE),
            session.clone(),
            account.clone(),
        );
        Self {
            schedule: ScheduleService::new(
                api.clone(),
                session.clone(),
                account.clone(),
                schedules,
            ),
            academic: AcademicService::new(api.clone(), session.clone(), account.clone(), results),
            session,
            cookies,
            account,
            api,
        }
    }

    pub async fn keep_alive(&self) -> Result<()> {
        let Some(student_id) = self.account.student_id()? else {
            return Ok(());
        };
        let snapshot = self.session.capture();
        self.api
            .get(
                Endpoint::Schedule,
                &[(STUDENT_PARAM, &student_id)],
                &snapshot,
            )
            .await
            .map(drop)
    }

    pub fn erase(&self) -> Result<()> {
        [
            self.cookies.clear(),
            self.schedule.store.clear(),
            self.account.clear(),
            self.academic.store.clear(),
        ]
        .into_iter()
        .collect()
    }
}
