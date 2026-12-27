"""Kiểm HTML/CSS/JS của starter bằng Chromium với phản hồi API kiểm soát được."""

from __future__ import annotations

import json
import re
from pathlib import Path

from playwright.sync_api import Browser, ConsoleMessage, Locator, Page, Route, expect

WIDTHS = (1280, 390, 320)
HEIGHT = 900
# Điện thoại nhỏ, và một origin HTTP không phải loopback: trình duyệt không coi là ngữ cảnh an toàn.
SMALL = {"width": 320, "height": 568}
PLAIN_ORIGIN = "http://notes.example.test"
ASSETS = Path("src/notes-ui")
# Nơi server thật khai header của ba tài sản: fixture đọc lại từ đây nên trang được kiểm dưới đúng CSP đang chạy.
# Dấu phẩy sau nháy đóng là bắt buộc: giá trị ghép từ nhiều chuỗi thì đỏ, không đọc thiếu nửa sau.
SERVER_SOURCE = Path("src/notes-ui.ts")
SAFE_HEADER = re.compile(r'"(content-security-policy|x-content-type-options|referrer-policy)":\s*"([^"]+)",')
AXE_PATH = "/__e2e__/axe.min.js"
AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
EMAIL = "keyboard@example.invalid"
ACCESS = "fixture"
DEVICE = "fixture-device"
BODY = "Ghi chú kiểm tra bàn phím\n" + "Mã" * 140
DRAFT = "Nội dung chưa lưu"
# Header client gửi: UUID v4 chữ thường trong ngoặc kép (String của Structured Fields).
SENT_KEY = re.compile(r'"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"')
EXPIRED = "Phiên đã hết hạn. Đăng nhập lại cùng tài khoản trong tab này để khôi phục bản nháp."
REPLAYED = "Ghi chú này đã được lưu từ lần gửi trước."
SAVED = "Đã lưu ghi chú."
OFFLINE = "Mất kết nối. Hãy kiểm tra mạng và tải lại."
INCOMPLETE = "Yêu cầu chưa hoàn tất. Vui lòng thử lại."
NOT_REVOKED = "Đã đăng xuất trên máy này nhưng chưa huỷ được phiên ở máy chủ. Phiên sẽ tự hết hạn trong vòng 12 giờ."
# Dài hơn hạn chờ của app.js (TIMEOUT_MS).
PAST_TIMEOUT_MS = 31_000


class MatrixFailure(ValueError):
    """Cổng trình duyệt đã chạy và tìm thấy lỗi."""


def safe_headers() -> dict[str, str]:
    headers = dict(SAFE_HEADER.findall(SERVER_SOURCE.read_text(encoding="utf-8")))
    if len(headers) != 3:
        raise MatrixFailure(f"{SERVER_SOURCE} thiếu header an toàn, chỉ thấy: {sorted(headers)}")
    return headers


class NotesFixture:
    """Chặn mọi request ngoài origin. HTML, CSS và JS lấy từ starter đã scaffold.

    `/v1/notes` giữ đúng luật gửi lại của server: một khoá một ghi chú. `next_read` và `next_save` đặt cách trả lời
    cho đúng một request kế tiếp.
    """

    def __init__(self, origin: str, axe: Path):
        self.origin = origin
        self.headers = safe_headers()
        self.assets = {
            "/": (ASSETS / "index.html", "text/html"),
            "/notes.css": (ASSETS / "app.css", "text/css"),
            "/notes.js": (ASSETS / "app.js", "text/javascript"),
            AXE_PATH: (axe, "text/javascript"),
        }
        self.notes: list[dict[str, str]] = []
        self.by_key: dict[str, dict[str, str]] = {}
        self.keys: list[str | None] = []
        self.held: Route | None = None
        self.scope: str | None = "first"
        self.next_read: str | None = "hold"
        self.next_save: str | None = None
        self.unexpected: list[str] = []
        self.device: str | None = None
        self.logouts = 0
        self.next_logout: str | None = None

    def route(self, route: Route) -> None:
        url = route.request.url
        method = route.request.method
        if not url.startswith(self.origin + "/"):
            self.unexpected.append("request ngoài origin")
            route.abort()
            return
        path = url.removeprefix(self.origin)
        if method == "GET" and path in self.assets:
            file, content_type = self.assets[path]
            headers = self.headers | {"content-type": f"{content_type}; charset=utf-8"}
            route.fulfill(path=str(file), headers=headers)
        elif method == "GET" and path == "/favicon.ico":
            route.fulfill(status=204)
        elif method == "POST" and path == "/v1/login":
            self.login(route)
        elif method == "POST" and path == "/v1/logout":
            self.logout(route)
        elif path == "/v1/notes" and method in ("GET", "POST"):
            self.note_request(route)
        else:
            self.unexpected.append(f"{method} {path}")
            route.abort()

    def login(self, route: Route) -> None:
        sent = route.request.post_data_json
        # Sau lần đăng nhập đúng đầu tiên, trang phải gửi lại mã thiết bị, kể cả khi đã đăng xuất.
        if sent.pop("deviceToken", None) != self.device:
            self.unexpected.append("đăng nhập sai mã thiết bị")
        if sent == {"email": EMAIL, "password": ACCESS}:
            self.device = DEVICE
            scope = {"draftScope": self.scope} if self.scope else {}
            route.fulfill(json={"token": ACCESS, "deviceToken": DEVICE} | scope)
        else:
            route.fulfill(status=401, json={})

    def logout(self, route: Route) -> None:
        # Trang phải gửi token của phiên vừa rời đi, dù đã xoá nó khỏi bộ nhớ trước khi gọi.
        if route.request.header_value("authorization") != f"Bearer {ACCESS}":
            self.unexpected.append("đăng xuất thiếu token của phiên")
        self.logouts += 1
        mode, self.next_logout = self.next_logout, None
        if mode == "offline":
            route.abort()
        else:
            route.fulfill(json={"status": "signed_out"})

    def note_request(self, route: Route) -> None:
        if route.request.header_value("authorization") != f"Bearer {ACCESS}":
            route.fulfill(status=401, json={})
        elif route.request.method == "GET":
            self.read_notes(route)
        else:
            self.save_note(route)

    def read_notes(self, route: Route) -> None:
        mode, self.next_read = self.next_read, None
        if mode == "hold":
            self.held = route
        elif mode == "busy":
            route.fulfill(status=503, json={})
        elif mode == "offline":
            route.abort()
        elif mode == "expire":
            route.fulfill(status=401, json={})
        elif mode == "garbled":
            route.fulfill(status=200, content_type="application/json", body="{")
        elif mode == "shapeless":
            route.fulfill(json={})
        else:
            route.fulfill(json={"notes": self.notes})

    def save_note(self, route: Route) -> None:
        mode, self.next_save = self.next_save, None
        key = route.request.header_value("idempotency-key")
        self.keys.append(key)
        if mode == "expire":
            route.fulfill(status=401, json={})
        elif mode == "busy":
            route.fulfill(status=409, json={"error": "in_progress"}, headers={"retry-after": "1"})
        elif mode == "reject":
            route.fulfill(status=422, json={"error": "invalid_body"})
        elif mode == "hang":
            self.held = route
        else:
            self.store(route, key, lose=mode == "lose")

    def store(self, route: Route, key: str | None, lose: bool) -> None:
        body = route.request.post_data_json.get("body")
        note = self.by_key.get(key or "")
        if note is None:
            number = len(self.notes) + 1
            note = {"id": f"fixture-note-{number}", "body": body, "created_at": f"2026-11-24T00:{number:02d}:00Z"}
            self.notes.insert(0, note)
            if key:
                self.by_key[key] = note
        elif note["body"] != body:
            route.fulfill(status=422, json={"error": "key_reused"})
            return
        # Mất phản hồi: server đã ghi, client không nhận được gì.
        if lose:
            route.abort()
        else:
            route.fulfill(status=201, json=note)

    def release_read(self) -> None:
        if self.held is None:
            raise MatrixFailure("không quan sát được request đang tải")
        self.held.fulfill(json={"notes": self.notes})
        self.held = None

    def last_keys(self, count: int) -> list[str]:
        """Header khoá của `count` lần lưu gần nhất; mỗi header phải đúng dạng chuẩn client cam kết gửi."""
        keys = self.keys[-count:]
        if len(keys) != count or not all(key and SENT_KEY.fullmatch(key) for key in keys):
            raise MatrixFailure(f"Lần lưu thiếu khoá hoặc khoá sai dạng: {keys}")
        return [key for key in keys if key]


def focused(locator: Locator) -> None:
    expect(locator).to_be_focused()
    visible = locator.evaluate("""el => {
        const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
        return el.matches(':focus-visible') && style.outlineStyle !== 'none' &&
            parseFloat(style.outlineWidth) > 0 && rect.width > 0 && rect.height > 0 &&
            rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
    }""")
    if not visible:
        raise MatrixFailure("focus bàn phím thiếu chỉ dấu hoặc nằm ngoài viewport")


def key(page: Page, target: Locator, name: str = "Tab") -> None:
    page.keyboard.press(name)
    focused(target)


def inspect_state(page: Page, width: int, state: str, output: Path) -> dict[str, object]:
    metrics = page.evaluate("""() => {
        const root = document.documentElement;
        return {viewport: innerWidth, visible: root.clientWidth, document: Math.max(root.scrollWidth, document.body.scrollWidth)};
    }""")
    if metrics["viewport"] != width or metrics["document"] > metrics["visible"]:
        raise MatrixFailure(f"{width}px/{state}/overflow: {metrics}")
    results = page.evaluate(
        """async tags => {
            const result = await axe.run(document, {runOnly: {type: 'tag', values: tags}});
            const ids = rows => rows.map(row => row.id);
            return {passes: result.passes.length, violations: ids(result.violations), incomplete: ids(result.incomplete)};
        }""",
        AXE_TAGS,
    )
    if results["passes"] == 0:
        raise MatrixFailure(f"{width}px/{state}/axe-unmeasured: axe không báo luật nào đạt")
    if results["violations"]:
        raise MatrixFailure(f"{width}px/{state}/axe: {', '.join(sorted(results['violations']))}")
    # Luật axe không tự kết luận được (vd tương phản trên nền gradient) là chưa đo, không phải đạt.
    if results["incomplete"]:
        raise MatrixFailure(f"{width}px/{state}/axe-incomplete: {', '.join(sorted(results['incomplete']))}")
    target = output / f"{width}-{state}.png"
    page.screenshot(path=target, full_page=True)
    return {"width": width, "height": HEIGHT, "state": state, "axe_passes": results["passes"], "image": target.name}


class Watch:
    """Lỗi trang và vi phạm CSP. Trình duyệt chỉ báo vi phạm CSP qua console, không ném lỗi trang."""

    def __init__(self, page: Page):
        self.errors: list[str] = []
        self.blocked: list[str] = []
        page.on("pageerror", lambda error: self.errors.append(str(error)))
        page.on("console", self.console)

    def console(self, message: ConsoleMessage) -> None:
        if message.type == "error" and "Content Security Policy" in message.text:
            self.blocked.append(message.text)

    def require_clean(self, where: str, unexpected: list[str]) -> None:
        if self.blocked:
            raise MatrixFailure(f"{where}/csp: {self.blocked}")
        if self.errors or unexpected:
            raise MatrixFailure(f"{where}: lỗi trang hoặc request ngoài fixture: {self.errors + unexpected}")


class Screen:
    """Các điều khiển của trang ghi chú, gọi theo vai trò và nhãn như người dùng thấy."""

    def __init__(self, page: Page):
        self.page = page
        self.email = page.get_by_role("textbox", name="Email")
        self.access = page.get_by_label("Mật khẩu")
        self.sign_in = page.get_by_role("button", name="Đăng nhập")
        self.editor = page.get_by_role("textbox", name="Nội dung")
        self.save = page.get_by_role("button", name="Lưu ghi chú")
        self.refresh = page.get_by_role("button", name="Tải lại")
        self.leave = page.get_by_role("button", name="Đăng xuất")
        self.status = page.get_by_role("status")
        self.rows = page.locator("#notes-list").get_by_role("listitem")

    def enter(self, access: str = ACCESS) -> None:
        self.email.fill(EMAIL)
        self.access.fill(access)
        self.sign_in.click()
        if access == ACCESS:
            expect(self.save).to_be_enabled()

    def write(self, text: str, outcome: str | None = None) -> None:
        self.editor.fill(text)
        self.save.click()
        if outcome:
            expect(self.status).to_have_text(outcome)

    def told(self, text: str) -> None:
        """Câu báo đúng chữ và nằm trọn trong vùng nhìn, ngay cạnh biểu mẫu vừa dùng."""
        expect(self.status).to_have_text(text)
        expect(self.status).to_be_in_viewport(ratio=1)


def journey(page: Page, fixture: NotesFixture, width: int, output: Path) -> list[dict[str, object]]:
    page.goto(fixture.origin + "/", wait_until="load")
    page.add_script_tag(url=fixture.origin + AXE_PATH)
    evidence = [inspect_state(page, width, "login", output)]
    ui = Screen(page)

    key(page, ui.email)
    page.keyboard.type(EMAIL)
    key(page, ui.access)
    page.keyboard.type(ACCESS)
    key(page, ui.sign_in)
    page.keyboard.press("Enter")
    expect(ui.status).to_have_text("Đang tải ghi chú…")
    focused(ui.editor)
    evidence.append(inspect_state(page, width, "loading", output))
    fixture.release_read()
    expect(page.get_by_text("Nhóm chưa có ghi chú nào.")).to_be_visible()
    expect(ui.status).to_be_empty()
    evidence.append(inspect_state(page, width, "empty", output))

    key(page, ui.save)
    key(page, ui.refresh)
    fixture.next_read = "busy"
    page.keyboard.press("Enter")
    expect(ui.status).to_have_text("Dịch vụ đang bận. Vui lòng thử lại sau.")
    expect(ui.refresh).to_be_enabled()
    focused(ui.refresh)
    evidence.append(inspect_state(page, width, "error", output))
    page.keyboard.press("Enter")
    expect(ui.status).to_have_text("Đã tải lại danh sách.")
    expect(ui.refresh).to_be_enabled()
    focused(ui.refresh)

    key(page, ui.save, "Shift+Tab")
    key(page, ui.editor, "Shift+Tab")
    page.keyboard.insert_text(BODY)
    key(page, ui.save)
    # Phản hồi mất trên đường về. Lần bấm lại phải mang đúng khoá của lần trước.
    fixture.next_save = "lose"
    page.keyboard.press("Enter")
    expect(ui.status).to_contain_text("Chưa xác nhận")
    expect(ui.editor).to_have_value(BODY)
    page.keyboard.press("Enter")
    ui.told(SAVED)
    first, second = fixture.last_keys(2)
    if first != second:
        raise MatrixFailure("Khoá lần lưu lại đã đổi")
    expect(ui.rows).to_have_count(1)
    expect(ui.rows).to_contain_text(BODY)
    focused(ui.editor)
    evidence.append(inspect_state(page, width, "success", output))

    key(page, ui.save)
    key(page, ui.refresh)
    page.keyboard.press("Enter")
    expect(ui.status).to_have_text("Đã tải lại danh sách.")
    expect(ui.rows).to_have_count(1)
    expect(ui.rows).to_contain_text(BODY)
    expect(ui.refresh).to_be_enabled()
    key(page, ui.save, "Shift+Tab")
    key(page, ui.editor, "Shift+Tab")
    key(page, ui.leave, "Shift+Tab")
    page.keyboard.press("Enter")
    focused(ui.email)
    ui.told("Đã đăng xuất.")
    if fixture.logouts != 1:
        raise MatrixFailure(f"Đăng xuất phải gọi máy chủ đúng một lần, đã gọi {fixture.logouts}")
    return evidence + recovery(ui, fixture, width, output)


def recovery(ui: Screen, fixture: NotesFixture, width: int, output: Path) -> list[dict[str, object]]:
    """Các nhánh phục hồi của lần lưu: hết phiên, nháp, phát lại, bận, mất mạng, hết hạn chờ."""
    evidence = []
    ui.enter()

    # Hết phiên khi đang lưu: nháp được giữ, câu báo nói cách lấy lại. Đăng nhập sai giữa chừng không làm mất nháp.
    fixture.next_save = "expire"
    ui.write(DRAFT)
    ui.told(EXPIRED)
    focused(ui.email)
    evidence.append(inspect_state(ui.page, width, "expired", output))
    ui.enter("sai")
    ui.told("Email hoặc mật khẩu chưa đúng.")
    ui.enter()
    expect(ui.editor).to_have_value(DRAFT)
    ui.told("Đã khôi phục bản nháp.")
    focused(ui.editor)
    evidence.append(inspect_state(ui.page, width, "restored", output))

    # Tài khoản khác đăng nhập thì nháp của người trước bị bỏ hẳn, kể cả khi người trước quay lại sau đó.
    fixture.next_save = "expire"
    ui.save.click()
    expect(ui.email).to_be_visible()
    fixture.scope = "second"
    ui.enter()
    expect(ui.editor).to_have_value("")
    expect(ui.status).to_be_empty()
    ui.leave.click()
    fixture.scope = "first"
    ui.enter()
    expect(ui.editor).to_have_value("")

    # Đăng xuất chủ động là bỏ nháp. Vùng thông báo của khung đăng nhập còn rỗng lúc khung vừa hiện, chữ tới sau:
    # trình đọc màn hình chỉ đọc thay đổi của vùng live đã có sẵn.
    ui.editor.fill(DRAFT)
    at_switch = ui.page.evaluate(
        "() => { document.getElementById('logout').click(); return document.getElementById('login-status').textContent; }"
    )
    if at_switch != "":
        raise MatrixFailure(f"{width}px: vùng thông báo nhận chữ ngay trong lúc khung đăng nhập vừa hiện")
    ui.told("Đã đăng xuất.")
    ui.enter()
    expect(ui.editor).to_have_value("")

    # Mất mạng lúc đăng xuất: máy này vẫn thoát ngay và người dùng biết phiên ở máy chủ chưa bị huỷ.
    fixture.next_logout = "offline"
    ui.leave.click()
    ui.told(NOT_REVOKED)
    expect(ui.email).to_be_visible()
    ui.enter()

    # Server không trả draftScope thì không giữ nháp và không hứa khôi phục.
    fixture.scope = None
    ui.leave.click()
    ui.enter()
    fixture.next_save = "expire"
    ui.write(DRAFT)
    ui.told("Phiên đã hết hạn. Hãy đăng nhập lại.")
    ui.enter()
    expect(ui.editor).to_have_value("")
    fixture.scope = "first"
    ui.leave.click()
    ui.enter()

    # Mất phản hồi, rồi hết phiên khi tải lại: sau khi đăng nhập lại, lần lưu vẫn mang khoá cũ nên không tạo trùng.
    count = len(fixture.notes)
    fixture.next_save = "lose"
    ui.write("Mất phản hồi rồi hết phiên")
    expect(ui.status).to_contain_text("Chưa xác nhận")
    fixture.next_read = "expire"
    ui.refresh.click()
    ui.told(EXPIRED)
    ui.enter()
    expect(ui.rows).to_have_count(count + 1)
    ui.save.click()
    ui.told(REPLAYED)
    first, second = fixture.last_keys(2)
    if first != second or len(fixture.notes) != count + 1:
        raise MatrixFailure("Lần lưu sau khi khôi phục nháp đã tạo ghi chú trùng")
    expect(ui.rows).to_have_count(count + 1)
    expect(ui.editor).to_have_value("")

    # Lưu xong rồi lưu tiếp đúng chữ ấy là một ghi chú mới.
    ui.write("Hai lần cố ý", SAVED)
    ui.write("Hai lần cố ý", SAVED)
    first, second = fixture.last_keys(2)
    if first == second:
        raise MatrixFailure("Hai lần lưu cố ý dùng chung một khoá")
    expect(ui.rows).to_have_count(count + 3)

    # Mất phản hồi, tải lại thấy ghi chú đã có, xoá ô nhập rồi gõ lại đúng chữ ấy: người dùng muốn thêm một ghi chú.
    fixture.next_save = "lose"
    ui.write("Gõ lại sau khi đã thấy")
    expect(ui.status).to_contain_text("Chưa xác nhận")
    ui.refresh.click()
    expect(ui.status).to_have_text("Đã tải lại danh sách.")
    expect(ui.rows).to_have_count(count + 4)
    ui.editor.fill("")
    ui.write("Gõ lại sau khi đã thấy", SAVED)
    first, second = fixture.last_keys(2)
    if first == second:
        raise MatrixFailure("Ghi chú gõ lại sau khi xoá ô nhập vẫn mang khoá cũ")
    expect(ui.rows).to_have_count(count + 5)

    # Bản cùng khoá còn đang xử lý: báo đúng việc, lần bấm sau vẫn là cùng yêu cầu.
    fixture.next_save = "busy"
    ui.write("Đang bận", "Đang xử lý ghi chú trước. Hãy thử lại sau.")
    ui.save.click()
    ui.told(SAVED)
    first, second = fixture.last_keys(2)
    if first != second:
        raise MatrixFailure("Lần lưu sau 409 đã đổi khoá")

    # Mất mạng khi tải lại là lỗi của việc tải lại, dù còn một lần lưu chưa xác nhận.
    fixture.next_save = "lose"
    ui.write("Mất mạng khi tải lại")
    expect(ui.status).to_contain_text("Chưa xác nhận")
    fixture.next_read = "offline"
    ui.refresh.click()
    ui.told(OFFLINE)
    ui.save.click()
    ui.told(SAVED)

    # Server từ chối nội dung: nói rõ là phải sửa. Phản hồi sai dạng là lỗi của yêu cầu, không phải mất mạng.
    fixture.next_save = "reject"
    ui.write("Bị từ chối", "Thông tin gửi đi chưa hợp lệ. Hãy sửa rồi thử lại.")
    ui.editor.fill("")
    for broken in ("garbled", "shapeless"):
        fixture.next_read = broken
        ui.refresh.click()
        ui.told(INCOMPLETE)
    ui.refresh.click()
    expect(ui.status).to_have_text("Đã tải lại danh sách.")

    # Phản hồi không bao giờ tới: hết hạn chờ thì nút dùng lại được, lần lưu sau vẫn là cùng yêu cầu.
    ui.page.clock.install()
    fixture.next_save = "hang"
    ui.write("Chờ quá hạn")
    expect(ui.save).to_be_disabled()
    ui.page.clock.fast_forward(PAST_TIMEOUT_MS)
    expect(ui.status).to_contain_text("Chưa xác nhận")
    expect(ui.save).to_be_enabled()
    fixture.held = None
    ui.save.click()
    ui.told(SAVED)
    first, second = fixture.last_keys(2)
    if first != second:
        raise MatrixFailure("Lần lưu sau khi hết hạn chờ đã đổi khoá")
    return evidence


def plain_origin(browser: Browser, axe: Path) -> None:
    """Màn thấp trên origin HTTP thường: khoá vẫn sinh được, câu báo của khung đăng nhập vẫn trong vùng nhìn."""
    with browser.new_context(viewport=SMALL, service_workers="block") as context:
        fixture = NotesFixture(PLAIN_ORIGIN, axe)
        fixture.next_read = None
        context.route("**/*", fixture.route)
        context.route_web_socket("**/*", lambda socket: socket.close())
        page = context.new_page()
        watch = Watch(page)
        page.goto(PLAIN_ORIGIN + "/", wait_until="load")
        if page.evaluate("isSecureContext || typeof crypto.randomUUID === 'function'"):
            raise MatrixFailure("plain-origin: không dựng được ngữ cảnh không an toàn để thử khoá dự phòng")
        ui = Screen(page)
        ui.enter("sai")
        ui.told("Email hoặc mật khẩu chưa đúng.")
        ui.enter()
        ui.write("Ghi chú trên origin thường", SAVED)
        ui.write("Ghi chú thứ hai", SAVED)
        first, second = fixture.last_keys(2)
        if first == second:
            raise MatrixFailure("plain-origin: hai ghi chú khác nhau dùng chung một khoá")
        fixture.next_save = "expire"
        ui.write(DRAFT)
        ui.told(EXPIRED)
        watch.require_clean("plain-origin", fixture.unexpected)


def matrix(browser: Browser, origin: str, axe: Path, output: Path) -> None:
    output.mkdir(parents=True, exist_ok=False)
    all_states = []
    for width in WIDTHS:
        with browser.new_context(viewport={"width": width, "height": HEIGHT}, service_workers="block") as context:
            fixture = NotesFixture(origin, axe)
            context.route("**/*", fixture.route)
            context.route_web_socket("**/*", lambda socket: socket.close())
            page = context.new_page()
            watch = Watch(page)
            all_states.extend(journey(page, fixture, width, output))
            watch.require_clean(f"{width}px", fixture.unexpected)
    plain_origin(browser, axe)
    (output / "matrix.json").write_text(
        json.dumps({"schema": 1, "result": "passed", "states": all_states}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
