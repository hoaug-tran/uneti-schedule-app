use gpui::{
    AccessibleAction, AnyElement, App, Div, ElementId, InteractiveElement, IntoElement,
    ParentElement, RenderOnce, SharedString, StatefulInteractiveElement, Styled, Window, div,
    percentage, prelude::FluentBuilder, px,
};
use gpui_base::Button;

use super::{child_id, focus_ring, icon};
use crate::ui::{assets::Icon, theme::ActiveTheme};

const MARK: f32 = 8.0;
const QUARTER_TURN: f32 = 0.25;

pub fn expander(
    id: impl Into<ElementId>,
    label: impl Into<SharedString>,
    is_open: bool,
    toggle: impl Fn(&mut App) + Clone + 'static,
) -> Button {
    let id = id.into();
    let on_request = toggle.clone();
    let change = if is_open {
        AccessibleAction::Collapse
    } else {
        AccessibleAction::Expand
    };
    Button::new(id.clone())
        .accessibility_id(id.to_string())
        .accessibility_label(label)
        .aria_expanded(is_open)
        .on_a11y_action(change, move |_, _, cx| on_request(cx))
        .on_click(move |_, _, cx| toggle(cx))
}

#[derive(IntoElement)]
pub struct Disclosure {
    id: ElementId,
    title: SharedString,
    body: Div,
}

impl Disclosure {
    pub fn new(id: impl Into<ElementId>, title: impl Into<SharedString>) -> Self {
        Self {
            id: id.into(),
            title: title.into(),
            body: div(),
        }
    }
}

impl Styled for Disclosure {
    fn style(&mut self) -> &mut gpui::StyleRefinement {
        self.body.style()
    }
}

impl ParentElement for Disclosure {
    fn extend(&mut self, elements: impl IntoIterator<Item = AnyElement>) {
        self.body.extend(elements);
    }
}

impl RenderOnce for Disclosure {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        let state = window.use_keyed_state(child_id(&self.id, "open"), cx, |_, _| false);
        let is_open = *state.read(cx);
        let palette = cx.palette();
        let toggle = move |cx: &mut App| {
            state.update(cx, |is_open, cx| {
                *is_open = !*is_open;
                cx.notify();
            });
        };
        let mark = icon(Icon::Triangle, MARK).text_color(palette.muted);
        div()
            .flex()
            .flex_col()
            .text_size(px(10.0))
            .text_color(palette.muted)
            .child(
                expander(self.id, self.title.clone(), is_open, toggle)
                    .self_start()
                    .gap(px(4.0))
                    .rounded(px(4.0))
                    .line_height(px(16.0))
                    .cursor_pointer()
                    .focus_visible(focus_ring(palette))
                    .child(if is_open {
                        mark.with_transformation(gpui::Transformation::rotate(percentage(
                            QUARTER_TURN,
                        )))
                    } else {
                        mark
                    })
                    .child(self.title),
            )
            .when(is_open, |section| section.child(self.body))
    }
}
