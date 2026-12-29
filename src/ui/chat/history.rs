use gpui::{
    App, Div, ElementId, Entity, FontWeight, InteractiveElement, IntoElement, ParentElement,
    ScrollHandle, SharedString, Stateful, StatefulInteractiveElement, Styled, Window, div,
    prelude::FluentBuilder, px, relative,
};
use gpui_base::Button;

use super::Chat;
use crate::{
    ai::ThreadSummary,
    core::i18n::{t, t_with},
    ui::{
        assets::Icon,
        components::{
            ScrollArea, child_id, focus_ring, heading, hover, icon, label, text_button, tooltip,
        },
        format::short_time,
        theme::{ActiveTheme, Palette, accents, fade, mix},
    },
};

const WIDTH: f32 = 224.0;
const SCROLLBAR_WIDTH: f32 = 6.0;

pub fn render(
    chat: &Entity<Chat>,
    scroll: &ScrollHandle,
    window: &mut Window,
    cx: &mut App,
) -> Div {
    let palette = cx.palette();
    let state = chat.read(cx);
    let (threads, shown) = (state.threads.clone(), state.thread.clone());
    let is_armed = state.is_clear_armed;
    let is_empty = threads.is_empty();
    let rows: Vec<_> = threads
        .into_iter()
        .map(|thread| {
            let is_shown = shown.as_ref() == Some(&thread.id);
            row(chat, thread, is_shown, window, cx).into_any_element()
        })
        .collect();
    div()
        .flex_none()
        .w(px(WIDTH))
        .mt(px(10.0))
        .mb(px(6.0))
        .flex()
        .flex_col()
        .gap(px(8.0))
        .px(px(8.0))
        .py(px(10.0))
        .rounded(px(10.0))
        .border_1()
        .border_color(fade(palette.muted, 0.2))
        .bg(mix(palette.panel, palette.card, 0.45))
        .child(head(chat, !is_empty, is_armed, palette))
        .child(if is_empty {
            empty(palette).into_any_element()
        } else {
            ScrollArea::vertical("chat-threads", scroll)
                .scrollbar(SCROLLBAR_WIDTH)
                .flex()
                .flex_col()
                .gap(px(4.0))
                .children(rows)
                .into_any_element()
        })
        .child(foot(palette))
}

fn head(chat: &Entity<Chat>, can_clear: bool, is_armed: bool, palette: &Palette) -> Div {
    let label = t(if is_armed {
        "aiConfirmClearAll"
    } else {
        "aiClearAllHistory"
    });
    let chat = chat.clone();
    div()
        .flex_none()
        .flex()
        .items_center()
        .justify_between()
        .px(px(4.0))
        .child(
            heading("history-title", t("aiHistory"))
                .text_size(px(12.0))
                .font_weight(FontWeight::SEMIBOLD),
        )
        .when(can_clear, |head| {
            head.child(
                text_button("chat-clear", label, palette)
                    .when(is_armed, |button| button.text_color(palette.red.text))
                    .on_click(move |_, _, cx| chat.update(cx, Chat::clear_threads)),
            )
        })
}

fn empty(palette: &Palette) -> Stateful<Div> {
    label("history-empty", t("aiHistoryEmpty"))
        .flex_1()
        .px(px(8.0))
        .py(px(24.0))
        .text_center()
        .text_size(px(11.0))
        .text_color(palette.muted)
}

fn foot(palette: &Palette) -> Div {
    div()
        .flex_none()
        .flex()
        .items_center()
        .gap(px(5.0))
        .px(px(4.0))
        .pt(px(4.0))
        .border_t_1()
        .border_color(fade(palette.muted, 0.14))
        .text_size(px(10.0))
        .text_color(palette.muted)
        .child(icon(Icon::ShieldCheck, 12.0).text_color(accents::ONLINE))
        .child(
            label("history-encrypted", t("aiHistoryEncrypted"))
                .flex_1()
                .min_w_0(),
        )
}

fn row(
    chat: &Entity<Chat>,
    thread: ThreadSummary,
    is_shown: bool,
    window: &mut Window,
    cx: &mut App,
) -> impl IntoElement {
    let palette = cx.palette();
    let id = ElementId::from(SharedString::from(thread.id.clone()));
    let hover = hover(&id, window, cx);
    let hovered = palette.pick(palette.card, palette.tint(0.08));
    let count = [("count", &thread.message_count.into())];
    let details = format!(
        "{} - {}",
        short_time(thread.updated_at),
        t_with("aiMsgCount", &count)
    );
    let title = SharedString::from(thread.title);
    let (open, open_id) = (chat.clone(), thread.id.clone());
    div()
        .flex_none()
        .relative()
        .child(
            Button::new(id.clone())
                .accessibility_id(thread.id.clone())
                .accessibility_label(format!("{title}, {details}"))
                .w_full()
                .justify_start()
                .py(px(7.0))
                .pl(px(8.0))
                .pr(px(36.0))
                .rounded(px(7.0))
                .border_1()
                .map(|button| {
                    if is_shown {
                        button.border_color(fade(palette.accent, 0.4)).bg(mix(
                            palette.card,
                            palette.accent,
                            0.14,
                        ))
                    } else {
                        button.border_color(fade(palette.accent, 0.0)).bg(mix(
                            fade(hovered, 0.0),
                            hovered,
                            hover.progress,
                        ))
                    }
                })
                .cursor_pointer()
                .focus_visible(focus_ring(palette))
                .on_hover(hover.listener())
                .on_click(move |_, _, cx| {
                    open.update(cx, |chat, cx| chat.open_thread(open_id.clone(), cx));
                })
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .flex()
                        .flex_col()
                        .items_start()
                        .gap(px(2.0))
                        .line_height(relative(1.33))
                        .child(
                            div()
                                .w_full()
                                .truncate()
                                .text_size(px(12.0))
                                .font_weight(FontWeight::MEDIUM)
                                .child(title),
                        )
                        .child(
                            div()
                                .text_size(px(10.0))
                                .text_color(palette.muted)
                                .child(details),
                        ),
                ),
        )
        .child(delete_button(chat, &id, thread.id, hover.progress, palette))
}

fn delete_button(
    chat: &Entity<Chat>,
    row: &ElementId,
    thread: String,
    visibility: f32,
    palette: &'static Palette,
) -> Button {
    const SIZE: f32 = 22.0;
    let chat = chat.clone();
    let group = SharedString::from(format!("{row}-delete"));
    let label = t("aiDeleteThread");
    Button::new(child_id(row, "delete"))
        .accessibility_id(group.clone())
        .accessibility_label(label.clone())
        .tooltip(tooltip(label))
        .group(group.clone())
        .absolute()
        .right(px(8.0))
        .top(px(12.0))
        .size(px(SIZE))
        .rounded(px(5.0))
        .cursor_pointer()
        .opacity(visibility)
        .hover(|style| style.opacity(1.0).bg(palette.red.fill(0.12)))
        .focus_visible(|style| focus_ring(palette)(style.opacity(1.0)))
        .on_click(move |_, _, cx| {
            chat.update(cx, |chat, cx| chat.delete_thread(thread.clone(), cx));
        })
        .child(
            icon(Icon::Trash, 13.0)
                .text_color(palette.muted)
                .group_hover(group, |style| style.text_color(palette.red.text)),
        )
}
