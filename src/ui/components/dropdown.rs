use std::{rc::Rc, time::Duration};

use gpui::{
    Anchor, Animation, AnimationExt, AnyElement, App, BoxShadow, Div, ElementId, Entity,
    FocusHandle, FontWeight, InteractiveElement, IntoElement, MouseButton, ParentElement,
    RenderOnce, Rgba, Role, ScrollEvent, ScrollHandle, SharedString, StatefulInteractiveElement,
    Styled, Window, canvas, div, point, prelude::FluentBuilder, px,
};
use gpui_base::{
    Popup, Select,
    actions::{SelectDown, SelectUp},
};

use super::{child_id, focus_shadow};
use crate::ui::theme::{ActiveTheme, BLACK, Palette, fade};

const GAP: f32 = 4.0;
const MAX_HEIGHT: f32 = 232.0;
const APPEAR: Duration = Duration::from_millis(120);
const APPEAR_SHIFT: f32 = 6.0;

type SelectHandler = Rc<dyn Fn(usize, &mut Window, &mut App)>;
type TriggerBuilder = Box<dyn FnOnce(bool, &'static Palette) -> Div>;

pub struct MenuItem {
    label: SharedString,
    is_selected: bool,
    is_removal: bool,
}

impl MenuItem {
    pub fn new(label: impl Into<SharedString>, is_selected: bool) -> Self {
        Self {
            label: label.into(),
            is_selected,
            is_removal: false,
        }
    }

    pub fn removal(label: impl Into<SharedString>) -> Self {
        Self {
            is_removal: true,
            ..Self::new(label, false)
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum MenuSize {
    Wide,
    Compact,
    Field(f32),
}

struct Menu {
    is_open: bool,
    highlighted: usize,
    trigger: FocusHandle,
    list: FocusHandle,
    scroll: ScrollHandle,
}

impl Menu {
    fn new(cx: &App) -> Self {
        Self {
            is_open: false,
            highlighted: 0,
            trigger: cx.focus_handle(),
            list: cx.focus_handle(),
            scroll: ScrollHandle::new(),
        }
    }
}

#[derive(IntoElement)]
pub struct Dropdown {
    id: ElementId,
    name: SharedString,
    size: MenuSize,
    items: Vec<MenuItem>,
    selected: Rgba,
    trigger: Option<TriggerBuilder>,
    on_select: Option<SelectHandler>,
}

impl Dropdown {
    pub fn new(
        id: impl Into<ElementId>,
        name: impl Into<SharedString>,
        size: MenuSize,
        selected: Rgba,
    ) -> Self {
        Self {
            id: id.into(),
            name: name.into(),
            size,
            items: Vec::new(),
            selected,
            trigger: None,
            on_select: None,
        }
    }

    pub fn items(mut self, items: Vec<MenuItem>) -> Self {
        self.items = items;
        self
    }

    pub fn trigger(mut self, build: impl FnOnce(bool, &'static Palette) -> Div + 'static) -> Self {
        self.trigger = Some(Box::new(build));
        self
    }

    pub fn on_select(mut self, handler: impl Fn(usize, &mut Window, &mut App) + 'static) -> Self {
        self.on_select = Some(Rc::new(handler));
        self
    }
}

fn set_open(menu: &Entity<Menu>, is_open: bool, start: usize, window: &mut Window, cx: &mut App) {
    menu.update(cx, |menu, cx| {
        if menu.is_open == is_open {
            return;
        }
        menu.is_open = is_open;
        menu.highlighted = start;
        menu.scroll.scroll_to_item(start);
        let focus = if is_open { &menu.list } else { &menu.trigger };
        window.focus(focus, cx);
        cx.notify();
    });
}

fn step(menu: &Entity<Menu>, by: isize, count: usize, cx: &mut App) {
    menu.update(cx, |menu, cx| {
        menu.highlighted = wrapped(menu.highlighted, by, count);
        menu.scroll.scroll_to_item(menu.highlighted);
        cx.notify();
    });
}

fn wrapped(index: usize, by: isize, count: usize) -> usize {
    index
        .checked_add_signed(by)
        .map_or(
            count.saturating_sub(1),
            |next| {
                if next < count { next } else { 0 }
            },
        )
}

impl RenderOnce for Dropdown {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        let palette = cx.palette();
        let menu = window.use_keyed_state(child_id(&self.id, "menu"), cx, |_, cx| Menu::new(cx));
        let (is_open, highlighted, trigger_focus, list_focus) = {
            let menu = menu.read(cx);
            (
                menu.is_open,
                menu.highlighted,
                menu.trigger.clone(),
                menu.list.clone(),
            )
        };
        let start = self
            .items
            .iter()
            .position(|item| item.is_selected)
            .unwrap_or(0);
        let value = self
            .items
            .get(start)
            .filter(|item| item.is_selected)
            .map(|item| item.label.clone());
        let author_id = self.id.to_string();
        let choose: SelectHandler = {
            let (menu, on_select) = (menu.clone(), self.on_select);
            Rc::new(move |index, window, cx| {
                set_open(&menu, false, 0, window, cx);
                if let Some(on_select) = &on_select {
                    on_select(index, window, cx);
                }
            })
        };
        let toggle = {
            let menu = menu.clone();
            move |window: &mut Window, cx: &mut App| set_open(&menu, !is_open, start, window, cx)
        };
        let trigger = self
            .trigger
            .map(|build| build(is_open, palette))
            .unwrap_or_else(div)
            .cursor_pointer()
            .on_mouse_down(MouseButton::Left, move |_, window, cx| {
                cx.stop_propagation();
                window.prevent_default();
                toggle(window, cx);
            });
        let popup = Popup::new(child_id(&self.id, "popup"), trigger)
            .anchor(Anchor::TopRight)
            .offset(px(GAP));
        let popup = if is_open {
            let list = MenuList {
                id: child_id(&self.id, "list"),
                menu: menu.clone(),
                items: self.items,
                size: self.size,
                selected: self.selected,
                highlighted,
                choose: choose.clone(),
                focus: list_focus.clone(),
            };
            popup.content(list.render(palette, cx))
        } else {
            popup
        };

        Select::new(self.id)
            .flex_none()
            .rounded(px(6.0))
            .open(is_open)
            .focus_handle(&trigger_focus)
            .content_focus_handle(&list_focus)
            .accessibility_id(author_id)
            .accessibility_label(self.name)
            .when_some(value, Select::accessibility_value)
            .on_open_change(move |is_open, window, cx| set_open(&menu, is_open, start, window, cx))
            .on_confirm(move |window, cx| choose(highlighted, window, cx))
            .when(
                !is_open && trigger_focus.is_focused(window) && window.last_input_was_keyboard(),
                |select| select.shadow(focus_shadow(palette)),
            )
            .child(popup)
    }
}

struct MenuList {
    id: ElementId,
    menu: Entity<Menu>,
    items: Vec<MenuItem>,
    size: MenuSize,
    selected: Rgba,
    highlighted: usize,
    choose: SelectHandler,
    focus: FocusHandle,
}

impl MenuList {
    fn render(self, palette: &'static Palette, cx: &App) -> AnyElement {
        let count = self.items.len();
        let scroll = self.menu.read(cx).scroll.clone();
        let (up, down, outside) = (self.menu.clone(), self.menu.clone(), self.menu.clone());
        let list = div()
            .id(self.id.clone())
            .role(Role::ListBox)
            .track_focus(&self.focus)
            .occlude()
            .on_action(move |_: &SelectUp, _, cx| step(&up, -1, count, cx))
            .on_action(move |_: &SelectDown, _, cx| step(&down, 1, count, cx))
            .on_mouse_down_out(move |_, window, cx| set_open(&outside, false, 0, window, cx))
            .border_1()
            .border_color(palette.tint(0.14))
            .bg(palette.card)
            .text_color(palette.text)
            .shadow(vec![BoxShadow {
                color: fade(BLACK, palette.pick(0.4, 0.15)).into(),
                offset: point(px(0.0), px(8.0)),
                blur_radius: px(24.0),
                spread_radius: px(0.0),
                inset: false,
            }])
            .map(|list| match self.size {
                MenuSize::Wide => list.min_w(px(180.0)).p(px(4.0)).rounded(px(8.0)),
                MenuSize::Compact => list.w(px(68.0)).p(px(3.0)).rounded(px(6.0)),
                MenuSize::Field(width) => list.w(px(width)).p(px(4.0)).rounded(px(8.0)),
            })
            .child(self.close_on_scroll())
            .child(
                div()
                    .id(child_id(&self.id, "items"))
                    .max_h(px(MAX_HEIGHT))
                    .overflow_y_scroll()
                    .track_scroll(&scroll)
                    .flex()
                    .flex_col()
                    .when(self.size == MenuSize::Compact, |items| items.gap(px(2.0)))
                    .children(
                        self.items
                            .iter()
                            .enumerate()
                            .map(|(index, item)| self.item(index, item, palette)),
                    ),
            );
        if cx.reduce_motion() {
            return list.into_any_element();
        }
        list.with_animation(
            child_id(&self.id, "appear"),
            Animation::new(APPEAR),
            |list, progress| {
                list.opacity(progress)
                    .top(px(-APPEAR_SHIFT * (1.0 - progress)))
            },
        )
        .into_any_element()
    }

    fn close_on_scroll(&self) -> impl IntoElement {
        let menu = self.menu.clone();
        canvas(
            |_, _, _| {},
            move |bounds, _, window, _| {
                window.on_mouse_event(move |event: &ScrollEvent, phase, window, cx| {
                    if phase.capture() && !bounds.contains(&event.position) {
                        set_open(&menu, false, 0, window, cx);
                    }
                });
            },
        )
        .absolute()
        .inset_0()
    }

    fn item(&self, index: usize, item: &MenuItem, palette: &'static Palette) -> impl IntoElement {
        let is_highlighted = index == self.highlighted;
        let (menu, choose) = (self.menu.clone(), self.choose.clone());
        let text = if item.is_removal {
            palette.red.text
        } else if item.is_selected {
            self.selected
        } else {
            palette.text
        };
        let fill = match (item.is_selected, is_highlighted, item.is_removal) {
            (true, ..) => Some(fade(self.selected, 0.16)),
            (_, true, true) => Some(palette.red.fill(0.2)),
            (_, true, false) => Some(palette.tint(0.08)),
            _ => None,
        };
        div()
            .id(index)
            .role(Role::ListBoxOption)
            .aria_label(item.label.clone())
            .aria_selected(item.is_selected)
            .when(is_highlighted, |option| option.aria_active_descendant())
            .rounded(px(4.0))
            .whitespace_nowrap()
            .cursor_pointer()
            .text_color(text)
            .when_some(fill, |option, fill| option.bg(fill))
            .map(|option| match self.size {
                MenuSize::Wide | MenuSize::Field(_) => option
                    .flex_none()
                    .px(px(12.0))
                    .py(px(7.0))
                    .text_size(px(12.0))
                    .font_weight(FontWeight::MEDIUM),
                MenuSize::Compact => option
                    .py(px(4.0))
                    .text_center()
                    .text_size(px(11.0))
                    .font_weight(FontWeight::SEMIBOLD),
            })
            .when(item.is_selected, |option| {
                option.font_weight(FontWeight::BOLD)
            })
            .on_mouse_move(move |_, _, cx| {
                menu.update(cx, |menu, cx| {
                    if menu.highlighted != index {
                        menu.highlighted = index;
                        cx.notify();
                    }
                });
            })
            .on_click(move |_, window, cx| choose(index, window, cx))
            .child(item.label.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_highlight_wraps_around() {
        assert_eq!(wrapped(0, 1, 3), 1);
        assert_eq!(wrapped(2, 1, 3), 0);
        assert_eq!(wrapped(0, -1, 3), 2);
        assert_eq!(wrapped(0, 1, 0), 0);
    }
}
