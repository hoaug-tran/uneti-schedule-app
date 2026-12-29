use std::path::Path;

use tauri::Url;
use windows::{
    Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    core::{HSTRING, PCWSTR, w},
};

use crate::core::error::{Error, Result};

const MAX_URL_LENGTH: usize = 2048;
const FIRST_SUCCESS_CODE: isize = 33;
const ALLOWED_HOSTS: [&str; 5] = [
    "uneti.edu.vn",
    "github.com",
    "meet.google.com",
    "zoom.us",
    "teams.microsoft.com",
];
const ALLOWED_PARENT_DOMAINS: [&str; 2] = [".uneti.edu.vn", ".zoom.us"];

pub fn open_allowed_url(address: &str) -> Result<()> {
    open(allowed_url(address)?.as_str())
}

pub fn open_path(path: &Path) -> Result<()> {
    open(&path.to_string_lossy())
}

pub fn open(target: &str) -> Result<()> {
    let target = HSTRING::from(target);
    let result = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            &target,
            PCWSTR::null(),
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

fn allowed_url(address: &str) -> Result<Url> {
    Url::parse(address)
        .ok()
        .filter(|url| address.len() <= MAX_URL_LENGTH && is_allowed(url))
        .ok_or_else(|| Error::new("Invalid external URL"))
}

fn is_allowed(url: &Url) -> bool {
    let is_known_host = url.host_str().is_some_and(|host| {
        ALLOWED_HOSTS.contains(&host)
            || ALLOWED_PARENT_DOMAINS
                .iter()
                .any(|domain| host.ends_with(domain))
    });
    is_known_host
        && url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_only_known_https_sites() {
        for address in [
            "https://support.uneti.edu.vn/a?b=1",
            "https://GITHUB.com/hoaug-tran",
            "https://us02web.zoom.us/j/1",
        ] {
            assert!(allowed_url(address).is_ok(), "{address}");
        }
        for address in [
            "http://uneti.edu.vn",
            "https://user:pass@github.com",
            "https://evil-uneti.edu.vn",
            "https://github.com.evil.com",
            "file:///C:/Windows/System32/calc.exe",
            "javascript:alert(1)",
            "",
        ] {
            assert!(allowed_url(address).is_err(), "{address}");
        }
    }
}
