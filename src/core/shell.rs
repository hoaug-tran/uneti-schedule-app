use windows::{
    Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    core::{HSTRING, PCWSTR, w},
};

use super::error::Result;

const FIRST_SUCCESS_CODE: isize = 33;

pub fn open(target: &str) -> Result<()> {
    execute(w!("open"), target, PCWSTR::null())
}

pub fn run(program: &str, arguments: &str) -> Result<()> {
    let arguments = HSTRING::from(arguments);
    execute(w!("open"), program, PCWSTR(arguments.as_ptr()))
}

pub fn run_as_administrator(program: &str, arguments: &str) -> Result<()> {
    let arguments = HSTRING::from(arguments);
    execute(w!("runas"), program, PCWSTR(arguments.as_ptr()))
}

fn execute(verb: PCWSTR, target: &str, arguments: PCWSTR) -> Result<()> {
    let target = HSTRING::from(target);
    let result = unsafe {
        ShellExecuteW(
            None,
            verb,
            &target,
            arguments,
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if result.0 as isize >= FIRST_SUCCESS_CODE {
        Ok(())
    } else {
        Err(windows::core::Error::from_thread().into())
    }
}
