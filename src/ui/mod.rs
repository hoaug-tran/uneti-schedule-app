mod assets;
mod chat;
mod components;
mod format;
mod grades;
mod schedule;
#[cfg(feature = "ui-test")]
mod screenshot;
mod shell;
mod theme;
mod toast;
mod updates;
mod window;
mod workspace;

use futures_util::{Stream, StreamExt};
use gpui::{App, AsyncApp, Entity, Global, QuitMode};

use self::{assets::Assets, workspace::Workspace};
use crate::{
    app::{
        self, APP_ID, APP_NAME,
        backend::{Backend, Event},
        background,
        instance::{Instance, Request},
        network, notification,
        tray::{Command, Tray},
    },
    core::{debug_env, logger},
};

struct TrayIcon(Tray);

impl Global for TrayIcon {}

pub fn run(
    backend: Backend,
    events: impl Stream<Item = Event> + Unpin + 'static,
    instance: Instance,
) {
    gpui_platform::application()
        .with_assets(Assets)
        .run(move |cx| start(backend, events, instance, cx));
}

fn start(
    backend: Backend,
    mut events: impl Stream<Item = Event> + Unpin + 'static,
    instance: Instance,
    cx: &mut App,
) {
    gpui_base::init(cx);
    cx.set_quit_mode(QuitMode::Explicit);
    cx.set_app_identity(APP_ID, APP_NAME);
    theme::load(&backend.settings, cx);
    shell::init(cx);
    let workspace = Workspace::new(backend.clone(), cx);
    window::init(workspace.clone(), cx);
    create_tray(&backend, cx);
    forward_system_events(&backend, instance, cx);

    let handler = backend.clone();
    cx.spawn(async move |cx: &mut AsyncApp| {
        while let Some(event) = events.next().await {
            cx.update(|cx| handle(event, &handler, &workspace, cx));
        }
    })
    .detach();

    #[cfg(feature = "ui-test")]
    screenshot::listen(cx);
    window::show(cx);
    app::start_services(&backend);
}

fn create_tray(backend: &Backend, cx: &mut App) {
    match Tray::create(backend) {
        Ok(tray) => cx.set_global(TrayIcon(tray)),
        Err(error) => logger::error(format!("[tray] was not created: {error}")),
    }
    cx.on_app_quit(|cx| {
        if cx.has_global::<TrayIcon>() {
            cx.remove_global::<TrayIcon>();
        }
        async {}
    })
    .detach();
}

fn forward_system_events(backend: &Backend, instance: Instance, cx: &mut App) {
    let sender = backend.clone();
    instance.on_request(move |request| {
        sender.send(match request {
            Request::Show => Event::ShowWindow,
            Request::Quit => Event::Quit,
        });
    });
    let sender = backend.clone();
    network::on_change(move |is_online| sender.send(Event::Online(is_online)));
    let wakened = backend.clone();
    cx.on_system_wake(move |_| background::refresh_after_sleep(&wakened))
        .detach();
}

fn handle(event: Event, backend: &Backend, workspace: &Entity<Workspace>, cx: &mut App) {
    match event {
        Event::LoginRequired => workspace.update(cx, Workspace::on_login_required),
        Event::LoginSuccess => workspace.update(cx, Workspace::on_login_success),
        Event::LoggedOut { is_complete } => workspace.update(cx, |workspace, cx| {
            workspace.on_logged_out(is_complete, cx);
        }),
        Event::Reload => workspace.update(cx, Workspace::on_reload),
        Event::Online(is_online) => workspace.update(cx, |workspace, cx| {
            workspace.on_network_change(is_online, cx);
        }),
        Event::Update(event) => {
            let updates = workspace.read(cx).updates.clone();
            updates.update(cx, |updates, cx| updates.handle(event, cx));
        }
        Event::Notify { title, body } => notify(&title, &body, backend),
        Event::ShowWindow => window::show(cx),
        Event::ToggleWindow => window::toggle(cx),
        Event::LanguageChanged => refresh_tray(backend, cx),
        Event::Quit | Event::Tray(Command::Exit) => cx.quit(),
        Event::Tray(command) => {
            command.run(backend);
            refresh_tray(backend, cx);
        }
    }
}

fn refresh_tray(backend: &Backend, cx: &App) {
    if let Some(TrayIcon(tray)) = cx.try_global() {
        tray.refresh(backend);
    }
}

fn notify(title: &str, body: &str, backend: &Backend) {
    if debug_env::is_unattended() {
        logger::info(format!("[notification] {title}: {body}"));
        return;
    }
    let sender = backend.clone();
    let on_click = move || sender.send(Event::ShowWindow);
    if let Err(error) = notification::show(title, body, on_click) {
        logger::warn(format!("[notification] was not shown: {error}"));
    }
}
