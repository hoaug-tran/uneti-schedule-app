use std::path::PathBuf;

use tauri::{AppHandle, WebviewWindow, WebviewWindowBuilder, Wry, webview::PlatformWebview};
use webview2_com::{
    Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        COREWEBVIEW2_PERMISSION_STATE_DENY, ICoreWebView2, ICoreWebView2_19, ICoreWebView2Settings,
        ICoreWebView2Settings3, ICoreWebView2Settings4, ICoreWebView2Settings6,
    },
    PermissionRequestedEventHandler,
};
use windows::core::{Interface, Result};

use crate::core::{debug_env, logger};

type WindowBuilder<'a> = WebviewWindowBuilder<'a, Wry, AppHandle>;

const WRY_DEFAULT_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

pub fn with_test_profile<'a>(builder: WindowBuilder<'a>) -> WindowBuilder<'a> {
    let Some(dir) = debug_env::var("UNETI_TEST_USER_DATA") else {
        return builder;
    };
    let extra_args = debug_env::var("UNETI_BROWSER_ARGS").unwrap_or_default();
    builder
        .data_directory(PathBuf::from(dir).join("webview"))
        .additional_browser_args(&format!("{WRY_DEFAULT_ARGS} {extra_args}"))
}

pub fn lock_down(webview: PlatformWebview) {
    let result = unsafe {
        webview.controller().CoreWebView2().and_then(|core| {
            deny_permissions(&core)?;
            disable_browser_features(&core.Settings()?)
        })
    };
    if let Err(error) = result {
        logger::error(format!("[webview] could not be locked down: {error}"));
    }
}

pub fn set_low_memory(window: &WebviewWindow, is_low: bool) {
    let level = if is_low {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
    } else {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
    };
    let _ = window.with_webview(move |webview| {
        let result = unsafe {
            webview
                .controller()
                .CoreWebView2()
                .and_then(|core| core.cast::<ICoreWebView2_19>())
                .and_then(|core| core.SetMemoryUsageTargetLevel(level))
        };
        if let Err(error) = result {
            logger::warn(format!("[webview] memory target was not set: {error}"));
        }
    });
}

unsafe fn deny_permissions(core: &ICoreWebView2) -> Result<()> {
    let handler = PermissionRequestedEventHandler::create(Box::new(|_, request| {
        request.map_or(Ok(()), |request| unsafe {
            request.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)
        })
    }));
    let mut token = 0;
    unsafe { core.add_PermissionRequested(&handler, &mut token) }
}

unsafe fn disable_browser_features(settings: &ICoreWebView2Settings) -> Result<()> {
    unsafe {
        settings.SetAreDefaultContextMenusEnabled(false)?;
        settings.SetIsStatusBarEnabled(false)?;
        settings
            .cast::<ICoreWebView2Settings3>()?
            .SetAreBrowserAcceleratorKeysEnabled(false)?;
        let autofill = settings.cast::<ICoreWebView2Settings4>()?;
        autofill.SetIsPasswordAutosaveEnabled(false)?;
        autofill.SetIsGeneralAutofillEnabled(false)?;
        settings
            .cast::<ICoreWebView2Settings6>()?
            .SetIsSwipeNavigationEnabled(false)
    }
}
