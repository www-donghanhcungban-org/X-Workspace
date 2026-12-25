"""Nghiệm thu prototype frontend bằng Chromium: không cơ sở dữ liệu, không backend, không request ra ngoài.

Chạy từ gốc dự án: `python tests_e2e/pack_prototype.py [--evidence THU_MUC_MOI]`. Bài kiểm tự khởi động
`node prototype/server.ts` trên một cổng loopback trống rồi đi đúng luồng người duyệt sẽ đi: đăng nhập bằng tài khoản
demo, xem dữ liệu mẫu, tạo ghi chú, tải lại, đặt lại, và mở từng kịch bản trạng thái (`?scenario=empty|error|slow`).
Với `--evidence`, mỗi trạng thái có ảnh ở hai bề rộng và `manifest.json` ghi SHA-256 từng ảnh và từng tệp nguồn.
Commit thư mục đó rồi ghi SHA-256 của `manifest.json` vào `docs/design/DESIGN-BASELINE.md`: baseline mới là tệp trình
duyệt khi khai `khách` (`xt.py stage design-submit --evidence docs/design/DESIGN-BASELINE.md`; khai `không` thì chỉ commit,
không trình), vì máy chỉ băm đúng một tệp.

Thanh báo prototype được kiểm riêng về bàn phím và tiếp cận trước luồng demo, ở cả hai bề rộng:
- Tab đầu tiên từ đầu trang vào nút trong thanh (thanh nằm đầu DOM), có tên truy cập, vòng focus hiển thị
  (`:focus-visible`, outline khác `none`, độ dày dương, tương phản với nền thanh từ 3:1);
- Tab kế tiếp đi ra khỏi thanh (không bẫy bàn phím) và Shift+Tab quay lại đúng nút;
- Enter và Space đều kích hoạt "Đặt lại demo" (xoá ghi chú đã tạo);
- thanh là vùng `complementary` có `aria-label`, mọi chữ trong thanh đạt tương phản từ 4.5:1 theo màu tính được.
Với `--axe TEP_AXE_DA_GHIM` (cùng tệp đã ghim mà `pack_ui.py` dùng ở repo khung) có thêm quét axe giới hạn ở thanh báo
với các thẻ WCAG 2.x A/AA. Quét tự động chỉ phát hiện một phần lỗi tiếp cận (không thay được duyệt bằng người và đọc
màn hình), nên các kiểm tay ở trên chạy luôn, kể cả khi không có axe: gói không đóng gói axe, không thêm phụ thuộc.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import time
import urllib.request

from playwright.sync_api import Browser, BrowserContext, Page, Route, expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WIDTHS = (1280, 390)
HEIGHT = 900
SAMPLE = "Ghi chú tạo trong prototype"
BANNER = "Dữ liệu mẫu chỉ lưu trong trình duyệt này"
BAR_NAME = "Chế độ prototype"
RESET = "Đặt lại demo"
AXE_PATH = "/__e2e__/axe.min.js"
AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
TEXT_CONTRAST = 4.5
RING_CONTRAST = 3.0
COLOR = re.compile(r"rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)")


class PrototypeFailure(ValueError):
    """Bài kiểm đã chạy và thấy prototype sai."""


def require(condition: bool, reason: str) -> None:
    if not condition:
        raise PrototypeFailure(reason)


def parse_color(text: str) -> tuple[float, float, float]:
    """Đọc màu computed `rgb()`/`rgba()` thành (r, g, b); màu trong suốt một phần chưa đo được nên đỏ."""
    match = COLOR.fullmatch(text.strip())
    if match is None:
        raise PrototypeFailure(f"Màu computed có định dạng lạ, chưa đo được tương phản: {text!r}")
    alpha = match.group(4)
    if alpha is not None:
        value = float(alpha[:-1]) / 100 if alpha.endswith("%") else float(alpha)
        require(value == 1, f"Màu có độ trong suốt {alpha}, chưa đo được tương phản: {text!r}")
    return float(match.group(1)), float(match.group(2)), float(match.group(3))


def luminance(color: tuple[float, float, float]) -> float:
    def channel(value: float) -> float:
        v = value / 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (channel(c) for c in color)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast_ratio(foreground: str, background: str) -> float:
    """Tỷ lệ tương phản WCAG 2.x giữa hai màu computed."""
    lighter, darker = sorted((luminance(parse_color(foreground)), luminance(parse_color(background))), reverse=True)
    return (lighter + 0.05) / (darker + 0.05)


def unused_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


def start_server(port: int) -> subprocess.Popen[bytes]:
    node = shutil.which("node")
    require(node is not None, "Không tìm thấy node trên PATH")
    # Bỏ biến cơ sở dữ liệu để chứng minh prototype không cần backend; gọi node trực tiếp để dừng đúng tiến trình.
    database = ("DATABASE_URL", "MIGRATION_DATABASE_URL", "PG_TOOLS_CONTAINER")
    env = {k: v for k, v in os.environ.items() if k not in database}
    env["PORT"] = str(port)
    return subprocess.Popen(
        [str(node), "prototype/server.ts"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
    )


def wait_until_ready(origin: str, server: subprocess.Popen[bytes]) -> None:
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        require(server.poll() is None, f"Server prototype thoát sớm với mã {server.returncode}")
        try:
            with urllib.request.urlopen(origin + "/healthz", timeout=1) as response:
                require(json.load(response) == {"status": "ok", "mode": "prototype"}, "Cổng này không phải prototype")
                return
        except OSError:
            time.sleep(0.1)
    raise PrototypeFailure("Server prototype chưa sẵn sàng sau 15 giây")


def stop_server(server: subprocess.Popen[bytes]) -> None:
    server.terminate()
    try:
        server.wait(timeout=5)
    except subprocess.TimeoutExpired:
        server.kill()
        server.wait(timeout=5)


class Session:
    """Một lượt xem ở một bề rộng. Ghi lại mọi request và lỗi của trang để kết luận ở cuối."""

    def __init__(self, browser: Browser, origin: str, width: int, evidence: Path | None, axe: Path | None = None):
        self.origin = origin
        self.width = width
        self.evidence = evidence
        self.axe = axe
        self.requests: list[str] = []
        self.problems: list[str] = []
        self.shots: list[dict[str, object]] = []
        self.context: BrowserContext = browser.new_context(
            viewport={"width": width, "height": HEIGHT}, service_workers="block", locale="vi-VN"
        )
        self.context.route("**/*", self.guard)
        self.context.route_web_socket("**/*", lambda ws: ws.close())
        self.page: Page = self.context.new_page()
        self.page.on(
            "console", lambda m: self.problems.append(f"console {m.type}: {m.text}") if m.type == "error" else None
        )
        self.page.on("pageerror", lambda error: self.problems.append(f"lỗi trang: {error}"))

    def guard(self, route: Route) -> None:
        url = route.request.url
        self.requests.append(f"{route.request.method} {url}")
        if self.axe is not None and url == self.origin + AXE_PATH:
            # Cùng origin nên qua được CSP `script-src 'self'`; không có request ra mạng.
            route.fulfill(body=self.axe.read_bytes(), content_type="text/javascript")
        elif url.startswith(self.origin + "/"):
            route.continue_()
        else:
            route.abort()

    def open(self, scenario: str = "") -> None:
        self.page.goto(self.origin + ("/?scenario=" + scenario if scenario else "/"))
        bar = self.page.get_by_role("complementary", name="Chế độ prototype")
        expect(bar).to_contain_text(BANNER)
        expect(bar).to_contain_text("Đừng nhập thông tin thật")
        expect(self.page.locator("#email")).to_have_value("demo@example.test")
        expect(self.page.locator("#password")).to_have_js_property("readOnly", True)

    def sign_in(self) -> None:
        self.page.locator("#login-form").get_by_role("button", name="Đăng nhập").click()
        expect(self.page.get_by_role("heading", name="Ghi chú của nhóm")).to_be_visible()

    def notes(self, count: int) -> None:
        expect(self.page.locator("#notes-list li")).to_have_count(count)

    def status(self, text: str) -> None:
        expect(self.page.get_by_role("status")).to_have_text(text)

    def shot(self, state: str) -> None:
        overflow = self.page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        require(overflow <= 0, f"Tràn ngang {overflow}px ở {self.width}px, trạng thái {state}")
        if self.evidence is None:
            return
        name = f"{self.width}-{state}.png"
        self.page.screenshot(path=self.evidence / name, full_page=True, animations="disabled")
        digest = hashlib.sha256((self.evidence / name).read_bytes()).hexdigest()
        self.shots.append({"file": name, "state": state, "width": self.width, "sha256": digest})

    def close(self) -> None:
        self.context.close()


def focus_in_bar(page: Page) -> bool:
    return bool(page.evaluate("!!document.activeElement?.closest('.prototype-bar')"))


def require_focus_ring(view: Session) -> None:
    """Phần tử đang focus bằng bàn phím phải có vòng focus thấy được và đủ tương phản với nền thanh."""
    ring = view.page.evaluate(
        """() => {
            const el = document.activeElement, style = getComputedStyle(el), rect = el.getBoundingClientRect();
            let node = el.closest('.prototype-bar'), back = 'rgba(0, 0, 0, 0)';
            for (; node; node = node.parentElement) {
                back = getComputedStyle(node).backgroundColor;
                if (back !== 'rgba(0, 0, 0, 0)' && back !== 'transparent') break;
            }
            return {
                visible: el.matches(':focus-visible'), style: style.outlineStyle, width: parseFloat(style.outlineWidth),
                color: style.outlineColor, back, onscreen: rect.width > 0 && rect.height > 0 &&
                    rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
            };
        }"""
    )
    where = f"{view.width}px"
    require(ring["visible"], f"{where}: Tab tới nút trong thanh báo mà :focus-visible không bật")
    require(ring["style"] != "none" and ring["width"] > 0, f"{where}: nút trong thanh báo không có vòng focus: {ring}")
    require(ring["onscreen"], f"{where}: nút trong thanh báo đang focus nằm ngoài viewport")
    ratio = contrast_ratio(ring["color"], ring["back"])
    require(
        ratio >= RING_CONTRAST,
        f"{where}: vòng focus chỉ tương phản {ratio:.2f}:1 với nền thanh, cần ≥ {RING_CONTRAST}:1",
    )


def reset_by_key(view: Session, key: str) -> None:
    """Đặt lại demo chỉ bằng phím `key` (Enter hoặc Space) rồi chứng minh ghi chú tạo thêm đã mất."""
    page = view.page
    view.sign_in()
    page.locator("#note-body").fill(SAMPLE)
    page.get_by_role("button", name="Lưu ghi chú").click()
    view.notes(3)
    page.get_by_role("complementary", name=BAR_NAME).get_by_role("button", name=RESET).focus()
    with page.expect_navigation():
        page.keyboard.press(key)
    expect(page.locator("#login-panel")).to_be_visible()
    view.sign_in()
    view.notes(2)
    expect(page.get_by_text(SAMPLE, exact=True)).to_have_count(0)


def banner_keyboard(view: Session) -> None:
    page = view.page
    view.open()
    bar = page.get_by_role("complementary", name=BAR_NAME)
    reset = bar.get_by_role("button", name=RESET)
    expect(bar).to_have_count(1)
    expect(reset).to_have_count(1)
    # Thứ tự focus: thanh nằm đầu DOM nên Tab đầu tiên vào nút của thanh, Tab kế tiếp sang nội dung chính.
    page.keyboard.press("Tab")
    expect(reset).to_be_focused()
    require_focus_ring(view)
    # Không bẫy bàn phím: đi tiếp ra khỏi thanh rồi Shift+Tab quay lại đúng nút.
    page.keyboard.press("Tab")
    expect(page.locator("#email")).to_be_focused()
    require(not focus_in_bar(page), f"{view.width}px: Tab không ra khỏi thanh báo prototype")
    page.keyboard.press("Shift+Tab")
    expect(reset).to_be_focused()
    # Enter và Space đều kích hoạt nút (mỗi phím một lượt đặt lại có kết quả quan sát được).
    reset_by_key(view, "Enter")
    page.reload()
    expect(bar).to_be_visible()
    reset_by_key(view, "Space")


def banner_accessibility(view: Session) -> None:
    """Kiểm tay thuộc tính tiếp cận và tương phản của thanh báo; quét axe bổ sung khi có tệp axe ghim."""
    page = view.page
    view.open()
    where = f"{view.width}px"
    info = page.evaluate(
        """() => {
            const bar = document.querySelector('.prototype-bar');
            const opaque = el => {
                for (let n = el; n; n = n.parentElement) {
                    const c = getComputedStyle(n).backgroundColor;
                    if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c;
                }
                return 'rgb(255, 255, 255)';
            };
            return {
                tag: bar.tagName, label: bar.getAttribute('aria-label'), role: bar.getAttribute('role'),
                texts: [...bar.querySelectorAll('p, strong, button')].map(el => ({
                    tag: el.tagName, text: el.textContent.trim(),
                    color: getComputedStyle(el).color, back: opaque(el),
                })),
            };
        }"""
    )
    require(
        info["tag"] == "ASIDE" or info["role"] == "complementary", f"{where}: thanh báo không phải vùng complementary"
    )
    require(bool((info["label"] or "").strip()), f"{where}: thanh báo thiếu aria-label")
    require(len(info["texts"]) >= 3, f"{where}: thanh báo thiếu đoạn chữ, nhấn mạnh hoặc nút: {info['texts']}")
    for item in info["texts"]:
        ratio = contrast_ratio(item["color"], item["back"])
        require(
            ratio >= TEXT_CONTRAST,
            f"{where}: chữ {item['tag']} {item['text'][:24]!r} tương phản {ratio:.2f}:1, cần ≥ {TEXT_CONTRAST}:1",
        )
    if view.axe is None:
        return
    page.add_script_tag(url=view.origin + AXE_PATH)
    result = page.evaluate(
        """async tags => {
            const out = await axe.run('.prototype-bar', {runOnly: {type: 'tag', values: tags}});
            return {passes: out.passes.length, violations: out.violations.map(v => v.id)};
        }""",
        AXE_TAGS,
    )
    require(result["passes"] > 0, f"{where}: axe không báo luật nào đạt cho thanh báo (chưa đo được)")
    require(not result["violations"], f"{where}: axe báo lỗi ở thanh báo: {', '.join(sorted(result['violations']))}")


def journey(view: Session) -> None:
    # 0. Thanh báo prototype dùng được bằng bàn phím và không vi phạm tiếp cận; kết thúc ở trạng thái demo mới tinh.
    banner_accessibility(view)
    banner_keyboard(view)

    # 1. Người duyệt thấy rõ đây là prototype; tài khoản lạ bị từ chối như bản thật.
    view.open()
    view.shot("login")
    view.page.locator("#email").fill("nguoi-khac@example.test")
    view.page.locator("#login-form").get_by_role("button", name="Đăng nhập").click()
    view.status("Email hoặc mật khẩu chưa đúng.")
    expect(view.page.locator("#login-panel")).to_be_visible()

    # 2. Dữ liệu mẫu, tạo ghi chú, còn nguyên sau khi tải lại trang.
    view.open()
    view.sign_in()
    view.notes(2)
    view.shot("notes")
    view.page.locator("#note-body").fill(SAMPLE)
    view.page.get_by_role("button", name="Lưu ghi chú").click()
    view.status("Đã lưu ghi chú.")
    expect(view.page.get_by_role("status")).to_be_in_viewport(ratio=1)
    view.notes(3)
    expect(view.page.locator("#notes-list li").first).to_contain_text(SAMPLE)
    view.shot("saved")
    view.page.reload()
    view.sign_in()
    view.notes(3)

    # 3. Đăng xuất rồi vào lại không cần gõ gì; đặt lại demo xoá ghi chú đã tạo.
    view.page.get_by_role("button", name="Đăng xuất").click()
    expect(view.page.locator("#password")).to_have_value("prototype-only")
    view.sign_in()
    view.notes(3)
    view.page.get_by_role("button", name="Đặt lại demo").click()
    expect(view.page.locator("#login-panel")).to_be_visible()
    view.sign_in()
    view.notes(2)
    expect(view.page.get_by_text(SAMPLE, exact=True)).to_have_count(0)

    # 4. Từng trạng thái mà bản duyệt phải cho xem: rỗng, lỗi rồi thử lại, đang tải.
    view.open("empty")
    view.sign_in()
    expect(view.page.get_by_text("Nhóm chưa có ghi chú nào.")).to_be_visible()
    view.notes(0)
    view.shot("empty")

    view.open("error")
    view.sign_in()
    view.status("Yêu cầu chưa hoàn tất. Vui lòng thử lại.")
    view.shot("error")
    view.page.get_by_role("button", name="Tải lại").click()
    view.status("Đã tải lại danh sách.")
    view.notes(2)

    view.open("slow")
    view.page.locator("#login-form").get_by_role("button", name="Đăng nhập").click()
    view.status("Đang đăng nhập…")
    view.shot("loading")
    view.notes(2)
    view.status("")


def verdict(views: list[Session], origin: str) -> None:
    for view in views:
        api = [r for r in view.requests if "/v1/" in r]
        outside = [r for r in view.requests if not r.split(" ", 1)[1].startswith(origin + "/")]
        require(not api, f"Prototype đã gọi API qua mạng: {api[:3]}")
        require(not outside, f"Prototype đã gọi ra ngoài origin: {outside[:3]}")
        require(not view.problems, f"Trang báo lỗi ở {view.width}px: {view.problems[:3]}")


def write_manifest(evidence: Path, views: list[Session]) -> None:
    sources = sorted([*ROOT.glob("src/notes-ui/*"), *ROOT.glob("prototype/*")])
    manifest = {
        "schema": 1,
        "result": "passed",
        "kind": "frontend-prototype",
        "data": "synthetic",
        "backend": "none",
        "widths": list(WIDTHS),
        "sources": {
            str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sources if p.is_file()
        },
        "screenshots": [shot for view in views for shot in view.shots],
    }
    (evidence / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def verify(evidence: Path | None, axe: Path | None = None) -> None:
    if evidence is not None:
        evidence.mkdir(parents=True, exist_ok=False)
    port = unused_port()
    origin = f"http://127.0.0.1:{port}"
    server = start_server(port)
    try:
        wait_until_ready(origin, server)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.environ.get("XT_E2E_CHROMIUM") or None)
            try:
                views = [Session(browser, origin, width, evidence, axe) for width in WIDTHS]
                for view in views:
                    journey(view)
                    view.close()
                verdict(views, origin)
                if evidence is not None:
                    write_manifest(evidence, views)
            finally:
                browser.close()
    finally:
        stop_server(server)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--evidence", type=Path, help="thư mục mới để lưu ảnh và manifest.json")
    parser.add_argument("--axe", type=Path, help="tệp axe đã ghim, thêm quét axe cho thanh báo prototype")
    args = parser.parse_args(argv)
    if args.axe is not None and not args.axe.is_file():
        parser.error("--axe cần trỏ đến tệp axe đã ghim.")
    try:
        verify(args.evidence, args.axe.resolve() if args.axe else None)
    except (PrototypeFailure, AssertionError, FileExistsError) as error:
        print(f"✗ {error}", file=sys.stderr)
        return 1
    print(
        "✓ Prototype frontend: thanh báo dùng được bằng bàn phím và đạt kiểm tiếp cận, luồng demo, "
        "bốn kịch bản trạng thái, không request API hay ra ngoài origin."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
