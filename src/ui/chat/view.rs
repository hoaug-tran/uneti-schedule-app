use gpui::{
    AnyElement, App, AppContext, Context, Div, Entity, Focusable, FontWeight, InteractiveElement,
    IntoElement, KeyBinding, MouseButton, ParentElement, Render, Role, ScrollHandle, SharedString,
    StatefulInteractiveElement, Styled, Subscription, Window, actions, div, prelude::FluentBuilder,
    px, relative,
};
use gpui_base::{
    Button,
    input::{InputEvent, Textarea, TextareaState},
};

use super::{Chat, ChatEvent, Page, history, link, messages, settings::SettingsForm};
use crate::{
    ai::QUESTION_CHARS,
    core::{
        i18n::{Lang, lang, t},
        js::{utf16_len, utf16_prefix},
    },
    ui::{
        assets::Icon,
        components::{
            ActionButton, Announced, Look, ScrollArea, Spoken, focus_ring, heading, hover, icon,
            label, named, tooltip,
        },
        theme::{ActiveTheme, Palette, WHITE, fade, mix},
    },
};

actions!(chat, [LeaveForward, LeaveBackward]);

const CONTEXT: &str = "Chat";
const INPUT_CONTEXT: &str = "Chat > Input";
const MAX_WIDTH: f32 = 640.0;
const SCROLLBAR_WIDTH: f32 = 6.0;
const MAX_ROWS: usize = 4;
const DISABLED_STRENGTH: f32 = 0.4;
const PROMPTS: [(&str, &str); 4] = [
    ("aiTomorrow", "aiTomorrowPrompt"),
    ("aiGpa", "aiGpaPrompt"),
    ("aiPlanQuick", "aiPlanQuickPrompt"),
    ("aiPolicy", "aiPolicyPrompt"),
];

pub fn init(cx: &mut App) {
    cx.bind_keys([
        KeyBinding::new("tab", LeaveForward, Some(INPUT_CONTEXT)),
        KeyBinding::new("shift-tab", LeaveBackward, Some(INPUT_CONTEXT)),
    ]);
}

pub struct ChatView {
    chat: Entity<Chat>,
    input: Entity<TextareaState>,
    form: Option<Entity<SettingsForm>>,
    threads: ScrollHandle,
    lang: Lang,
    _subscriptions: [Subscription; 3],
}

impl ChatView {
    pub fn new(chat: Entity<Chat>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let draft = chat.read(cx).draft.clone();
        let input = cx.new(|cx| {
            let input = named(
                TextareaState::new(window, cx),
                "chat-question",
                t("aiQuestionLabel"),
            );
            let mut input = input.auto_grow(1, MAX_ROWS).submit_on_enter(true);
            input.set_placeholder(t("aiPlaceholder"), window, cx);
            input
        });
        let subscriptions = [
            cx.observe_in(&chat, window, |view, _, window, cx| view.follow(window, cx)),
            cx.subscribe_in(&chat, window, |view, _, event, window, cx| {
                if matches!(event, ChatEvent::Cleared) {
                    view.write(SharedString::default(), window, cx);
                }
            }),
            cx.subscribe_in(&input, window, Self::follow_input),
        ];
        let mut view = Self {
            chat,
            input,
            form: None,
            threads: ScrollHandle::new(),
            lang: lang(),
            _subscriptions: subscriptions,
        };
        view.write(draft, window, cx);
        view.focus_input(window, cx);
        view.follow(window, cx);
        view
    }

    fn focus_input(&self, window: &mut Window, cx: &mut Context<Self>) {
        self.input.update(cx, |input, cx| input.focus(window, cx));
    }

    fn write(&self, text: SharedString, window: &mut Window, cx: &mut Context<Self>) {
        let end = text.len();
        self.input.update(cx, |input, cx| {
            input.set_value(text.clone(), window, cx);
            input.set_selected_range(end..end, cx);
        });
        self.chat.update(cx, |chat, _| chat.draft = text);
    }

    fn follow(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let is_settings = self.chat.read(cx).page == Page::Settings;
        if is_settings && self.form.is_none() {
            let chat = self.chat.clone();
            self.form = Some(cx.new(|cx| SettingsForm::new(chat, window, cx)));
        } else if !is_settings && self.form.take().is_some() {
            self.focus_input(window, cx);
        }
        cx.notify();
    }

    fn follow_language(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.lang == lang() {
            return;
        }
        self.lang = lang();
        self.input.update(cx, |input, cx| {
            input.set_placeholder(t("aiPlaceholder"), window, cx);
        });
        if let Some(form) = &self.form {
            form.update(cx, |form, cx| form.write_hints(window, cx));
        }
    }

    fn follow_input(
        &mut self,
        input: &Entity<TextareaState>,
        event: &InputEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        match event {
            InputEvent::Change => {
                let text = input.read(cx).value();
                if utf16_len(&text) > QUESTION_CHARS {
                    let start = utf16_prefix(&text, QUESTION_CHARS).to_owned();
                    self.write(start.into(), window, cx);
                } else {
                    self.chat.update(cx, |chat, _| chat.draft = text);
                }
                cx.notify();
            }
            InputEvent::PressEnter { shift: false, .. } => self.send(window, cx),
            InputEvent::PressEnter { .. } => {}
            InputEvent::Focus | InputEvent::Blur => cx.notify(),
        }
    }

    fn send(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let message = self.input.read(cx).value();
        self.ask(&message, window, cx);
    }

    fn ask(&mut self, message: &str, window: &mut Window, cx: &mut Context<Self>) {
        let is_sent = self.chat.update(cx, |chat, cx| chat.ask(message, cx));
        if is_sent {
            self.write(SharedString::default(), window, cx);
        }
        self.focus_input(window, cx);
    }

    fn header(&self, window: &mut Window, cx: &mut Context<Self>) -> Div {
        let palette = cx.palette();
        let state = self.chat.read(cx);
        let link = state.link().clone();
        let (is_history, is_settings) = (state.is_history_open, state.page == Page::Settings);
        let run = |action: fn(&mut Chat, &mut Context<Chat>)| {
            let chat = self.chat.clone();
            move |_: &gpui::ClickEvent, _: &mut Window, cx: &mut App| chat.update(cx, action)
        };
        let group = || div().flex().items_center().gap(px(6.0));
        div()
            .flex_none()
            .flex()
            .items_center()
            .justify_between()
            .pt(px(4.0))
            .pb(px(10.0))
            .border_b_1()
            .border_color(fade(palette.muted, 0.14))
            .child(
                group()
                    .child(
                        ActionButton::ghost("chat-back", Icon::ArrowLeft, t("aiBack"))
                            .on_click(run(Chat::leave_page)),
                    )
                    .child(
                        heading("chat-title", t("aiHeading"))
                            .mr(px(2.0))
                            .text_size(px(14.0))
                            .line_height(relative(1.0))
                            .font_weight(FontWeight::SEMIBOLD),
                    )
                    .child(link::pill(&self.chat, &link, window, cx)),
            )
            .child(
                group()
                    .child(
                        ActionButton::ghost("chat-history", Icon::History, t("aiHistory"))
                            .look(Look::Ghost {
                                is_active: is_history,
                            })
                            .on_click(run(Chat::toggle_history)),
                    )
                    .child(
                        ActionButton::ghost("chat-new", Icon::SquarePen, t("aiNewChat"))
                            .on_click(run(Chat::start_over)),
                    )
                    .child(
                        ActionButton::ghost(
                            "chat-settings-toggle",
                            Icon::Settings,
                            t("aiSettings"),
                        )
                        .look(Look::Ghost {
                            is_active: is_settings,
                        })
                        .on_click(run(Chat::toggle_settings)),
                    ),
            )
    }

    fn conversation(&self, window: &mut Window, cx: &mut Context<Self>) -> Div {
        let palette = cx.palette();
        let scroll = self.chat.read(cx).scroll.clone();
        let is_empty = self.chat.read(cx).entries.is_empty();
        let content = if is_empty {
            self.welcome(palette, window, cx).into_any_element()
        } else {
            let state = self.chat.read(cx);
            let (entries, pending) = (state.entries.clone(), state.pending.clone());
            ScrollArea::vertical("chat-messages", &scroll)
                .scrollbar(SCROLLBAR_WIDTH)
                .flex()
                .flex_col()
                .items_center()
                .px(px(12.0))
                .py(px(14.0))
                .child(
                    div()
                        .described("chat-log", Role::Log, t("aiTitle"))
                        .announced()
                        .flex_none()
                        .w_full()
                        .max_w(px(MAX_WIDTH))
                        .text_size(px(messages::TEXT_SIZE))
                        .children(
                            entries
                                .iter()
                                .map(|entry| messages::render(entry, &self.chat, window, cx)),
                        )
                        .children(pending.map(|pending| messages::render_pending(&pending, cx))),
                )
                .into_any_element()
        };
        column()
            .child(content)
            .child(
                centered()
                    .text_center()
                    .text_size(px(10.0))
                    .text_color(palette.muted)
                    .child(label("chat-disclaimer", t("aiDisclaimer"))),
            )
            .child(self.compose(palette, window, cx))
    }

    fn welcome(
        &self,
        palette: &'static Palette,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Div {
        let prompts: Vec<_> = PROMPTS
            .iter()
            .map(|(label, prompt)| {
                prompt_button(label, window, cx)
                    .on_click(cx.listener(|view, _, window, cx| {
                        view.ask(&t(prompt), window, cx);
                    }))
                    .into_any_element()
            })
            .collect();
        div()
            .flex_1()
            .min_h_0()
            .flex()
            .flex_col()
            .items_center()
            .justify_center()
            .p(px(16.0))
            .child(icon(Icon::MessageCircle, 26.0).text_color(palette.accent_light))
            .child(
                heading("chat-welcome", t("aiWelcome"))
                    .mt(px(12.0))
                    .mb(px(18.0))
                    .text_size(px(16.0))
                    .font_weight(FontWeight::MEDIUM),
            )
            .child(
                div()
                    .flex()
                    .flex_wrap()
                    .justify_center()
                    .gap(px(7.0))
                    .max_w(px(460.0))
                    .children(prompts),
            )
    }

    fn compose(&self, palette: &'static Palette, window: &Window, cx: &mut Context<Self>) -> Div {
        let is_focused = self.input.focus_handle(cx).is_focused(window);
        let is_busy = self.chat.read(cx).is_busy();
        let is_empty = self.input.read(cx).value().trim().is_empty();
        let input = self.input.clone();
        let edge = if is_focused {
            mix(palette.muted, palette.accent_light, 0.65)
        } else {
            fade(palette.muted, 0.28)
        };
        let action = if is_busy {
            round_button("chat-stop", Icon::Square, t("aiStop"), false, palette).on_click(
                cx.listener(|view, _, window, cx| {
                    view.chat.update(cx, Chat::stop);
                    view.focus_input(window, cx);
                }),
            )
        } else {
            round_button("chat-send", Icon::ArrowUp, t("aiSend"), is_empty, palette)
                .on_click(cx.listener(|view, _, window, cx| view.send(window, cx)))
        };
        centered()
            .key_context(CONTEXT)
            .on_action(|_: &LeaveForward, window, cx| window.focus_next(cx))
            .on_action(|_: &LeaveBackward, window, cx| window.focus_prev(cx))
            .flex()
            .items_end()
            .gap(px(8.0))
            .px(px(9.0))
            .py(px(8.0))
            .rounded(px(10.0))
            .border_1()
            .border_color(edge)
            .bg(palette.panel)
            .cursor_text()
            .on_mouse_down(MouseButton::Left, move |_, window, cx| {
                input.update(cx, |input, cx| input.focus(window, cx));
            })
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .p(px(4.0))
                    .text_size(px(12.0))
                    .line_height(px(20.0))
                    .child(Textarea::new(&self.input)),
            )
            .child(action)
    }
}

impl Focusable for ChatView {
    fn focus_handle(&self, cx: &App) -> gpui::FocusHandle {
        self.input.focus_handle(cx)
    }
}

impl Render for ChatView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.follow_language(window, cx);
        let drawer = self
            .chat
            .read(cx)
            .is_history_open
            .then(|| history::render(&self.chat, &self.threads, window, cx));
        let page: AnyElement = match &self.form {
            Some(form) => column().child(form.clone()).into_any_element(),
            None => self.conversation(window, cx).into_any_element(),
        };
        div()
            .size_full()
            .flex()
            .flex_col()
            .child(self.header(window, cx))
            .child(
                div()
                    .flex_1()
                    .min_h_0()
                    .flex()
                    .gap(px(12.0))
                    .children(drawer)
                    .child(page),
            )
    }
}

fn column() -> Div {
    div()
        .flex_1()
        .min_w_0()
        .min_h_0()
        .flex()
        .flex_col()
        .px(px(2.0))
        .pb(px(6.0))
}

fn centered() -> Div {
    div()
        .flex_none()
        .self_center()
        .w_full()
        .max_w(px(MAX_WIDTH))
        .mt(px(6.0))
}

fn prompt_button(label: &'static str, window: &mut Window, cx: &mut App) -> Button {
    let palette = cx.palette();
    let hover = hover(&label.into(), window, cx);
    let fill = mix(palette.card, palette.accent, 0.1);
    let text = t(label);
    Button::new(label)
        .accessibility_id(label)
        .accessibility_label(text.clone())
        .px(px(11.0))
        .py(px(5.0))
        .rounded_full()
        .border_1()
        .border_color(mix(
            fade(palette.muted, 0.28),
            fade(palette.accent, 0.55),
            hover.progress,
        ))
        .bg(mix(fade(fill, 0.0), fill, hover.progress))
        .text_size(px(11.0))
        .line_height(relative(1.3))
        .font_weight(FontWeight::MEDIUM)
        .text_color(mix(palette.muted, palette.text, hover.progress))
        .cursor_pointer()
        .focus_visible(focus_ring(palette))
        .on_hover(hover.listener())
        .child(text)
}

fn round_button(
    id: &'static str,
    mark: Icon,
    label: String,
    is_disabled: bool,
    palette: &Palette,
) -> Button {
    let strength = if is_disabled { DISABLED_STRENGTH } else { 1.0 };
    Button::new(id)
        .accessibility_id(id)
        .accessibility_label(label.clone())
        .tooltip(tooltip(label))
        .disabled(is_disabled)
        .flex_none()
        .size(px(28.0))
        .rounded(px(7.0))
        .bg(mix(palette.panel, palette.accent, strength))
        .when(!is_disabled, |button| {
            button
                .cursor_pointer()
                .hover(|style| style.bg(palette.accent_light))
        })
        .focus_visible(focus_ring(palette))
        .child(icon(mark, 16.0).text_color(mix(palette.panel, WHITE, strength)))
}
