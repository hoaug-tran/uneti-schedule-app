use std::time::Duration;

use gpui::{
    Animation, AnimationExt, AnyElement, App, Entity, FontWeight, InteractiveElement, IntoElement,
    ParentElement, Rgba, SharedString, StatefulInteractiveElement, Styled, Window, div, px,
    relative,
};
use gpui_base::Button;

use super::Chat;
use crate::{
    ai::Health,
    core::{error::Result, i18n::t},
    ui::{
        components::{TAG_RADIUS, focus_ring, hover, tooltip},
        theme::{ActiveTheme, Palette, accents, fade, mix},
    },
};

const DOT: f32 = 7.0;
const HALO: f32 = 2.0;
const HALO_ALPHA: f32 = 0.25;
const BEAT: Duration = Duration::from_millis(1100);
const BEAT_FADE: f32 = 0.55;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum State {
    #[default]
    Idle,
    Checking,
    Ready,
    Degraded,
    Failed,
}

impl State {
    fn description(self) -> &'static str {
        match self {
            Self::Idle => "aiStateIdle",
            Self::Checking => "aiStateChecking",
            Self::Ready => "aiStateReady",
            Self::Degraded => "aiStateDegraded",
            Self::Failed => "aiStateError",
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Idle => "aiStateIdleShort",
            Self::Checking => "aiStateCheckingShort",
            Self::Ready => "aiStateReadyShort",
            Self::Degraded => "aiStateDegradedShort",
            Self::Failed => "aiStateErrorShort",
        }
    }

    fn color(self) -> Rgba {
        match self {
            Self::Idle => accents::UNKNOWN,
            Self::Checking | Self::Degraded => accents::UNSTABLE,
            Self::Ready => accents::ONLINE,
            Self::Failed => accents::ERROR,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Link {
    pub is_custom: bool,
    pub state: State,
    pub detail: SharedString,
}

impl Link {
    pub fn new(is_custom: bool, state: State, detail: impl Into<SharedString>) -> Self {
        Self {
            is_custom,
            state,
            detail: detail.into(),
        }
    }

    pub fn of(is_custom: bool, health: &Result<Option<Health>>) -> Self {
        match health {
            Ok(None) => Self::new(is_custom, State::Idle, ""),
            Ok(Some(health)) => {
                let state = if health.is_degraded() {
                    State::Degraded
                } else {
                    State::Ready
                };
                let detail = format!("{} ({}ms)", health.model, health.latency_ms);
                Self::new(is_custom, state, detail)
            }
            Err(error) => Self::new(is_custom, State::Failed, error.to_string()),
        }
    }

    fn owner(&self) -> &'static str {
        if self.is_custom {
            "aiCustom"
        } else {
            "aiServer"
        }
    }

    fn description(&self) -> String {
        let state = t(self.state.description());
        if self.detail.is_empty() {
            state
        } else {
            format!("{state} - {}", self.detail)
        }
    }
}

pub fn pill(chat: &Entity<Chat>, link: &Link, window: &mut Window, cx: &mut App) -> Button {
    const ID: &str = "chat-connection";
    let palette = cx.palette();
    let hover = hover(&ID.into(), window, cx);
    let owner = t(link.owner());
    let description = link.description();
    let status_color = if link.state == State::Failed {
        palette.red.text
    } else {
        mix(palette.muted, palette.text, hover.progress)
    };
    let edge =
        |rest: f32, hovered: f32| fade(palette.muted, rest + (hovered - rest) * hover.progress);
    let chat = chat.clone();
    Button::new(ID)
        .accessibility_id(ID)
        .accessibility_label(format!("{owner}: {description}"))
        .tooltip(tooltip(description))
        .flex_none()
        .gap(px(6.0))
        .h(px(22.0))
        .px(px(8.0))
        .rounded(px(TAG_RADIUS))
        .border_1()
        .border_color(edge(0.2, 0.4))
        .bg(fade(palette.card, 0.7))
        .text_size(px(11.0))
        .line_height(relative(1.0))
        .font_weight(FontWeight::MEDIUM)
        .text_color(mix(palette.muted, palette.text, hover.progress))
        .cursor_pointer()
        .focus_visible(focus_ring(palette))
        .on_hover(hover.listener())
        .on_click(move |_, _, cx| chat.update(cx, Chat::open_settings))
        .child(dot(link.state, palette, cx))
        .child(owner)
        .child(
            div()
                .pl(px(6.0))
                .border_l_1()
                .border_color(fade(palette.muted, 0.35))
                .text_color(status_color)
                .child(t(link.state.name())),
        )
}

fn dot(state: State, palette: &Palette, cx: &App) -> AnyElement {
    let color = state.color();
    let dot = div().flex_none().size(px(DOT)).rounded_full().bg(color);
    match state {
        State::Idle => dot.into_any_element(),
        State::Checking if cx.reduce_motion() => dot.into_any_element(),
        State::Checking => dot
            .with_animation(
                "chat-heartbeat",
                Animation::new(BEAT).repeat(),
                |dot, time| {
                    let depth = (time * std::f32::consts::PI).sin();
                    dot.opacity(1.0 - BEAT_FADE * depth)
                },
            )
            .into_any_element(),
        State::Ready | State::Degraded | State::Failed => div()
            .flex_none()
            .m(px(-HALO))
            .p(px(HALO))
            .rounded_full()
            .bg(mix(palette.card, color, HALO_ALPHA))
            .child(dot)
            .into_any_element(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::error::Error;

    fn health(is_listed: bool, latency_ms: u64) -> Result<Option<Health>> {
        Ok(Some(Health {
            model: "qwen".into(),
            models: Vec::new(),
            is_listed,
            latency_ms,
        }))
    }

    #[test]
    fn describes_how_the_server_answers() {
        let state = |health| Link::of(false, &health).state;
        assert_eq!(state(Ok(None)), State::Idle);
        assert_eq!(state(health(true, 120)), State::Ready);
        assert_eq!(state(health(false, 120)), State::Degraded);
        assert_eq!(state(health(true, 9000)), State::Degraded);
        let failed = Link::of(true, &Err(Error::new("timeout")));
        assert_eq!(failed, Link::new(true, State::Failed, "timeout"));
        assert_eq!(Link::of(false, &health(true, 120)).detail, "qwen (120ms)");
    }
}
