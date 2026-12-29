use std::sync::atomic::{AtomicIsize, Ordering};

use windows::Win32::{
    Foundation::{HWND, POINT, RECT},
    Graphics::{
        Dwm::{DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DwmSetWindowAttribute},
        Gdi::{GetMonitorInfoW, HMONITOR, MONITOR_DEFAULTTOPRIMARY, MONITORINFO, MonitorFromPoint},
    },
    UI::{
        HiDpi::GetDpiForWindow,
        WindowsAndMessaging::{
            GetClientRect, GetCursorPos, GetForegroundWindow, GetWindowRect, IsWindowVisible,
            MB_ICONERROR, MessageBoxW, SW_HIDE, SW_SHOW, SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER,
            SetForegroundWindow, SetWindowPos, ShowWindow, USER_DEFAULT_SCREEN_DPI,
        },
    },
};
use windows::core::HSTRING;

#[derive(Default)]
pub struct MainWindow(AtomicIsize);

impl MainWindow {
    pub fn set(&self, window: Option<HWND>) {
        let handle = window.map_or(0, |window| window.0 as isize);
        self.0.store(handle, Ordering::Relaxed);
    }

    pub fn get(&self) -> Option<HWND> {
        match self.0.load(Ordering::Relaxed) {
            0 => None,
            handle => Some(HWND(handle as *mut _)),
        }
    }

    pub fn is_visible(&self) -> bool {
        self.get()
            .is_some_and(|window| unsafe { IsWindowVisible(window) }.as_bool())
    }

    pub fn is_in_front(&self) -> bool {
        self.is_visible() && self.get() == Some(unsafe { GetForegroundWindow() })
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Size {
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Copy)]
pub enum Placement {
    Centered,
    Right { margin: f64 },
}

pub fn show(window: HWND) {
    unsafe {
        let _ = ShowWindow(window, SW_SHOW);
        let _ = SetForegroundWindow(window);
    }
}

pub fn hide(window: HWND) {
    let _ = unsafe { ShowWindow(window, SW_HIDE) };
}

pub fn show_error(title: &str, message: &str) {
    let (title, message) = (HSTRING::from(title), HSTRING::from(message));
    unsafe { MessageBoxW(None, &message, &title, MB_ICONERROR) };
}

pub fn round_corners(window: HWND) {
    let preference = DWMWCP_ROUND;
    let _ = unsafe {
        DwmSetWindowAttribute(
            window,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            (&raw const preference).cast(),
            size_of_val(&preference) as u32,
        )
    };
}

pub fn place(window: HWND, size: Size, placement: Placement) -> windows::core::Result<()> {
    let area = work_area_at_cursor();
    let moving = SWP_NOZORDER | SWP_NOACTIVATE;
    unsafe {
        SetWindowPos(window, None, area.left, area.top, 0, 0, moving | SWP_NOSIZE)?;
        let scale = f64::from(GetDpiForWindow(window)) / f64::from(USER_DEFAULT_SCREEN_DPI);
        let margin = match placement {
            Placement::Centered => 0,
            Placement::Right { margin } => (margin * scale) as i32,
        };
        let frame = frame_size(window)?;
        let fit = |content: f64, frame: i32, available: i32| {
            ((content * scale) as i32 + frame).min(available - 2 * margin)
        };
        let width = fit(size.width, frame.x, area.right - area.left);
        let height = fit(size.height, frame.y, area.bottom - area.top);
        let x = match placement {
            Placement::Centered => centered(area.left, area.right, width),
            Placement::Right { .. } => area.right - width - margin,
        };
        let y = centered(area.top, area.bottom, height);
        SetWindowPos(window, None, x, y, width, height, moving)
    }
}

fn frame_size(window: HWND) -> windows::core::Result<POINT> {
    let (mut outer, mut content) = (RECT::default(), RECT::default());
    unsafe {
        GetWindowRect(window, &mut outer)?;
        GetClientRect(window, &mut content)?;
    }
    Ok(POINT {
        x: outer.right - outer.left - content.right,
        y: outer.bottom - outer.top - content.bottom,
    })
}

fn centered(start: i32, end: i32, size: i32) -> i32 {
    start + (end - start - size) / 2
}

fn work_area_at_cursor() -> RECT {
    let mut cursor = POINT::default();
    let mut monitor = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    unsafe {
        let _ = GetCursorPos(&mut cursor);
        let handle: HMONITOR = MonitorFromPoint(cursor, MONITOR_DEFAULTTOPRIMARY);
        let _ = GetMonitorInfoW(handle, &mut monitor);
    }
    monitor.rcWork
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn centers_inside_the_work_area() {
        assert_eq!(centered(0, 1000, 800), 100);
        assert_eq!(centered(-1920, 0, 800), -1360);
        assert_eq!(centered(0, 600, 610), -5);
    }
}
