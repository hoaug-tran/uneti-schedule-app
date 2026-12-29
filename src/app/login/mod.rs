use std::time::Duration;

use serde_json::Value;
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
    webview::{NewWindowResponse, cookie::Cookie as BrowserCookie},
};
use tokio::{sync::oneshot, time};

use super::{
    state::state,
    webview,
    window::{BACKGROUND, centered, monitor_at_cursor},
};
use crate::{
    core::{
        config::LOGIN_URL,
        error::{Error, Result},
        logger,
    },
    uneti::{
        account::student_id_of,
        cookies::{self, Cookie},
        session::Snapshot,
    },
};

const LABEL: &str = "login";
const READ_PROFILE: &str = include_str!("read_profile.js");
const WIDTH: f64 = 920.0;
const HEIGHT: f64 = 680.0;
const SCREEN_MARGIN: f64 = 20.0;
const POLL_INTERVAL: Duration = Duration::from_millis(600);
const SCRIPT_TIMEOUT: Duration = Duration::from_secs(3);

pub async fn sign_in(app: &AppHandle) -> Result<()> {
    let snapshot = state(app).uneti.session.capture();
    let window = open(app)?;
    let result = async {
        let (cookies, profile) = wait_for_profile(app, &window, &snapshot).await?;
        save(app, cookies, &profile, &snapshot)
    }
    .await;
    let _ = window.destroy();
    result
}

pub fn cancel(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.destroy();
    }
}

fn open(app: &AppHandle) -> Result<WebviewWindow> {
    let url = Url::parse(LOGIN_URL).map_err(|error| Error::new(error.to_string()))?;
    let builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .title("Đăng nhập UNETI")
        .inner_size(WIDTH, HEIGHT)
        .visible(false)
        .background_color(BACKGROUND)
        .incognito(true)
        .devtools(cfg!(debug_assertions))
        .on_navigation(is_trusted)
        .on_new_window(|_, _| NewWindowResponse::Deny);
    let window = webview::with_test_profile(builder).build()?;
    window.with_webview(webview::lock_down)?;
    let _ = place_on_the_right(app, &window);
    window.show()?;
    window.set_focus()?;
    Ok(window)
}

fn is_trusted(url: &Url) -> bool {
    let is_uneti_page = url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.host_str().is_some_and(cookies::is_uneti_domain);
    is_uneti_page || url.as_str() == "about:blank"
}

fn place_on_the_right(app: &AppHandle, window: &WebviewWindow) -> tauri::Result<()> {
    let Some(monitor) = monitor_at_cursor(app) else {
        return Ok(());
    };
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    let margin = (SCREEN_MARGIN * scale) as u32;
    let available = PhysicalSize::new(
        area.size.width.saturating_sub(2 * margin),
        area.size.height.saturating_sub(2 * margin),
    );
    window.set_position(area.position)?;
    window.set_size(PhysicalSize::new(
        ((WIDTH * scale) as u32).min(available.width),
        ((HEIGHT * scale) as u32).min(available.height),
    ))?;
    let frame = window.outer_size()?;
    let right = area.position.x + area.size.width.saturating_sub(frame.width + margin) as i32;
    window.set_position(PhysicalPosition::new(
        right,
        centered(area.position.y, area.size.height, frame.height),
    ))
}

async fn wait_for_profile(
    app: &AppHandle,
    window: &WebviewWindow,
    snapshot: &Snapshot,
) -> Result<(Vec<Cookie>, Value)> {
    loop {
        time::sleep(POLL_INTERVAL).await;
        snapshot.ensure_active()?;
        if app.get_webview_window(LABEL).is_none() {
            return Err(Error::new("Login cancelled"));
        }
        if !window.url().is_ok_and(|url| is_trusted(&url)) {
            continue;
        }
        let cookies = signed_in_cookies(window);
        if cookies.is_empty() {
            continue;
        }
        let profile = read_profile(window).await;
        if student_id_of(&profile).is_some() {
            return Ok((cookies, profile));
        }
    }
}

fn signed_in_cookies(window: &WebviewWindow) -> Vec<Cookie> {
    let cookies = window.cookies().unwrap_or_default();
    cookies::usable(cookies.iter().map(convert_cookie).collect())
}

fn convert_cookie(cookie: &BrowserCookie<'static>) -> Cookie {
    Cookie {
        name: cookie.name().to_owned(),
        value: cookie.value().to_owned(),
        domain: cookie.domain().map(str::to_owned),
        expiration_date: cookie
            .expires_datetime()
            .map(|expiry| expiry.unix_timestamp() as f64),
    }
}

async fn read_profile(window: &WebviewWindow) -> Value {
    let (sender, receiver) = oneshot::channel();
    let sender = std::sync::Mutex::new(Some(sender));
    let started = window.eval_with_callback(READ_PROFILE, move |result| {
        if let Some(sender) = sender.lock().ok().and_then(|mut sender| sender.take()) {
            let _ = sender.send(result);
        }
    });
    if started.is_err() {
        return Value::Null;
    }
    match time::timeout(SCRIPT_TIMEOUT, receiver).await {
        Ok(Ok(result)) => serde_json::from_str(&result).unwrap_or_default(),
        _ => Value::Null,
    }
}

fn save(app: &AppHandle, cookies: Vec<Cookie>, profile: &Value, snapshot: &Snapshot) -> Result<()> {
    let uneti = &state(app).uneti;
    snapshot.ensure_active()?;
    uneti.cookies.save(cookies)?;
    uneti.account.save(profile).inspect_err(|_| {
        let _ = uneti.cookies.clear();
    })?;
    logger::info("[login] saved the session and student profile");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stays_on_uneti_pages() {
        let is_allowed = |address: &str| is_trusted(&Url::parse(address).unwrap());
        assert!(is_allowed("https://support.uneti.edu.vn/dang-nhap"));
        assert!(is_allowed("https://uneti.edu.vn"));
        assert!(!is_allowed("http://support.uneti.edu.vn"));
        assert!(!is_allowed("https://uneti.edu.vn.evil.com"));
        assert!(!is_allowed("https://user@support.uneti.edu.vn"));
    }
}
