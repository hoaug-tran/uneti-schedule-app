use gpui::{
    ElementId, FontWeight, InteractiveElement, ParentElement, SharedString,
    StatefulInteractiveElement, Styled, px,
};
use gpui_base::Button;

use super::focus_ring;
use crate::ui::theme::Palette;

pub fn text_button(
    id: impl Into<ElementId>,
    label: impl Into<SharedString>,
    palette: &Palette,
) -> Button {
    let (id, label) = (id.into(), label.into());
    Button::new(id.clone())
        .accessibility_id(id.to_string())
        .accessibility_label(label.clone())
        .flex_none()
        .py(px(2.0))
        .rounded(px(6.0))
        .text_size(px(11.0))
        .font_weight(FontWeight::MEDIUM)
        .text_color(palette.accent_light)
        .cursor_pointer()
        .hover(|style| style.underline())
        .focus_visible(focus_ring(palette))
        .child(label)
}
