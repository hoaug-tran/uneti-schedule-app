use std::{os::windows::process::CommandExt, process::Command};

use windows::{
    Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_HIDE},
    core::{HSTRING, PCWSTR, w},
};
use windows_registry::{CURRENT_USER, Key, LOCAL_MACHINE};

use crate::{
    core::{
        error::{Error, Result},
        logger,
    },
    storage::settings::Settings,
};

const UNINSTALL_KEY: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Uninstall\bc0f4c12-6a37-56a4-9707-bda2a3add302";
const REMOVAL_ASKED: &str = "electronRemovalAsked";
const LAST_SUCCESS_LIMIT: isize = 32;

enum Scope {
    User,
    Machine,
}

pub struct OldApp {
    uninstaller: String,
    scope: Scope,
}

impl OldApp {
    pub fn find() -> Option<Self> {
        if cfg!(debug_assertions) {
            return None;
        }
        [(CURRENT_USER, Scope::User), (LOCAL_MACHINE, Scope::Machine)]
            .into_iter()
            .find_map(|(root, scope)| {
                Some(Self {
                    uninstaller: uninstaller_in(root)?,
                    scope,
                })
            })
    }

    pub fn uninstall(&self, settings: &Settings) -> Result<()> {
        match self.scope {
            Scope::User => {
                let status = Command::new(&self.uninstaller)
                    .raw_arg("/currentuser /S --updated --keep-shortcuts")
                    .status()?;
                logger::info(format!("[import] the old app was removed: {status}"));
                Ok(())
            }
            Scope::Machine if settings.flag(REMOVAL_ASKED, false) => Ok(()),
            Scope::Machine => {
                settings.set(REMOVAL_ASKED, true)?;
                self.uninstall_as_administrator()
            }
        }
    }

    fn uninstall_as_administrator(&self) -> Result<()> {
        let result = unsafe {
            ShellExecuteW(
                None,
                w!("runas"),
                &HSTRING::from(&self.uninstaller),
                w!("/allusers /S --updated"),
                PCWSTR::null(),
                SW_HIDE,
            )
        };
        if result.0 as isize > LAST_SUCCESS_LIMIT {
            Ok(())
        } else {
            Err(Error::new("The old app was kept"))
        }
    }
}

fn uninstaller_in(root: &Key) -> Option<String> {
    let command = root
        .open(UNINSTALL_KEY)
        .and_then(|key| key.get_string("UninstallString"))
        .ok()?;
    executable_of(&command)
}

fn executable_of(command: &str) -> Option<String> {
    let path = command.strip_prefix('"')?.split_once('"')?.0;
    path.to_ascii_lowercase()
        .ends_with(".exe")
        .then(|| path.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_uninstaller_from_its_command() {
        let command = r#""C:\Program Files\app\Uninstall Widget.exe" /allusers"#;
        assert_eq!(
            executable_of(command).as_deref(),
            Some(r"C:\Program Files\app\Uninstall Widget.exe")
        );
        assert_eq!(executable_of("cmd /c del"), None);
        assert_eq!(executable_of(r#""C:\run.bat" x"#), None);
    }
}
