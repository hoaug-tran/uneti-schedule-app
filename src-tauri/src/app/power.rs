use std::{ffi::c_void, ptr, sync::OnceLock};

use windows::Win32::{
    Foundation::{HANDLE, NO_ERROR},
    System::Power::{DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS, PowerRegisterSuspendResumeNotification},
    UI::WindowsAndMessaging::{DEVICE_NOTIFY_CALLBACK, PBT_APMRESUMEAUTOMATIC},
};

use crate::core::logger;

type Action = Box<dyn Fn() + Send + Sync>;

static ON_RESUME: OnceLock<Action> = OnceLock::new();

pub fn on_resume(action: impl Fn() + Send + Sync + 'static) {
    if ON_RESUME.set(Box::new(action)).is_err() {
        return;
    }
    let mut subscription = DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS {
        Callback: Some(handle_power_event),
        Context: ptr::null_mut(),
    };
    let mut registration = ptr::null_mut();
    let result = unsafe {
        PowerRegisterSuspendResumeNotification(
            DEVICE_NOTIFY_CALLBACK,
            HANDLE((&raw mut subscription).cast()),
            &mut registration,
        )
    };
    if result != NO_ERROR {
        logger::warn(format!("[power] resume events are unavailable: {result:?}"));
    }
}

unsafe extern "system" fn handle_power_event(
    _: *const c_void,
    event: u32,
    _: *const c_void,
) -> u32 {
    if event == PBT_APMRESUMEAUTOMATIC
        && let Some(action) = ON_RESUME.get()
    {
        action();
    }
    NO_ERROR.0
}
