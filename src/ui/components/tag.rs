use gpui::{Div, ParentElement, SharedString, Styled, div};

use crate::ui::theme::{Palette, Tone};

const FILL: f32 = 0.15;
const EDGE: f32 = 0.32;
const PLAIN_FILL: f32 = 0.05;
const PLAIN_EDGE: f32 = 0.1;

pub fn tag(label: impl Into<SharedString>, tone: Option<Tone>, palette: &Palette) -> Div {
    let (text, fill, edge) = match tone {
        Some(tone) => (tone.text, tone.fill(FILL), tone.fill(EDGE)),
        None => (
            palette.muted,
            palette.tint(PLAIN_FILL),
            palette.tint(PLAIN_EDGE),
        ),
    };
    div()
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .whitespace_nowrap()
        .border_1()
        .border_color(edge)
        .bg(fill)
        .text_color(text)
        .child(label.into())
}
