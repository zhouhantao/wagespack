//! The resident is an owned, layered window without a WebView. Only this module
//! touches Win32. Hit testing follows the per-pixel alpha, including holes.
use super::Event;
use std::{
    cell::{Cell, OnceCell},
    ptr::{null, null_mut},
    sync::mpsc::Sender,
};
use tauri::Window;
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, SIZE, WPARAM},
    Graphics::Gdi::*,
    UI::{
        Input::KeyboardAndMouse::{ReleaseCapture, SetCapture},
        WindowsAndMessaging::*,
    },
};

thread_local! {
    // One always-present host. Never place Rust pointers in window user data.
    static EVENTS: OnceCell<Sender<Event>> = const { OnceCell::new() };
    static DOWN: Cell<Option<(i32,i32)>> = const { Cell::new(None) };
}

fn post(event: Event) {
    EVENTS.with(|cell| {
        if let Some(tx) = cell.get() {
            let _ = tx.send(event);
        }
    });
}

// Tao's own windows use CS_OWNDC. A layered window needs a separate
// class without that style. Its lifetime is bounded by its hidden owner.
#[derive(Clone, Copy)]
pub struct Surface(isize);

impl Surface {
    pub fn present(self, x: i32, y: i32, topmost: bool) -> bool {
        let order = if topmost {
            HWND_TOPMOST
        } else {
            HWND_NOTOPMOST
        };
        // SAFETY: the worker only uses this handle while the owner exists.
        unsafe {
            SetWindowPos(
                self.0 as HWND,
                order,
                x,
                y,
                0,
                0,
                SWP_NOSIZE | SWP_SHOWWINDOW | SWP_NOACTIVATE,
            ) != 0
        }
    }
    pub fn hide(self) {
        unsafe {
            ShowWindowAsync(self.0 as HWND, SW_HIDE);
        }
    }
}

pub fn attach(window: &Window, events: Sender<Event>) -> Option<Surface> {
    let owner = window.hwnd().ok()?.0;
    EVENTS.with(|cell| {
        let _ = cell.set(events);
    });
    // SAFETY: create and dispatch the window on the main loop. The class
    // and title are static, and no pointer to Rust state crosses the ABI.
    unsafe {
        let instance = GetWindowLongPtrW(owner, GWLP_HINSTANCE) as _;
        let name = windows_sys::core::w!("WagespackResident");
        let class = WNDCLASSW {
            hInstance: instance,
            lpszClassName: name,
            hCursor: LoadCursorW(null_mut(), IDC_HAND),
            lpfnWndProc: Some(messages),
            ..Default::default()
        };
        if RegisterClassW(&class) == 0 {
            return None;
        }
        let hwnd = CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOOLWINDOW,
            name,
            windows_sys::core::w!("wagespack Pet"),
            WS_POPUP,
            0,
            0,
            152,
            218,
            owner,
            null_mut(),
            instance,
            null(),
        );
        (!hwnd.is_null()).then_some(Surface(hwnd as isize))
    }
}

pub fn animations_allowed() -> bool {
    let mut enabled: i32 = 1;
    // SAFETY: SPI_GETCLIENTAREAANIMATION writes a Win32 BOOL.
    unsafe {
        SystemParametersInfoW(
            SPI_GETCLIENTAREAANIMATION,
            0,
            (&mut enabled as *mut i32).cast(),
            0,
        );
    }
    enabled != 0
}

unsafe extern "system" fn messages(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    let x = (lp as i16) as i32;
    let y = ((lp >> 16) as i16) as i32;
    match msg {
        WM_LBUTTONDOWN | WM_LBUTTONDBLCLK => {
            DOWN.set(Some((x, y)));
            SetCapture(hwnd);
            return 0;
        }
        WM_MOUSEMOVE => {
            if let Some((sx, sy)) = DOWN.get() {
                if (sx - x).abs().max((sy - y).abs()) >= 6 {
                    DOWN.set(None);
                    ReleaseCapture();
                    // Let Windows handle dragging, monitors and cancellation.
                    PostMessageW(
                        hwnd,
                        WM_NCLBUTTONDOWN,
                        HTCAPTION as usize,
                        GetMessagePos() as isize,
                    );
                    return 0;
                }
            }
        }
        WM_LBUTTONUP => {
            if DOWN.take().is_some() {
                ReleaseCapture();
                post(Event::Click);
            }
            return 0;
        }
        WM_CAPTURECHANGED | WM_CANCELMODE => DOWN.set(None),
        WM_RBUTTONUP => {
            post(Event::Menu);
            return 0;
        }
        WM_EXITSIZEMOVE | WM_MOVE => {
            let mut rect = RECT::default();
            if GetWindowRect(hwnd, &mut rect) != 0 {
                post(Event::Place(
                    tauri::PhysicalPosition::new(rect.left, rect.top),
                    msg == WM_EXITSIZEMOVE,
                ));
            }
        }
        WM_CLOSE => {
            post(Event::Hide);
            return 0;
        }
        WM_SETTINGCHANGE => post(Event::Repaint),
        WM_KEYDOWN if (lp & (1 << 30)) == 0 => match wp {
            0x0d | 0x20 => {
                post(Event::Click);
                return 0;
            }
            0x1b => {
                post(Event::Close);
                return 0;
            }
            _ => {}
        },
        _ => {}
    }
    DefWindowProcW(hwnd, msg, wp, lp)
}

pub fn paint(surface: Surface, (w, h): (usize, usize), pixels: &[u32]) -> bool {
    if w.checked_mul(h) != Some(pixels.len()) || pixels.is_empty() || w > 1536 || h > 2048 {
        return false;
    }
    let mut info = BITMAPINFO::default();
    info.bmiHeader = BITMAPINFOHEADER {
        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: w as i32,
        biHeight: -(h as i32),
        biPlanes: 1,
        biBitCount: 32,
        biCompression: BI_RGB,
        ..Default::default()
    };
    let blend = BLENDFUNCTION {
        BlendOp: AC_SRC_OVER as u8,
        BlendFlags: 0,
        SourceConstantAlpha: 255,
        AlphaFormat: AC_SRC_ALPHA as u8,
    };
    let size = SIZE {
        cx: w as i32,
        cy: h as i32,
    };
    let source = POINT { x: 0, y: 0 };
    // SAFETY: the DIB is top-down BGRA32, one aligned u32 per pixel. The
    // length check above covers exactly this allocation. Select the original
    // bitmap back before releasing both native objects on every path.
    unsafe {
        let dc = CreateCompatibleDC(null_mut());
        if dc.is_null() {
            return false;
        }
        let mut bits = null_mut();
        let bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
        let mut ok = false;
        if !bitmap.is_null() {
            if !bits.is_null() {
                std::ptr::copy_nonoverlapping(pixels.as_ptr(), bits.cast::<u32>(), pixels.len());
                let previous = SelectObject(dc, bitmap);
                if !previous.is_null() {
                    ok = UpdateLayeredWindow(
                        surface.0 as HWND,
                        null_mut(),
                        null(),
                        &size,
                        dc,
                        &source,
                        0,
                        &blend,
                        ULW_ALPHA,
                    ) != 0;

                    SelectObject(dc, previous);
                }
            }
            DeleteObject(bitmap);
        }
        DeleteDC(dc);
        ok
    }
}
