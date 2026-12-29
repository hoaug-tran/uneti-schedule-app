use gpui::{App, Global, Hsla, Rgba, WindowAppearance};
use gpui_base::Theme as BaseTheme;

use crate::storage::settings::{Settings, THEME};

pub const TEXT_FONT: &str = "Segoe UI";
pub const BUTTON_FONT: &str = "Arial";

const CHANNEL_MAX: f32 = 255.0;
const SELECTION_ALPHA: f32 = 0.35;

const fn rgb(hex: u32) -> Rgba {
    Rgba {
        r: ((hex >> 16) & 0xff) as f32 / CHANNEL_MAX,
        g: ((hex >> 8) & 0xff) as f32 / CHANNEL_MAX,
        b: (hex & 0xff) as f32 / CHANNEL_MAX,
        a: 1.0,
    }
}

pub const WHITE: Rgba = rgb(0xffffff);
pub const BLACK: Rgba = rgb(0x000000);
pub const TRANSPARENT: Rgba = fade(BLACK, 0.0);

pub const fn fade(color: Rgba, alpha: f32) -> Rgba {
    Rgba {
        r: color.r,
        g: color.g,
        b: color.b,
        a: alpha,
    }
}

pub fn mix(from: Rgba, to: Rgba, progress: f32) -> Rgba {
    let blend = |from: f32, to: f32| from + (to - from) * progress;
    let alpha = blend(from.a, to.a);
    let channel = |from_channel: f32, to_channel: f32| {
        if alpha == 0.0 {
            return to_channel;
        }
        blend(from_channel * from.a, to_channel * to.a) / alpha
    };
    Rgba {
        r: channel(from.r, to.r),
        g: channel(from.g, to.g),
        b: channel(from.b, to.b),
        a: alpha,
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Tone {
    pub base: Rgba,
    pub text: Rgba,
}

impl Tone {
    pub const fn fill(self, alpha: f32) -> Rgba {
        fade(self.base, alpha)
    }
}

const fn tone(base: u32, text: u32) -> Tone {
    Tone {
        base: rgb(base),
        text: rgb(text),
    }
}

#[derive(Debug, PartialEq)]
pub struct Palette {
    pub is_dark: bool,
    pub background: Rgba,
    pub panel: Rgba,
    pub card: Rgba,
    pub card_hover: Rgba,
    pub text: Rgba,
    pub muted: Rgba,
    pub accent: Rgba,
    pub accent_light: Rgba,
    pub border: Rgba,
    pub control_border: Rgba,
    pub separator: Rgba,
    pub detail: Rgba,
    pub today_text: Rgba,
    pub ink: Rgba,
    pub highlight: Rgba,
    pub heading: Rgba,
    pub green: Tone,
    pub blue: Tone,
    pub amber: Tone,
    pub red: Tone,
    pub sky: Tone,
    pub indigo: Tone,
}

impl Palette {
    pub const fn tint(&self, alpha: f32) -> Rgba {
        fade(self.ink, alpha)
    }

    pub const fn pick<T: Copy>(&self, dark: T, light: T) -> T {
        if self.is_dark { dark } else { light }
    }
}

static DARK: Palette = Palette {
    is_dark: true,
    background: rgb(0x0f0f0f),
    panel: rgb(0x1a1a1a),
    card: rgb(0x252525),
    card_hover: rgb(0x303030),
    text: WHITE,
    muted: rgb(0x8b8b8b),
    accent: rgb(0x2563eb),
    accent_light: rgb(0x3b82f6),
    border: rgb(0x2a2a2a),
    control_border: rgb(0x3a3a3a),
    separator: rgb(0x4a4a4a),
    detail: rgb(0xb0b0b0),
    today_text: WHITE,
    ink: WHITE,
    highlight: rgb(0x93c5fd),
    heading: fade(BLACK, 0.2),
    green: tone(0x10b981, 0x34d399),
    blue: tone(0x3b82f6, 0x60a5fa),
    amber: tone(0xf59e0b, 0xfbbf24),
    red: tone(0xef4444, 0xf87171),
    sky: tone(0x0ea5e9, 0x38bdf8),
    indigo: tone(0x6366f1, 0xa5b4fc),
};

static LIGHT: Palette = Palette {
    is_dark: false,
    background: rgb(0xf5f5f7),
    panel: WHITE,
    card: WHITE,
    card_hover: rgb(0xf5f5f7),
    text: rgb(0x1d1d1f),
    muted: rgb(0x6e6e73),
    accent: rgb(0x0071e3),
    accent_light: rgb(0x0077ed),
    border: rgb(0x2a2a2a),
    control_border: rgb(0x3a3a3a),
    separator: rgb(0x4a4a4a),
    detail: rgb(0x6e6e73),
    today_text: rgb(0x0f172a),
    ink: BLACK,
    highlight: rgb(0x1d4ed8),
    heading: fade(BLACK, 0.03),
    green: tone(0x10b981, 0x047857),
    blue: tone(0x3b82f6, 0x1d4ed8),
    amber: tone(0xf59e0b, 0xb45309),
    red: tone(0xef4444, 0xb91c1c),
    sky: tone(0x0ea5e9, 0x0369a1),
    indigo: tone(0x6366f1, 0x4338ca),
};

pub mod accents {
    use super::{Rgba, rgb};

    pub const SUCCESS: Rgba = rgb(0x10b981);
    pub const INFO: Rgba = rgb(0x3b82f6);
    pub const WARNING: Rgba = rgb(0xf59e0b);
    pub const ERROR: Rgba = rgb(0xef4444);
    pub const LECTURE: Rgba = rgb(0x60a5fa);
    pub const LECTURE_FILL: Rgba = rgb(0x2563eb);
    pub const EXAM: Rgba = rgb(0xdc2626);
    pub const EXAM_EDGE: Rgba = rgb(0x16a34a);
    pub const EXAM_ROOM: Rgba = rgb(0xc2410c);
    pub const ONLINE: Rgba = rgb(0x22c55e);
    pub const UNSTABLE: Rgba = rgb(0xeab308);
    pub const UNKNOWN: Rgba = rgb(0x71717a);
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum ThemeMode {
    Light,
    #[default]
    Dark,
    System,
}

impl ThemeMode {
    fn parse(name: &str) -> Option<Self> {
        [Self::Light, Self::Dark, Self::System]
            .into_iter()
            .find(|mode| mode.name() == name)
    }

    fn name(self) -> &'static str {
        match self {
            Self::Light => "light",
            Self::Dark => "dark",
            Self::System => "system",
        }
    }

    fn next(self) -> Self {
        match self {
            Self::Light => Self::Dark,
            Self::Dark => Self::System,
            Self::System => Self::Light,
        }
    }

    fn palette(self, system: WindowAppearance) -> &'static Palette {
        let is_light = match self {
            Self::Light => true,
            Self::Dark => false,
            Self::System => {
                matches!(
                    system,
                    WindowAppearance::Light | WindowAppearance::VibrantLight
                )
            }
        };
        if is_light { &LIGHT } else { &DARK }
    }
}

struct Theme {
    mode: ThemeMode,
    palette: &'static Palette,
}

impl Global for Theme {}

pub trait ActiveTheme {
    fn palette(&self) -> &'static Palette;
    fn theme_mode(&self) -> ThemeMode;
}

impl ActiveTheme for App {
    fn palette(&self) -> &'static Palette {
        self.try_global::<Theme>()
            .map_or(&DARK, |theme| theme.palette)
    }

    fn theme_mode(&self) -> ThemeMode {
        self.try_global::<Theme>()
            .map_or_else(ThemeMode::default, |theme| theme.mode)
    }
}

pub fn load(settings: &Settings, cx: &mut App) {
    let mode = settings.get(THEME).as_str().and_then(ThemeMode::parse);
    apply(mode.unwrap_or_default(), cx);
}

pub fn cycle(settings: &Settings, cx: &mut App) -> crate::core::error::Result<()> {
    let mode = cx.theme_mode().next();
    apply(mode, cx);
    settings.set(THEME, mode.name())
}

pub fn follow_system(cx: &mut App) {
    apply(cx.theme_mode(), cx);
}

fn apply(mode: ThemeMode, cx: &mut App) {
    let palette = mode.palette(cx.window_appearance());
    cx.set_global(Theme { mode, palette });
    let colors = &mut BaseTheme::global_mut(cx).tokens.colors;
    colors.foreground = palette.text.into();
    colors.muted_foreground = palette.muted.into();
    colors.selection = Hsla::from(palette.accent_light).opacity(SELECTION_ALPHA);
    cx.refresh_windows();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cycles_through_every_mode() {
        let mut mode = ThemeMode::Light;
        for expected in [ThemeMode::Dark, ThemeMode::System, ThemeMode::Light] {
            mode = mode.next();
            assert_eq!(mode, expected);
            assert_eq!(ThemeMode::parse(mode.name()), Some(mode));
        }
        assert_eq!(ThemeMode::parse("blue"), None);
    }

    #[test]
    fn system_mode_follows_windows() {
        let is_dark = |mode: ThemeMode, system| mode.palette(system).is_dark;
        assert!(is_dark(ThemeMode::System, WindowAppearance::Dark));
        assert!(!is_dark(ThemeMode::System, WindowAppearance::Light));
        assert!(!is_dark(ThemeMode::Light, WindowAppearance::Dark));
        assert!(is_dark(ThemeMode::Dark, WindowAppearance::Light));
    }

    #[test]
    fn mixes_colours_without_dark_edges() {
        assert_eq!(mix(BLACK, WHITE, 0.0), BLACK);
        assert_eq!(mix(BLACK, WHITE, 1.0), WHITE);
        let half = mix(TRANSPARENT, WHITE, 0.5);
        assert_eq!((half.r, half.a), (1.0, 0.5));
    }
}
