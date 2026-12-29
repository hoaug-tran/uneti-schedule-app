mod button;
mod empty_state;
mod hover;
mod icon;
mod scroll;
mod skeleton;
mod tooltip;

pub use self::{
    button::{ActionButton, Look, focus_ring},
    empty_state::empty_state,
    hover::hover,
    icon::icon,
    scroll::ScrollArea,
    skeleton::Skeleton,
    tooltip::tooltip,
};

use std::time::Duration;

use gpui::ElementId;
use gpui_base::{Easing, Transition};

pub fn child_id(id: &ElementId, name: &'static str) -> ElementId {
    ElementId::NamedChild(id.clone().into(), name.into())
}

pub fn soft_landing(duration: Duration) -> Transition {
    let easing = Easing::cubic_bezier(0.16, 1.0, 0.3, 1.0).unwrap_or(Easing::Linear);
    Transition::new(duration).easing(easing)
}
