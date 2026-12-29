use std::{path::PathBuf, sync::mpsc, time::Duration};

use serde_json::{Value, json};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_winrt_notification::Toast;

use crate::{debug_env, window};

fn read(file: &str) -> Value {
    debug_env::var("UNETI_TEST_USER_DATA")
        .map(|dir| PathBuf::from(dir).join("store").join(file))
        .and_then(|path| std::fs::read(path).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or(Value::Null)
}

pub fn start(app: AppHandle) {
    let Some(steps) = debug_env::var("UNETI_SPIKE") else {
        return;
    };
    if steps.contains("toast") {
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(4));
            if let Some(window) = window::main_window(&handle) {
                let _ = window.hide();
            }
            let result = Toast::new(crate::APP_ID)
                .title("UNETI spike")
                .text1("Bấm vào đây để mở lại app")
                .on_activated(move |_| {
                    println!("[spike] toast clicked");
                    window::show(&handle);
                    Ok(())
                })
                .show();
            println!("[spike] toast shown: {result:?}");
        });
    }
    if steps.contains("login") {
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_secs(2)).await;
            println!("[spike] login: {:?}", widget_login(app).await);
        });
    }
}

#[tauri::command]
pub fn app_get_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub fn i18n_set_lang(lang: String) {
    println!("[spike] lang {lang}");
}

#[tauri::command]
pub fn logger_log(level: String, message: String, context: Option<Value>) {
    println!(
        "[renderer {level}] {message} {}",
        context.unwrap_or_default()
    );
}

#[tauri::command]
pub fn schedule_cookies_exists() -> bool {
    true
}

#[tauri::command]
pub fn schedule_load_file(iso_date: Option<String>) -> Value {
    let key = iso_date.unwrap_or_default();
    let week = &read("schedules.json")["weeks"][&key];
    if week.is_null() {
        return Value::Null;
    }
    json!({
        "weekStart": week["week_start"],
        "data": week["data"],
        "updatedAt": week["updated_at"],
        "stale": false,
    })
}

#[tauri::command]
pub fn academic_load_file() -> Value {
    read("academic-results.json")
}

#[tauri::command]
pub fn academic_refresh(options: Option<Value>) -> Value {
    let _ = options;
    json!({ "ok": false, "error": "No cookies available", "auth": true })
}

#[tauri::command]
pub fn widget_refresh() -> Value {
    json!({ "ok": false, "auth": true })
}

#[tauri::command]
pub fn ui_ready(app: AppHandle) {
    println!("[spike] ui ready");
    let _ = app.emit_to(window::MAIN, "login-required", ());
    let _ = app.emit_to(window::MAIN, "reload", ());
}

#[tauri::command]
pub fn widget_hide(app: AppHandle) {
    if let Some(window) = window::main_window(&app) {
        let _ = window.hide();
    }
}

#[tauri::command]
pub fn widget_quit(app: AppHandle) {
    app.exit(0);
}

const READ_USER: &str = r#"(() => {
  try {
    const u = localStorage.getItem("userData") || localStorage.getItem("userSV") || localStorage.getItem("studentData");
    if (u) return JSON.parse(u);
    const root = localStorage.getItem("persist:root");
    if (root) {
      const p = JSON.parse(root);
      const auth = p.auth ? JSON.parse(p.auth) : null;
      return auth?.currentUser || null;
    }
  } catch {}
  return null;
})()"#;
const PROBE_IPC: &str = r#"(() => {
  if (!window.__probe) {
    window.__probe = "pending";
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (!invoke) window.__probe = "no bridge";
    else invoke("app_get_version").then(
      (v) => (window.__probe = "ALLOWED " + v),
      (e) => (window.__probe = "denied: " + e)
    );
  }
  return window.__probe;
})()"#;

fn trusted(url: &Url) -> bool {
    let local = debug_env::var("UNETI_LOGIN_URL").is_some() && url.host_str() == Some("127.0.0.1");
    local
        || (url.scheme() == "https"
            && url.username().is_empty()
            && url
                .host_str()
                .is_some_and(|h| h == "uneti.edu.vn" || h.ends_with(".uneti.edu.vn")))
}

async fn eval(window: &tauri::WebviewWindow, js: &str) -> Option<String> {
    let (tx, rx) = mpsc::channel();
    window
        .eval_with_callback(js, move |value| {
            let _ = tx.send(value);
        })
        .ok()?;
    tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(3)).ok())
        .await
        .ok()?
}
#[tauri::command]
pub async fn widget_login(app: AppHandle) -> Result<(), String> {
    let url: Url = debug_env::var("UNETI_LOGIN_URL")
        .unwrap_or_else(|| "https://support.uneti.edu.vn/dang-nhap".into())
        .parse()
        .map_err(|_| "Invalid login URL")?;
    let login = WebviewWindowBuilder::new(&app, "login", WebviewUrl::External(url))
        .title("Đăng nhập UNETI")
        .inner_size(920.0, 680.0)
        .incognito(true)
        .on_navigation(|url| {
            let ok = trusted(url) || url.as_str() == "about:blank";
            println!(
                "[spike] navigate {}{} -> {ok}",
                url.host_str().unwrap_or("-"),
                url.path()
            );
            ok
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()
        .map_err(|e| e.to_string())?;
    let mut last = String::new();
    for _ in 0..1000 {
        tokio::time::sleep(Duration::from_millis(600)).await;
        if app.get_webview_window("login").is_none() {
            return Err("Login cancelled".into());
        }
        let cookies = login.cookies().map_err(|e| e.to_string())?;
        let names: Vec<_> = cookies
            .iter()
            .map(|c| {
                format!(
                    "{}@{} httpOnly={:?} secure={:?}",
                    c.name(),
                    c.domain().unwrap_or("-"),
                    c.http_only(),
                    c.secure()
                )
            })
            .collect();
        let user: Value = eval(&login, READ_USER)
            .await
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default();
        let has_id = ["MaSinhVien", "studentId", "username"]
            .iter()
            .any(|k| !user[*k].is_null())
            || !user["user"]["MaSinhVien"].is_null();
        let probe = eval(&login, PROBE_IPC).await.unwrap_or_default();
        let line = format!("cookies={names:?} studentId={has_id} ipc={probe}");
        if line != last {
            println!("[spike] {line}");
            last = line;
        }
        if has_id && cookies.iter().any(|c| c.name() == "access_token") {
            println!("[spike] login captured");
            let _ = login.close();
            return Ok(());
        }
    }
    Err("Login timed out".into())
}
