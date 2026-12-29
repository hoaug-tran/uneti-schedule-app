use std::time::Duration;

use gpui::{
    Animation, AnimationExt, AnyElement, App, ClipboardItem, Div, ElementId, Entity, FontStyle,
    FontWeight, HighlightStyle, InteractiveElement, IntoElement, ParentElement, Role, SharedString,
    Stateful, StatefulInteractiveElement, Styled, Window, div, ease_in_out, prelude::FluentBuilder,
    px, relative,
};
use gpui_base::{Button, SelectableText};

use super::{
    Chat,
    entry::{Answer, Content, Entry, Pending, Source},
    markdown::{Block, Mark, Rich},
};
use crate::{
    core::{i18n::t, logger, shell},
    ui::{
        assets::Icon,
        components::{
            Announced, Disclosure, Spoken, child_id, focus_ring, icon, label, text_button, tooltip,
        },
        theme::{ActiveTheme, Palette, fade},
    },
};

pub const TEXT_SIZE: f32 = 13.0;
const LINE_HEIGHT: f32 = 1.65;
const BULLET: f32 = 5.0;
const MESSAGE_GAP: f32 = 16.0;
const CODE_ALPHA: f32 = 0.16;
const COPIED_TIME: Duration = Duration::from_millis(1500);

const DOTS: usize = 3;
const DOT: f32 = 3.5;
const DOT_CYCLE: Duration = Duration::from_millis(1050);
const DOT_DELAY: f32 = 0.16 / 1.05;
const DOT_PEAK: f32 = 0.35;
const DOT_REST: f32 = 0.75;
const DOT_LIFT: f32 = 2.5;

pub fn render(entry: &Entry, chat: &Entity<Chat>, window: &mut Window, cx: &mut App) -> AnyElement {
    let palette = cx.palette();
    let id = ElementId::from(("message", entry.id));
    match &entry.content {
        Content::Question(text) => question(id, text, palette).into_any_element(),
        Content::Answer(answer) => written(id, answer, chat, window, cx),
        Content::Stopped => reply()
            .id(id)
            .child(note(t("aiStopped"), palette))
            .into_any_element(),
        Content::Failed { question, error } => reply()
            .id(id.clone())
            .child(
                div()
                    .spoken("error", error.clone())
                    .mb(px(6.0))
                    .text_size(px(11.0))
                    .text_color(palette.red.text)
                    .child(
                        SelectableText::new(child_id(&id, "error"), error.clone()).in_paint_order(),
                    ),
            )
            .child(retry(&id, "aiRetry", question.clone(), chat, palette))
            .into_any_element(),
    }
}

pub fn render_pending(pending: &Pending, cx: &App) -> Div {
    reply().child(waiting("pending".into(), pending, cx.palette(), cx))
}

fn message() -> Div {
    div().mb(px(MESSAGE_GAP)).line_height(relative(LINE_HEIGHT))
}

fn reply() -> Div {
    message().px(px(2.0)).flex().flex_col().items_start()
}

fn question(id: ElementId, text: &SharedString, palette: &Palette) -> Div {
    message().flex().justify_end().child(
        div()
            .spoken(id.clone(), text.clone())
            .max_w(relative(0.85))
            .px(px(12.0))
            .py(px(8.0))
            .rounded(px(10.0))
            .rounded_br(px(2.0))
            .bg(palette.card)
            .when(!palette.is_dark, |bubble| {
                bubble.border_1().border_color(fade(palette.muted, 0.22))
            })
            .child(SelectableText::new(child_id(&id, "text"), text.clone()).in_paint_order()),
    )
}

fn note(text: impl Into<SharedString>, palette: &Palette) -> Stateful<Div> {
    label("note", text)
        .mt(px(4.0))
        .text_size(px(11.0))
        .text_color(palette.amber.text)
}

fn retry(
    id: &ElementId,
    label: &str,
    question: SharedString,
    chat: &Entity<Chat>,
    palette: &Palette,
) -> Button {
    let chat = chat.clone();
    text_button(child_id(id, "retry"), t(label), palette).on_click(move |_, _, cx| {
        chat.update(cx, |chat, cx| chat.ask(&question, cx));
    })
}

fn waiting(id: ElementId, pending: &Pending, palette: &'static Palette, cx: &App) -> Div {
    let is_still = cx.reduce_motion();
    let label = t(pending.label);
    let draft = (!pending.draft.is_empty()).then(|| {
        div()
            .described(child_id(&id, "draft"), Role::Group, label.clone())
            .unannounced()
            .child(body(&id, &pending.draft, palette))
    });
    div().w_full().children(draft).child(
        div()
            .described(child_id(&id, "thinking"), Role::Status, label.clone())
            .flex()
            .items_center()
            .gap(px(6.0))
            .py(px(6.0))
            .text_size(px(12.0))
            .line_height(relative(1.4))
            .text_color(palette.muted)
            .child(dots(child_id(&id, "dots"), is_still, palette))
            .child(label),
    )
}

fn dots(id: ElementId, is_still: bool, palette: &'static Palette) -> AnyElement {
    let row = div()
        .flex_none()
        .flex()
        .items_end()
        .gap(px(3.0))
        .h(px(10.0));
    let dot = |height: f32| {
        div()
            .size(px(DOT * (0.88 + 0.2 * height)))
            .rounded_full()
            .bg(palette.accent_light)
            .opacity(0.38 + 0.62 * height)
            .mb(px(3.0 + DOT_LIFT * height))
    };
    if is_still {
        return row.children((0..DOTS).map(|_| dot(0.5))).into_any_element();
    }
    row.with_animation(id, Animation::new(DOT_CYCLE).repeat(), move |row, time| {
        row.children((0..DOTS).map(|index| dot(bounce(time - DOT_DELAY * index as f32))))
    })
    .into_any_element()
}

fn bounce(time: f32) -> f32 {
    let time = time.rem_euclid(1.0);
    if time < DOT_PEAK {
        ease_in_out(time / DOT_PEAK)
    } else if time < DOT_REST {
        1.0 - ease_in_out((time - DOT_PEAK) / (DOT_REST - DOT_PEAK))
    } else {
        0.0
    }
}

fn written(
    id: ElementId,
    answer: &Answer,
    chat: &Entity<Chat>,
    window: &mut Window,
    cx: &mut App,
) -> AnyElement {
    let palette = cx.palette();
    let group = SharedString::from(id.to_string());
    let has_text = !answer.text.is_empty();
    let copy = has_text.then(|| copy_button(&id, &group, &answer.text, window, cx));
    let retry = answer.retry.as_ref().map(|again| {
        retry(&id, "aiRetryModel", again.question.clone(), chat, palette)
            .tooltip(tooltip(again.reason.clone()))
    });
    reply()
        .id(id.clone())
        .group(group)
        .children(
            answer
                .facts
                .iter()
                .enumerate()
                .map(|(index, fact)| label(("fact", index), fact.clone()).mb(px(8.0))),
        )
        .children(has_text.then(|| body(&id, &answer.blocks, palette)))
        .children(copy)
        .children((!answer.sources.is_empty()).then(|| sources(&id, &answer.sources, palette)))
        .children(answer.notice.clone().map(|text| note(text, palette)))
        .children(retry)
        .into_any_element()
}

fn body(id: &ElementId, blocks: &[Block], palette: &Palette) -> Div {
    let last = blocks.len().saturating_sub(1);
    div()
        .w_full()
        .mb(px(8.0))
        .children(blocks.iter().enumerate().map(|(index, block)| {
            let id = ElementId::NamedInteger(id.to_string().into(), index as u64);
            let section = div().when(index < last, |section| section.mb(px(8.0)));
            match block {
                Block::Paragraph(content) => section.child(rich(id, content, palette)),
                Block::Heading(content) => section
                    .mb(px(4.0))
                    .when(index > 0, |heading| heading.mt(px(2.0)))
                    .font_weight(FontWeight::BOLD)
                    .child(rich(id, content, palette)),
                Block::List(items) => {
                    section
                        .flex()
                        .flex_col()
                        .gap(px(3.0))
                        .children(items.iter().enumerate().map(|(row, item)| {
                            let id = ElementId::NamedInteger(id.to_string().into(), row as u64);
                            div()
                                .flex()
                                .child(marker(item.number.as_ref(), palette))
                                .child(div().flex_1().min_w_0().child(rich(
                                    id,
                                    &item.content,
                                    palette,
                                )))
                        }))
                }
            }
        }))
}

fn marker(number: Option<&SharedString>, palette: &Palette) -> Div {
    let place = div().flex_none().w(px(18.0)).flex().justify_end();
    match number {
        Some(number) => place
            .pr(px(6.0))
            .whitespace_nowrap()
            .child(format!("{number}.")),
        None => place.pr(px(8.5)).child(
            div()
                .mt(px((TEXT_SIZE * LINE_HEIGHT - BULLET) / 2.0))
                .size(px(BULLET))
                .rounded_full()
                .bg(palette.text),
        ),
    }
}

fn rich(id: ElementId, content: &Rich, palette: &Palette) -> Stateful<Div> {
    let marks = content.marks.iter().map(|(range, mark)| {
        let style = match mark {
            Mark::Strong => HighlightStyle {
                font_weight: Some(FontWeight::BOLD),
                ..HighlightStyle::default()
            },
            Mark::Emphasis => HighlightStyle {
                font_style: Some(FontStyle::Italic),
                ..HighlightStyle::default()
            },
            Mark::Code => HighlightStyle {
                background_color: Some(fade(palette.muted, CODE_ALPHA).into()),
                ..HighlightStyle::default()
            },
        };
        (range.clone(), style)
    });
    let text = SelectableText::new(child_id(&id, "text"), content.text.clone())
        .highlights(marks)
        .in_paint_order();
    div().spoken(id, content.text.clone()).child(text)
}

fn copy_button(
    id: &ElementId,
    group: &SharedString,
    text: &SharedString,
    window: &mut Window,
    cx: &mut App,
) -> Button {
    let palette = cx.palette();
    let copied = window.use_keyed_state(child_id(id, "copied"), cx, |_, _| 0usize);
    let label = t(if *copied.read(cx) > 0 {
        "aiCopied"
    } else {
        "aiCopyAnswer"
    });
    let text = text.clone();
    Button::new(child_id(id, "copy"))
        .accessibility_id(format!("{id}-copy"))
        .accessibility_label(label.clone())
        .flex_none()
        .h(px(22.0))
        .gap(px(4.0))
        .px(px(6.0))
        .rounded(px(4.0))
        .text_size(px(10.0))
        .line_height(relative(1.0))
        .font_weight(FontWeight::MEDIUM)
        .text_color(palette.muted)
        .cursor_pointer()
        .opacity(0.0)
        .group_hover(group.clone(), |style| style.opacity(1.0))
        .hover(|style| style.bg(palette.card).text_color(palette.text))
        .focus_visible(|style| focus_ring(palette)(style.opacity(1.0)))
        .on_click(move |_, _, cx| {
            cx.write_to_clipboard(ClipboardItem::new_string(text.to_string()));
            copied.update(cx, |count, cx| {
                *count += 1;
                cx.notify();
            });
            let copied = copied.downgrade();
            cx.spawn(async move |cx| {
                cx.background_executor().timer(COPIED_TIME).await;
                let _ = copied.update(cx, |count, cx| {
                    *count -= 1;
                    cx.notify();
                });
            })
            .detach();
        })
        .child(icon(Icon::Copy, 12.0).text_color(palette.muted))
        .child(label)
}

fn sources(id: &ElementId, sources: &[Source], palette: &Palette) -> Div {
    let list = Disclosure::new(child_id(id, "sources"), t("aiSources"))
        .pl(px(10.0))
        .border_l_1()
        .border_color(fade(palette.muted, 0.3))
        .children(sources.iter().enumerate().map(|(index, source)| {
            div()
                .flex()
                .flex_col()
                .items_start()
                .child(source_link((id.to_string(), index), source, palette).mt(px(8.0)))
                .child(
                    label(("source-place", index), source.place())
                        .my(px(5.0))
                        .line_height(relative(1.55)),
                )
        }));
    div().mt(px(6.0)).child(list)
}

pub fn source_link(id: (String, usize), source: &Source, palette: &Palette) -> Button {
    let url = source.url.clone();
    let id = ElementId::NamedInteger(id.0.into(), id.1 as u64);
    text_button(id, source.title.clone(), palette)
        .line_height(relative(1.6))
        .on_click(move |_, _, _| {
            if let Err(error) = shell::open(&url) {
                logger::warn(format!("[ai] the source did not open: {error}"));
            }
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dots_rise_once_in_each_cycle() {
        assert_eq!(bounce(0.0), 0.0);
        assert_eq!(bounce(DOT_PEAK), 1.0);
        assert_eq!(bounce(0.9), 0.0);
        assert_eq!(bounce(-0.1), 0.0);
        assert!(bounce(0.2) > 0.0 && bounce(0.2) < 1.0);
    }
}
