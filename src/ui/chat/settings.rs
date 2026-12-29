use std::time::Duration;

use gpui::{
    Animation, AnimationExt, App, AppContext, AsyncApp, Context, Div, Entity, Focusable,
    FontWeight, InteractiveElement, IntoElement, ParentElement, Render, ScrollHandle, SharedString,
    StatefulInteractiveElement, Styled, Subscription, Task, WeakEntity, Window, div,
    prelude::FluentBuilder, px, relative,
};
use gpui_base::{
    Button, Switch, SwitchThumb,
    input::{InputEvent, InputState},
};
use serde_json::{Value, json};

use super::{
    Chat,
    entry::Source,
    link::{Link, State},
    messages::source_link,
};
use crate::{
    ai::{Health, library},
    core::{
        error::Result,
        i18n::{t, t_with},
        js, runtime,
    },
    ui::{
        assets::Icon,
        components::{
            Disclosure, Dropdown, MenuItem, MenuSize, ScrollArea, focus_ring, hover, icon, named,
            soft_landing, text_button, text_field, tooltip,
        },
        theme::{ActiveTheme, Palette, WHITE, fade, mix},
    },
};

const WIDTH: f32 = 620.0;
const COLUMN_GAP: f32 = 14.0;
const COLUMN: f32 = (WIDTH - COLUMN_GAP) / 2.0;
const LABEL_HEIGHT: f32 = 15.0;
const CONTROL_HEIGHT: f32 = 34.0;
const CONTROL_PADDING: f32 = 11.0;
const SCROLLBAR_WIDTH: f32 = 6.0;
const ENDPOINT_HINT: &str = "https://api.openai.com/v1";
const PROVIDERS: [(&str, &str); 2] = [
    ("openai", "OpenAI compatible / 9router / Gemini"),
    ("ollama", "Ollama"),
];

const SWITCH_WIDTH: f32 = 36.0;
const SWITCH_HEIGHT: f32 = 20.0;
const THUMB: f32 = 14.0;
const THUMB_GAP: f32 = 2.0;
const SLIDE: Duration = Duration::from_millis(180);
const SPIN: Duration = Duration::from_millis(700);
const SPINNER_DOTS: usize = 8;

enum Status {
    Unknown,
    Testing,
    Passed { is_listed: bool, latency_ms: u64 },
    Failed(SharedString),
}

pub struct SettingsForm {
    chat: Entity<Chat>,
    is_custom: bool,
    provider: usize,
    endpoint: Entity<InputState>,
    model: Entity<InputState>,
    api_key: Entity<InputState>,
    has_api_key: bool,
    is_key_removed: bool,
    models: Vec<String>,
    status: Status,
    scroll: ScrollHandle,
    task: Option<Task<()>>,
    _edits: [Subscription; 3],
}

impl SettingsForm {
    pub fn new(chat: Entity<Chat>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let setup = chat.read(cx).backend.assistant.setup();
        let saved = |key: &str| js::text_or_empty(&setup.custom[key]);
        let mut input = |id: &'static str, label: &str, value: String| {
            cx.new(|cx| named(InputState::new(window, cx), id, t(label)).default_value(value))
        };
        let endpoint = input("chat-endpoint", "aiBaseUrl", saved("endpoint"));
        let model = input("chat-model", "aiModel", saved("model"));
        let api_key = input("chat-key", "aiApiKey", String::new());
        api_key.update(cx, |state, cx| state.set_masked(true, window, cx));
        let edits = [&endpoint, &model, &api_key]
            .map(|field| cx.subscribe_in(field, window, Self::follow_edit));
        let mut form = Self {
            chat,
            is_custom: setup.is_custom,
            provider: PROVIDERS
                .iter()
                .position(|(name, _)| setup.custom["provider"] == *name)
                .unwrap_or(0),
            endpoint,
            model,
            api_key,
            has_api_key: setup.has_api_key,
            is_key_removed: false,
            models: Vec::new(),
            status: Status::Unknown,
            scroll: ScrollHandle::new(),
            task: None,
            _edits: edits,
        };
        form.write_hints(window, cx);
        form
    }

    pub fn write_hints(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let key_hint = if self.is_key_removed {
            "aiKeyPendingRemoval"
        } else if self.has_api_key {
            "aiSavedKey"
        } else {
            "aiOptional"
        };
        for (field, hint) in [
            (&self.endpoint, ENDPOINT_HINT.to_owned()),
            (&self.model, t("aiModelPlaceholder")),
            (&self.api_key, t(key_hint)),
        ] {
            field.update(cx, |state, cx| state.set_placeholder(hint, window, cx));
        }
    }

    fn follow_edit(
        &mut self,
        _: &Entity<InputState>,
        event: &InputEvent,
        _: &mut Window,
        cx: &mut Context<Self>,
    ) {
        match event {
            InputEvent::Change => self.discard_test(cx),
            InputEvent::PressEnter { .. } => self.save(cx),
            InputEvent::Focus | InputEvent::Blur => cx.notify(),
        }
    }

    fn try_link(&self, link: Option<Link>, cx: &mut Context<Self>) {
        self.chat.update(cx, |chat, cx| {
            chat.trial = link;
            cx.notify();
        });
    }

    fn discard_test(&mut self, cx: &mut Context<Self>) {
        self.task = None;
        self.status = Status::Unknown;
        self.try_link(None, cx);
        cx.notify();
    }

    fn choose_mode(&mut self, is_custom: bool, cx: &mut Context<Self>) {
        self.is_custom = is_custom;
        self.discard_test(cx);
    }

    fn choose_provider(&mut self, provider: usize, cx: &mut Context<Self>) {
        self.provider = provider;
        self.discard_test(cx);
    }

    fn choose_model(&mut self, index: usize, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(model) = self.models.get(index).cloned() {
            self.model
                .update(cx, |state, cx| state.set_value(model, window, cx));
            self.discard_test(cx);
        }
    }

    fn remove_key(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.is_key_removed = true;
        self.api_key
            .update(cx, |state, cx| state.set_value("", window, cx));
        self.write_hints(window, cx);
        self.discard_test(cx);
    }

    fn configuration(&self, cx: &App) -> Value {
        if !self.is_custom {
            return json!({ "mode": "server" });
        }
        let text = |field: &Entity<InputState>| field.read(cx).value().trim().to_owned();
        let mut configuration = json!({
            "mode": "custom",
            "provider": PROVIDERS[self.provider].0,
            "endpoint": text(&self.endpoint),
            "model": text(&self.model),
            "clearKey": self.is_key_removed,
        });
        let api_key = self.api_key.read(cx).value();
        if !api_key.is_empty() {
            configuration["apiKey"] = api_key.to_string().into();
        }
        configuration
    }

    fn test(&mut self, cx: &mut Context<Self>) {
        self.status = Status::Testing;
        self.try_link(Some(Link::new(self.is_custom, State::Checking, "")), cx);
        let backend = self.chat.read(cx).backend.clone();
        let configuration = self.configuration(cx);
        self.task = Some(
            cx.spawn(async move |form: WeakEntity<Self>, cx: &mut AsyncApp| {
                let health =
                    runtime::run(
                        async move { backend.assistant.check(&configuration).await.map(Some) },
                    )
                    .await;
                let _ = form.update(cx, |form, cx| form.finish_test(health, cx));
            }),
        );
        cx.notify();
    }

    fn finish_test(&mut self, health: Result<Option<Health>>, cx: &mut Context<Self>) {
        self.task = None;
        self.try_link(Some(Link::of(self.is_custom, &health)), cx);
        self.status = match health {
            Ok(Some(health)) => {
                self.models = health.models;
                Status::Passed {
                    is_listed: health.is_listed,
                    latency_ms: health.latency_ms,
                }
            }
            Ok(None) => Status::Unknown,
            Err(error) => Status::Failed(error.to_string().into()),
        };
        cx.notify();
    }

    fn save(&mut self, cx: &mut Context<Self>) {
        self.task = None;
        let backend = &self.chat.read(cx).backend;
        match backend.assistant.configure(&self.configuration(cx)) {
            Ok(()) => self.chat.update(cx, Chat::configured),
            Err(error) => {
                self.status = Status::Failed(error.to_string().into());
                self.try_link(None, cx);
                cx.notify();
            }
        }
    }

    fn mode_field(&self, palette: &'static Palette, cx: &mut Context<Self>) -> Div {
        let form = cx.entity();
        let options = [t("aiDefaultServer"), t("aiCustom")];
        let chosen = usize::from(self.is_custom);
        let head = div()
            .flex()
            .items_center()
            .gap(px(6.0))
            .h(px(16.0))
            .mb(px(6.0))
            .child(t("aiConnection"))
            .child(server_note(palette));
        field(palette).child(head).child(select(
            "chat-mode",
            t("aiConnection"),
            &options,
            chosen,
            WIDTH,
            palette,
            move |index, _, cx| form.update(cx, |form, cx| form.choose_mode(index == 1, cx)),
        ))
    }

    fn custom_fields(
        &self,
        palette: &'static Palette,
        window: &Window,
        cx: &mut Context<Self>,
    ) -> Div {
        let row = || div().flex().gap(px(COLUMN_GAP));
        let column = || field(palette).w(px(COLUMN)).flex_none();
        let label = |key: &str| div().h(px(LABEL_HEIGHT)).mb(px(6.0)).child(t(key));
        let form = cx.entity();
        let providers = PROVIDERS.map(|(_, label)| label.to_owned());
        let provider = select(
            "chat-provider",
            t("aiProvider"),
            &providers,
            self.provider,
            COLUMN,
            palette,
            move |index, _, cx| form.update(cx, |form, cx| form.choose_provider(index, cx)),
        );
        let key_head = div()
            .flex()
            .items_center()
            .justify_between()
            .h(px(LABEL_HEIGHT))
            .mb(px(6.0))
            .child(t("aiApiKey"))
            .when(self.has_api_key && !self.is_key_removed, |head| {
                head.child(
                    text_button("chat-remove-key", t("aiDeleteKey"), palette)
                        .on_click(cx.listener(|form, _, window, cx| form.remove_key(window, cx))),
                )
            });
        div()
            .child(
                row()
                    .child(column().child(label("aiProvider")).child(provider))
                    .child(column().child(label("aiBaseUrl")).child(control(
                        &self.endpoint,
                        palette,
                        window,
                        cx,
                    ))),
            )
            .child(
                row()
                    .items_end()
                    .child(
                        column().child(label("aiModel")).child(
                            control(&self.model, palette, window, cx)
                                .children(self.model_menu(palette, cx)),
                        ),
                    )
                    .child(column().child(key_head).child(control(
                        &self.api_key,
                        palette,
                        window,
                        cx,
                    ))),
            )
    }

    fn model_menu(&self, palette: &'static Palette, cx: &mut Context<Self>) -> Option<Div> {
        if self.models.is_empty() {
            return None;
        }
        let current = self.model.read(cx).value();
        let items = self
            .models
            .iter()
            .map(|model| MenuItem::new(model.clone(), *model == current))
            .collect();
        let form = cx.entity();
        let menu = Dropdown::new(
            "chat-models",
            t("aiModel"),
            MenuSize::Field(COLUMN),
            palette.accent_light,
        )
        .items(items)
        .trigger(|_, palette| {
            div()
                .h(px(CONTROL_HEIGHT))
                .flex()
                .items_center()
                .pl(px(4.0))
                .pr(px(CONTROL_PADDING))
                .child(icon(Icon::ChevronDown, 14.0).text_color(palette.text))
        })
        .on_select(move |index, window, cx| {
            form.update(cx, |form, cx| form.choose_model(index, window, cx));
        });
        Some(div().flex_none().mr(px(-CONTROL_PADDING)).child(menu))
    }

    fn footer(
        &self,
        palette: &'static Palette,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Div {
        let is_testing = matches!(self.status, Status::Testing);
        let test = form_button("chat-test", t("aiTest"), false, is_testing, window, cx)
            .on_click(cx.listener(|form, _, _, cx| form.test(cx)));
        let save = form_button("chat-save", t("aiSave"), true, false, window, cx)
            .on_click(cx.listener(|form, _, _, cx| form.save(cx)));
        div()
            .flex()
            .items_center()
            .justify_between()
            .gap(px(12.0))
            .mt(px(10.0))
            .mb(px(4.0))
            .min_h(px(32.0))
            .child(self.status(palette, cx))
            .child(
                div()
                    .flex_none()
                    .flex()
                    .gap(px(8.0))
                    .child(test)
                    .child(save),
            )
    }

    fn status(&self, palette: &'static Palette, cx: &App) -> impl IntoElement {
        let (text, color): (SharedString, _) = match &self.status {
            Status::Unknown => (SharedString::default(), palette.muted),
            Status::Testing => (t("aiTesting").into(), palette.amber.text),
            Status::Passed {
                is_listed,
                latency_ms,
            } => {
                let (key, color) = if *is_listed {
                    ("aiConnectedPing", palette.green.text)
                } else {
                    ("aiUnlistedModelPing", palette.amber.text)
                };
                (t_with(key, &[("ms", &(*latency_ms).into())]).into(), color)
            }
            Status::Failed(error) => (error.clone(), palette.red.text),
        };
        div()
            .id("chat-settings-status")
            .role(gpui::Role::Status)
            .aria_label(text.clone())
            .flex_1()
            .min_w_0()
            .flex()
            .items_center()
            .gap(px(6.0))
            .text_size(px(11.0))
            .line_height(relative(1.4))
            .text_color(color)
            .children(
                matches!(self.status, Status::Testing).then(|| spinner(color, cx.reduce_motion())),
            )
            .child(div().min_w_0().line_clamp(2).child(text))
    }
}

impl Focusable for SettingsForm {
    fn focus_handle(&self, cx: &App) -> gpui::FocusHandle {
        self.endpoint.focus_handle(cx)
    }
}

impl Render for SettingsForm {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let palette = cx.palette();
        let is_shared = self.chat.read(cx).shares_records();
        let notice = t(if self.is_custom {
            "aiCustomNotice"
        } else {
            "aiServerNotice"
        });
        let sources = js::items(&library().sources)
            .iter()
            .map(Source::of)
            .enumerate()
            .map(|(index, source)| source_link(("chat-catalog".into(), index), &source, palette));
        ScrollArea::vertical("chat-settings", &self.scroll)
            .scrollbar(SCROLLBAR_WIDTH)
            .flex()
            .flex_col()
            .items_center()
            .pt(px(10.0))
            .px(px(18.0))
            .pb(px(14.0))
            .child(
                div()
                    .flex_none()
                    .w(px(WIDTH))
                    .child(self.mode_field(palette, cx))
                    .child(consent(&self.chat, is_shared, window, cx))
                    .when(is_shared, |form| form.child(note(notice, palette)))
                    .when(self.is_custom, |form| {
                        form.child(self.custom_fields(palette, window, cx))
                    })
                    .child(self.footer(palette, window, cx))
                    .child(
                        div()
                            .mt(px(10.0))
                            .pt(px(10.0))
                            .border_t_1()
                            .border_color(fade(palette.muted, 0.2))
                            .child(
                                Disclosure::new("chat-privacy", t("aiPrivacyTitle"))
                                    .flex()
                                    .flex_col()
                                    .items_start()
                                    .line_height(relative(1.6))
                                    .child(div().my(px(8.0)).child(t("aiPrivacy")))
                                    .children(sources),
                            ),
                    ),
            )
    }
}

fn field(palette: &Palette) -> Div {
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

fn control(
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

fn select(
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

fn server_note(palette: &Palette) -> impl IntoElement {
    let text = format!(
        "{}\n{}",
        t("aiServerWarningTitle"),
        t("aiServerWarningBody")
    );
    div()
        .id("chat-server-note")
        .role(gpui::Role::Note)
        .aria_label(text.clone())
        .opacity(0.72)
        .hover(|style| style.opacity(1.0))
        .tooltip(tooltip(text))
        .child(icon(Icon::CircleAlert, 15.0).text_color(palette.text))
}

fn note(text: String, palette: &Palette) -> Div {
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
        .child(div().flex_1().min_w_0().child(text))
}

fn consent(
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
    let progress = gpui_base::transition(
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
                    div()
                        .text_size(px(10.0))
                        .line_height(relative(1.45))
                        .text_color(palette.muted)
                        .child(t("aiConsentSub")),
                ),
        )
        .child(switch)
}

fn form_button(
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

fn spinner(color: gpui::Rgba, is_still: bool) -> impl IntoElement {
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
