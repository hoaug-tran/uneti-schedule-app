use std::thread;

use windows::{
    Win32::{
        Foundation::{ERROR_ALREADY_EXISTS, GetLastError, HANDLE, WAIT_OBJECT_0},
        System::Threading::{CreateEventW, INFINITE, SetEvent, WaitForSingleObject},
        UI::WindowsAndMessaging::{ASFW_ANY, AllowSetForegroundWindow},
    },
    core::HSTRING,
};

use super::APP_ID;
use crate::core::error::Result;

pub struct Instance(HANDLE);

unsafe impl Send for Instance {}

pub enum Launch {
    First(Instance),
    Repeated,
}

pub fn launch() -> Result<Launch> {
    let suffix = if cfg!(debug_assertions) { ".debug" } else { "" };
    claim(&format!(r"Local\{APP_ID}{suffix}"))
}

fn claim(name: &str) -> Result<Launch> {
    unsafe {
        let event = CreateEventW(None, false, false, &HSTRING::from(name))?;
        if GetLastError() != ERROR_ALREADY_EXISTS {
            return Ok(Launch::First(Instance(event)));
        }
        let _ = AllowSetForegroundWindow(ASFW_ANY);
        SetEvent(event)?;
    }
    Ok(Launch::Repeated)
}

impl Instance {
    pub fn on_repeated_launch(self, action: impl Fn() + Send + 'static) {
        thread::spawn(move || {
            while self.wait() {
                action();
            }
        });
    }

    fn wait(&self) -> bool {
        unsafe { WaitForSingleObject(self.0, INFINITE) == WAIT_OBJECT_0 }
    }
}

#[cfg(test)]
mod tests {
    use std::{sync::mpsc, time::Duration};

    use super::*;

    #[test]
    fn a_second_launch_wakes_the_first() {
        let name = format!(r"Local\uneti-test-{}", std::process::id());
        let Launch::First(instance) = claim(&name).unwrap() else {
            panic!("the first launch is alone");
        };
        let (sender, receiver) = mpsc::channel();
        instance.on_repeated_launch(move || sender.send(()).unwrap());
        assert!(matches!(claim(&name), Ok(Launch::Repeated)));
        receiver.recv_timeout(Duration::from_secs(5)).unwrap();
    }
}
