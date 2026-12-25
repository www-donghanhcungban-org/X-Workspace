"""Đi hết luồng người dùng trên trình duyệt thật: tạo tài khoản, tạo tổ chức, thêm, sửa, tìm, xoá, đăng xuất.

Chạy từ gốc dự án khi ứng dụng đang mở:

    python3 tests_e2e/app_flow.py --url http://127.0.0.1:3000 [--axe <axe.min.js>] [--shots <thư mục>] [--admin-url <PostgreSQL>]

Kiểm thêm ở mỗi màn: không tràn ngang, không lỗi console, axe không có vi phạm (khi có `--axe`).
Có `--admin-url` thì kiểm thêm: được thêm vào tổ chức khác giữa chừng, khách mới không lọt sang tổ chức đó.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import ConsoleMessage, Page, expect, sync_playwright

PASSWORD = "mot-cau-dai-de-nho"  # tài khoản thử, tạo mới ở mỗi lượt chạy
DESKTOP = {"width": 1280, "height": 860}
MOBILE = {"width": 390, "height": 844}


class Checker:
    def __init__(self, page: Page, axe: str | None, shots: Path | None, tag: str) -> None:
        self.page, self.axe, self.shots, self.tag = page, axe, shots, tag
        self.problems: list[str] = []
        page.on("console", self.on_console)
        page.on("pageerror", lambda error: self.problems.append(f"{tag}: lỗi trang {error}"))

    def on_console(self, message: ConsoleMessage) -> None:
        # Mã 401, 422, 429 là câu trả lời đúng của máy chủ cho ca sai cố ý, không phải lỗi trang.
        if message.type == "error" and "Failed to load resource" not in message.text:
            self.problems.append(f"{self.tag}: console {message.text[:200]}")

    def screen(self, name: str) -> None:
        self.page.wait_for_timeout(350)  # chờ chuyển động của hộp thoại xong để màu đo đúng
        if self.page.evaluate("document.documentElement.scrollWidth > innerWidth"):
            self.problems.append(f"{self.tag}/{name}: tràn ngang")
        if self.axe:
            self.page.evaluate(self.axe)
            for item in self.page.evaluate("async () => (await axe.run()).violations"):
                where = "; ".join(node["target"][0] for node in item["nodes"][:3])
                self.problems.append(f"{self.tag}/{name}: axe {item['id']} ({where})")
        if self.shots:
            self.page.screenshot(path=self.shots / f"{self.tag}-{name}.png")


def fill_customer(page: Page, full_name: str, phone: str, debt: str) -> None:
    dialog = page.get_by_role("dialog")
    dialog.get_by_label("Họ tên").fill(full_name)
    dialog.get_by_label("Điện thoại").fill(phone)
    dialog.get_by_label("Công nợ").fill(debt)
    dialog.get_by_role("button", name="Lưu").click()


def query(admin_url: str, sql: str) -> str:
    command = ["psql", admin_url, "-v", "ON_ERROR_STOP=1", "-Atc", sql]
    return subprocess.run(command, check=True, capture_output=True, text=True, timeout=30).stdout.strip()


def moved_to_another_org(page: Page, admin_url: str, email: str) -> None:
    """Tìm chỉ dựng lại phần trang, thanh bên còn ghi tổ chức cũ: bấm Lưu lúc này phải bị từ chối."""
    query(
        admin_url,
        "WITH org AS (INSERT INTO organizations (id, name) VALUES (gen_random_uuid(), 'Công ty khác') RETURNING id) "
        f"INSERT INTO members (org_id, user_id, role) SELECT org.id, u.id, 'owner' FROM org, \"user\" u WHERE u.email = '{email}'",
    )
    page.get_by_label("Tìm khách hàng").fill("chưa có ai")
    page.get_by_role("button", name="Tìm").click()
    expect(page.get_by_text("Không có kết quả")).to_be_visible()
    expect(page.get_by_text("Cửa hàng Bình Minh")).to_be_visible()
    page.get_by_role("button", name="Thêm khách hàng").click()
    fill_customer(page, f"Khách {email}", "0901 234 567", "0")
    expect(page.get_by_role("dialog").get_by_text("tổ chức của bạn vừa thay đổi")).to_be_visible()
    assert query(admin_url, f"SELECT count(*) FROM customers WHERE full_name = 'Khách {email}'") == "0"
    page.keyboard.press("Escape")
    page.reload()
    expect(page.get_by_text("Công ty khác")).to_be_visible()


def flow(page: Page, url: str, check_axe: str | None, shots: Path | None, tag: str, admin_url: str | None) -> list[str]:
    page.set_default_timeout(10_000)
    check = Checker(page, check_axe, shots, tag)
    email = f"thu-{uuid4().hex[:10]}@example.com"

    page.goto(f"{url}/customers")
    expect(page).to_have_url(f"{url}/dang-nhap")
    page.get_by_label("Email").fill(email)
    page.get_by_label("Mật khẩu").fill("sai-mat-khau-roi")
    page.get_by_role("button", name="Đăng nhập").click()
    expect(page.get_by_text("Email hoặc mật khẩu chưa đúng.")).to_be_visible()
    expect(page.get_by_label("Email")).to_have_value(email)
    check.screen("dang-nhap")

    page.get_by_role("link", name="Tạo tài khoản").click()
    page.get_by_label("Họ tên").fill("Lê Minh Hoà")
    page.get_by_label("Email").fill(email)
    page.get_by_label("Mật khẩu").fill(PASSWORD)
    page.get_by_role("button", name="Tạo tài khoản").click()
    page.get_by_label("Tên tổ chức").fill("Cửa hàng Bình Minh")
    check.screen("to-chuc")
    page.get_by_role("button", name="Bắt đầu").click()
    expect(page.get_by_role("heading", name="Khách hàng")).to_be_visible()
    expect(page.get_by_text("Chưa có khách hàng nào")).to_be_visible()
    check.screen("trong")

    page.get_by_role("button", name="Thêm khách hàng").click()
    fill_customer(page, "Trần Thị Ngọc Ánh", "abc", "1.250.000")
    dialog = page.get_by_role("dialog")
    expect(dialog.get_by_text("Số điện thoại gồm 8 đến 20 chữ số")).to_be_visible()
    expect(dialog.get_by_label("Họ tên")).to_have_value("Trần Thị Ngọc Ánh")
    check.screen("form-loi")
    fill_customer(page, "Trần Thị Ngọc Ánh", "0901 234 567", "1.250.000")
    expect(dialog).to_be_hidden()
    for name, phone, debt in (("Phạm Quốc Bảo", "0912 000 111", "0"), ("Đỗ Hữu Phước", "028 3822 9999", "86.400.000")):
        page.get_by_role("button", name="Thêm khách hàng").click()
        fill_customer(page, name, phone, debt)
        expect(dialog).to_be_hidden()
    expect(page.get_by_text("86.400.000 ₫")).to_be_visible()
    check.screen("danh-sach")

    page.get_by_role("button", name="Sửa Phạm Quốc Bảo").click()
    dialog.get_by_label("Công nợ").fill("500.000")
    dialog.get_by_role("button", name="Lưu").click()
    expect(page.get_by_text("500.000 ₫")).to_be_visible()

    page.get_by_label("Tìm khách hàng").fill("ngọc")
    page.get_by_role("button", name="Tìm").click()
    expect(page.get_by_text("1 khách hàng khớp")).to_be_visible()
    page.get_by_label("Tìm khách hàng").fill("")
    page.get_by_role("button", name="Tìm").click()
    expect(page.get_by_text("3 khách hàng", exact=True)).to_be_visible()

    remove = page.get_by_role("button", name="Xoá Đỗ Hữu Phước")
    remove.click()
    expect(dialog.get_by_text("Không khôi phục được")).to_be_visible()
    check.screen("xoa")
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()
    expect(remove).to_be_focused()
    remove.click()
    dialog.get_by_role("button", name="Xoá").click()
    expect(dialog).to_be_hidden()
    expect(page.get_by_text("Đỗ Hữu Phước")).to_have_count(0)

    if admin_url:
        moved_to_another_org(page, admin_url, email)

    page.get_by_role("button", name="Đăng xuất").click()
    expect(page).to_have_url(f"{url}/dang-nhap")
    page.goto(f"{url}/customers")
    expect(page).to_have_url(f"{url}/dang-nhap")
    return check.problems


def main() -> int:
    parser = argparse.ArgumentParser(description="Kiểm luồng chính trên trình duyệt thật")
    parser.add_argument("--url", default="http://127.0.0.1:3000")
    parser.add_argument("--axe", type=Path)
    parser.add_argument("--shots", type=Path)
    parser.add_argument("--admin-url", help="tài khoản quản trị PostgreSQL của ứng dụng thử; cần lệnh psql")
    parser.add_argument("--browser", help="đường dẫn Chromium có sẵn; bỏ trống thì dùng bản của Playwright")
    args = parser.parse_args()
    axe = args.axe.read_text(encoding="utf-8") if args.axe else None
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    cases = {
        "may-tinh": {"viewport": DESKTOP, "color_scheme": "light"},
        "toi": {"viewport": DESKTOP, "color_scheme": "dark", "reduced_motion": "reduce"},
        "dien-thoai": {"viewport": MOBILE, "color_scheme": "light", "has_touch": True, "is_mobile": True},
    }

    def run(case: tuple[str, dict]) -> list[str]:
        tag, options = case
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=args.browser)
            try:
                page = browser.new_page(locale="vi-VN", **options)
                return flow(page, args.url.rstrip("/"), axe, args.shots, tag, args.admin_url)
            finally:
                browser.close()

    with ThreadPoolExecutor(len(cases)) as pool:
        problems = [problem for found in pool.map(run, cases.items()) for problem in found]
    print("\n".join(problems) or f"✓ luồng chính chạy đủ ở {len(cases)} cấu hình màn hình")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
