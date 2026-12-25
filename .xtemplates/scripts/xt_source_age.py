"""T-5835 (R-07): nguồn nào tới hạn rà lại, theo rủi ro (chỉ đọc; báo cáo, không phải cổng — D-317).

Đọc ngày xác minh trong `framework/**/*.md` và hai bảng `runtime-versions.json`, `superseded-laws.json`. Hạn: luật và
hạn hỗ trợ 30 ngày, chuẩn 90, còn lại 180; hàng bảng báo thêm khi `eol` còn dưới 90 ngày. Exit 0 khi đọc được (kể cả
có nguồn quá hạn), 2 khi không đọc được đầu vào — báo cáo rỗng vì không đọc được là báo cáo sai.

Loại nguồn đoán từ đoạn chữ đứng cạnh ngày (tên miền, số hiệu văn bản, tên chuẩn); đoạn không có dấu hiệu là "khác".
Ngày không đi kèm động từ xác minh (xác minh, tra, truy cập, đối chiếu, đọc, fetch, đã kiểm, kiểm lại) không tính."""

from __future__ import annotations

import argparse
import dataclasses
import datetime as dt
import json
import re
import sys
import unicodedata
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

MARKER = "<!-- xt:source-freshness -->"  # workflow tìm issue bằng dấu này
LIMITS = {"luật": 30, "hạn hỗ trợ": 30, "chuẩn": 90, "khác": 180}  # ngày; thứ tự là độ ưu tiên khi nhận loại
EOL_WINDOW = 90
TABLES = (("runtime-versions.json", "runtimes", "hạn hỗ trợ"), ("superseded-laws.json", "laws", "luật"))
OLDEST_SHOWN = 10
TABLE_SHOWN = 30
DATE_RE = re.compile(
    r"(?<!chưa )\b(?:xác minh|tra|truy cập|đối chiếu|đọc|fetch|kiểm lại|đã kiểm)\b[^;|.()\d]{0,40}?\*{0,2}(\d{4}-\d{2}-\d{2})",
    re.IGNORECASE,
)
KIND_RES = (
    (
        "luật",
        re.compile(
            r"vbpl\.vn|chinhphu\.vn|thuvienphapluat|luatvietnam|\.gov\.vn|eur-lex|ecfr\.gov|federalregister\.gov"
            r"|NĐ-CP|\bNĐ \d|/TT-|/QH\d|/QĐ-|Nghị định|Thông tư|\bLuật\b|\bGDPR\b|Regulation \(EU\)|\bDirective\b"
        ),
    ),
    (
        "hạn hỗ trợ",
        re.compile(r"endoflife\.date|\bEOL\b|[Ee]nd[- ]of[- ](?:[Ll]ife|[Ss]upport)|hạn hỗ trợ|hết hỗ trợ"),
    ),
    (
        "chuẩn",
        re.compile(
            r"w3\.org|owasp|nist\.gov|ietf\.org|rfc-editor|iso\.org|slsa\.dev|pcisecuritystandards|unicode\.org"
            r"|spec\.openapis|json-schema\.org|semver\.org|conventionalcommits|\bRFC ?\d|\bWCAG\b|\bISO(?:/IEC)? ?\d"
            r"|\bASVS\b|\bNIST\b|\bOWASP\b|PCI DSS|MCP spec"
        ),
    ),
)


class SourceAgeError(Exception):
    """Không đọc được đầu vào: exit 2."""


@dataclasses.dataclass(frozen=True)
class Source:
    path: str
    line: int
    kind: str
    checked: dt.date


def _kind(text: str) -> str:
    return next((kind for kind, pattern in KIND_RES if pattern.search(text)), "khác")


def _date(raw: object) -> dt.date | None:
    try:
        return dt.date.fromisoformat(str(raw))
    except ValueError:
        return None


def _read(path: Path) -> str:
    try:
        return unicodedata.normalize("NFC", path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError) as exc:
        raise SourceAgeError(f"không đọc được {path.name}: {type(exc).__name__}") from exc


def _cited(line: str) -> Iterator[tuple[str, str]]:
    """(ngày, đoạn chữ của nguồn đó): từ sau ngày trước tới ngày này; ngày cuối lấy hết dòng."""
    matches = list(DATE_RE.finditer(line))
    start = 0
    for index, match in enumerate(matches):
        end = len(line) if index == len(matches) - 1 else match.end()
        yield match[1], line[start:end]
        start = match.end()


def markdown_sources(framework: Path) -> tuple[list[Source], list[str]]:
    """(nguồn đọc được, ngày hỏng)."""
    if not framework.is_dir():
        raise SourceAgeError(f"không có thư mục {framework}")
    sources: list[Source] = []
    problems: list[str] = []
    for path in sorted(framework.rglob("*.md")):
        rel = path.relative_to(framework).as_posix()
        for number, line in enumerate(_read(path).split("\n"), start=1):
            for raw, segment in _cited(line):
                day = _date(raw)
                if day is None:
                    problems.append(f"{rel}:{number}: ngày không tồn tại {raw}")
                else:
                    sources.append(Source(rel, number, _kind(segment), day))
    return sources, problems


def _rows(framework: Path, name: str, key: str) -> list[object]:
    try:
        data = json.loads(_read(framework / name))
    except ValueError as exc:
        raise SourceAgeError(f"{name}: không phải JSON") from exc
    rows = data.get(key) if isinstance(data, dict) else None
    if not isinstance(rows, list):
        raise SourceAgeError(f'{name}: cần object có danh sách "{key}"')
    return rows


def _eol_reason(raw: object, today: dt.date) -> str | None:
    if raw is None:
        return None
    eol = _date(raw)
    if eol is None:
        return f"eol hỏng {raw!r}"
    left = (eol - today).days
    if left >= EOL_WINDOW:
        return None
    return f"eol {eol} đã qua {-left} ngày" if left < 0 else f"eol {eol} còn {left} ngày"


def _row_reasons(row: dict[str, Any], limit: int, today: dt.date) -> list[str]:
    checked = _date(row.get("checked"))
    reasons = [_eol_reason(row.get("eol"), today)]
    if checked is None:
        reasons.append(f"checked hỏng {row.get('checked')!r}")
    elif (age := (today - checked).days) > limit:
        reasons.append(f"checked {checked} đã {age} ngày")
    return [r for r in reasons if r]


def report(framework: Path, today: dt.date) -> dict[str, Any]:
    sources, problems = markdown_sources(framework)
    counts = {kind: {"limit_days": limit, "total": 0, "overdue": 0} for kind, limit in LIMITS.items()}

    def count(kind: str, checked: dt.date) -> bool:
        late = (today - checked).days > LIMITS[kind]
        counts[kind]["total"] += 1
        counts[kind]["overdue"] += late
        return late

    overdue = [
        {
            "path": s.path,
            "line": s.line,
            "kind": s.kind,
            "checked": s.checked.isoformat(),
            "age_days": (today - s.checked).days,
            "limit_days": LIMITS[s.kind],
        }
        for s in sorted(sources, key=lambda s: (s.checked, s.path, s.line))
        if count(s.kind, s.checked)
    ]
    tables: list[dict[str, str]] = []
    for name, key, kind in TABLES:
        for index, row in enumerate(_rows(framework, name, key), start=1):
            if not isinstance(row, dict):
                tables.append({"table": name, "name": f"hàng {index}", "reason": "không phải object"})
                continue
            if (checked := _date(row.get("checked"))) is not None:
                count(kind, checked)
            label = row.get("law") or f"{row.get('name', '')} {row.get('branch', '')}".strip() or f"hàng {index}"
            tables += [
                {"table": name, "name": str(label), "reason": reason}
                for reason in _row_reasons(row, LIMITS[kind], today)
            ]
    return {
        "today": today.isoformat(),
        "counts": counts,
        "tables": tables,
        "overdue": overdue,
        "problems": problems,
    }


def _capped(lines: list[str], limit: int, unit: str, empty: str) -> list[str]:
    if not lines:
        return [empty]
    rest = len(lines) - limit
    return lines[:limit] + ([f"- … còn {rest} {unit}"] if rest > 0 else [])


def to_markdown(data: dict[str, Any]) -> str:
    tables = [f"- `{t['table']}` — {t['name']}: {t['reason']}" for t in data["tables"]]
    oldest = [
        f"- `{o['path']}:{o['line']}` — {o['kind']}, {o['checked']} ({o['age_days']} ngày, hạn {o['limit_days']})"
        for o in data["overdue"]
    ]
    counts = [f"| {k} | {v['limit_days']} | {v['total']} | {v['overdue']} |" for k, v in data["counts"].items()]
    out = [
        MARKER,
        f"Rà nguồn ngày {data['today']} (`scripts/xt_source_age.py`). Đường dẫn tính từ `framework/`.",
        "",
        "| Loại | Hạn (ngày) | Tổng | Quá hạn |",
        "|---|---|---|---|",
        *counts,
        "",
        "## Bảng phiên bản và văn bản",
        *_capped(tables, TABLE_SHOWN, "hàng", "Không có hàng bảng nào cần xem."),
        "",
        "## Nguồn quá hạn cũ nhất",
        *_capped(oldest, OLDEST_SHOWN, "nguồn quá hạn", "Không có nguồn quá hạn."),
    ]
    if data["problems"]:
        out += ["", "## Ngày hỏng", *(f"- {p}" for p in data["problems"])]
    return "\n".join(out)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="xt_source_age.py", description="Nguồn tới hạn rà lại theo rủi ro")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--json", action="store_true", help="đầu ra JSON đầy đủ")
    parser.add_argument("--today", type=dt.date.fromisoformat, help="ngày so hạn, YYYY-MM-DD (mặc định: hôm nay)")
    args = parser.parse_args(argv)
    try:
        data = report(args.root / "framework", args.today or dt.date.today())
    except SourceAgeError as exc:
        print(f"✗ {exc}", file=sys.stderr)
        return 2
    print(json.dumps(data, ensure_ascii=False, indent=2) if args.json else to_markdown(data))
    return 0


if __name__ == "__main__":
    sys.exit(main())
