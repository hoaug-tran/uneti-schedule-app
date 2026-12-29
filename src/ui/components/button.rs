use std::rc::Rc;

use gpui::{
    App, BoxShadow, ClickEvent, ElementId, FontWeight, InteractiveElement, IntoElement,
    ParentElement, Pixels, RenderOnce, Rgba, SharedString, StatefulInteractiveElement,
    StyleRefinement, Styled, Window, point, prelude::FluentBuilder, px,
};
use gpui_base::Button;

use super::{hover, icon, tooltip};
use crate::ui::{
    assets::Icon,
    theme::{ActiveTheme, BUTTON_FONT, Palette, WHITE, fade, mix},
};

const HEIGHT: f32 = 28.0;
const PRIMARY_HEIGHT: f32 = 30.0;
const SQUARE_WIDTH: f32 = 32.0;
const GHOST_EDGE: f32 = 0.3;
const ENGAGED_FILL: f32 = 0.12;
const PRESSED_OPACITY: f32 = 0.9;
const DISABLED_BORDER_ALPHA: f32 = 0.3;
const FOCUS_GAP: f32 = 2.0;
const FOCUS_WIDTH: f32 = 2.0;

type ClickHandler = Rc<dyn Fn(&ClickEvent, &mut Window, &mut App)>;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Look {
    #[default]
    Standard,
    Active,
    Engaged,
    Ghost {
        is_active: bool,
    },
    Primary,
}

struct Colors {
    background: Rgba,
    border: Rgba,
    text: Rgba,
}

impl Look {
    fn colors(self, palette: &Palette) -> (Colors, Colors) {
        let hovered = Colors {
            background: palette.card_hover,
            border: palette.accent,
            text: palette.accent_light,
        };
        let filled = |background| Colors {
            background,
            border: palette.accent_light,
            text: WHITE,
        };
        match self {
            Self::Standard => (
                Colors {
                    background: palette.card,
                    border: palette.control_border,
                    text: palette.text,
                },
                hovered,
            ),
            Self::Active => (
                Colors {
                    background: palette.accent,
                    border: palette.control_border,
                    text: WHITE,
                },
                hovered,
            ),
            Self::Engaged => (
                Colors {
                    background: mix(palette.card, palette.accent, ENGAGED_FILL),
                    border: palette.accent,
                    text: palette.accent_light,
                },
                hovered,
            ),
            Self::Ghost { is_active } => {
                let raised = || Colors {
                    background: palette.card,
                    border: fade(palette.muted, GHOST_EDGE),
                    text: palette.text,
                };
                let flat = Colors {
                    background: fade(palette.card, 0.0),
                    border: fade(palette.muted, 0.0),
                    text: palette.text,
                };
                (if is_active { raised() } else { flat }, raised())
            }
            Self::Primary => (filled(palette.accent), filled(palette.accent_light)),
        }
    }
}

pub fn focus_shadow(palette: &Palette) -> Vec<BoxShadow> {
    let ring = |color: Rgba, spread: f32| BoxShadow {
        color: color.into(),
        offset: point(px(0.0), px(0.0)),
        blur_radius: px(0.0),
        spread_radius: px(spread),
        inset: false,
    };
    vec![
        ring(palette.text, FOCUS_GAP + FOCUS_WIDTH),
        ring(palette.background, FOCUS_GAP),
    ]
}

pub fn focus_ring(palette: &Palette) -> impl FnOnce(StyleRefinement) -> StyleRefinement + use<> {
    let shadow = focus_shadow(palette);
    move |style| style.shadow(shadow)
}

#[derive(IntoElement)]
pub struct ActionButton {
    id: ElementId,
    label: Option<SharedString>,
    hint: Option<SharedString>,
    leading: Option<Icon>,
    trailing: Option<Icon>,
    icon_size: Pixels,
    look: Look,
    is_emphasized: bool,
    is_disabled: bool,
    on_click: Option<ClickHandler>,
}

impl ActionButton {
    fn new(id: impl Into<ElementId>) -> Self {
        Self {
            id: id.into(),
            label: None,
            hint: None,
            leading: None,
            trailing: None,
            icon_size: px(14.0),
            look: Look::default(),
            is_emphasized: false,
            is_disabled: false,
            on_click: None,
        }
    }

    pub fn text(id: impl Into<ElementId>, label: impl Into<SharedString>) -> Self {
        let mut button = Self::new(id);
        button.label = Some(label.into());
        button
    }

    pub fn square(id: impl Into<ElementId>, icon: Icon, hint: impl Into<SharedString>) -> Self {
        let mut button = Self::new(id).leading(icon).hint(hint);
        button.icon_size = px(15.0);
        button
    }

    pub fn ghost(id: impl Into<ElementId>, icon: Icon, hint: impl Into<SharedString>) -> Self {
        let mut button = Self::new(id)
            .leading(icon)
            .hint(hint)
            .look(Look::Ghost { is_active: false });
        button.icon_size = px(16.0);
        button
    }

    pub fn hint(mut self, hint: impl Into<SharedString>) -> Self {
        self.hint = Some(hint.into());
        self
    }

    pub fn leading(mut self, icon: Icon) -> Self {
        self.leading = Some(icon);
        self
    }

    pub fn trailing(mut self, icon: Icon) -> Self {
        self.trailing = Some(icon);
        self
    }

    pub fn look(mut self, look: Look) -> Self {
        self.look = look;
        self
    }

    pub fn emphasized(mut self) -> Self {
        self.is_emphasized = true;
        self
    }

    pub fn disabled(mut self, is_disabled: bool) -> Self {
        self.is_disabled = is_disabled;
        self
    }

    pub fn on_click(
        mut self,
        handler: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
    ) -> Self {
        self.on_click = Some(Rc::new(handler));
        self
    }
}

impl RenderOnce for ActionButton {
    fn render(self, window: &mut Window, cx: &mut App) -> impl IntoElement {
        let palette = cx.palette();
        let hover = hover(&self.id, window, cx);
        let (rest, hovered) = self.look.colors(palette);
        let blend = |from, to| mix(from, to, hover.progress);
        let (background, border, text) = if self.is_disabled {
            let border = fade(palette.muted, DISABLED_BORDER_ALPHA);
            (palette.card, border, palette.muted)
        } else {
            (
                blend(rest.background, hovered.background),
                blend(rest.border, hovered.border),
                blend(rest.text, hovered.text),
            )
        };
        let is_primary = self.look == Look::Primary;
        let square_width = match self.look {
            Look::Ghost { .. } => HEIGHT,
            _ => SQUARE_WIDTH,
        };
        let icon_color = if self.is_emphasized {
            blend(palette.muted, hovered.text)
        } else {
            text
        };
        let icon_of = |name: Icon| icon(name, self.icon_size.into()).text_color(icon_color);
        let name = self.label.clone().or_else(|| self.hint.clone());
        let author_id = self.id.to_string();

        Button::new(self.id)
            .accessibility_id(author_id)
            .disabled(self.is_disabled)
            .flex_none()
            .h(px(if is_primary { PRIMARY_HEIGHT } else { HEIGHT }))
            .map(|button| match (&self.label, is_primary) {
                (None, _) => button.w(px(square_width)),
                (Some(_), true) => button.px(px(16.0)),
                (Some(_), false) => button.px(px(10.0)),
            })
            .gap(px(4.0))
            .rounded(px(6.0))
            .border_1()
            .border_color(border)
            .bg(background)
            .text_color(text)
            .font_family(BUTTON_FONT)
            .font_weight(FontWeight::MEDIUM)
            .text_size(px(12.0))
            .when(self.is_emphasized, |button| {
                button
                    .gap(px(5.0))
                    .px(px(8.0))
                    .text_size(px(11.0))
                    .font_weight(FontWeight::BOLD)
            })
            .whitespace_nowrap()
            .cursor_pointer()
            .active(|style| style.opacity(PRESSED_OPACITY))
            .focus_visible(focus_ring(palette))
            .on_hover(hover.listener())
            .when_some(name, Button::accessibility_label)
            .when_some(self.hint, |button, hint| button.tooltip(tooltip(hint)))
            .when_some(self.on_click, |button, handler| {
                button.on_click(move |event, window, cx| handler(event, window, cx))
            })
            .children(self.leading.map(icon_of))
            .children(self.label)
            .children(self.trailing.map(icon_of))
    }
}
