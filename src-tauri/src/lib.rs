mod ai;
mod app;
mod core;
mod electron;
mod gpa;
mod storage;
mod uneti;

#[cfg(test)]
mod golden;
#[cfg(test)]
mod testing;

pub fn run() {
    app::run();
}
