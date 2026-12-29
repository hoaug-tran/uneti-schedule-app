mod calculator;
mod choices;
mod detail;
mod projection;
mod score_sheet;
mod semester;
mod summary;
mod tags;
mod transcript;
mod view;

use std::rc::Rc;

use gpui::{
    AppContext, AsyncApp, Context, Entity, Rgba, ScrollHandle, SharedString, Styled, Svg, Task,
    Transformation, WeakEntity, percentage,
};
use serde_json::Value;

pub use self::view::GradesView;
use self::{
    choices::{Choices, Goal, Target},
    projection::Projection,
    transcript::{Course, Transcript},
};
use crate::{
    app::backend::Backend,
    core::{error::Result, js, logger, runtime},
    gpa,
    ui::{assets::Icon, components::icon},
};

pub struct Grades {
    backend: Backend,
    transcript: Option<Rc<Transcript>>,
    choices: Choices,
    projection: Option<Rc<Projection>>,
    open_course: Option<SharedString>,
    scroll: ScrollHandle,
    is_loading: bool,
    load: Option<Task<()>>,
    suggestion: Option<Task<()>>,
}

impl Grades {
    pub fn new(backend: Backend, cx: &mut gpui::App) -> Entity<Self> {
        cx.new(|_| Self {
            backend,
            transcript: None,
            choices: Choices::default(),
            projection: None,
            open_course: None,
            scroll: ScrollHandle::new(),
            is_loading: false,
            load: None,
            suggestion: None,
        })
    }

    pub fn has_transcript(&self) -> bool {
        self.transcript.is_some()
    }

    pub fn is_loading(&self) -> bool {
        self.is_loading
    }

    pub fn is_reading_course(&self) -> bool {
        self.open_course.is_some()
    }

    fn course(&self) -> Option<&Course> {
        self.transcript.as_ref()?.course(self.open_course.as_ref()?)
    }

    pub fn open(&mut self, can_refresh: bool, cx: &mut Context<Self>) {
        self.is_loading = can_refresh && self.transcript.is_none();
        cx.notify();
        let backend = self.backend.clone();
        self.load = Some(
            cx.spawn(async move |grades: WeakEntity<Self>, cx: &mut AsyncApp| {
                let saved = cx
                    .background_spawn({
                        let backend = backend.clone();
                        async move { Transcript::of(&backend.saved_results()?) }
                    })
                    .await;
                let _ = grades.update(cx, |grades, cx| {
                    if let Some(saved) = saved {
                        grades.show(Some(saved), cx);
                    }
                });
                if can_refresh {
                    let latest = download(backend, false).await;
                    let _ = grades.update(cx, |grades, cx| grades.finish(latest, cx));
                }
            }),
        );
    }

    pub fn refresh(&mut self, cx: &mut Context<Self>) -> Task<Result<()>> {
        self.is_loading = self.transcript.is_none();
        cx.notify();
        let backend = self.backend.clone();
        cx.spawn(async move |grades: WeakEntity<Self>, cx: &mut AsyncApp| {
            let latest = download(backend, true).await;
            grades
                .update(cx, |grades, cx| grades.finish(latest, cx))
                .unwrap_or(Ok(()))
        })
    }

    fn finish(&mut self, latest: Result<Option<Transcript>>, cx: &mut Context<Self>) -> Result<()> {
        self.is_loading = false;
        cx.notify();
        self.show(latest?, cx);
        Ok(())
    }

    fn show(&mut self, transcript: Option<Transcript>, cx: &mut Context<Self>) {
        self.is_loading = false;
        if let Some(transcript) = &transcript {
            self.choices
                .keep_only(|key| transcript.course(key).is_some());
        }
        self.transcript = transcript.map(Rc::new);
        self.recalculate(cx);
    }

    pub fn reset(&mut self, cx: &mut Context<Self>) {
        self.load = None;
        self.suggestion = None;
        self.is_loading = false;
        self.transcript = None;
        self.projection = None;
        self.open_course = None;
        self.choices = Choices::default();
        cx.notify();
    }

    fn recalculate(&mut self, cx: &mut Context<Self>) {
        self.projection = self.transcript.as_ref().and_then(|transcript| {
            Projection::of(transcript, &self.choices)
                .inspect_err(|error| logger::warn(format!("[gpa] calculation failed: {error}")))
                .ok()
                .map(Rc::new)
        });
        cx.notify();
    }

    fn choose(&mut self, change: impl FnOnce(&mut Choices), cx: &mut Context<Self>) {
        self.suggestion = None;
        change(&mut self.choices);
        self.recalculate(cx);
    }

    fn set_target(&mut self, target: Target, cx: &mut Context<Self>) {
        self.choose(|choices| choices.target = target, cx);
    }

    fn aim(&mut self, key: &SharedString, goal: Option<Goal>, cx: &mut Context<Self>) {
        self.choose(
            |choices| match goal {
                Some(goal) => choices.aim(key, goal),
                None => choices.remove(key),
            },
            cx,
        );
    }

    fn predict(&mut self, key: &str, score: Option<f64>, cx: &mut Context<Self>) {
        if self.choices.score(key) == score {
            return;
        }
        if let Some(course) = self
            .transcript
            .as_ref()
            .and_then(|transcript| transcript.course(key))
        {
            self.choices.predict(course, score);
            self.suggestion = None;
            self.recalculate(cx);
        }
    }

    fn clear_choices(&mut self, cx: &mut Context<Self>) {
        self.choose(Choices::clear, cx);
    }

    fn suggest(&mut self, cx: &mut Context<Self>) {
        let Some(transcript) = &self.transcript else {
            return;
        };
        let subjects = transcript.subjects.clone();
        let target: Value = self.choices.target.name().into();
        let plan = cx.background_spawn(async move { gpa::plan_gpa(&subjects, &target) });
        self.suggestion = Some(cx.spawn(
            async move |grades: WeakEntity<Self>, cx: &mut AsyncApp| {
                let plan = plan.await;
                let _ = grades.update(cx, |grades, cx| match plan {
                    Ok(plan) => grades.choose(
                        |choices| choices.follow(js::items(&plan["suggestions"])),
                        cx,
                    ),
                    Err(error) => logger::warn(format!("[gpa] suggestion failed: {error}")),
                });
            },
        ));
    }

    fn open_course(&mut self, key: SharedString, cx: &mut Context<Self>) {
        self.open_course = Some(key);
        cx.notify();
    }

    pub fn close_course(&mut self, cx: &mut Context<Self>) {
        self.open_course = None;
        cx.notify();
    }
}

fn chevron(is_open: bool, size: f32, color: Rgba) -> Svg {
    const HALF_TURN: f32 = 0.5;
    let mark = icon(Icon::ChevronDown, size).text_color(color);
    if is_open {
        mark.with_transformation(Transformation::rotate(percentage(HALF_TURN)))
    } else {
        mark
    }
}

async fn download(backend: Backend, force: bool) -> Result<Option<Transcript>> {
    runtime::run(async move {
        let results = backend.refresh_results(force).await?;
        Ok(Transcript::of(&results))
    })
    .await
}
