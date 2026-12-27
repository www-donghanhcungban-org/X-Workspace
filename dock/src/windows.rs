//! Chỉ luồng UI sở hữu HWND. Luồng đọc gửi dữ liệu qua kênh hữu hạn, không truyền con trỏ qua PostMessage.
use super::*;
use std::{
    mem::{size_of, zeroed},
    ptr::{null, null_mut},
    sync::mpsc,
    time::Instant,
};
use windows_sys::w;
use windows_sys::Win32::{
    Foundation::*,
    Graphics::{Dwm::*, Gdi::*},
    NetworkManagement::IpHelper::*,
    System::{LibraryLoader::GetModuleHandleW, SystemInformation::*, Threading::GetSystemTimes},
    UI::{Controls::*, HiDpi::*, Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
};

const UPDATE: u32 = WM_APP + 1;
const PRESS: u32 = WM_APP + 2;
const REFLOW: u32 = WM_APP + 3;
const BG: u32 = 0x281e14;
const FG: u32 = 0xf7f9f6;
const GREEN: u32 = 0xb8f1a0;
const AMBER: u32 = 0x94d7ff;
const MUTED: u32 = 0xccc3b8;
const CARD: u32 = 0x3b3022;

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

unsafe fn fill(dc: HDC, rect: &RECT, color: u32) {
    let brush = CreateSolidBrush(color);
    FillRect(dc, rect, brush);
    DeleteObject(brush);
}

unsafe fn paint(d: &DRAWITEMSTRUCT) {
    let mut label = [0u16; 200];
    let len = GetWindowTextW(d.hwndItem, label.as_mut_ptr(), label.len() as i32);
    let mut r = d.rcItem;
    let dc = d.hDC;
    let disabled = d.itemState & ODS_DISABLED != 0;
    let hot = d.itemState & (ODS_SELECTED | ODS_FOCUS) != 0;
    let primary = d.CtlID == 9 || d.CtlID == 11;
    let mut pt = POINT::default();
    GetCursorPos(&mut pt);
    let hover = WindowFromPoint(pt) == d.hwndItem && !disabled;
    let color = if primary && !disabled {
        if hot || hover {
            0xd3ffbc
        } else {
            GREEN
        }
    } else if hot || hover {
        0x604932
    } else if d.CtlID >= 15 {
        BG
    } else {
        CARD
    };
    fill(dc, &r, BG);
    let brush = CreateSolidBrush(color);
    let prev = SelectObject(dc, brush);
    let pen = SelectObject(dc, GetStockObject(NULL_PEN));
    let radius = if d.CtlID == 9 { r.bottom } else { r.bottom / 2 };
    RoundRect(dc, 0, 0, r.right + 1, r.bottom + 1, radius, radius);
    SelectObject(dc, pen);
    SelectObject(dc, prev);
    DeleteObject(brush);
    let font = SendMessageW(d.hwndItem, WM_GETFONT, 0, 0) as HFONT;
    let old = SelectObject(dc, font);
    SetBkMode(dc, TRANSPARENT as i32);
    let warn = d.CtlID <= 8 && GetWindowLongPtrW(d.hwndItem, GWLP_USERDATA) == 1;
    SetTextColor(
        dc,
        if warn {
            AMBER
        } else if primary && !disabled {
            BG
        } else if disabled {
            MUTED
        } else {
            FG
        },
    );
    r.left += 6;
    r.right -= 6;
    DrawTextW(
        dc,
        label.as_ptr(),
        len,
        &mut r,
        DT_SINGLELINE | DT_CENTER | DT_VCENTER | DT_END_ELLIPSIS | DT_NOPREFIX,
    );
    SelectObject(dc, old);
    if d.itemState & ODS_FOCUS != 0 {
        r.top += 3;
        r.bottom -= 3;
        DrawFocusRect(dc, &r);
    }
}

unsafe extern "system" fn proc(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match msg {
        WM_DRAWITEM if l != 0 => {
            paint(&*(l as *const DRAWITEMSTRUCT));
            1
        }
        WM_ERASEBKGND => {
            let mut r = RECT::default();
            GetClientRect(hwnd, &mut r);
            fill(
                w as HDC,
                &r,
                if GetWindowLongPtrW(hwnd, GWLP_USERDATA) == 1 {
                    0
                } else {
                    BG
                },
            );
            1
        }
        WM_COMMAND if w >> 16 == BN_CLICKED as usize => {
            PostMessageW(hwnd, PRESS, w & 0xffff, 0);
            0
        }
        WM_DISPLAYCHANGE | WM_DPICHANGED | WM_SETTINGCHANGE => {
            PostMessageW(hwnd, REFLOW, 0, 0);
            0
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, msg, w, l),
    }
}

#[derive(Default)]
struct Performance {
    prior: Option<(Instant, u64, u64, u64)>,
}
impl Performance {
    unsafe fn sample(&mut self) -> String {
        let mut mem = MEMORYSTATUSEX {
            dwLength: size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        if GlobalMemoryStatusEx(&mut mem) == 0 {
            return String::new();
        }
        let mut a = FILETIME::default();
        let mut b = a;
        let mut c = a;
        if GetSystemTimes(&mut a, &mut b, &mut c) == 0 {
            return String::new();
        }
        let time = |t: FILETIME| ((t.dwHighDateTime as u64) << 32) + t.dwLowDateTime as u64;
        let (idle, total) = (time(a), time(b) + time(c));
        let mut bytes = 0u64;
        let mut table = null_mut();
        if GetIfTable2(&mut table) == 0 && !table.is_null() {
            let rows =
                std::slice::from_raw_parts((*table).Table.as_ptr(), (*table).NumEntries as usize);
            for r in rows.iter().filter(|r| r.OperStatus == 1 && r.Type != 24) {
                bytes = bytes.saturating_add(r.InOctets).saturating_add(r.OutOctets);
            }
            FreeMibTable(table.cast());
        }
        let now = Instant::now();
        let mut text = format!("RAM {}%", mem.dwMemoryLoad);
        if let Some((at, i, t, n)) = self.prior.replace((now, idle, total, bytes)) {
            let dt = total.saturating_sub(t).max(1);
            let cpu = dt.saturating_sub(idle.saturating_sub(i)) * 100 / dt;
            let rate = bytes.saturating_sub(n) as f64
                / 1024.0
                / now.duration_since(at).as_secs_f64().max(0.001);
            text = format!("CPU {cpu}%     /     {text}     /     Mạng {rate:.0} KiB/s");
        }
        text
    }
}

unsafe extern "system" fn collect(m: HMONITOR, _: HDC, _: *mut RECT, data: LPARAM) -> i32 {
    (*(data as *mut Vec<HMONITOR>)).push(m);
    1
}

struct Ui {
    hwnd: HWND,
    buttons: [HWND; 20],
    font: HFONT,
    screen: usize,
    open: bool,
    demo: bool,
    snap: Snapshot,
    request: u64,
    busy: bool,
    note: String,
    perf: Performance,
    stats: String,
    updated: Instant,
    offline: bool,
    hover: usize,
}
impl Ui {
    unsafe fn text(&self, id: usize, text: &str, enabled: bool) {
        let h = self.buttons[id];
        SetWindowTextW(h, wide(text).as_ptr());
        EnableWindow(h, enabled as i32);
        InvalidateRect(h, null(), 0);
    }
    unsafe fn render(&mut self) {
        let mut monitors = Vec::<HMONITOR>::new();
        EnumDisplayMonitors(
            null_mut(),
            null(),
            Some(collect),
            &mut monitors as *mut _ as isize,
        );
        if monitors.is_empty() {
            return;
        }
        self.screen %= monitors.len();
        let monitor = monitors[self.screen];
        let mut info = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if GetMonitorInfoW(monitor, &mut info) == 0 {
            return;
        }
        let r = info.rcWork;
        let mut dpi = 96;
        let mut y_dpi = 96;
        GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut y_dpi);
        let height = if self.open {
            244 + 42 * self.snap.slots.len() as i32
        } else {
            50
        };
        let width = if self.open { 420 } else { 278 };
        let scale = (dpi as f64 / 96.)
            .min((r.bottom - r.top - 12) as f64 / height as f64)
            .min((r.right - r.left - 12) as f64 / width as f64)
            .max(0.5);
        let px = |v: i32| (v as f64 * scale).round() as i32;
        let (w, h) = (px(width), px(height));
        let x = r.left + (r.right - r.left - w) / 2;
        let y = r.bottom - h - px(6);
        SetWindowPos(self.hwnd, HWND_TOPMOST, x, y, w, h, SWP_NOACTIVATE);
        let old = self.font;
        self.font = CreateFontW(
            -px(15),
            0,
            0,
            0,
            550,
            0,
            0,
            0,
            DEFAULT_CHARSET as u32,
            0,
            0,
            CLEARTYPE_QUALITY as u32,
            0,
            w!("Segoe UI"),
        );
        let mut used = [false; 20];
        let mut put = |id: usize, x, y, width, height, text: &str, enabled| {
            used[id] = true;
            let h = self.buttons[id];
            SendMessageW(h, WM_SETFONT, self.font as usize, 0);
            SetWindowPos(
                h,
                null_mut(),
                px(x),
                px(y),
                px(width),
                px(height),
                SWP_NOACTIVATE | SWP_NOZORDER | SWP_SHOWWINDOW,
            );
            self.text(id, text, enabled);
        };
        let heading = if self.offline {
            "Mất kết nối".into()
        } else {
            self.snap.headline()
        };
        put(
            9,
            7,
            6,
            264,
            38,
            &format!("{}   {}", heading, if self.open { "⌄" } else { "⌃" }),
            true,
        );
        if self.open {
            put(
                13,
                278,
                6,
                74,
                38,
                &format!("Màn {}", self.screen + 1),
                monitors.len() > 1,
            );
            put(14, 358, 6, 55, 38, "Đóng", true);
            let lines = if self.offline {
                ["Chưa cập nhật".into(), String::new()]
            } else {
                self.snap.summary()
            };
            put(15, 8, 49, 404, 23, &lines[0], false);
            put(16, 8, 72, 404, 23, &lines[1], false);
            let mut top = 101;
            let active = !self.busy && !self.offline;
            for s in &self.snap.slots {
                let id = s.id as usize;
                SetWindowLongPtrW(self.buttons[id], GWLP_USERDATA, s.alert() as isize);
                put(
                    id,
                    10,
                    top,
                    400,
                    37,
                    if self.offline {
                        "Đợi kết nối".into()
                    } else {
                        s.label()
                    }
                    .as_str(),
                    active && s.can_take,
                );
                top += 42;
            }
            put(
                10,
                10,
                top + 5,
                129,
                36,
                "Dừng nhóm",
                active
                    && self.snap.slots.iter().any(|s| {
                        matches!(s.state.as_str(), "login" | "working" | "starting" | "rest")
                    }),
            );
            put(
                11,
                145,
                top + 5,
                129,
                36,
                "Chạy lại",
                active && self.snap.slots.iter().any(|s| s.state == "dock"),
            );
            put(12, 280, top + 5, 130, 36, "Về lưới", active);
            put(17, 6, top + 46, 408, 25, &self.stats, false);
            let hint = if self.busy {
                "Đang chờ Companion…"
            } else if self.note.is_empty() {
                "Chọn ô để tiếp quản · Esc thu gọn"
            } else {
                &self.note
            };
            put(18, 5, top + 72, 410, 25, hint, false);
            put(
                19,
                5,
                top + 99,
                410,
                24,
                if self.demo {
                    "BẢN THỬ    /    Dữ liệu mô phỏng"
                } else if self.snap.overlap {
                    "Các ô gối mép · Thử giảm số cửa sổ"
                } else {
                    "X-Workspace    /    Companion"
                },
                false,
            );
        }
        for (i, h) in self.buttons.iter().enumerate().skip(1) {
            if !used[i] {
                ShowWindow(*h, SW_HIDE);
                SendMessageW(*h, WM_SETFONT, self.font as usize, 0);
            }
        }
        if !old.is_null() {
            DeleteObject(old);
        }
        InvalidateRect(self.hwnd, null(), 1);
    }

    unsafe fn click(&mut self, id: usize) {
        match id {
            9 => {
                self.open = !self.open;
                if self.open {
                    self.stats = self.perf.sample()
                }
            }
            13 => self.screen += 1,
            14 => {
                DestroyWindow(self.hwnd);
                return;
            }
            _ if self.busy || self.offline || !self.open => return,
            _ => {
                self.request += 1;
                let Some(cmd) = self.snap.command(id, self.request) else {
                    return;
                };
                if self.demo {
                    if id == 12 {
                        self.snap = Snapshot::parse(DEMO).unwrap();
                    } else {
                        for s in &mut self.snap.slots {
                            if id == s.id as usize {
                                s.state = "takeover".into();
                                s.attention = None;
                                s.can_take = false;
                            } else if id == 10 && s.can_take {
                                s.state = "dock".into()
                            } else if id == 11 && s.state == "dock" {
                                s.state = "working".into()
                            }
                        }
                    }
                    self.note = "Bấm Về lưới để đặt lại bản thử".into();
                } else {
                    self.busy = true;
                    use std::io::Write;
                    if writeln!(io::stdout().lock(), "{cmd}").is_err() {
                        DestroyWindow(self.hwnd);
                        return;
                    }
                }
            }
        }
        self.render();
    }
}

pub fn run(demo: bool, smoke: bool) -> Result<(), &'static str> {
    let started = Instant::now();
    if demo && !smoke {
        // Mở tệp EXE để thử không cần cửa sổ console.
        unsafe {
            windows_sys::Win32::System::Console::FreeConsole();
        }
    }
    // Không giữ tham chiếu Rust tới Ui trong WndProc vì Win32 có thể gọi lồng nhau.
    let initial = if demo {
        Snapshot::parse(DEMO)
    } else {
        read_frame(&mut io::stdin().lock())
    };
    let Some(snap) = initial else {
        return Err("Không đọc được dữ liệu thử");
    };
    unsafe {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let instance = GetModuleHandleW(null());
        let wc = WNDCLASSW {
            lpfnWndProc: Some(proc),
            hInstance: instance,
            lpszClassName: w!("XWorkspaceDock"),
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            ..zeroed()
        };
        if RegisterClassW(&wc) == 0 {
            return Err("RegisterClassW");
        }
        let hwnd = CreateWindowExW(
            WS_EX_TOPMOST | WS_EX_TOOLWINDOW,
            wc.lpszClassName,
            w!("X-Workspace Dock"),
            WS_POPUP | WS_CLIPCHILDREN,
            0,
            0,
            10,
            10,
            null_mut(),
            null_mut(),
            instance,
            null(),
        );
        if hwnd.is_null() {
            return Err("CreateWindowExW");
        }
        let mut ui = Ui {
            hwnd,
            buttons: [null_mut(); 20],
            font: null_mut(),
            screen: 0,
            open: demo,
            demo,
            snap,
            request: 0,
            busy: false,
            note: String::new(),
            perf: Performance::default(),
            stats: String::new(),
            updated: Instant::now(),
            offline: false,
            hover: 0,
        };
        for i in [
            9, 13, 14, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 15, 16, 17, 18, 19,
        ] {
            let h = CreateWindowExW(
                0,
                w!("BUTTON"),
                null(),
                WS_CHILD | WS_TABSTOP | BS_OWNERDRAW as u32,
                0,
                0,
                0,
                0,
                hwnd,
                i as HMENU,
                instance,
                null(),
            );
            if h.is_null() {
                return Err("CreateWindowExW BUTTON");
            }
            ui.buttons[i] = h;
        }
        for (attr, value) in [
            (DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND),
            (DWMWA_USE_IMMERSIVE_DARK_MODE, 1),
            (DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_TRANSIENTWINDOW),
        ] {
            DwmSetWindowAttribute(hwnd, attr as u32, &value as *const i32 as _, 4);
        }
        let margin = MARGINS {
            cxLeftWidth: -1,
            cxRightWidth: -1,
            cyTopHeight: -1,
            cyBottomHeight: -1,
        };
        if DwmExtendFrameIntoClientArea(hwnd, &margin) >= 0 {
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, 1);
        }
        let (tx, rx) = mpsc::sync_channel(4);
        if !demo {
            let addr = hwnd as usize;
            std::thread::spawn(move || {
                let mut r = io::stdin().lock();
                while let Some(frame) = read_frame(&mut r) {
                    if tx.send(frame).is_err() || PostMessageW(addr as HWND, UPDATE, 0, 0) == 0 {
                        return;
                    }
                }
                PostMessageW(addr as HWND, WM_CLOSE, 0, 0);
            });
        }
        if demo {
            ui.stats = ui.perf.sample();
        }
        ui.render();
        ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        // windowsHide có thể buộc lần ShowWindow đầu tiên ẩn đi cả cửa sổ GUI.
        SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
        if smoke {
            UpdateWindow(hwnd);
            if IsWindowVisible(hwnd) == 0 || IsWindowEnabled(ui.buttons[3]) == 0 {
                return Err("Không hiện được bảng hoặc ô thứ ba");
            }
            let elapsed = started.elapsed();
            ui.click(3);
            ui.click(10);
            if ui.snap.slots[0].state != "dock" {
                return Err("Không dừng được nhóm");
            }
            ui.click(11);
            if ui.snap.slots[0].state != "working"
                || ui.snap.slots[2].state != "takeover"
                || ui.snap.slots[3].state != "user"
            {
                return Err("Chạy lại sai phạm vi");
            }
            ui.click(12);
            if ui.snap.slots[2].state != "rest" {
                return Err("Không khôi phục được bản thử");
            }
            ui.click(9);
            if IsWindowVisible(ui.buttons[3]) != 0 || IsWindowVisible(ui.buttons[9]) == 0 {
                return Err("Không thu gọn được bảng");
            }
            println!(
                "OK · Win32 · 4 ô · tiếp quản · dừng/chạy nhóm · thu gọn · tạo cửa sổ {} ms",
                elapsed.as_millis()
            );
            DestroyWindow(hwnd);
        }
        if !smoke {
            SetTimer(hwnd, 1, 2000, None);
        }
        let mut msg = MSG::default();
        let mut down = None;
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            match msg.message {
                UPDATE if msg.hwnd == hwnd => {
                    let Ok(s) = rx.try_recv() else { continue };
                    if s.session != ui.snap.session || s.seq <= ui.snap.seq {
                        continue;
                    }
                    if let Some(ack) = &s.ack {
                        if ui.busy && ack.request == ui.request {
                            ui.busy = false;
                            ui.note = match ack.result.as_str() {
                                "ok" => "Đã thực hiện",
                                "held" => "Kiểm tra ô trước khi tiếp tục",
                                "manual" => "Chọn cửa sổ thủ công trong Chrome",
                                _ => "Trạng thái đã đổi · Chọn lại",
                            }
                            .into();
                        }
                    }
                    ui.offline = false;
                    ui.updated = Instant::now();
                    ui.snap = s;
                    ui.render();
                }
                WM_TIMER if msg.hwnd == hwnd => {
                    if !demo && !ui.offline && ui.updated.elapsed().as_secs() > 45 {
                        ui.offline = true;
                        ui.render();
                    }
                    if ui.open {
                        ui.stats = ui.perf.sample();
                        ui.text(17, &ui.stats, false);
                    }
                }
                WM_KEYDOWN if msg.wParam == VK_ESCAPE as usize && ui.open => ui.click(9),
                WM_KEYDOWN if msg.wParam == VK_RETURN as usize => {
                    let id = GetDlgCtrlID(msg.hwnd);
                    if id > 0 && IsWindowEnabled(msg.hwnd) != 0 {
                        ui.click(id as usize)
                    }
                }
                PRESS if msg.hwnd == hwnd => {
                    let id = msg.wParam;
                    if matches!(id,1..=8|10..=12)
                        && down.take().is_some_and(|seq| seq != ui.snap.seq)
                    {
                        ui.note = "Trạng thái vừa đổi · Chọn lại".into();
                        ui.render();
                    } else {
                        ui.click(id)
                    }
                }
                REFLOW if msg.hwnd == hwnd => ui.render(),
                _ => {
                    if msg.message == WM_MOUSEMOVE {
                        let new = ui.buttons.iter().position(|h| *h == msg.hwnd).unwrap_or(0);
                        if new != ui.hover {
                            if ui.hover != 0 {
                                InvalidateRect(ui.buttons[ui.hover], null(), 0);
                            }
                            if new != 0 {
                                InvalidateRect(msg.hwnd, null(), 0);
                            }
                            ui.hover = new;
                        }
                    }
                    if msg.message == WM_LBUTTONDOWN || msg.message == WM_KEYDOWN {
                        down = Some(ui.snap.seq);
                    }
                    if IsDialogMessageW(hwnd, &msg) == 0 {
                        TranslateMessage(&msg);
                        DispatchMessageW(&msg);
                    }
                }
            }
        }
        if !ui.font.is_null() {
            DeleteObject(ui.font);
        }
    }
    Ok(())
}

#[cfg(test)]
#[test]
fn windows_demo_smoke() {
    run(true, true).unwrap();
}
