"""Ma trận hỗ trợ (T-5839, R-79): hồ sơ, ngành và công cụ agent đang ở mức nào. Một nguồn cho hai bảng ở README (hai
ngôn ngữ) và dòng mức hỗ trợ của `install.py --harness`. Chỉ chạy từ repo khung: `--check` đỏ khi README lệch nguồn.

Mức của gói suy từ CI, không khai tay: "đã kiểm" = có workflow chạy ở CI với job `acceptance` cài đúng gói đó; gói chỉ
được dựng thử lần đầu (`pack-first-run`) là "thử nghiệm"; hồ sơ, ngành không gói nào nhận là "chỉ có yêu cầu"."""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import NamedTuple

ROOT = Path(__file__).resolve().parent.parent
VERIFIED, TRIAL, REQUIREMENTS, SUPPORTED = "verified", "experimental", "requirements", "supported"
ORDER = (VERIFIED, TRIAL, REQUIREMENTS)  # tốt nhất trước
LABELS = {
    "en": {
        VERIFIED: "Verified code",
        TRIAL: "Experimental",
        REQUIREMENTS: "Requirements only",
        SUPPORTED: "Supported",
    },
    "vi": {VERIFIED: "Có mã đã kiểm", TRIAL: "Thử nghiệm", REQUIREMENTS: "Chỉ có yêu cầu", SUPPORTED: "Hỗ trợ"},
}
# (tên, giá trị của `--harness`; rỗng = mặc định, mức). Căn cứ mức: framework/templates/harness/README.md.
TOOLS = (
    ("Claude Code", "", SUPPORTED),
    ("Codex CLI", "codex", TRIAL),
    ("Gemini CLI", "gemini", TRIAL),
    ("Cursor", "cursor", TRIAL),
    ("Copilot CLI", "copilot", TRIAL),
    ("Grok CLI", "grok", TRIAL),
    ("OpenCode 1.x", "opencode", TRIAL),
    ("OpenCode 2.x", "opencode2", TRIAL),
)
# Lời mô tả ngắn theo gói: (dùng khi, stack). Gói chưa có ở đây hiện tiêu đề của `pack.json`.
ABOUT = {
    "web-api-ts": {
        "en": ("Multi-tenant business web app and API", "Node 24, pnpm 12, TypeScript, Postgres 17"),
        "vi": ("Web và API nghiệp vụ nhiều tenant", "Node 24, pnpm 12, TypeScript, Postgres 17"),
    },
    "web-app-ts": {
        "en": (
            "Business web app with a UI: declare a resource once, get list, form, roles and audit log",
            "Node 24, pnpm 12, Next.js, Tailwind, Postgres 17",
        ),
        "vi": (
            "Ứng dụng web nghiệp vụ có giao diện: khai tài nguyên một lần là có danh sách, form, quyền, nhật ký",
            "Node 24, pnpm 12, Next.js, Tailwind, Postgres 17",
        ),
    },
    "site-cms-ts": {
        "en": ("Company site and news, static, edited through git", "Node 24, pnpm 12, Astro, Decap CMS"),
        "vi": ("Site giới thiệu và tin tức, dựng tĩnh, sửa bài qua git", "Node 24, pnpm 12, Astro, Decap CMS"),
    },
}
PACK_HEAD = {
    "en": ("Pack", "Use it for", "Stack", "Software profiles", "Industries", "Level", "Framework CI"),
    "vi": ("Gói", "Dùng khi", "Stack", "Hồ sơ phần mềm", "Ngành", "Mức", "CI của khung"),
}
TOOL_HEAD = {"en": ("Tool", "How to enable", "Level"), "vi": ("Công cụ", "Cách bật", "Mức")}
TEXT = {
    "en": {
        "rest": "Everything else: blueprint and requirements, you write the code",
        "first": "First run only (`pack-first-run`): run `pnpm test` in your project",
        "default": "default",
    },
    "vi": {
        "rest": "Phần còn lại: có blueprint và yêu cầu, bạn tự viết mã",
        "first": "Mới kiểm lần chạy đầu (`pack-first-run`): chạy `pnpm test` trong dự án",
        "default": "mặc định",
    },
}
FOLDERS = {"profiles": "02-profiles", "industries": "03-industries"}
BLOCKS = ("packs en", "tools en", "packs vi", "tools vi")


class Pack(NamedTuple):
    name: str
    title: str
    covers: dict[str, list[str]]
    accepted_by: str  # tên workflow nghiệm thu, rỗng = không có


def _workflows(root: Path) -> list[tuple[str, str]]:
    """(tên, nội dung bỏ dòng chú thích) của workflow tự chạy ở CI; `workflow_dispatch` đơn thuần không tính."""
    found = []
    for path in sorted((root / ".github" / "workflows").glob("*.yml")):
        text = re.sub(r"(?m)^\s*#.*\n", "", path.read_text(encoding="utf-8"))
        if re.search(r"(?m)^  (?:pull_request|push|schedule):", text):
            found.append((path.name, text))
    return found


def acceptance_workflow(root: Path, pack: str) -> str:
    for name, text in _workflows(root):
        job = re.search(r"(?ms)^  acceptance:\n(.*?)(?=^  [\w-]+:|^\S|\Z)", text)
        if job and re.search(rf"--pack {re.escape(pack)}(?![\w-])", job[1]):
            return name
    return ""


def first_run(root: Path, pack: str) -> bool:
    for name, text in _workflows(root):
        matrix = re.search(r"(?m)^\s+pack: \[([^\]]*)\]", text)
        if name == "pack-first-run.yml" and matrix:
            return pack in [item.strip() for item in matrix[1].split(",")]
    return False


def names(root: Path, kind: str) -> list[str]:
    return sorted(p.stem for p in (root / "framework" / FOLDERS[kind]).glob("*.md") if p.stem != "README")


def packs(root: Path) -> list[Pack]:
    known = {kind: set(names(root, kind)) for kind in FOLDERS}
    out = []
    for path in sorted((root / "framework" / "templates" / "packs").glob("*/pack.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        covers = {kind: [str(x) for x in data.get(kind, [])] for kind in FOLDERS}
        for kind, listed in covers.items():
            if unknown := sorted(set(listed) - known[kind]):
                raise ValueError(f"{path.parent.name}: {kind} không có trong khung: {', '.join(unknown)}")
        name = str(data["id"])
        out.append(Pack(name, str(data["title"]), covers, acceptance_workflow(root, name)))
    return out


def pack_level(pack: Pack) -> str:
    return VERIFIED if pack.accepted_by else TRIAL


def levels(root: Path, kind: str) -> dict[str, str]:
    """Tên hồ sơ hay ngành → mức tốt nhất trong các gói nhận nó."""
    found = dict.fromkeys(names(root, kind), REQUIREMENTS)
    for pack in packs(root):
        for name in pack.covers[kind]:
            found[name] = min(found[name], pack_level(pack), key=ORDER.index)
    return found


def tool_level(host: str, lang: str = "vi") -> str:
    return next(LABELS[lang][level] for _, flag, level in TOOLS if flag == host)


def _row(cells: tuple[str, ...]) -> str:
    return "| " + " | ".join(cells) + " |\n"


def _table(head: tuple[str, ...], rows: Sequence[tuple[str, ...]]) -> str:
    return _row(head) + "|" + "---|" * len(head) + "\n" + "".join(map(_row, rows))


def _listed(items: list[str]) -> str:
    return ", ".join(f"`{item}`" for item in items) or "—"


def pack_table(root: Path, lang: str) -> str:
    text, rows = TEXT[lang], []
    for pack in sorted(packs(root), key=lambda item: ORDER.index(pack_level(item))):
        use, stack = ABOUT.get(pack.name, {}).get(lang, (pack.title, "—"))
        if pack.accepted_by:
            proof = f"[`{pack.accepted_by}`](.github/workflows/{pack.accepted_by})"
        else:
            proof = text["first"] if first_run(root, pack.name) else "—"
        link = f"[`{pack.name}`](framework/templates/packs/{pack.name}/README.md)"
        covered = tuple(_listed(pack.covers[kind]) for kind in FOLDERS)
        rows.append((link, use, stack, *covered, LABELS[lang][pack_level(pack)], proof))
    rest = [[n for n, level in levels(root, kind).items() if level == REQUIREMENTS] for kind in FOLDERS]
    if any(rest):
        rows.append(("—", text["rest"], "—", *map(_listed, rest), LABELS[lang][REQUIREMENTS], "—"))
    return _table(PACK_HEAD[lang], rows)


def tool_table(lang: str) -> str:
    text = TEXT[lang]
    rows = [
        (name, f"`--harness {flag}`" if flag else f"{text['default']} (`.claude/`)", LABELS[lang][level])
        for name, flag, level in TOOLS
    ]
    return _table(TOOL_HEAD[lang], rows)


def start(block: str) -> str:
    return f"<!-- xt-support:{block} -->"


def end(block: str) -> str:
    return f"<!-- /xt-support:{block} -->"


def render(readme: str, root: Path) -> str:
    """README với bốn khối sinh lại. Thiếu mốc là lỗi: không có khối thì không có gì để so."""
    for block in BLOCKS:
        kind, lang = block.split()
        table = pack_table(root, lang) if kind == "packs" else tool_table(lang)
        head, opened, tail = readme.partition(start(block) + "\n")
        _, closed, after = tail.partition(end(block))
        if not opened or not closed:
            raise ValueError(f"README thiếu mốc {start(block)} … {end(block)}")
        readme = head + opened + table + closed + after
    return readme


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        formatter_class=argparse.RawDescriptionHelpFormatter,
        description="ví dụ:\n  python3 scripts/xt_support_matrix.py --check\n\nSinh bảng hỗ trợ ở README",
    )
    parser.add_argument("--check", action="store_true", help="không ghi; exit 1 khi README lệch nguồn")
    parser.add_argument("--root", type=Path, default=ROOT)
    args = parser.parse_args(argv)
    path = args.root / "README.md"
    try:
        current = path.read_text(encoding="utf-8")
        wanted = render(current, args.root)
    except (OSError, ValueError, KeyError) as exc:
        print(f"✗ {exc}", file=sys.stderr)
        return 2
    if wanted == current:
        return 0
    if args.check:
        print("✗ bảng hỗ trợ ở README lệch nguồn: chạy python3 scripts/xt_support_matrix.py", file=sys.stderr)
        return 1
    path.write_text(wanted, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
