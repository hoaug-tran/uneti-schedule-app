use std::time::{Duration, Instant};

use gpui::{
    AnyWindowHandle, App, AppContext, AsyncApp, Entity, Global, GraphicalEnvironment, Task, Window,
    WindowKind, WindowOptions, WindowingRequest,
};
use gpui_base::Root;
use raw_window_handle::{HasWindowHandle, RawWindowHandle};
use windows::Win32::Foundation::HWND;

use super::{schedule::Schedule, shell::Shell, workspace::Workspace};
use crate::{
    app::{
        backend::Backend,
        window::{self as native, Placement, Size},
    },
    core::{debug_env, i18n::t, logger},
    storage::settings::MINIMIZE_HINT_SHOWN,
};

pub const SIZE: Size = Size {
    width: 800.0,
    height: 610.0,
};
const BLUR_DELAY: Duration = Duration::from_millis(150);
const TRAY_CLICK_TIME: Duration = Duration::from_millis(400);
const SLEEP_DELAY: Duration = Duration::from_secs(30);

enum Stage {
    Asleep,
    Waking,
    Awake(AnyWindowHandle),
}

struct Main {
    workspace: Entity<Workspace>,
    backend: Backend,
    stage: Stage,
    blurred_away_at: Option<Instant>,
    hiding: Option<Task<()>>,
}

impl Global for Main {}

pub fn init(workspace: Entity<Workspace>, cx: &mut App) {
    let backend = workspace.read(cx).backend.clone();
    cx.set_global(Main {
        workspace,
        backend,
        stage: Stage::Asleep,
        blurred_away_at: None,
        hiding: None,
    });
}

pub fn show(cx: &mut App) {
    let schedule = cx.global::<Main>().workspace.read(cx).schedule.clone();
    schedule.update(cx, Schedule::catch_up);
    let main = cx.global_mut::<Main>();
    main.hiding = None;
    match main.stage {
        Stage::Waking => {}
        Stage::Awake(_) => {
            let backend = main.backend.clone();
            cx.spawn(async move |_: &mut AsyncApp| present(&backend))
                .detach();
        }
        Stage::Asleep => {
            main.stage = Stage::Waking;
            cx.spawn(async move |cx: &mut AsyncApp| wake(cx).await)
                .detach();
        }
    }
}

fn present(backend: &Backend) {
    let Some(window) = backend.window.get() else {
        return;
    };
    if let Err(error) = native::place(window, SIZE, Placement::Centered) {
        logger::warn(format!("[window] could not be placed: {error}"));
    }
    native::show(window);
}

async fn wake(cx: &mut AsyncApp) {
    let result = open(cx).await;
    let backend = cx.update(|cx| {
        let main = cx.global_mut::<Main>();
        main.stage = match result {
            Ok(window) => Stage::Awake(window),
            Err(error) => {
                logger::error(format!("[window] did not open: {error}"));
                Stage::Asleep
            }
        };
        main.backend.clone()
    });
    if let Some(window) = backend.window.get() {
        native::round_corners(window);
    }
    present(&backend);
}

async fn open(cx: &mut AsyncApp) -> gpui::Result<AnyWindowHandle> {
    if cx.update(|cx| cx.graphical_environment().is_none()) {
        let windowed = WindowingRequest::Windowed(GraphicalEnvironment::detect());
        cx.update(|cx| cx.request_windowing(windowed)).await?;
    }
    let options = WindowOptions {
        titlebar: None,
        kind: WindowKind::PopUp,
        show: false,
        focus: false,
        is_resizable: false,
        is_minimizable: false,
        ..Default::default()
    };
    let window = cx.update(|cx| cx.open_window(options, build_root)).await?;
    Ok(window.into())
}

fn build_root(window: &mut Window, cx: &mut App) -> Entity<Root> {
    let main = cx.global::<Main>();
    let workspace = main.workspace.clone();
    main.backend.window.set(native_handle(window));
    window.set_window_title(&t("title"));
    window.on_window_should_close(cx, |_, cx| {
        hide(cx);
        false
    });
    let shell = cx.new(|cx| {
        cx.observe_window_activation(window, |_, window, cx| {
            if !window.is_window_active() {
                hide_after_blur(cx);
            }
        })
        .detach();
        Shell::new(workspace, window, cx)
    });
    cx.new(|cx| Root::new(shell, window, cx))
}

#[cfg(feature = "ui-test")]
pub fn handle(cx: &App) -> Option<AnyWindowHandle> {
    match cx.global::<Main>().stage {
        Stage::Awake(window) => Some(window),
        _ => None,
    }
}

fn native_handle(window: &Window) -> Option<HWND> {
    match HasWindowHandle::window_handle(window).ok()?.as_raw() {
        RawWindowHandle::Win32(handle) => Some(HWND(handle.hwnd.get() as *mut _)),
        _ => None,
    }
}

fn hide_after_blur(cx: &mut App) {
    if debug_env::is_unattended() {
        return;
    }
    cx.spawn(async move |cx: &mut AsyncApp| {
        cx.background_executor().timer(BLUR_DELAY).await;
        cx.update(|cx| {
            let window = &cx.global::<Main>().backend.window;
            if window.is_visible() && !window.is_in_front() {
                hide(cx);
                cx.global_mut::<Main>().blurred_away_at = Some(Instant::now());
            }
        });
    })
    .detach();
}

pub fn hide(cx: &mut App) {
    let backend = cx.global::<Main>().backend.clone();
    let task = cx.spawn(async move |cx: &mut AsyncApp| {
        if let Some(window) = backend.window.get() {
            native::hide(window);
        }
        cx.background_executor().timer(sleep_delay()).await;
        sleep(cx).await;
    });
    let main = cx.global_mut::<Main>();
    main.blurred_away_at = None;
    main.hiding = Some(task);
}

fn sleep_delay() -> Duration {
    debug_env::var("UNETI_SLEEP_DELAY_MS")
        .and_then(|delay| delay.parse().ok())
        .map_or(SLEEP_DELAY, Duration::from_millis)
}

async fn sleep(cx: &mut AsyncApp) {
    let is_closed = cx.update(|cx| {
        let main = cx.global_mut::<Main>();
        let Stage::Awake(window) = main.stage else {
            return false;
        };
        main.stage = Stage::Asleep;
        main.backend.window.set(None);
        window
            .update(cx, |_, window, _| window.remove_window())
            .is_ok()
    });
    if !is_closed {
        return;
    }
    let result = cx
        .update(|cx| cx.request_windowing(WindowingRequest::Headless))
        .await;
    if let Err(error) = result {
        logger::warn(format!("[window] graphics memory was kept: {error}"));
    }
}

pub fn toggle(cx: &mut App) {
    let main = cx.global::<Main>();
    let was_just_blurred = main
        .blurred_away_at
        .is_some_and(|time| time.elapsed() < TRAY_CLICK_TIME);
    if main.backend.window.is_visible() {
        hide(cx);
    } else if !was_just_blurred {
        show(cx);
    }
}

pub fn minimize(cx: &mut App) {
    hide(cx);
    let backend = &cx.global::<Main>().backend;
    if backend.settings.flag(MINIMIZE_HINT_SHOWN, false) {
        return;
    }
    if let Err(error) = backend.settings.set(MINIMIZE_HINT_SHOWN, true) {
        logger::warn(format!("[window] the hint state was not saved: {error}"));
    }
    backend.notify(t("title"), t("minimizedNotification"));
}
