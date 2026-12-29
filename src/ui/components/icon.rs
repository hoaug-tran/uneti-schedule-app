use gpui::{Styled, Svg, px, svg};

use crate::ui::assets::Icon;

pub fn icon(icon: Icon, size: f32) -> Svg {
    svg().path(icon.path()).size(px(size)).flex_none()
}
