use std::time::Duration;

use gpui::{App, ElementId, Entity, Window};
use gpui_base::{Transition, transition};

use super::child_id;

const FADE: Duration = Duration::from_millis(150);

pub struct Hover {
    state: Entity<bool>,
    pub progress: f32,
}

pub fn hover(id: &ElementId, window: &mut Window, cx: &mut App) -> Hover {
    let state = window.use_keyed_state(child_id(id, "hover"), cx, |_, _| false);
    let target = if *state.read(cx) { 1.0 } else { 0.0 };
    let progress = transition(
        child_id(id, "fade"),
        target,
        Transition::new(FADE),
        window,
        cx,
    );
    Hover { state, progress }
}

impl Hover {
    pub fn listener(&self) -> impl Fn(&bool, &mut Window, &mut App) + 'static {
        let state = self.state.clone();
        move |is_hovered, _, cx| {
            state.update(cx, |state, cx| {
                *state = *is_hovered;
                cx.notify();
            });
        }
    }
}
