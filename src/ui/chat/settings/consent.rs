use std::time::Duration;

use gpui::{
    App, Context, Div, Entity, FontWeight, InteractiveElement, ParentElement,
    StatefulInteractiveElement, Styled, Window, div, px, relative,
};
use gpui_base::{Switch, SwitchThumb, transition};

use super::{super::Chat, SettingsForm};
use crate::{
    core::i18n::t,
    ui::{
        components::{focus_ring, label, soft_landing},
        theme::{ActiveTheme, WHITE, fade, mix},
    },
};

const SWITCH_WIDTH: f32 = 36.0;
const SWITCH_HEIGHT: f32 = 20.0;
const THUMB: f32 = 14.0;
const THUMB_GAP: f32 = 2.0;
const SLIDE: Duration = Duration::from_millis(180);

pub fn consent(
    chat: &Entity<Chat>,
    is_shared: bool,
    window: &mut Window,
    cx: &mut Context<SettingsForm>,
) -> Div {
    let palette = cx.palette();
    let name = t("aiConsentLabel");
    let (toggle, chat) = (chat.clone(), chat.clone());
    let share =
        move |chat: &Entity<Chat>, is_shared: bool, form: &Entity<SettingsForm>, cx: &mut App| {
            chat.update(cx, |chat, cx| chat.share_records(is_shared, cx));
            form.update(cx, |_, cx| cx.notify());
        };
    let (form, card_form) = (cx.entity(), cx.entity());
    let progress = transition(
        "chat-consent-slide",
        if is_shared { 1.0 } else { 0.0 },
        soft_landing(SLIDE),
        window,
        cx,
    );
    let off = mix(palette.panel, palette.muted, 0.35);
    let switch = Switch::new("chat-consent")
        .accessibility_id("chat-consent")
        .accessibility_label(name.clone())
        .checked(is_shared)
        .on_change(move |is_shared, _, _, cx| share(&toggle, is_shared, &form, cx))
        .flex_none()
        .relative()
        .w(px(SWITCH_WIDTH))
        .h(px(SWITCH_HEIGHT))
        .rounded_full()
        .border_1()
        .border_color(mix(fade(palette.muted, 0.3), palette.accent, progress))
        .bg(mix(off, palette.accent, progress))
        .cursor_pointer()
        .focus_visible(focus_ring(palette))
        .child(
            SwitchThumb::new(is_shared)
                .absolute()
                .top(px(THUMB_GAP))
                .left(px(THUMB_GAP + progress * (SWITCH_WIDTH - SWITCH_HEIGHT)))
                .size(px(THUMB))
                .rounded_full()
                .bg(WHITE),
        );
    div()
        .flex()
        .items_center()
        .justify_between()
        .gap(px(12.0))
        .px(px(12.0))
        .py(px(9.0))
        .mb(px(11.0))
        .rounded(px(8.0))
        .border_1()
        .border_color(fade(palette.muted, 0.22))
        .bg(mix(palette.panel, palette.card, 0.55))
        .child(
            div()
                .id("chat-consent-text")
                .flex_1()
                .min_w_0()
                .flex()
                .flex_col()
                .gap(px(3.0))
                .cursor_pointer()
                .on_click(move |_, _, cx| share(&chat, !is_shared, &card_form, cx))
                .child(
                    div()
                        .text_size(px(12.0))
                        .font_weight(FontWeight::MEDIUM)
                        .child(name),
                )
                .child(
                    label("chat-consent-details", t("aiConsentSub"))
                        .text_size(px(10.0))
                        .line_height(relative(1.45))
                        .text_color(palette.muted),
                ),
        )
        .child(switch)
}
