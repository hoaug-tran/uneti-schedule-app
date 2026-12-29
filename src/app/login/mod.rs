mod browser;

use std::thread;

use reqwest::Url;
use serde_json::Value;
use tokio::sync::oneshot;

use super::backend::Backend;
use crate::{
    core::{
        config::LOGIN_URL,
        error::{Error, Result},
        logger,
    },
    uneti::cookies::{self, Cookie},
};

pub struct SignedIn {
    cookies: Vec<Cookie>,
    profile: Value,
}

pub async fn sign_in(backend: &Backend) -> Result<()> {
    wry::webview_version().map_err(|_| Error::BrowserMissing)?;
    let session = backend.uneti.session.capture();
    let (sender, receiver) = oneshot::channel();
    let data_dir = backend.paths.browser.clone();
    let watched = session.clone();
    thread::Builder::new()
        .name("login".into())
        .spawn(move || browser::run(LOGIN_URL, data_dir, &watched, sender))?;
    let signed_in = receiver.await.map_err(|_| Error::Cancelled)??;
    session.ensure_active()?;
    save(backend, signed_in)
}

fn save(backend: &Backend, signed_in: SignedIn) -> Result<()> {
    let uneti = &backend.uneti;
    uneti.cookies.save(signed_in.cookies)?;
    uneti.account.save(&signed_in.profile).inspect_err(|_| {
        let _ = uneti.cookies.clear();
    })?;
    logger::info("[login] saved the session and student profile");
    Ok(())
}

fn is_trusted(address: &str) -> bool {
    if address == "about:blank" {
        return true;
    }
    Url::parse(address).is_ok_and(|url| {
        url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url.host_str().is_some_and(cookies::is_uneti_domain)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_on_uneti_pages() {
        assert!(is_trusted("https://support.uneti.edu.vn/dang-nhap"));
        assert!(is_trusted("https://uneti.edu.vn"));
        assert!(!is_trusted("http://support.uneti.edu.vn"));
        assert!(!is_trusted("https://uneti.edu.vn.evil.com"));
        assert!(!is_trusted("https://user@support.uneti.edu.vn"));
        assert!(!is_trusted("not an address"));
    }
}
