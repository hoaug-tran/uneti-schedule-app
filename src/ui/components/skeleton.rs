use std::time::Duration;

use gpui::{
    Animation, AnimationExt, AnyElement, App, Div, ElementId, InteractiveElement, IntoElement,
    ParentElement, RenderOnce, Styled, Window, div, linear_color_stop, linear_gradient, px,
    relative,
};

use crate::ui::theme::{ActiveTheme, Palette, WHITE, fade};

const SWEEP: Duration = Duration::from_millis(1500);
const TO_RIGHT: f32 = 90.0;

#[derive(IntoElement)]
pub struct Skeleton {
    id: ElementId,
    base: Div,
}

impl Skeleton {
    pub fn new(id: impl Into<ElementId>) -> Self {
        Self {
            id: id.into(),
            base: div().rounded(px(4.0)),
        }
    }
}

impl Styled for Skeleton {
    fn style(&mut self) -> &mut gpui::StyleRefinement {
        self.base.style()
    }
}

impl RenderOnce for Skeleton {
    fn render(self, _: &mut Window, cx: &mut App) -> impl IntoElement {
        let palette = cx.palette();
        self.base
            .id(self.id.clone())
            .relative()
            .overflow_hidden()
            .bg(palette.tint(palette.pick(0.11, 0.07)))
            .children((!cx.reduce_motion()).then(|| shine(self.id, palette)))
    }
}

fn shine(id: ElementId, palette: &Palette) -> AnyElement {
    let light = fade(WHITE, palette.pick(0.08, 0.6));
    let clear = fade(WHITE, 0.0);
    let half = |from, to| {
        div().h_full().w_1_2().bg(linear_gradient(
            TO_RIGHT,
            linear_color_stop(from, 0.0),
            linear_color_stop(to, 1.0),
        ))
    };
    div()
        .absolute()
        .top_0()
        .h_full()
        .w_full()
        .flex()
        .child(half(clear, light))
        .child(half(light, clear))
        .with_animation(id, Animation::new(SWEEP).repeat(), |shine, progress| {
            shine.left(relative(progress * 2.0 - 1.0))
        })
        .into_any_element()
}
