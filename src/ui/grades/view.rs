use std::collections::HashMap;

use gpui::{
    AppContext, Context, Div, Entity, Focusable, IntoElement, ParentElement, Render, ScrollHandle,
    SharedString, Styled, Subscription, TextAlign, Window, div, px, relative,
};
use gpui_base::input::{InputEvent, InputState};

use super::{
    Grades,
    calculator::{Calculator, keep_score},
    detail,
    score_sheet::one_digit,
    semester, summary,
    transcript::{Course, Transcript},
};
use crate::{
    core::{i18n::t_with, js},
    ui::{
        components::{ScrollArea, Skeleton, named, parse_score},
        theme::{ActiveTheme, Palette},
    },
};

const SCROLLBAR_WIDTH: f32 = 8.0;
const LOADING_SECTIONS: usize = 4;
const LOADING_ROWS: usize = 3;

struct ScoreInput {
    state: Entity<InputState>,
    _changes: Subscription,
}

struct Reading {
    key: SharedString,
    calculator: Entity<Calculator>,
    scroll: ScrollHandle,
    is_history_open: bool,
}

pub struct GradesView {
    grades: Entity<Grades>,
    scores: HashMap<SharedString, ScoreInput>,
    reading: Option<Reading>,
}

impl GradesView {
    pub fn new(grades: Entity<Grades>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        cx.observe_in(&grades, window, |view, _, window, cx| {
            view.follow(window, cx);
            cx.notify();
        })
        .detach();
        let mut view = Self {
            grades,
            scores: HashMap::new(),
            reading: None,
        };
        view.follow(window, cx);
        view
    }

    fn follow(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.follow_course(window, cx);
        self.follow_scores(window, cx);
    }

    fn follow_course(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let grades = self.grades.read(cx);
        let Some(course) = grades.course() else {
            self.reading = None;
            return;
        };
        if self
            .reading
            .as_ref()
            .is_some_and(|reading| reading.key == course.key)
        {
            return;
        }
        let (key, details) = (course.key.clone(), course.details.clone());
        self.reading = Some(Reading {
            key,
            calculator: cx.new(|cx| Calculator::new(&details, window, cx)),
            scroll: ScrollHandle::new(),
            is_history_open: false,
        });
    }

    fn follow_scores(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let grades = self.grades.read(cx);
        let Some(transcript) = grades.transcript.clone() else {
            self.scores.clear();
            return;
        };
        let fields: Vec<(SharedString, SharedString, String, String)> = transcript
            .courses()
            .filter(|course| course.is_counted)
            .map(|course| {
                let score = grades.choices.score(&course.key);
                (
                    course.key.clone(),
                    course.name.clone(),
                    placeholder(course),
                    score.map(js::number_text).unwrap_or_default(),
                )
            })
            .collect();
        self.scores
            .retain(|key, _| fields.iter().any(|(known, ..)| known == key));
        for (key, name, placeholder, value) in fields {
            let input = self
                .scores
                .entry(key.clone())
                .or_insert_with(|| score_input(&key, &name, window, cx));
            input.state.update(cx, |state, cx| {
                if state.presentation().placeholder() != &placeholder {
                    state.set_placeholder(placeholder, window, cx);
                }
                let is_typing = state.focus_handle(cx).is_focused(window);
                if !is_typing && state.value() != value {
                    state.set_value(value, window, cx);
                }
            });
        }
    }

    fn commit(
        &mut self,
        key: &str,
        field: &Entity<InputState>,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let score = parse_score(&field.read(cx).value());
        let text = score.map(js::number_text).unwrap_or_default();
        if field.read(cx).value() != text {
            field.update(cx, |field, cx| field.set_value(text, window, cx));
        }
        self.grades
            .update(cx, |grades, cx| grades.predict(key, score, cx));
    }

    pub fn toggle_history(&mut self, cx: &mut Context<Self>) {
        if let Some(reading) = &mut self.reading {
            reading.is_history_open = !reading.is_history_open;
            cx.notify();
        }
    }
}

fn placeholder(course: &Course) -> String {
    match course.score {
        Some(score) => one_digit(score),
        None if course.is_pending => "-".into(),
        None => one_digit(0.0),
    }
}

fn score_input(
    key: &SharedString,
    name: &SharedString,
    window: &mut Window,
    cx: &mut Context<GradesView>,
) -> ScoreInput {
    let label = t_with("gpaProjectedLabel", &[("subject", &name.as_ref().into())]);
    let state = cx.new(|cx| {
        let mut state = named(InputState::new(window, cx), format!("score-{key}"), label);
        state.set_text_align(TextAlign::Center, cx);
        state
    });
    let key = key.clone();
    let changes = cx.subscribe_in(
        &state,
        window,
        move |view, field, event, window, cx| match event {
            InputEvent::Change => keep_score(field, window, cx),
            InputEvent::PressEnter { .. } | InputEvent::Blur => {
                view.commit(&key, field, window, cx);
            }
            InputEvent::Focus => {}
        },
    );
    ScoreInput {
        state,
        _changes: changes,
    }
}

fn page(id: &'static str, scroll: &ScrollHandle) -> ScrollArea {
    ScrollArea::vertical(id, scroll)
        .scrollbar(SCROLLBAR_WIDTH)
        .flex()
        .flex_col()
        .pt(px(4.0))
        .pr(px(18.0))
        .pb(px(12.0))
        .pl(px(2.0))
        .font_features(gpui::FontFeatures(std::sync::Arc::new(vec![(
            "tnum".into(),
            1,
        )])))
}

impl GradesView {
    fn transcript(
        &self,
        transcript: &Transcript,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> ScrollArea {
        let state = self.grades.read(cx);
        let choices = state.choices.clone();
        let scroll = state.scroll.clone();
        let summary = state.projection.as_ref().map(|projection| {
            summary::render(&self.grades, transcript, &choices, projection, cx.palette())
        });
        let inputs = |key: &str| self.scores.get(key).map(|input| input.state.clone());
        page("grades", &scroll)
            .children(summary)
            .children(transcript.semesters.iter().map(|semester| {
                semester::render(&self.grades, semester, &choices, &inputs, window, cx)
            }))
    }
}

impl Render for GradesView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let Some(transcript) = self.grades.read(cx).transcript.clone() else {
            return loading(cx.palette());
        };
        let course = self.reading.as_ref().and_then(|reading| {
            let course = transcript.course(&reading.key)?;
            Some((course, reading))
        });
        let body = match course {
            Some((course, reading)) => page("course", &reading.scroll).child(detail::render(
                &self.grades,
                course,
                reading.calculator.clone(),
                reading.is_history_open,
                window,
                cx,
            )),
            None => self.transcript(&transcript, window, cx),
        };
        div().size_full().flex().flex_col().child(body)
    }
}

fn loading(palette: &Palette) -> Div {
    let line = |id: String, width: f32| {
        Skeleton::new(SharedString::from(id))
            .h(px(14.0))
            .rounded(px(7.0))
            .w(relative(width))
    };
    div()
        .size_full()
        .overflow_hidden()
        .flex()
        .flex_col()
        .gap(px(16.0))
        .pt(px(4.0))
        .pr(px(18.0))
        .pl(px(2.0))
        .children((0..LOADING_SECTIONS).map(|section| {
            div()
                .flex_none()
                .rounded(px(8.0))
                .border_1()
                .border_color(palette.tint(0.08))
                .bg(palette.panel)
                .child(
                    div()
                        .p(px(12.0))
                        .rounded_t(px(7.0))
                        .bg(palette.tint(0.04))
                        .child(line(format!("section-{section}"), 0.3)),
                )
                .child(
                    div()
                        .px(px(12.0))
                        .py(px(10.0))
                        .children((0..LOADING_ROWS).map(|row| {
                            div()
                                .flex()
                                .justify_between()
                                .py(px(10.0))
                                .border_b_1()
                                .border_color(palette.tint(0.06))
                                .child(line(format!("name-{section}-{row}"), 0.4))
                                .child(line(format!("score-{section}-{row}"), 0.12))
                        })),
                )
        }))
}
