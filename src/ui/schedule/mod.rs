mod view;
mod week;

use std::time::Duration;

use chrono::{Days, Local, NaiveDate, TimeDelta};
use gpui::{AppContext, AsyncApp, Context, Entity, EventEmitter, Task, WeakEntity};

pub use self::{view::ScheduleView, week::Week};
use crate::{
    app::backend::Backend,
    core::{
        date::{start_of_week, vietnam_now},
        error::Error,
        runtime,
    },
    uneti::schedule::Freshness,
};

const DAYS_PER_WEEK: u64 = 7;
const SETTLE_DELAY: Duration = Duration::from_millis(250);
const RECENT: TimeDelta = TimeDelta::minutes(5);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Direction {
    Previous,
    Next,
}

#[derive(Debug, Clone, PartialEq)]
pub enum LoadFailure {
    Saved,
    Empty,
    SignedOut,
}

pub struct Schedule {
    backend: Backend,
    monday: NaiveDate,
    week: Option<Week>,
    is_loading: bool,
    load: Option<Task<()>>,
}

impl EventEmitter<LoadFailure> for Schedule {}

pub fn current_monday() -> NaiveDate {
    start_of_week(vietnam_now().date())
}

impl Schedule {
    pub fn new(backend: Backend, cx: &mut gpui::App) -> Entity<Self> {
        cx.new(|_| {
            let monday = current_monday();
            Self {
                week: saved_week(&backend, monday),
                backend,
                monday,
                is_loading: false,
                load: None,
            }
        })
    }

    pub fn week(&self) -> Option<&Week> {
        self.week.as_ref()
    }

    pub fn is_loading(&self) -> bool {
        self.is_loading
    }

    pub fn is_current_week(&self) -> bool {
        self.monday == current_monday()
    }

    pub fn reload(&mut self, cx: &mut Context<Self>) {
        self.week = saved_week(&self.backend, self.monday);
        cx.notify();
    }

    pub fn show_current(&mut self, cx: &mut Context<Self>) {
        self.open(current_monday(), cx);
    }

    pub fn turn(&mut self, direction: Direction, cx: &mut Context<Self>) {
        let week = Days::new(DAYS_PER_WEEK);
        let monday = match direction {
            Direction::Previous => self.monday.checked_sub_days(week),
            Direction::Next => self.monday.checked_add_days(week),
        };
        if let Some(monday) = monday {
            self.open(monday, cx);
        }
    }

    fn open(&mut self, monday: NaiveDate, cx: &mut Context<Self>) {
        self.monday = monday;
        self.week = saved_week(&self.backend, monday);
        let is_recent = self
            .week
            .as_ref()
            .is_some_and(|week| Local::now() - week.updated_at < RECENT);
        self.is_loading = self.week.is_none();
        self.load = (!is_recent).then(|| self.fetch(monday, cx));
        cx.notify();
    }

    fn fetch(&self, monday: NaiveDate, cx: &Context<Self>) -> Task<()> {
        let backend = self.backend.clone();
        cx.spawn(async move |schedule: WeakEntity<Self>, cx: &mut AsyncApp| {
            cx.background_executor().timer(SETTLE_DELAY).await;
            let result = runtime::run(async move { backend.load_week(monday).await }).await;
            let _ = schedule.update(cx, |schedule, cx| schedule.finish(result, cx));
        })
    }

    fn finish(
        &mut self,
        result: Result<Option<crate::uneti::schedule::Week>, Error>,
        cx: &mut Context<Self>,
    ) {
        self.is_loading = false;
        self.reload(cx);
        let failure = match result {
            Ok(Some(week)) if week.freshness == Freshness::Live => return,
            Ok(Some(week)) if week.freshness == Freshness::AuthExpired => LoadFailure::SignedOut,
            Err(error) if error.is_auth() => LoadFailure::SignedOut,
            _ if self.week.is_some() => LoadFailure::Saved,
            _ => LoadFailure::Empty,
        };
        cx.emit(failure);
    }
}

fn saved_week(backend: &Backend, monday: NaiveDate) -> Option<Week> {
    Week::parse(monday, &backend.saved_week(monday)?)
}
