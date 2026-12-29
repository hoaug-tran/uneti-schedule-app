mod academic;
pub mod account;
mod autostart;
pub mod backend;
pub mod background;
pub mod external;
pub mod instance;
mod leftovers;
mod login;
pub mod network;
pub mod notification;
mod paths;
mod reminders;
pub mod schedule;
pub mod tray;
pub mod updater;
mod upgrade;
pub mod window;

use futures_util::stream::Stream;

use self::{
    backend::{Backend, Event},
    paths::Paths,
};
use crate::{
    core::{
        error::Result,
        i18n::{self, Lang},
        logger,
    },
    storage::settings::{LANGUAGE, Settings},
};

pub const APP_ID: &str = "com.hoaug.uneti.schedule";
pub const APP_NAME: &str = "UNETI Schedule Widget";
pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

pub fn open() -> Result<(Backend, impl Stream<Item = Event> + Unpin)> {
    let paths = Paths::resolve()?;
    logger::init(paths.logs.clone());
    log_panics();
    logger::info(format!("[app] starting {APP_VERSION}"));
    let (backend, events) = Backend::open(paths);
    upgrade::run(&backend);
    autostart::refresh(&backend.settings);
    load_language(&backend.settings);
    Ok((backend, events))
}

fn load_language(settings: &Settings) {
    if let Some(lang) = settings.get(LANGUAGE).as_str().and_then(Lang::parse) {
        i18n::set_lang(lang);
    }
}

pub fn start_services(backend: &Backend) {
    if account::was_signed_in(backend) {
        backend.send(Event::LoginRequired);
    }
    background::start(backend);
    updater::start_schedule(backend);
    leftovers::remove_later();
}

fn log_panics() {
    let print_to_console = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic| {
        logger::error(format!("[panic] {panic}"));
        print_to_console(panic);
    }));
}
