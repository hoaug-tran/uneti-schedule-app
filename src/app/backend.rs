use std::{ops::Deref, sync::Arc};

use futures_util::stream::Stream;
use tokio::sync::mpsc::{self, UnboundedSender};

use super::{
    account::AccountFlow, paths::Paths, tray::Command, updater::Updates, window::MainWindow,
};
use crate::{ai::Assistant, core::logger, storage::settings::Settings, uneti::Uneti};

#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    LanguageChanged,
    LoggedOut { is_complete: bool },
    LoginRequired,
    LoginSuccess,
    Notify { title: String, body: String },
    Online(bool),
    Quit,
    Reload,
    ShowWindow,
    ToggleWindow,
    Tray(Command),
    Update(UpdateEvent),
}

#[derive(Debug, Clone, PartialEq)]
pub enum UpdateEvent {
    Available(String),
    Progress(Progress),
    Downloaded,
    Failed(UpdateFailure),
}

#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Progress {
    pub transferred: u64,
    pub total: u64,
    pub bytes_per_second: f64,
}

impl Progress {
    pub fn ratio(&self) -> f32 {
        match self.total {
            0 => 0.0,
            total => (self.transferred as f64 / total as f64).min(1.0) as f32,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct UpdateFailure {
    pub message: String,
    pub can_download_by_hand: bool,
}

#[derive(Clone)]
pub struct Backend(Arc<Services>);

pub struct Services {
    pub settings: Arc<Settings>,
    pub uneti: Arc<Uneti>,
    pub assistant: Assistant,
    pub account: AccountFlow,
    pub updates: Updates,
    pub window: MainWindow,
    pub paths: Paths,
    events: UnboundedSender<Event>,
}

impl Deref for Backend {
    type Target = Services;

    fn deref(&self) -> &Services {
        &self.0
    }
}

impl Backend {
    pub fn open(paths: Paths) -> (Self, impl Stream<Item = Event> + Unpin + use<>) {
        let (events, mut receiver) = mpsc::unbounded_channel();
        let settings = Arc::new(Settings::open(paths.settings.clone()));
        let uneti = Arc::new(Uneti::open(&paths.store));
        let services = Services {
            assistant: Assistant::new(settings.clone(), uneti.clone(), paths.chats.clone()),
            settings,
            uneti,
            account: AccountFlow::default(),
            updates: Updates::default(),
            window: MainWindow::default(),
            paths,
            events,
        };
        let events = futures_util::stream::poll_fn(move |context| receiver.poll_recv(context));
        (Self(Arc::new(services)), events)
    }

    pub fn send(&self, event: Event) {
        if self.events.send(event).is_err() {
            logger::warn("[events] the UI is gone");
        }
    }

    pub fn notify(&self, title: String, body: String) {
        self.send(Event::Notify { title, body });
    }

    pub fn notify_when_in_background(&self, title: String, body: String) {
        if !self.window.is_in_front() {
            self.notify(title, body);
        }
    }
}
