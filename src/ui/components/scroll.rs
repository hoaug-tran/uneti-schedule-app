use std::time::{Duration, Instant};

use gpui::{
    AnyElement, App, Axis, ElementId, Entity, InteractiveElement, IntoElement, ParentElement,
    Pixels, Point, RenderOnce, ScrollDelta, ScrollEvent, ScrollHandle, Stateful, Styled, Window,
    div, prelude::StatefulInteractiveElement, px,
};
use gpui_base::{Scrollbar, ScrollbarMode};

use super::child_id;
use crate::ui::theme::ActiveTheme;

const PIXELS_PER_LINE: f32 = 100.0 / 3.0;
const SETTLE_TIME: Duration = Duration::from_millis(55);
const ARRIVED: f32 = 0.5;
const THUMB_ALPHA: f32 = 0.2;
const THUMB_HOVER_ALPHA: f32 = 0.32;

#[derive(Default)]
struct Glide {
    target: Option<Pixels>,
    last_frame: Option<Instant>,
}

#[derive(IntoElement)]
pub struct ScrollArea {
    id: ElementId,
    axis: Axis,
    handle: ScrollHandle,
    base: Stateful<gpui::Div>,
    scrollbar_width: Option<Pixels>,
}

impl ScrollArea {
    fn new(id: impl Into<ElementId>, axis: Axis, handle: &ScrollHandle) -> Self {
        let id = id.into();
        Self {
            base: div().id(id.clone()),
            id,
            axis,
            handle: handle.clone(),
            scrollbar_width: None,
        }
    }

    pub fn vertical(id: impl Into<ElementId>, handle: &ScrollHandle) -> Self {
        Self::new(id, Axis::Vertical, handle)
    }

    pub fn horizontal(id: impl Into<ElementId>, handle: &ScrollHandle) -> Self {
        Self::new(id, Axis::Horizontal, handle)
    }

    pub fn scrollbar(mut self, width: f32) -> Self {
        self.scrollbar_width = Some(px(width));
        self
    }
}

impl Styled for ScrollArea {
    fn style(&mut self) -> &mut gpui::StyleRefinement {
        self.base.style()
    }
}

impl ParentElement for ScrollArea {
    fn extend(&mut self, elements: impl IntoIterator<Item = AnyElement>) {
        self.base.extend(elements);
    }
}

impl RenderOnce for ScrollArea {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        let glide =
            window.use_keyed_state(child_id(&self.id, "glide"), cx, |_, _| Glide::default());
        advance(&glide, &self.handle, self.axis, window, cx);
        let (axis, handle) = (self.axis, self.handle.clone());
        let palette = cx.palette();
        let bar = self.scrollbar_width.map(|width| {
            let handle = self.handle.clone();
            div().absolute().inset_0().child(
                Scrollbar::vertical(&handle)
                    .mode(ScrollbarMode::Always)
                    .styles(move |styles| {
                        styles
                            .track(|track| track.width(width))
                            .thumb(|thumb| {
                                thumb
                                    .width(width)
                                    .inset(px(0.0))
                                    .radius(width / 2.0)
                                    .bg(gpui::Hsla::from(palette.tint(THUMB_ALPHA)))
                            })
                            .thumb_hover(|thumb| {
                                thumb.bg(gpui::Hsla::from(palette.tint(THUMB_HOVER_ALPHA)))
                            })
                    }),
            )
        });
        let content = self
            .base
            .overflow_hidden()
            .track_scroll(&self.handle)
            .on_scroll(move |event, _, cx| scroll(event, axis, &handle, &glide, cx));
        div()
            .relative()
            .flex()
            .flex_col()
            .flex_1()
            .min_h_0()
            .min_w_0()
            .child(content.flex_1().min_h_0())
            .children(bar)
    }
}

fn along(axis: Axis, point: Point<Pixels>) -> Pixels {
    match axis {
        Axis::Horizontal => point.x,
        Axis::Vertical => point.y,
    }
}

fn move_to(handle: &ScrollHandle, axis: Axis, position: Pixels) {
    let mut offset = handle.offset();
    match axis {
        Axis::Horizontal => offset.x = position,
        Axis::Vertical => offset.y = position,
    }
    handle.set_offset(offset);
}

fn wheel_distance(delta: ScrollDelta, axis: Axis) -> Pixels {
    let delta = match delta {
        ScrollDelta::Pixels(delta) => delta,
        ScrollDelta::Lines(lines) => lines.map(|lines| px(lines * PIXELS_PER_LINE)),
    };
    match axis {
        Axis::Horizontal if delta.x.abs() > delta.y.abs() => delta.x,
        _ => delta.y,
    }
}

fn scroll(
    event: &ScrollEvent,
    axis: Axis,
    handle: &ScrollHandle,
    glide: &Entity<Glide>,
    cx: &mut App,
) {
    let distance = wheel_distance(event.delta, axis);
    let limit = -along(axis, handle.max_offset());
    let current = along(axis, handle.offset());
    let start = glide.read(cx).target.unwrap_or(current);
    let target = (start + distance).clamp(limit, px(0.0));
    if target == current && target == start {
        return;
    }
    cx.stop_propagation();
    let is_immediate = event.delta.precise() || cx.reduce_motion();
    glide.update(cx, |glide, cx| {
        glide.target = (!is_immediate).then_some(target);
        cx.notify();
    });
    if is_immediate {
        move_to(handle, axis, target);
    }
}

fn advance(
    glide: &Entity<Glide>,
    handle: &ScrollHandle,
    axis: Axis,
    window: &Window,
    cx: &mut App,
) {
    let Some(target) = glide.read(cx).target else {
        return;
    };
    let now = Instant::now();
    glide.update(cx, |glide, _| {
        let elapsed = glide
            .last_frame
            .replace(now)
            .map_or(Duration::ZERO, |last| now - last);
        let current = along(axis, handle.offset());
        let next = approach(current.into(), target.into(), elapsed);
        move_to(handle, axis, px(next));
        if next == f32::from(target) {
            *glide = Glide::default();
        } else {
            window.request_animation_frame();
        }
    });
}

fn approach(current: f32, target: f32, elapsed: Duration) -> f32 {
    let remaining = (-elapsed.as_secs_f32() / SETTLE_TIME.as_secs_f32()).exp();
    let next = target + (current - target) * remaining;
    if (target - next).abs() < ARRIVED {
        target
    } else {
        next
    }
}

#[cfg(test)]
mod tests {
    use gpui::point;

    use super::*;

    #[test]
    fn glides_to_the_target_and_stops_there() {
        let frame = Duration::from_millis(16);
        let mut position = 0.0;
        let mut frames = 0;
        while position != -100.0 {
            let next = approach(position, -100.0, frame);
            assert!(next < position);
            position = next;
            frames += 1;
        }
        assert!(frames < 25);
    }

    #[test]
    fn a_vertical_wheel_moves_a_horizontal_area() {
        let lines = ScrollDelta::Lines(point(0.0, -3.0));
        assert_eq!(wheel_distance(lines, Axis::Horizontal), px(-100.0));
        let sideways = ScrollDelta::Pixels(point(px(8.0), px(2.0)));
        assert_eq!(wheel_distance(sideways, Axis::Horizontal), px(8.0));
        assert_eq!(wheel_distance(sideways, Axis::Vertical), px(2.0));
    }
}
