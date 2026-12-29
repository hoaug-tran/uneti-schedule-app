use gpui::{
    App, Div, Entity, Focusable, InteractiveElement, MouseButton, ParentElement, Role,
    SharedString, Styled, Window, div,
};
use gpui_base::input::{Input, InputAccessibility, InputBaseState, InputModeKind, InputState};

use crate::{gpa::MAX_SCORE, ui::theme::ActiveTheme};

const DECIMAL_POINT: char = '.';

pub fn named<M: InputModeKind>(
    mut state: InputBaseState<M>,
    id: impl Into<SharedString>,
    name: impl Into<SharedString>,
) -> InputBaseState<M> {
    let role = if M::MULTI_LINE {
        Role::MultilineTextInput
    } else {
        Role::TextInput
    };
    state.set_accessibility(
        InputAccessibility::new(Some(role))
            .with_label(Some(name.into()))
            .with_accessibility_id(Some(id.into())),
    );
    state
}

pub fn text_field(state: &Entity<InputState>, window: &Window, cx: &App) -> Div {
    let palette = cx.palette();
    let is_focused = state.focus_handle(cx).is_focused(window);
    let target = state.clone();
    div()
        .flex()
        .items_center()
        .border_1()
        .border_color(if is_focused {
            palette.accent_light
        } else {
            palette.tint(0.14)
        })
        .cursor_text()
        .on_mouse_down(MouseButton::Left, move |_, window, cx| {
            target.update(cx, |state, cx| state.focus(window, cx));
        })
        .child(div().flex_1().min_w_0().child(Input::new(state)))
}

pub fn clean_score(text: &str) -> String {
    let mut has_point = false;
    let cleaned: String = text
        .chars()
        .map(|c| if c == ',' { DECIMAL_POINT } else { c })
        .filter(|c| match *c {
            DECIMAL_POINT => !std::mem::replace(&mut has_point, true),
            digit => digit.is_ascii_digit(),
        })
        .collect();
    match cleaned.parse::<f64>() {
        Ok(score) if score > MAX_SCORE => MAX_SCORE.to_string(),
        _ => cleaned,
    }
}

pub fn parse_score(text: &str) -> Option<f64> {
    clean_score(text).parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_scores_between_zero_and_ten() {
        for (typed, expected) in [
            ("8,5", "8.5"),
            ("8..5", "8.5"),
            ("a7b", "7"),
            ("11", "10"),
            ("-3", "3"),
            (".", "."),
            ("", ""),
        ] {
            assert_eq!(clean_score(typed), expected, "{typed}");
        }
        assert_eq!(parse_score("7,25"), Some(7.25));
        assert_eq!(parse_score("."), None);
        assert_eq!(parse_score(""), None);
    }
}
