"""Bộ kiểm tĩnh cho tín hiệu giao diện đại trà (T-5714, ADR-0168).

Quét tệp giao diện tĩnh (HTML/CSS/JS/TSX/Vue…) và chỉ phát hiện các tín hiệu nêu ở
`framework/06-design-ux/visual-refinement.md` §6.1 mà máy kiểm được bằng mẫu văn bản. Đây là tín hiệu để đặt câu hỏi,
không phải lệnh cấm: mọi luật mặc định mức `warn`, không tự đánh trượt; pattern phổ biến được giữ khi hợp tác vụ và
có lý do (§6.1, §6.3).

Miễn trừ: chú thích `design-lint-ignore: DL-00N — <lý do>` trên dòng bị báo hoặc dòng liền trước. Thiếu lý do (hoặc sai
id/cú pháp) thì KHÔNG miễn và báo thêm lỗi `DL-000`.

Exit code: 0 = không có cảnh báo/lỗi chưa miễn, hoặc chỉ có cảnh báo (mặc định); 1 = còn cảnh báo chưa miễn khi
`--strict`, hoặc có lỗi miễn trừ sai (luôn); 2 = lỗi dùng (đường dẫn không có).
"""

from __future__ import annotations

import argparse
import colorsys
import os
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Sequence

SKIP_DIRS = frozenset({"node_modules", "dist", ".git"})
EXTENSIONS = frozenset({".html", ".htm", ".css", ".scss", ".js", ".jsx", ".ts", ".tsx", ".vue", ".svelte"})
MAX_BYTES = 2_000_000  # tệp lớn hơn (bundle, ảnh nhúng) không phải mã nguồn giao diện viết tay: bỏ qua
SNIFF_BYTES = 8192  # có NUL trong đoạn đầu → nhị phân, bỏ qua
WARN = "warn"
ERROR = "error"
WAIVER_RULE = "DL-000"
MIN_CARDS = 3  # số thẻ cùng lớp lặp y hệt trong một tệp thì đặt câu hỏi
GLOW_PX = 16  # bóng lệch 0/0 có độ nhoè từ ngưỡng này là "glow"
HUE_MIN, HUE_MAX = 225.0, 345.0  # dải tím-hồng (độ màu, thang 0–360)
SAT_MIN, LIGHT_MIN, LIGHT_MAX = 0.30, 0.25, 0.85  # bỏ xám, đen sâu, trắng ngả

Check = Callable[[str, list[str]], list[int]]


@dataclass(frozen=True)
class Rule:
    id: str
    name: str
    reason: str
    check: Check
    level: str = WARN


@dataclass(frozen=True)
class Finding:
    path: str
    line: int
    rule: str
    level: str
    message: str


@dataclass
class Report:
    findings: list[Finding] = field(default_factory=list)
    waived: int = 0
    files: int = 0


# ---------------------------------------------------------------- tiện ích


def _line_of(text: str, pos: int) -> int:
    return text.count("\n", 0, pos) + 1


def _lines_matching(regex: re.Pattern[str]) -> Check:
    def check(_text: str, lines: list[str]) -> list[int]:
        return [n for n, line in enumerate(lines, 1) if regex.search(line)]

    return check


# ------------------------------------------------- DL-001 copy generic / giữ chỗ

COPY_RE = re.compile(
    r"lorem\s+ipsum|\byour\s+(?:text|title|headline|heading)\s+here\b|\bempower\s+your\b",
    re.IGNORECASE,
)

# ------------------------------------------------- DL-002 gradient tím-hồng

GRADIENT_RE = re.compile(r"(?:linear|radial|conic)-gradient\((?P<body>[^;{}]{0,300})")
HEX_RE = re.compile(r"#(?P<h>[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-fA-F\w])")
RGB_RE = re.compile(r"rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})")
HSL_RE = re.compile(r"hsla?\(\s*(\d+(?:\.\d+)?)(?:deg)?[\s,]+(\d+(?:\.\d+)?)%[\s,]+(\d+(?:\.\d+)?)%")
NAMED_RE = re.compile(
    r"(?<![\w-])(?:purple|violet|fuchsia|magenta|pink|hotpink|deeppink|orchid|indigo|plum|mediumpurple|rebeccapurple)"
    r"(?![\w-])",
    re.IGNORECASE,
)
TAILWIND_STOP_RE = re.compile(r"(?<![\w-])(?:from|via|to)-(?:purple|violet|fuchsia|pink|indigo)-\d{2,3}(?!\d)")


def _in_band(red: float, green: float, blue: float) -> bool:
    hue, light, sat = colorsys.rgb_to_hls(red / 255, green / 255, blue / 255)
    return HUE_MIN <= hue * 360 <= HUE_MAX and sat >= SAT_MIN and LIGHT_MIN <= light <= LIGHT_MAX


def _hex_in_band(digits: str) -> bool:
    full = "".join(c * 2 for c in digits) if len(digits) == 3 else digits
    return _in_band(int(full[0:2], 16), int(full[2:4], 16), int(full[4:6], 16))


def _hsl_in_band(hue: str, sat: str, light: str) -> bool:
    red, green, blue = colorsys.hls_to_rgb(float(hue) % 360 / 360, float(light) / 100, float(sat) / 100)
    return _in_band(red * 255, green * 255, blue * 255)


def _purple_pink_stops(body: str) -> int:
    stops = len(NAMED_RE.findall(body))
    stops += sum(_hex_in_band(m.group("h")) for m in HEX_RE.finditer(body))
    stops += sum(_in_band(int(r), int(g), int(b)) for r, g, b in RGB_RE.findall(body))
    stops += sum(_hsl_in_band(h, s, light) for h, s, light in HSL_RE.findall(body))
    return stops


def check_gradient(text: str, lines: list[str]) -> list[int]:
    found = [_line_of(text, m.start()) for m in GRADIENT_RE.finditer(text) if _purple_pink_stops(m.group("body")) >= 2]
    found += [n for n, line in enumerate(lines, 1) if len(TAILWIND_STOP_RE.findall(line)) >= 2]
    return sorted(set(found))


# ------------------------------------------------- DL-003 blur / glow trang trí

BLUR_RE = re.compile(
    r"\b(?:backdrop-)?filter\s*:[^;}]*\bblur\("
    r"|(?<![\w-])(?:backdrop-blur|(?:backdrop-)?blur-(?:sm|md|lg|xl|2xl|3xl|\[[^\]\s]+\]))(?![\w-])"
)
GLOW_RE = re.compile(r"(?:box|text)-shadow\s*:\s*(?:inset\s+)?0(?:px)?\s+0(?:px)?\s+(\d+)px", re.IGNORECASE)


def check_blur_glow(_text: str, lines: list[str]) -> list[int]:
    return [
        n
        for n, line in enumerate(lines, 1)
        if BLUR_RE.search(line) or any(int(m.group(1)) >= GLOW_PX for m in GLOW_RE.finditer(line))
    ]


# ------------------------------------------------- DL-004 font mặc định

FONT_RE = re.compile(r"font-?family[\"']?\s*[:=]\s*(?P<v>[^;}\n]*)", re.IGNORECASE)
DEFAULT_FONTS = frozenset(
    {
        "inter",
        "inter var",
        "inter variable",
        "roboto",
        "arial",
        "helvetica",
        "helvetica neue",
        "system-ui",
        "-apple-system",
        "blinkmacsystemfont",
        "segoe ui",
        "sans-serif",
    }
)


def _first_family(value: str) -> str:
    return value.split(",")[0].strip().strip("'\"").strip().lower()


def check_font(_text: str, lines: list[str]) -> list[int]:
    return [
        n
        for n, line in enumerate(lines, 1)
        if any(_first_family(m.group("v")) in DEFAULT_FONTS for m in FONT_RE.finditer(line))
    ]


# ------------------------------------------------- DL-005 icon trộn nhiều bộ

ICON_RE = re.compile(
    r"(?P<react_icons>react-icons/[a-z0-9]+)"
    r"|(?P<lucide>lucide)"
    r"|(?P<heroicons>heroicons)"
    r"|(?P<fontawesome>fortawesome|font-?awesome)"
    r"|(?P<material>material-icons|material-symbols|@mui/icons-material)"
    r"|(?P<tabler>tabler-?icons|@tabler/icons)"
    r"|(?P<phosphor>phosphor-icons|@phosphor-icons|phosphor-react)"
    r"|(?P<feather>feather-icons|react-feather)"
    r"|(?P<bootstrap>bootstrap-icons)"
    r"|(?P<remix>remixicon)",
    re.IGNORECASE,
)


def check_icon_sets(_text: str, lines: list[str]) -> list[int]:
    first: dict[str, int] = {}
    for n, line in enumerate(lines, 1):
        for m in ICON_RE.finditer(line):
            family = m.group(0).lower() if m.lastgroup == "react_icons" else str(m.lastgroup)
            first.setdefault(family, n)
    return sorted(first.values())[1:2]  # báo ở dòng nạp bộ icon thứ hai


# ------------------------------------------------- DL-006 chuyển động ở mọi phần tử

UNIVERSAL_RE = re.compile(
    r"(?:^|[\s,}])(?P<sel>\*(?:::?(?:before|after))?(?:\s*,\s*\*(?:::?(?:before|after))?)*)\s*\{"
    r"[^{}]*?\b(?:transition|animation)\b",
    re.MULTILINE,
)


def check_universal_motion(text: str, _lines: list[str]) -> list[int]:
    return [_line_of(text, m.start("sel")) for m in UNIVERSAL_RE.finditer(text)]


# ------------------------------------------------- DL-007 chuyển động vô hạn, thiếu reduced-motion

INFINITE_RE = re.compile(r"\banimation(?:-iteration-count)?\s*:[^;{}]*\binfinite\b|\biterations\s*:\s*Infinity\b")
REDUCED_RE = re.compile(r"prefers-reduced-motion", re.IGNORECASE)


def check_infinite(text: str, lines: list[str]) -> list[int]:
    if REDUCED_RE.search(text):
        return []
    return [n for n, line in enumerate(lines, 1) if INFINITE_RE.search(line)]


# ------------------------------------------------- DL-008 thẻ lặp y hệt

TAG_CLASS_RE = re.compile(r"<[A-Za-z][\w.-]*[^<>]*?\bclass(?:Name)?\s*=\s*[\"']([^\"']+)[\"']")
CARD_TOKEN_RE = re.compile(r"(?:[\w-]*-)?card|feature(?:-item)?|benefit")


def _is_card(classes: str) -> bool:
    return any(CARD_TOKEN_RE.fullmatch(token) for token in classes.split())


def check_repeated_cards(_text: str, lines: list[str]) -> list[int]:
    seen: dict[str, list[int]] = {}
    for n, line in enumerate(lines, 1):
        for m in TAG_CLASS_RE.finditer(line):
            classes = " ".join(m.group(1).split())
            if _is_card(classes):
                seen.setdefault(classes, []).append(n)
    return sorted(rows[0] for rows in seen.values() if len(rows) >= MIN_CARDS)


# ------------------------------------------------- DL-009 ảnh stock / giữ chỗ

STOCK_RE = re.compile(
    r"unsplash\.com|pexels\.com|pixabay\.com|shutterstock\.com|istockphoto\.com"
    r"|freepik\.com|picsum\.photos|placehold\.co|placeholder\.com|dummyimage\.com",
    re.IGNORECASE,
)

RULES: tuple[Rule, ...] = (
    Rule(
        "DL-001",
        "Copy chung chung hoặc giữ chỗ",
        "§6.1 «Copy kiểu Empower your workflow»: người dùng có hiểu giá trị và bước tiếp theo không? Cần nội dung thật",
        _lines_matching(COPY_RE),
    ),
    Rule(
        "DL-002",
        "Gradient tím-hồng",
        "§6.1 «Gradient/blur/glow trang trí»: nó truyền trạng thái, chiều sâu hay bản sắc nào?",
        check_gradient,
    ),
    Rule(
        "DL-003",
        "Blur hoặc glow trang trí",
        "§6.1 «Gradient/blur/glow trang trí»: nó truyền trạng thái, chiều sâu hay bản sắc nào?",
        check_blur_glow,
    ),
    Rule(
        "DL-004",
        "Font mặc định ở vị trí đầu",
        "§6.1 «Inter hoặc font mặc định»: font có hỗ trợ giọng thương hiệu, tiếng Việt và khả năng đọc không?",
        check_font,
    ),
    Rule(
        "DL-005",
        "Icon trộn nhiều bộ",
        "§6.1 «Icon stock hoặc icon trộn nhiều bộ»: icon có giúp nhận diện nhanh và nhất quán không?",
        check_icon_sets,
    ),
    Rule(
        "DL-006",
        "Chuyển động đặt cho mọi phần tử",
        "§6.1 «Animation trên mọi phần tử»: chuyển động có phản hồi hành động hoặc giải thích thay đổi không?",
        check_universal_motion,
    ),
    Rule(
        "DL-007",
        "Chuyển động vô hạn, chưa có reduced-motion",
        "§6.1 «Animation trên mọi phần tử» (bằng chứng cần tìm: reduced-motion): chuyển động vô hạn có mục đích không?",
        check_infinite,
    ),
    Rule(
        "DL-008",
        "Thẻ lặp y hệt",
        f"§6.1 «Nhiều hàng card giống hệt nhau»: từ {MIN_CARDS} thẻ cùng lớp; các nhóm có thực sự cùng vai trò không?",
        check_repeated_cards,
    ),
    Rule(
        "DL-009",
        "Ảnh stock hoặc giữ chỗ",
        "§6.1 «Ảnh stock/illustration vô danh»: hình ảnh có thể thuộc bất kỳ sản phẩm nào không? Cần nguồn gốc tài sản",
        _lines_matching(STOCK_RE),
    ),
)
RULE_BY_ID = {rule.id: rule for rule in RULES}

# ---------------------------------------------------------------- miễn trừ

WAIVER_MARK = "design-lint-ignore:"
WAIVER_RE = re.compile(r"design-lint-ignore:\s*(?P<id>DL-\d{3})\s*[—–:-]+\s*(?P<why>.*)")
WAIVER_TAIL_RE = re.compile(
    r"(?:\*/|--!?>|\*\}|\}\})\s*$"
)  # `--!>` cũng kết thúc comment HTML (CodeQL py/bad-tag-filter)
WAIVER_MSG = "design-lint-ignore cần `<id luật> — <lý do không rỗng>`; chưa có hiệu lực"


def parse_waivers(path: str, lines: list[str]) -> tuple[dict[int, set[str]], list[Finding]]:
    """Trả (dòng → tập id đã miễn hợp lệ, lỗi cho các chú thích sai)."""
    valid: dict[int, set[str]] = {}
    errors: list[Finding] = []
    for n, line in enumerate(lines, 1):
        if WAIVER_MARK not in line:
            continue
        m = WAIVER_RE.search(WAIVER_TAIL_RE.sub("", line))  # bỏ dấu đóng comment trước, kẻo `-->` bị nhận là gạch nối
        if m and m.group("id") in RULE_BY_ID and m.group("why").strip():
            valid.setdefault(n, set()).add(m.group("id"))
        else:
            errors.append(Finding(path, n, WAIVER_RULE, ERROR, WAIVER_MSG))
    return valid, errors


def _is_waived(waivers: dict[int, set[str]], line: int, rule_id: str) -> bool:
    return rule_id in waivers.get(line, set()) or rule_id in waivers.get(line - 1, set())


# ---------------------------------------------------------------- quét


def scan_text(path: str, text: str) -> tuple[list[Finding], int]:
    """Quét một văn bản: trả (phát hiện chưa miễn gồm lỗi miễn trừ, số phát hiện đã miễn)."""
    lines = text.split("\n")
    waivers, findings = parse_waivers(path, lines)
    waived = 0
    for rule in RULES:
        for line in rule.check(text, lines):
            if _is_waived(waivers, line, rule.id):
                waived += 1
            else:
                findings.append(Finding(path, line, rule.id, rule.level, f"{rule.name} — {rule.reason}"))
    return sorted(findings, key=lambda f: (f.line, f.rule)), waived


def _read_text(path: Path) -> str | None:
    """Văn bản của tệp; None khi nên bỏ qua (quá lớn, nhị phân). Lỗi I/O truyền lên OSError."""
    data = path.read_bytes()
    if len(data) > MAX_BYTES or b"\0" in data[:SNIFF_BYTES]:
        return None
    return data.decode("utf-8", errors="replace")


def scan_file(path: Path) -> tuple[list[Finding], int]:
    try:
        text = _read_text(path)
    except OSError as exc:
        return [Finding(str(path), 1, WAIVER_RULE, ERROR, f"không đọc được tệp: {exc.strerror or exc}")], 0
    if text is None:
        return [], 0
    return scan_text(str(path), text)


def collect_files(root: Path) -> list[Path]:
    """Tệp được chỉ định thẳng thì lấy nguyên; thư mục thì duyệt, bỏ `node_modules`/`dist`/`.git`."""
    if root.is_file():
        return [root]
    found: list[Path] = []
    for base, dirs, names in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        found += [Path(base) / n for n in sorted(names) if Path(n).suffix.lower() in EXTENSIONS]
    return found


def scan_paths(paths: Sequence[Path]) -> Report:
    report = Report()
    for root in paths:
        for file in collect_files(root):
            findings, waived = scan_file(file)
            report.findings += findings
            report.waived += waived
            report.files += 1
    return report


# ---------------------------------------------------------------- CLI


def _format(finding: Finding) -> str:
    return f"{finding.path}:{finding.line}: [{finding.level}] {finding.rule} {finding.message}"


def exit_code(report: Report, strict: bool) -> int:
    if any(f.level == ERROR for f in report.findings):
        return 1
    return 1 if strict and report.findings else 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="xt_design_lint",
        description="Kiểm tĩnh tín hiệu giao diện đại trà (visual-refinement §6.1): chỉ cảnh báo, không tự đánh trượt.",
    )
    parser.add_argument("paths", nargs="+", type=Path, help="tệp hoặc thư mục giao diện cần quét")
    parser.add_argument("--strict", action="store_true", help="exit 1 khi còn cảnh báo chưa miễn")
    args = parser.parse_args(argv)
    missing = [p for p in args.paths if not p.exists()]
    if missing:
        print(f"design-lint: không thấy đường dẫn: {', '.join(str(p) for p in missing)}", file=sys.stderr)
        return 2
    report = scan_paths(args.paths)
    for finding in report.findings:
        print(_format(finding))
    errors = sum(f.level == ERROR for f in report.findings)
    print(
        f"design-lint: {report.files} tệp · {len(report.findings) - errors} cảnh báo · {errors} lỗi · "
        f"{report.waived} đã miễn. Tín hiệu để đặt câu hỏi, không tự đánh trượt (visual-refinement §6)."
    )
    return exit_code(report, args.strict)


if __name__ == "__main__":
    sys.exit(main())
