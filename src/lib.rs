mod ai;
mod app;
mod core;
mod electron;
mod gpa;
mod storage;
mod ui;
mod uneti;

#[cfg(test)]
mod golden;
#[cfg(test)]
mod testing;

use app::instance::{self, Launch};
use core::{error::Result, logger};

pub fn run() {
    if let Err(error) = start() {
        logger::error(format!("[app] did not start: {error}"));
        app::window::show_error(app::APP_NAME, &error.to_string());
    }
}

fn start() -> Result<()> {
    let Launch::First(instance) = instance::launch()? else {
        return Ok(());
    };
    let (backend, events) = app::open()?;
    ui::run(backend, events, instance);
    Ok(())
}
