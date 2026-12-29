use gpui::{
    Div, ElementId, InteractiveElement, ParentElement, Role, SharedString, Stateful,
    StatefulInteractiveElement, accesskit::Live, div,
};

pub fn label(id: impl Into<ElementId>, text: impl Into<SharedString>) -> Stateful<Div> {
    let text = text.into();
    div().spoken(id, text.clone()).child(text)
}

pub fn heading(id: impl Into<ElementId>, text: impl Into<SharedString>) -> Stateful<Div> {
    let text = text.into();
    div().described(id, Role::Heading, text.clone()).child(text)
}

pub trait Spoken: InteractiveElement {
    fn spoken(self, id: impl Into<ElementId>, text: impl Into<SharedString>) -> Stateful<Self>
    where
        Stateful<Self>: StatefulInteractiveElement,
    {
        self.id(id).role(Role::Label).aria_value(text)
    }

    fn described(
        self,
        id: impl Into<ElementId>,
        role: Role,
        name: impl Into<SharedString>,
    ) -> Stateful<Self>
    where
        Stateful<Self>: StatefulInteractiveElement,
    {
        self.id(id).role(role).aria_label(name)
    }
}

impl<E: InteractiveElement> Spoken for E {}

pub trait Announced: StatefulInteractiveElement {
    fn announced(self) -> Self {
        self.a11y_synthetic_children(|tree| tree.parent_node().set_live(Live::Polite))
    }

    fn unannounced(self) -> Self {
        self.a11y_synthetic_children(|tree| tree.parent_node().set_live(Live::Off))
    }
}

impl<E: StatefulInteractiveElement> Announced for E {}
