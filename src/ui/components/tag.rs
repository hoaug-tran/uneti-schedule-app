use gpui::{Div, ParentElement, SharedString, Styled, div, px};

use crate::ui::theme::{Palette, Tone};

pub const TAG_RADIUS: f32 = 3.0;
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
        .rounded(px(TAG_RADIUS))
        .border_1()
        .border_color(edge)
        .bg(fill)
        .text_color(text)
        .child(label.into())
}
