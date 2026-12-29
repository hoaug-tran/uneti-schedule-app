use std::{
    env, thread,
    time::{Duration, Instant},
};

use windows::{
    Win32::{
        Foundation::{
            CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HANDLE, WAIT_EVENT, WAIT_OBJECT_0,
        },
        System::Threading::{CreateEventW, INFINITE, SetEvent, WaitForMultipleObjects},
        UI::WindowsAndMessaging::{ASFW_ANY, AllowSetForegroundWindow},
    },
    core::HSTRING,
};

use super::APP_ID;
use crate::core::error::Result;

const QUIT_ARGUMENT: &str = "--quit";
const QUIT_TIMEOUT: Duration = Duration::from_secs(10);
const QUIT_CHECK_INTERVAL: Duration = Duration::from_millis(100);
const SHOW_ASKED: WAIT_EVENT = WAIT_OBJECT_0;
const QUIT_ASKED: WAIT_EVENT = WAIT_EVENT(WAIT_OBJECT_0.0 + 1);

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Request {
    Show,
    Quit,
}

pub enum Launch {
    First(Instance),
    Finished,
}

pub fn launch() -> Result<Launch> {
    let suffix = if cfg!(debug_assertions) { ".debug" } else { "" };
    let request = if env::args().any(|argument| argument == QUIT_ARGUMENT) {
        Request::Quit
    } else {
        Request::Show
    };
    start(&format!(r"Local\{APP_ID}{suffix}"), request)
}

fn start(name: &str, request: Request) -> Result<Launch> {
    let (instance, is_first) = Instance::open(name)?;
    match request {
        Request::Show if is_first => return Ok(Launch::First(instance)),
        Request::Show => instance.ask(request)?,
        Request::Quit if is_first => {}
        Request::Quit => {
            instance.ask(request)?;
            drop(instance);
            wait_until_closed(name)?;
        }
    }
    Ok(Launch::Finished)
}

fn wait_until_closed(name: &str) -> Result<()> {
    let started = Instant::now();
    while !Instance::open(name)?.1 && started.elapsed() < QUIT_TIMEOUT {
        thread::sleep(QUIT_CHECK_INTERVAL);
    }
    Ok(())
}

pub struct Instance {
    show: HANDLE,
    quit: HANDLE,
}

unsafe impl Send for Instance {}

impl Instance {
    fn open(name: &str) -> Result<(Self, bool)> {
        unsafe {
            let show = CreateEventW(None, false, false, &HSTRING::from(name))?;
            let is_first = GetLastError() != ERROR_ALREADY_EXISTS;
            let quit = CreateEventW(None, false, false, &HSTRING::from(format!("{name}.quit")))?;
            Ok((Self { show, quit }, is_first))
        }
    }

    fn ask(&self, request: Request) -> Result<()> {
        unsafe {
            let _ = AllowSetForegroundWindow(ASFW_ANY);
            SetEvent(match request {
                Request::Show => self.show,
                Request::Quit => self.quit,
            })?;
        }
        Ok(())
    }

    pub fn on_request(self, action: impl Fn(Request) + Send + 'static) {
        thread::spawn(move || {
            while let Some(request) = self.wait() {
                action(request);
            }
        });
    }

    fn wait(&self) -> Option<Request> {
        match unsafe { WaitForMultipleObjects(&[self.show, self.quit], false, INFINITE) } {
            SHOW_ASKED => Some(Request::Show),
            QUIT_ASKED => Some(Request::Quit),
            _ => None,
        }
    }
}

impl Drop for Instance {
    fn drop(&mut self) {
        for handle in [self.show, self.quit] {
            let _ = unsafe { CloseHandle(handle) };
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc;

    use super::*;

    const TIMEOUT: Duration = Duration::from_secs(5);

    fn first(name: &str) -> Instance {
        match start(name, Request::Show).unwrap() {
            Launch::First(instance) => instance,
            Launch::Finished => panic!("the first launch is alone"),
        }
    }

    #[test]
    fn a_second_launch_wakes_the_first() {
        let name = format!(r"Local\uneti-test-show-{}", std::process::id());
        let (sender, receiver) = mpsc::channel();
        first(&name).on_request(move |request| sender.send(request).unwrap());
        assert!(matches!(start(&name, Request::Show), Ok(Launch::Finished)));
        assert_eq!(receiver.recv_timeout(TIMEOUT), Ok(Request::Show));
    }

    #[test]
    fn asking_to_quit_waits_until_the_first_is_gone() {
        let name = format!(r"Local\uneti-test-quit-{}", std::process::id());
        let running = first(&name);
        let app = thread::spawn(move || {
            let request = running.wait();
            thread::sleep(QUIT_CHECK_INTERVAL * 2);
            request
        });
        start(&name, Request::Quit).unwrap();
        assert!(Instance::open(&name).unwrap().1);
        assert_eq!(app.join().unwrap(), Some(Request::Quit));
    }

    #[test]
    fn asking_to_quit_does_not_start_the_app() {
        let name = format!(r"Local\uneti-test-idle-{}", std::process::id());
        assert!(matches!(start(&name, Request::Quit), Ok(Launch::Finished)));
    }
}
