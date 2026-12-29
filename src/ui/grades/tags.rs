use gpui::{Div, FontWeight, InteractiveElement, SharedString, Stateful, Styled, px, relative};

use super::transcript::Resolution;
use crate::{
    core::i18n::t,
    ui::{
        components::tag,
        theme::{Palette, Tone},
    },
};

const DETAIL_HEIGHT: f32 = 22.0;
const ROW_GRADE_WIDTH: f32 = 68.0;
const ROW_BADGE_WIDTH: f32 = 86.0;
const DETAIL_GRADE_WIDTH: f32 = 72.0;
const DETAIL_BADGE_WIDTH: f32 = 108.0;
const ATTEMPT_WIDTH: f32 = 138.0;
const HEALTH_WIDTH: f32 = 178.0;
const BADGE_LINE_HEIGHT: f32 = 1.5;

impl Resolution {
    fn tone(self, palette: &Palette) -> Option<Tone> {
        match self {
            Self::Improved => Some(palette.blue),
            Self::Retaken | Self::Retaking => Some(palette.amber),
            Self::Improving => Some(palette.sky),
            Self::Failed => Some(palette.red),
            Self::Passed => Some(palette.green),
            Self::Pending => Some(palette.indigo),
            Self::Excluded => None,
        }
    }
}

pub fn letter_tone(letter: &str, palette: &Palette) -> Option<Tone> {
    match letter.trim().chars().next()?.to_ascii_uppercase() {
        'A' => Some(palette.green),
        'B' => Some(palette.blue),
        'C' => Some(palette.amber),
        'D' | 'F' => Some(palette.red),
        _ => None,
    }
}

fn detail_size(tag: Div) -> Div {
    tag.h(px(DETAIL_HEIGHT))
        .px(px(8.0))
        .rounded(px(5.0))
        .text_size(px(11.0))
        .line_height(relative(1.0))
        .font_weight(FontWeight::BOLD)
}

fn badge_size(tag: Div) -> Div {
    tag.min_w(px(ROW_BADGE_WIDTH))
        .px(px(6.0))
        .py(px(1.0))
        .rounded(px(4.0))
        .text_size(px(10.0))
        .line_height(relative(BADGE_LINE_HEIGHT))
        .font_weight(FontWeight::SEMIBOLD)
}

pub fn row_badge(key: &SharedString, resolution: Resolution, palette: &Palette) -> Stateful<Div> {
    badge_size(tag(resolution.label(), resolution.tone(palette), palette))
        .id(SharedString::from(format!("badge-{key}")))
}

pub fn detail_badge(resolution: Resolution, palette: &Palette) -> Div {
    detail_tag(resolution.label(), resolution.tone(palette), palette).min_w(px(DETAIL_BADGE_WIDTH))
}

pub fn attempt_tag(label: String, tone: Option<Tone>, palette: &Palette) -> Div {
    detail_tag(label, tone, palette).min_w(px(ATTEMPT_WIDTH))
}

fn detail_tag(label: impl Into<SharedString>, tone: Option<Tone>, palette: &Palette) -> Div {
    detail_size(tag(label, tone, palette))
}

pub fn row_grade(letter: &SharedString, palette: &Palette) -> Div {
    tag(letter.clone(), letter_tone(letter, palette), palette)
        .min_w(px(ROW_GRADE_WIDTH))
        .px(px(8.0))
        .py(px(2.0))
        .rounded(px(4.0))
        .text_size(px(12.0))
        .font_weight(FontWeight::BOLD)
}

pub fn detail_grade(letter: &str, palette: &Palette) -> Div {
    detail_tag(letter.to_owned(), letter_tone(letter, palette), palette)
        .min_w(px(DETAIL_GRADE_WIDTH))
}

pub fn row_pending(palette: &Palette) -> Div {
    small_tag(t("gpaTagPendingLetter"), Some(palette.blue), palette).min_w(px(ROW_GRADE_WIDTH))
}

pub fn detail_pending(palette: &Palette) -> Div {
    detail_tag(t("gpaTagPendingLetter"), Some(palette.blue), palette).min_w(px(DETAIL_GRADE_WIDTH))
}

pub fn not_counted(palette: &Palette) -> Div {
    small_tag(t("gpaTagNoGpa"), None, palette)
}

fn small_tag(label: String, tone: Option<Tone>, palette: &Palette) -> Div {
    tag(label, tone, palette)
        .px(px(6.0))
        .py(px(2.0))
        .rounded(px(4.0))
        .text_size(px(11.0))
        .font_weight(FontWeight::MEDIUM)
}

pub fn health_pill(label: String, tone: Option<Tone>, palette: &Palette) -> Div {
    small_tag(label, tone, palette)
        .min_w(px(HEALTH_WIDTH))
        .px(px(8.0))
        .rounded(px(DETAIL_HEIGHT / 2.0))
}

pub fn current_badge(palette: &Palette) -> Div {
    badge_size(tag(t("gpaStudying"), Some(palette.green), palette))
        .py(px(2.0))
        .px(px(7.0))
        .font_weight(FontWeight::BOLD)
}
