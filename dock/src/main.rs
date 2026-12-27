#![cfg_attr(not(windows), allow(dead_code))]
#[cfg(windows)]
mod windows;

use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{self, BufRead, Read};

#[derive(Deserialize, Debug)]
#[serde(deny_unknown_fields)]
struct Snapshot {
    session: String,
    seq: u64,
    overlap: bool,
    totals: Option<Totals>,
    slots: Vec<Slot>,
    ack: Option<Ack>,
}
#[derive(Deserialize, Debug)]
#[serde(deny_unknown_fields)]
struct Ack {
    request: u64,
    result: String,
}
#[derive(Deserialize, Debug)]
#[serde(deny_unknown_fields)]
struct Totals {
    inbox: u32,
    drafts: u32,
    posts: u32,
    uncertain: Option<u32>,
    calls: Option<u32>,
    limit: Option<u32>,
    hermes: Option<u32>,
}
#[derive(Deserialize, Debug)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Slot {
    id: u8,
    rev: u64,
    role: String,
    state: String,
    attention: Option<String>,
    can_take: bool,
}

impl Slot {
    fn label(&self) -> String {
        let role = match self.role.as_str() {
            "inbox" => "Hộp thư",
            "posts" => "Bài đăng",
            _ => "Soạn nháp",
        };
        let status = match self.state.as_str() {
            "login" => "Chờ đăng nhập",
            "done" => "Đã xong",
            "error" => "Lỗi lặp lại",
            "takeover" => "Anh đang giữ",
            "user" => "Dừng riêng",
            "all" => "Dừng chung",
            "dock" => "Dừng từ Dock",
            "starting" => "Đang mở",
            _ => match self.attention.as_deref() {
                Some("draft") => "Xem nháp",
                Some("reply") => "Cần trả lời",
                Some("post") => "Kiểm tra bài",
                Some("ai") => "Kiểm tra AI",
                Some(_) => "Có tin cần xem",
                None if self.state == "rest" => "Đang nghỉ",
                _ => "Đang làm",
            },
        };
        format!(
            "{:02}    {}    ·    {}{}",
            self.id,
            role,
            status,
            if self.can_take { "     ›" } else { "" }
        )
    }
    fn alert(&self) -> bool {
        self.attention.is_some() || self.state == "error" || self.state == "login"
    }
}
impl Snapshot {
    fn parse(bytes: &[u8]) -> Option<Self> {
        let s: Self = serde_json::from_slice(bytes).ok()?;
        let mut used = [false; 9];
        if s.seq == 0 || s.session.len() != 36 || s.slots.len() > 8 {
            return None;
        }
        for a in &s.slots {
            if a.id == 0 || a.id > 8 || used[a.id as usize] {
                return None;
            }
            used[a.id as usize] = true;
        }
        Some(s)
    }
    fn headline(&self) -> String {
        let n = self.slots.iter().filter(|s| s.alert()).count();
        let detail = if n > 0 {
            format!("{n} ô cần xem")
        } else if self.slots.iter().any(|s| s.state == "dock") {
            "Đang dừng".into()
        } else {
            "Theo dõi".into()
        };
        format!("XW    /    {} ô     ·     {}", self.slots.len(), detail)
    }
    fn summary(&self) -> [String; 2] {
        let Some(t) = &self.totals else {
            return ["Chưa cập nhật số liệu máy chủ".into(), String::new()];
        };
        let mut bits = vec![];
        if let Some(n) = t.uncertain {
            bits.push(format!("Đối soát {n}"))
        }
        if let Some(n) = t.hermes {
            bits.push(format!("Hermes {n}"))
        }
        if let (Some(n), Some(limit)) = (t.calls, t.limit) {
            bits.push(format!("AI {n}/{limit} lượt · 24h"))
        }
        [
            format!(
                "Tin mở {}     /     Nháp mở {}     /     Bài lỗi {}",
                t.inbox, t.drafts, t.posts
            ),
            bits.join("    ·    "),
        ]
    }
    fn command(&self, id: usize, request: u64) -> Option<Value> {
        let mut c = json!({"session":self.session,"seq":self.seq,"request":request});
        c["kind"] = match id {
            1..=8 => {
                let s = self
                    .slots
                    .iter()
                    .find(|s| s.id as usize == id && s.can_take)?;
                c["id"] = json!(id);
                c["rev"] = json!(s.rev);
                json!("take")
            }
            10 => json!("pause"),
            11 => json!("resume"),
            12 => json!("grid"),
            _ => return None,
        };
        Some(c)
    }
}

fn read_frame(r: &mut impl BufRead) -> Option<Snapshot> {
    let mut buf = Vec::new();
    if r.take(16385).read_until(b'\n', &mut buf).ok()? > 16384 || buf.last() != Some(&b'\n') {
        return None;
    }
    Snapshot::parse(&buf)
}

fn main() {
    let mode = std::env::args().nth(1).unwrap_or_default();
    if mode == "--check" {
        let Some(s) = read_frame(&mut io::stdin().lock()) else {
            std::process::exit(2)
        };
        println!("{}", s.headline());
        return;
    }
    #[cfg(windows)]
    if matches!(mode.as_str(), "--stdio" | "" | "--demo" | "--self-test") {
        if let Err(e) = windows::run(mode != "--stdio", mode == "--self-test") {
            eprintln!("X-Workspace Dock · {e}");
            std::process::exit(1);
        }
        return;
    }
    eprintln!("Windows 11 • x-workspace-dock --demo");
}

const DEMO: &[u8] = include_bytes!("../demo.json");
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn demo_contract() {
        let s = Snapshot::parse(DEMO).unwrap();
        assert!(s.headline().contains("2 ô cần xem"));
        assert_eq!(s.command(3, 5).unwrap()["rev"], 7);
        assert!(s.command(4, 6).is_none());
        assert_eq!(s.command(11, 8).unwrap()["kind"], "resume");
        assert!(s.command(99, 9).is_none());
        assert!(s.summary()[1].contains("Hermes"));
        assert!(s.slots[2].label().contains("Xem nháp"));
    }
    #[test]
    fn rejects_invalid_frames() {
        assert!(read_frame(&mut &b"{}\n"[..]).is_none());
        let mut line = vec![b' '; 16384];
        line.extend_from_slice(DEMO);
        assert!(read_frame(&mut line.as_slice()).is_none());
        let mut s: Value = serde_json::from_slice(DEMO).unwrap();
        s["slots"][1]["id"] = json!(1);
        assert!(Snapshot::parse(s.to_string().as_bytes()).is_none());
        s["slots"][1]["id"] = json!(9);
        assert!(Snapshot::parse(s.to_string().as_bytes()).is_none());
    }
}
