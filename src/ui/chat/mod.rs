mod entry;
mod history;
mod link;
mod markdown;
mod messages;
mod settings;
mod view;

use std::{rc::Rc, time::Duration};

use gpui::{
    App, AppContext, AsyncApp, Context, Entity, EventEmitter, Pixels, ScrollHandle, SharedString,
    Task, WeakEntity, px,
};
use tokio::sync::mpsc::unbounded_channel;

pub use self::view::{ChatView, init};
use self::{
    entry::{Answer, Content, Entry, Pending},
    link::{Link, State},
};
use crate::{
    ai::{Question, Reply, ThreadSummary, Update, View},
    app::backend::Backend,
    core::{error::Result, logger, runtime},
    storage::settings::AI_SHARE_CONSENT,
};

const PING_INTERVAL: Duration = Duration::from_secs(60);
const THINKING_STEP: Duration = Duration::from_millis(2400);
const CONFIRM_TIME: Duration = Duration::from_secs(4);
const FOLLOW_MARGIN: Pixels = px(100.0);
const MAX_ENTRIES: usize = 40;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Page {
    #[default]
    Conversation,
    Settings,
}

pub enum ChatEvent {
    Failed(SharedString),
    Cleared,
}

pub struct Chat {
    backend: Backend,
    subject: View,
    is_open: bool,
    page: Page,
    is_history_open: bool,
    entries: Vec<Rc<Entry>>,
    next_entry: usize,
    pending: Option<Pending>,
    thread: Option<String>,
    threads: Vec<ThreadSummary>,
    is_clear_armed: bool,
    link: Link,
    trial: Option<Link>,
    draft: SharedString,
    scroll: ScrollHandle,
    answering: Option<Task<()>>,
    thinking: Option<Task<()>>,
    heartbeat: Option<Task<()>>,
    pinging: Option<Task<()>>,
    listing: Option<Task<()>>,
    reading: Option<Task<()>>,
    disarming: Option<Task<()>>,
}

impl EventEmitter<ChatEvent> for Chat {}

impl Chat {
    pub fn new(backend: Backend, cx: &mut App) -> Entity<Self> {
        cx.new(|_| Self {
            backend,
            subject: View::default(),
            is_open: false,
            page: Page::default(),
            is_history_open: false,
            entries: Vec::new(),
            next_entry: 0,
            pending: None,
            thread: None,
            threads: Vec::new(),
            is_clear_armed: false,
            link: Link::default(),
            trial: None,
            draft: SharedString::default(),
            scroll: ScrollHandle::new(),
            answering: None,
            thinking: None,
            heartbeat: None,
            pinging: None,
            listing: None,
            reading: None,
            disarming: None,
        })
    }

    pub fn is_open(&self) -> bool {
        self.is_open
    }

    fn is_busy(&self) -> bool {
        self.answering.is_some()
    }

    fn link(&self) -> &Link {
        self.trial.as_ref().unwrap_or(&self.link)
    }

    pub fn open(&mut self, subject: View, cx: &mut Context<Self>) {
        self.subject = subject;
        self.is_open = true;
        self.link.is_custom = self.backend.assistant.setup().is_custom;
        self.show_conversation(cx);
        self.list_threads(cx);
        self.start_heartbeat(cx);
    }

    pub fn close(&mut self, cx: &mut Context<Self>) {
        self.is_open = false;
        self.heartbeat = None;
        cx.notify();
    }

    pub fn step_back(&mut self, cx: &mut Context<Self>) {
        if self.page == Page::Settings {
            self.show_conversation(cx);
        } else if self.is_history_open {
            self.toggle_history(cx);
        } else {
            self.close(cx);
        }
    }

    fn leave_page(&mut self, cx: &mut Context<Self>) {
        match self.page {
            Page::Settings => self.show_conversation(cx),
            Page::Conversation => self.close(cx),
        }
    }

    fn show_conversation(&mut self, cx: &mut Context<Self>) {
        self.page = Page::Conversation;
        self.trial = None;
        cx.notify();
    }

    fn open_settings(&mut self, cx: &mut Context<Self>) {
        self.page = Page::Settings;
        self.is_history_open = false;
        cx.notify();
    }

    fn toggle_settings(&mut self, cx: &mut Context<Self>) {
        match self.page {
            Page::Conversation => self.open_settings(cx),
            Page::Settings => self.show_conversation(cx),
        }
    }

    fn toggle_history(&mut self, cx: &mut Context<Self>) {
        self.show_conversation(cx);
        self.is_history_open = !self.is_history_open;
        self.follow_end();
        if self.is_history_open {
            self.list_threads(cx);
        }
    }

    fn shares_records(&self) -> bool {
        self.backend.settings.flag(AI_SHARE_CONSENT, true)
    }

    fn share_records(&mut self, is_shared: bool, cx: &mut Context<Self>) {
        let result = self.backend.settings.set(AI_SHARE_CONSENT, is_shared);
        self.report(result, cx);
        cx.notify();
    }

    fn report(&self, result: Result<()>, cx: &mut Context<Self>) {
        if let Err(error) = result {
            logger::warn(format!("[ai] {error}"));
            cx.emit(ChatEvent::Failed(error.to_string().into()));
        }
    }

    fn start_heartbeat(&mut self, cx: &mut Context<Self>) {
        self.ping(cx);
        self.heartbeat = Some(
            cx.spawn(async move |chat: WeakEntity<Self>, cx: &mut AsyncApp| {
                loop {
                    cx.background_executor().timer(PING_INTERVAL).await;
                    let beat = chat.update(cx, |chat, cx| {
                        if !chat.is_busy() && chat.backend.window.is_visible() {
                            chat.ping(cx);
                        }
                    });
                    if beat.is_err() {
                        break;
                    }
                }
            }),
        );
    }

    fn ping(&mut self, cx: &mut Context<Self>) {
        let is_custom = self.link.is_custom;
        if self.link.state != State::Ready {
            self.link = Link::new(is_custom, State::Checking, "");
            cx.notify();
        }
        let backend = self.backend.clone();
        self.pinging = Some(
            cx.spawn(async move |chat: WeakEntity<Self>, cx: &mut AsyncApp| {
                let health = runtime::run(async move { backend.assistant.ping().await }).await;
                let _ = chat.update(cx, |chat, cx| {
                    chat.link = Link::of(is_custom, &health);
                    cx.notify();
                });
            }),
        );
    }

    fn list_threads(&mut self, cx: &mut Context<Self>) {
        let backend = self.backend.clone();
        let threads = cx.background_spawn(async move { backend.assistant.threads() });
        self.listing = Some(
            cx.spawn(async move |chat: WeakEntity<Self>, cx: &mut AsyncApp| {
                let threads = threads.await;
                let _ = chat.update(cx, |chat, cx| match threads {
                    Ok(threads) => {
                        chat.threads = threads;
                        cx.notify();
                    }
                    Err(error) => chat.report(Err(error), cx),
                });
            }),
        );
    }

    fn open_thread(&mut self, id: String, cx: &mut Context<Self>) {
        if self.is_busy() {
            return;
        }
        let backend = self.backend.clone();
        let thread = cx.background_spawn(async move {
            let thread = backend.assistant.open_thread(&id)?;
            Ok(thread.map(|thread| (Content::of_thread(&thread), thread.id)))
        });
        self.reading = Some(
            cx.spawn(async move |chat: WeakEntity<Self>, cx: &mut AsyncApp| {
                let thread: Result<_> = thread.await;
                let _ = chat.update(cx, |chat, cx| match thread {
                    Ok(Some((messages, id))) => chat.show_thread(id, messages, cx),
                    Ok(None) => chat.list_threads(cx),
                    Err(error) => chat.report(Err(error), cx),
                });
            }),
        );
    }

    fn show_thread(&mut self, id: String, messages: Vec<Content>, cx: &mut Context<Self>) {
        self.entries.clear();
        for message in messages {
            self.push(message);
        }
        self.thread = Some(id);
        self.scroll.scroll_to_bottom();
        self.show_conversation(cx);
    }

    fn delete_thread(&mut self, id: String, cx: &mut Context<Self>) {
        let is_shown = self.thread.as_ref() == Some(&id);
        self.change_threads(
            is_shown,
            move |backend| backend.assistant.delete_thread(&id),
            cx,
        );
    }

    fn clear_threads(&mut self, cx: &mut Context<Self>) {
        if !self.is_clear_armed {
            self.is_clear_armed = true;
            self.disarming = Some(cx.spawn(
                async move |chat: WeakEntity<Self>, cx: &mut AsyncApp| {
                    cx.background_executor().timer(CONFIRM_TIME).await;
                    let _ = chat.update(cx, |chat, cx| {
                        chat.is_clear_armed = false;
                        cx.notify();
                    });
                },
            ));
            cx.notify();
            return;
        }
        self.is_clear_armed = false;
        self.disarming = None;
        self.change_threads(true, |backend| backend.assistant.delete_all_threads(), cx);
    }

    fn change_threads<T: Send + 'static>(
        &mut self,
        is_shown: bool,
        change: impl FnOnce(&Backend) -> Result<T> + Send + 'static,
        cx: &mut Context<Self>,
    ) {
        let backend = self.backend.clone();
        let change = cx.background_spawn(async move { change(&backend).map(|_| ()) });
        self.reading = Some(
            cx.spawn(async move |chat: WeakEntity<Self>, cx: &mut AsyncApp| {
                let result = change.await;
                let _ = chat.update(cx, |chat, cx| {
                    chat.report(result, cx);
                    if is_shown {
                        chat.start_over(cx);
                    } else {
                        chat.list_threads(cx);
                    }
                });
            }),
        );
    }

    pub fn start_over(&mut self, cx: &mut Context<Self>) {
        self.backend.assistant.start_over();
        self.answering = None;
        self.thinking = None;
        self.reading = None;
        self.pending = None;
        self.entries.clear();
        self.thread = None;
        self.draft = SharedString::default();
        cx.emit(ChatEvent::Cleared);
        self.show_conversation(cx);
        self.list_threads(cx);
    }

    fn push(&mut self, content: Content) {
        self.entries.push(Rc::new(Entry {
            id: self.next_entry,
            content,
        }));
        self.next_entry += 1;
        let extra = self.entries.len().saturating_sub(MAX_ENTRIES);
        self.entries.drain(..extra);
    }

    fn follow_end(&self) {
        let left = self.scroll.max_offset().y + self.scroll.offset().y;
        if left < FOLLOW_MARGIN {
            self.scroll.scroll_to_bottom();
        }
    }

    fn ask(&mut self, message: &str, cx: &mut Context<Self>) -> bool {
        let message = SharedString::from(message.trim().to_owned());
        if message.is_empty() || self.is_busy() {
            return false;
        }
        self.reading = None;
        self.push(Content::Question(message.clone()));
        self.pending = Some(Pending::default());
        self.scroll.scroll_to_bottom();
        self.think(cx);
        cx.notify();

        let question = Question::new(&message, self.shares_records(), self.subject);
        let backend = self.backend.clone();
        let (sender, mut updates) = unbounded_channel();
        let reply = runtime::spawn(async move {
            let listener = move |update| {
                let _ = sender.send(update);
            };
            backend.assistant.ask(&question?, &listener).await
        });
        self.answering = Some(
            cx.spawn(async move |chat: WeakEntity<Self>, cx: &mut AsyncApp| {
                while let Some(update) = updates.recv().await {
                    let _ = chat.update(cx, |chat, cx| chat.progress(update, cx));
                }
                let reply = reply.await.unwrap_or_else(|error| Err(error.into()));
                let _ = chat.update(cx, |chat, cx| chat.finish(message, reply, cx));
            }),
        );
        true
    }

    fn think(&mut self, cx: &mut Context<Self>) {
        self.thinking = Some(
            cx.spawn(async move |chat: WeakEntity<Self>, cx: &mut AsyncApp| {
                loop {
                    cx.background_executor().timer(THINKING_STEP).await;
                    let is_waiting = chat.update(cx, |chat, cx| {
                        cx.notify();
                        chat.pending.as_mut().is_some_and(Pending::wait)
                    });
                    if !is_waiting.unwrap_or(false) {
                        break;
                    }
                }
            }),
        );
    }

    fn progress(&mut self, update: Update, cx: &mut Context<Self>) {
        if let Some(pending) = &mut self.pending {
            pending.follow(update);
            self.follow_end();
            cx.notify();
        }
    }

    fn settle(&mut self, content: Content, cx: &mut Context<Self>) {
        self.answering = None;
        self.thinking = None;
        self.pending = None;
        self.push(content);
        self.follow_end();
        cx.notify();
    }

    fn finish(&mut self, question: SharedString, reply: Result<Reply>, cx: &mut Context<Self>) {
        match reply {
            Ok(Reply { answer, thread }) => {
                if thread.is_some() {
                    self.thread = thread;
                }
                let state = match (&answer.model, &answer.warning) {
                    (Some(_), _) if self.link.state == State::Ready => None,
                    (Some(model), _) => Some((State::Ready, model)),
                    (None, Some(warning)) => Some((State::Degraded, warning)),
                    (None, None) => None,
                };
                if let Some((state, detail)) = state {
                    self.pinging = None;
                    self.link = Link::new(self.link.is_custom, state, detail.clone());
                }
                self.settle(Content::Answer(Answer::of(&answer).into()), cx);
                self.list_threads(cx);
            }
            Err(error) => {
                self.settle(Content::failed(question, &error), cx);
                self.ping(cx);
            }
        }
    }

    fn stop(&mut self, cx: &mut Context<Self>) {
        self.backend.assistant.stop();
        self.settle(Content::Stopped, cx);
    }

    fn configured(&mut self, cx: &mut Context<Self>) {
        self.link = Link::new(self.backend.assistant.setup().is_custom, State::Idle, "");
        self.start_over(cx);
        self.ping(cx);
    }
}
