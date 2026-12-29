use std::{rc::Rc, time::Duration};

use gpui::{
    AnyElement, App, AsyncApp, BoxShadow, Context, CursorStyle, FontWeight, InteractiveElement,
    IntoElement, ParentElement, Render, Rgba, Role, SharedString, StatefulInteractiveElement,
    Styled, Task, WeakEntity, Window, div, point, prelude::FluentBuilder, px, relative,
};
use gpui_base::{Presence, transition};

use super::{
    assets::Icon,
    components::{Announced, Spoken, icon, soft_landing},
    theme::{ActiveTheme, BLACK, Palette, WHITE, accents, fade},
};
use crate::{app::backend::Progress, core::i18n::t};

pub const SHORT: Duration = Duration::from_secs(3);
pub const NORMAL: Duration = Duration::from_millis(3500);
pub const LONG: Duration = Duration::from_secs(4);

const MOVE: Duration = Duration::from_millis(300);
const SLIDE: f32 = 30.0;
const EDGE_WIDTH: f32 = 3.0;
const MAX_WIDTH: f32 = 500.0;
const BYTES_PER_MB: f64 = 1024.0 * 1024.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Slot {
    Action,
    LoginRequired,
    Network,
    Update,
}

impl Slot {
    fn name(self) -> &'static str {
        match self {
            Self::Action => "action-toast",
            Self::LoginRequired => "login-toast",
            Self::Network => "network-toast",
            Self::Update => "update-toast",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Info,
    Success,
    Warning,
    Error,
}

impl Kind {
    fn color(self) -> Rgba {
        match self {
            Self::Info => accents::INFO,
            Self::Success => accents::SUCCESS,
            Self::Warning => accents::WARNING,
            Self::Error => accents::ERROR,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum Content {
    Text(SharedString),
    Strong(SharedString),
    Download(Progress),
}

impl Content {
    fn summary(&self) -> SharedString {
        match self {
            Self::Text(text) | Self::Strong(text) => text.clone(),
            Self::Download(_) => t("updateDownloading").into(),
        }
    }
}

type Action = Rc<dyn Fn(&mut App)>;

#[derive(Clone)]
pub struct Toast {
    slot: Slot,
    kind: Kind,
    content: Content,
    duration: Option<Duration>,
    action: Option<Action>,
}

impl Toast {
    pub fn new(slot: Slot, kind: Kind, content: Content) -> Self {
        Self {
            slot,
            kind,
            content,
            duration: None,
            action: None,
        }
    }

    pub fn text(slot: Slot, kind: Kind, text: impl Into<SharedString>) -> Self {
        Self::new(slot, kind, Content::Text(text.into()))
    }

    pub fn lasting(mut self, duration: Duration) -> Self {
        self.duration = Some(duration);
        self
    }

    pub fn on_click(mut self, action: impl Fn(&mut App) + 'static) -> Self {
        self.action = Some(Rc::new(action));
        self
    }

    fn role(&self) -> Role {
        if self.action.is_some() {
            Role::Button
        } else {
            Role::Alert
        }
    }

    fn is_clickable(&self) -> bool {
        self.duration.is_some() || self.action.is_some()
    }
}

struct Shown {
    toast: Toast,
    is_leaving: bool,
    _timer: Option<Task<()>>,
}

#[derive(Default)]
pub struct Toasts {
    shown: Vec<Shown>,
}

impl Toasts {
    pub fn show(&mut self, toast: Toast, cx: &mut Context<Self>) {
        let slot = toast.slot;
        let timer = toast
            .duration
            .map(|duration| Self::after(duration, cx, move |toasts, cx| toasts.hide(slot, cx)));
        let shown = Shown {
            toast,
            is_leaving: false,
            _timer: timer,
        };
        match self.shown.iter_mut().find(|shown| shown.toast.slot == slot) {
            Some(existing) => *existing = shown,
            None => self.shown.push(shown),
        }
        cx.notify();
    }

    pub fn hide(&mut self, slot: Slot, cx: &mut Context<Self>) {
        let Some(shown) = self.shown.iter_mut().find(|shown| shown.toast.slot == slot) else {
            return;
        };
        shown.is_leaving = true;
        shown._timer = Some(Self::after(MOVE, cx, move |toasts, cx| {
            toasts.shown.retain(|shown| shown.toast.slot != slot);
            cx.notify();
        }));
        cx.notify();
    }

    fn after(
        duration: Duration,
        cx: &Context<Self>,
        action: impl FnOnce(&mut Self, &mut Context<Self>) + 'static,
    ) -> Task<()> {
        cx.spawn(async move |toasts: WeakEntity<Self>, cx: &mut AsyncApp| {
            cx.background_executor().timer(duration).await;
            let _ = toasts.update(cx, action);
        })
    }

    #[cfg(test)]
    pub fn visible(&self) -> Vec<(Slot, Content)> {
        self.shown
            .iter()
            .filter(|shown| !shown.is_leaving)
            .map(|shown| (shown.toast.slot, shown.toast.content.clone()))
            .collect()
    }

    fn render_toast(
        shown: &Shown,
        palette: &'static Palette,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> AnyElement {
        let toast = shown.toast.clone();
        let slot = toast.slot;
        let presence = Presence::new(slot.name(), !shown.is_leaving)
            .transition(soft_landing(MOVE))
            .sample(window, cx);
        let is_clickable = toast.is_clickable();
        let shadow = BoxShadow {
            color: fade(BLACK, 0.3).into(),
            offset: point(px(0.0), px(4.0)),
            blur_radius: px(12.0),
            spread_radius: px(0.0),
            inset: false,
        };
        div()
            .described(slot.name(), toast.role(), toast.content.summary())
            .accessibility_id(slot.name())
            .announced()
            .relative()
            .left(px((1.0 - presence.progress) * SLIDE))
            .opacity(presence.progress)
            .flex_none()
            .max_w(px(MAX_WIDTH))
            .min_w(px(200.0))
            .pl(px(EDGE_WIDTH))
            .rounded(px(8.0))
            .bg(toast.kind.color())
            .shadow(vec![shadow])
            .occlude()
            .cursor(if is_clickable {
                CursorStyle::PointingHand
            } else {
                CursorStyle::Arrow
            })
            .when(is_clickable, |element| {
                element.on_click(cx.listener(move |toasts, _, _, cx| {
                    toasts.hide(slot, cx);
                    if let Some(action) = toast.action.clone() {
                        cx.defer(move |cx| action(cx));
                    }
                }))
            })
            .child(
                div()
                    .px(px(14.0))
                    .py(px(10.0))
                    .rounded(px(8.0))
                    .border_1()
                    .border_l_0()
                    .border_color(palette.border)
                    .bg(palette.card)
                    .text_color(palette.text)
                    .text_size(px(13.0))
                    .child(render_content(&shown.toast.content, palette, window, cx)),
            )
            .into_any_element()
    }
}

impl Render for Toasts {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let palette = cx.palette();
        let toasts: Vec<_> = self
            .shown
            .iter()
            .map(|shown| Self::render_toast(shown, palette, window, cx))
            .collect();
        div()
            .absolute()
            .right(px(14.0))
            .bottom(px(50.0))
            .flex()
            .flex_col()
            .items_end()
            .gap(px(8.0))
            .children(toasts)
    }
}

fn render_content(
    content: &Content,
    palette: &Palette,
    window: &mut Window,
    cx: &mut App,
) -> AnyElement {
    match content {
        Content::Text(text) => text.clone().into_any_element(),
        Content::Strong(text) => div()
            .font_weight(FontWeight::BOLD)
            .child(text.clone())
            .into_any_element(),
        Content::Download(progress) => render_download(progress, palette, window, cx),
    }
}

fn megabytes(bytes: f64) -> f64 {
    bytes / BYTES_PER_MB
}

fn render_download(
    progress: &Progress,
    palette: &Palette,
    window: &mut Window,
    cx: &mut App,
) -> AnyElement {
    let ratio = progress.ratio();
    let filled = transition("download-bar", ratio, soft_landing(MOVE), window, cx);
    let row = || div().flex().items_center().justify_between();
    div()
        .flex()
        .flex_col()
        .gap(px(4.0))
        .min_w(px(200.0))
        .child(
            row()
                .gap(px(12.0))
                .child(
                    div()
                        .flex()
                        .items_center()
                        .gap(px(4.0))
                        .child(icon(Icon::Download, 13.0).text_color(palette.text))
                        .child(t("updateDownloading")),
                )
                .child(
                    div()
                        .font_weight(FontWeight::BOLD)
                        .child(format!("{:.0}%", ratio * 100.0)),
                ),
        )
        .child(
            div()
                .described(
                    "download-progress",
                    Role::ProgressIndicator,
                    t("updateDownloading"),
                )
                .aria_numeric_value(f64::from(ratio * 100.0).round())
                .h(px(5.0))
                .rounded(px(4.0))
                .overflow_hidden()
                .bg(palette.tint(0.25))
                .child(
                    div()
                        .h_full()
                        .w(relative(filled))
                        .rounded(px(4.0))
                        .bg(palette.pick(WHITE, palette.accent)),
                ),
        )
        .child(
            row()
                .text_size(px(11.0))
                .opacity(0.85)
                .child(format!(
                    "{:.1} / {:.1} MB",
                    megabytes(progress.transferred as f64),
                    megabytes(progress.total as f64),
                ))
                .child(format!("{:.2} MB/s", megabytes(progress.bytes_per_second))),
        )
        .into_any_element()
}

#[cfg(test)]
mod tests {
    use gpui::{AppContext, TestAppContext};

    use super::*;

    fn text(slot: Slot, text: &'static str) -> Toast {
        Toast::text(slot, Kind::Info, text)
    }

    #[gpui::test]
    fn a_new_message_replaces_the_one_in_its_slot(cx: &mut TestAppContext) {
        let toasts = cx.new(|_| Toasts::default());
        toasts.update(cx, |toasts, cx| {
            toasts.show(text(Slot::Action, "one"), cx);
            toasts.show(text(Slot::Network, "offline"), cx);
            toasts.show(text(Slot::Action, "two"), cx);
        });
        let visible = toasts.read_with(cx, |toasts, _| toasts.visible());
        assert_eq!(
            visible,
            [
                (Slot::Action, Content::Text("two".into())),
                (Slot::Network, Content::Text("offline".into())),
            ]
        );
    }

    #[gpui::test]
    fn only_timed_messages_disappear(cx: &mut TestAppContext) {
        let toasts = cx.new(|_| Toasts::default());
        toasts.update(cx, |toasts, cx| {
            toasts.show(text(Slot::Action, "saved").lasting(SHORT), cx);
            toasts.show(text(Slot::Network, "offline"), cx);
        });
        cx.executor().advance_clock(SHORT + MOVE * 2);
        cx.run_until_parked();
        let visible = toasts.read_with(cx, |toasts, _| toasts.visible());
        assert_eq!(visible, [(Slot::Network, Content::Text("offline".into()))]);
    }
}
