use gpui::{Div, FontWeight, IntoElement, ParentElement, SharedString, Styled, div, px, relative};

use super::icon;
use crate::ui::{
    assets::Icon,
    theme::{Palette, fade},
};

const ICON_SIZE: f32 = 48.0;
const ICON_ALPHA: f32 = 0.6;

pub fn empty_state(
    palette: &Palette,
    symbol: Icon,
    title: impl Into<SharedString>,
    description: impl Into<SharedString>,
    action: impl IntoElement,
) -> Div {
    div()
        .size_full()
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap(px(12.0))
        .px(px(20.0))
        .py(px(40.0))
        .text_center()
        .child(icon(symbol, ICON_SIZE).text_color(fade(palette.muted, ICON_ALPHA)))
        .child(
            div()
                .text_size(px(16.0))
                .font_weight(FontWeight::SEMIBOLD)
                .child(title.into()),
        )
        .child(
            div()
                .max_w(px(320.0))
                .text_size(px(13.0))
                .line_height(relative(1.5))
                .text_color(palette.muted)
                .child(description.into()),
        )
        .child(div().mt(px(10.0)).child(action))
}
