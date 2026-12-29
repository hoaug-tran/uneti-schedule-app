use std::time::Duration;

use gpui::{
    Animation, AnimationExt, App, Div, Entity, Focusable, FontWeight, InteractiveElement,
    IntoElement, ParentElement, Role, StatefulInteractiveElement, Styled, Window, div,
    prelude::FluentBuilder, px, relative,
};
use gpui_base::{Button, input::InputState};

use crate::{
    core::i18n::t,
    ui::{
        assets::Icon,
        components::{
            Dropdown, MenuItem, MenuSize, Spoken, focus_ring, hover, icon, label, text_field,
            tooltip,
        },
        theme::{ActiveTheme, Palette, WHITE, fade, mix},
    },
};

pub const CONTROL_HEIGHT: f32 = 34.0;
pub const CONTROL_PADDING: f32 = 11.0;
const SPIN: Duration = Duration::from_millis(700);
const SPINNER_DOTS: usize = 8;

pub fn field(palette: &Palette) -> Div {
    div()
        .mb(px(11.0))
        .text_size(px(11.0))
        .text_color(palette.muted)
}

fn boxed(field: Div, palette: &Palette) -> Div {
    field
        .h(px(CONTROL_HEIGHT))
        .px(px(CONTROL_PADDING))
        .rounded(px(7.0))
        .border_1()
        .bg(palette.panel)
        .text_size(px(12.0))
        .text_color(palette.text)
        .hover(|style| style.border_color(fade(palette.muted, 0.5)))
}

pub fn control(
    state: &Entity<InputState>,
    palette: &'static Palette,
    window: &Window,
    cx: &App,
) -> Div {
    let is_focused = state.focus_handle(cx).is_focused(window);
    boxed(text_field(state, window, cx), palette).when(!is_focused, |field| {
        field.border_color(fade(palette.muted, 0.3))
    })
}

pub fn select(
    id: &'static str,
    name: String,
    options: &[String],
    chosen: usize,
    width: f32,
    palette: &'static Palette,
    on_select: impl Fn(usize, &mut Window, &mut App) + 'static,
) -> Dropdown {
    let label = options[chosen].clone();
    let items = options
        .iter()
        .enumerate()
        .map(|(index, option)| MenuItem::new(option.clone(), index == chosen))
        .collect();
    Dropdown::new(id, name, MenuSize::Field(width), palette.accent_light)
        .items(items)
        .trigger(move |_, palette| {
            boxed(div(), palette)
                .w(px(width))
                .flex()
                .items_center()
                .justify_between()
                .border_color(fade(palette.muted, 0.3))
                .child(div().min_w_0().truncate().child(label))
                .child(icon(Icon::ChevronDown, 14.0).text_color(palette.text))
        })
        .on_select(on_select)
}

pub fn server_note(palette: &Palette) -> impl IntoElement {
    let text = format!(
        "{}\n{}",
        t("aiServerWarningTitle"),
        t("aiServerWarningBody")
    );
    div()
        .described("chat-server-note", Role::Note, text.clone())
        .opacity(0.72)
        .hover(|style| style.opacity(1.0))
        .tooltip(tooltip(text))
        .child(icon(Icon::CircleAlert, 15.0).text_color(palette.text))
}

pub fn note(text: String, palette: &Palette) -> Div {
    div()
        .flex()
        .items_start()
        .gap(px(6.0))
        .mt(px(-4.0))
        .mb(px(11.0))
        .mx(px(2.0))
        .text_size(px(11.0))
        .line_height(relative(1.45))
        .text_color(palette.muted)
        .child(icon(Icon::CircleAlert, 14.0).text_color(palette.muted))
        .child(label("settings-note", text).flex_1().min_w_0())
}

pub fn form_button(
    id: &'static str,
    label: String,
    is_primary: bool,
    is_disabled: bool,
    window: &mut Window,
    cx: &mut App,
) -> Button {
    let palette = cx.palette();
    let hover = hover(&id.into(), window, cx);
    let (background, border, text) = if is_primary {
        let fill = mix(palette.accent, palette.accent_light, hover.progress);
        (fill, fill, WHITE)
    } else {
        (
            mix(palette.card, palette.card_hover, hover.progress),
            mix(palette.control_border, palette.accent, hover.progress),
            mix(palette.text, palette.accent_light, hover.progress),
        )
    };
    Button::new(id)
        .accessibility_id(id)
        .accessibility_label(label.clone())
        .disabled(is_disabled)
        .h(px(32.0))
        .px(px(14.0))
        .rounded(px(7.0))
        .border_1()
        .border_color(border)
        .bg(background)
        .text_color(text)
        .text_size(px(12.0))
        .font_weight(FontWeight::MEDIUM)
        .cursor_pointer()
        .when(is_disabled, |button| button.opacity(0.5))
        .focus_visible(focus_ring(palette))
        .on_hover(hover.listener())
        .child(label)
}

pub fn spinner(color: gpui::Rgba, is_still: bool) -> impl IntoElement {
    const SIZE: f32 = 12.0;
    const DOT: f32 = 2.0;
    let ring = move |ring: Div, time: f32| {
        ring.children((0..SPINNER_DOTS).map(|index| {
            let place = index as f32 / SPINNER_DOTS as f32;
            let angle = place * std::f32::consts::TAU;
            let radius = (SIZE - DOT) / 2.0;
            div()
                .absolute()
                .left(px(radius * (1.0 + angle.sin())))
                .top(px(radius * (1.0 - angle.cos())))
                .size(px(DOT))
                .rounded_full()
                .bg(color)
                .opacity(0.25 + 0.75 * (place - time).rem_euclid(1.0))
        }))
    };
    let base = div().flex_none().relative().size(px(SIZE));
    if is_still {
        return ring(base, 0.0).into_any_element();
    }
    base.with_animation("chat-spinner", Animation::new(SPIN).repeat(), ring)
        .into_any_element()
}
