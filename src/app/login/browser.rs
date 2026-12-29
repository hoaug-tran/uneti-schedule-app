use std::{
    cell::RefCell,
    num::NonZeroIsize,
    path::PathBuf,
    sync::{
        Arc, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
};

use raw_window_handle::{
    HandleError, HasWindowHandle, RawWindowHandle, Win32WindowHandle, WindowHandle,
};
use serde_json::Value;
use tokio::sync::oneshot;
use windows::{
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        Graphics::Gdi::{BLACK_BRUSH, GetStockObject, HBRUSH},
        System::LibraryLoader::GetModuleHandleW,
        UI::WindowsAndMessaging::{
            CW_USEDEFAULT, CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW,
            GWLP_USERDATA, GetMessageW, GetWindowLongPtrW, IDC_ARROW, KillTimer, LoadCursorW,
            LoadIconW, MSG, PostMessageW, PostQuitMessage, RegisterClassW, SetTimer,
            SetWindowLongPtrW, TranslateMessage, WINDOW_EX_STYLE, WM_CLOSE, WM_DESTROY, WM_TIMER,
            WNDCLASSW, WS_OVERLAPPEDWINDOW,
        },
    },
    core::{PCWSTR, w},
};
use wry::{
    NewWindowResponse, PermissionResponse, WebContext, WebView, WebViewBuilder,
    WebViewBuilderExtWindows, cookie::Cookie as BrowserCookie,
};

use super::{SignedIn, is_trusted};
use crate::{
    app::window::{self, Placement, Size},
    core::{
        debug_env,
        error::{Error, Result},
        logger,
    },
    uneti::{
        account::student_id_of,
        cookies::{self, Cookie},
        session::Snapshot,
    },
};

const TITLE: PCWSTR = w!("Đăng nhập UNETI");
const CLASS_NAME: PCWSTR = w!("uneti-login");
const APP_ICON: PCWSTR = PCWSTR(1 as _);
const SIZE: Size = Size {
    width: 920.0,
    height: 680.0,
};
const SCREEN_MARGIN: f64 = 20.0;
const POLL_TIMER: usize = 1;
const POLL_INTERVAL_MS: u32 = 600;
const READ_PROFILE: &str = include_str!("read_profile.js");

type Reply = oneshot::Sender<Result<SignedIn>>;

struct ParentWindow(HWND);

impl HasWindowHandle for ParentWindow {
    fn window_handle(&self) -> std::result::Result<WindowHandle<'_>, HandleError> {
        let handle = NonZeroIsize::new(self.0.0 as isize).ok_or(HandleError::Unavailable)?;
        let raw = RawWindowHandle::Win32(Win32WindowHandle::new(handle));
        Ok(unsafe { WindowHandle::borrow_raw(raw) })
    }
}

struct Attempt {
    window: isize,
    reply: Mutex<Option<Reply>>,
    is_checking: AtomicBool,
    is_closing: AtomicBool,
}

impl Attempt {
    fn finish(&self, result: Result<SignedIn>) {
        let reply = self
            .reply
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .take();
        if let Some(reply) = reply {
            let _ = reply.send(result);
        }
        self.close();
    }

    fn close(&self) {
        let window = HWND(self.window as *mut _);
        let _ = unsafe { PostMessageW(Some(window), WM_CLOSE, WPARAM(0), LPARAM(0)) };
    }
}

struct Browser<'a> {
    webview: WebView,
    session: &'a Snapshot,
    attempt: Arc<Attempt>,
}

type BrowserSlot<'a> = RefCell<Option<Browser<'a>>>;

pub fn run(url: &str, data_dir: PathBuf, session: &Snapshot, reply: Reply) {
    match create_window() {
        Ok(window) => browse(window, url, data_dir, session, reply),
        Err(error) => {
            let _ = reply.send(Err(error));
        }
    }
}

fn browse(window: HWND, url: &str, data_dir: PathBuf, session: &Snapshot, reply: Reply) {
    let attempt = Arc::new(Attempt {
        window: window.0 as isize,
        reply: Mutex::new(Some(reply)),
        is_checking: AtomicBool::default(),
        is_closing: AtomicBool::default(),
    });
    let slot: BrowserSlot = RefCell::default();
    unsafe { SetWindowLongPtrW(window, GWLP_USERDATA, (&raw const slot) as isize) };
    let mut context = WebContext::new(Some(data_dir));
    match create_webview(window, url, &mut context) {
        Ok(webview) => {
            *slot.borrow_mut() = Some(Browser {
                webview,
                session,
                attempt,
            });
            unsafe { SetTimer(Some(window), POLL_TIMER, POLL_INTERVAL_MS, None) };
            window::show(window);
        }
        Err(error) => attempt.finish(Err(Error::new(format!(
            "The browser did not open: {error}"
        )))),
    }
    run_messages();
}

fn create_window() -> Result<HWND> {
    let window = unsafe {
        let module = GetModuleHandleW(None)?;
        RegisterClassW(&WNDCLASSW {
            lpfnWndProc: Some(handle_message),
            hInstance: module.into(),
            hIcon: LoadIconW(Some(module.into()), APP_ICON).unwrap_or_default(),
            hCursor: LoadCursorW(None, IDC_ARROW)?,
            hbrBackground: HBRUSH(GetStockObject(BLACK_BRUSH).0),
            lpszClassName: CLASS_NAME,
            ..Default::default()
        });
        CreateWindowExW(
            WINDOW_EX_STYLE::default(),
            CLASS_NAME,
            TITLE,
            WS_OVERLAPPEDWINDOW,
            CW_USEDEFAULT,
            CW_USEDEFAULT,
            CW_USEDEFAULT,
            CW_USEDEFAULT,
            None,
            None,
            Some(module.into()),
            None,
        )?
    };
    let on_the_right = Placement::Right {
        margin: SCREEN_MARGIN,
    };
    window::place(window, SIZE, on_the_right)?;
    Ok(window)
}

fn create_webview(window: HWND, url: &str, context: &mut WebContext) -> wry::Result<WebView> {
    let builder = WebViewBuilder::new_with_web_context(context);
    let builder = match debug_env::var("UNETI_BROWSER_ARGS") {
        Some(arguments) => builder.with_additional_browser_args(arguments),
        None => builder,
    };
    builder
        .with_url(url)
        .with_incognito(true)
        .with_devtools(cfg!(debug_assertions))
        .with_hotkeys_zoom(false)
        .with_general_autofill_enabled(false)
        .with_browser_accelerator_keys(false)
        .with_default_context_menus(false)
        .with_navigation_handler(|address| is_trusted(&address))
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_permission_handler(|_| PermissionResponse::Deny)
        .build(&ParentWindow(window))
}

fn run_messages() {
    let mut message = MSG::default();
    while unsafe { GetMessageW(&mut message, None, 0, 0) }.as_bool() {
        unsafe {
            let _ = TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
}

unsafe extern "system" fn handle_message(
    window: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let slot = unsafe {
        let pointer = GetWindowLongPtrW(window, GWLP_USERDATA) as *const BrowserSlot;
        pointer.as_ref()
    };
    match (message, slot) {
        (WM_TIMER, Some(slot)) => {
            if let Some(browser) = slot.borrow().as_ref() {
                browser.check();
            }
        }
        (WM_CLOSE, Some(slot)) => close_window(window, slot),
        (WM_DESTROY, _) => unsafe { PostQuitMessage(0) },
        _ => return unsafe { DefWindowProcW(window, message, wparam, lparam) },
    }
    LRESULT(0)
}

fn close_window(window: HWND, slot: &BrowserSlot) {
    let Ok(mut browser) = slot.try_borrow_mut() else {
        if let Some(browser) = slot.borrow().as_ref() {
            browser.attempt.is_closing.store(true, Ordering::Relaxed);
        }
        return;
    };
    drop(browser.take());
    unsafe {
        let _ = KillTimer(Some(window), POLL_TIMER);
        let _ = DestroyWindow(window);
    }
}

impl Browser<'_> {
    fn check(&self) {
        let attempt = &self.attempt;
        if self.session.ensure_active().is_err() {
            attempt.close();
            return;
        }
        if attempt.is_checking.swap(true, Ordering::Relaxed) {
            return;
        }
        let cookies = self.signed_in_cookies();
        if attempt.is_closing.load(Ordering::Relaxed) {
            attempt.close();
        } else if cookies.is_empty() || !self.read_profile(cookies) {
            attempt.is_checking.store(false, Ordering::Relaxed);
        }
    }

    fn signed_in_cookies(&self) -> Vec<Cookie> {
        if !self.webview.url().is_ok_and(|address| is_trusted(&address)) {
            return Vec::new();
        }
        let cookies = self.webview.cookies().unwrap_or_default();
        cookies::usable(cookies.iter().map(convert_cookie).collect())
    }

    fn read_profile(&self, cookies: Vec<Cookie>) -> bool {
        let attempt = self.attempt.clone();
        let started = self
            .webview
            .evaluate_script_with_callback(READ_PROFILE, move |result| {
                let profile: Value = serde_json::from_str(&result).unwrap_or_default();
                if student_id_of(&profile).is_none() {
                    attempt.is_checking.store(false, Ordering::Relaxed);
                    return;
                }
                attempt.finish(Ok(SignedIn {
                    cookies: cookies.clone(),
                    profile,
                }));
            });
        if let Err(error) = &started {
            logger::warn(format!("[login] the page was not read: {error}"));
        }
        started.is_ok()
    }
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
