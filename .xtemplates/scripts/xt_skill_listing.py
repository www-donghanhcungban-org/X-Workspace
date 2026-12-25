"""Bảng skill theo hồ sơ (T-5840, R-78): cài mới thì lõi quy trình và skill của hồ sơ giữ mô tả, skill còn lại chỉ để tên
bằng `skillOverrides` của `.claude/settings.json` (tài liệu Claude Code "Skills", mục Override skill visibility, đọc
2026-12-23; liên kết ở catalog). Danh sách giữ mô tả ở `framework/skill-catalog.md`. Lựa chọn đã có không bao giờ bị ghi đè; dự án cài
trước khung này không tự đổi, muốn gọn thì chạy tệp này với đường dẫn dự án."""

from __future__ import annotations

import argparse
import ast
import json
import re
import sys
from collections.abc import Iterable
from pathlib import Path
from types import ModuleType
from typing import Any, NamedTuple

ROOT = Path(__file__).resolve().parent.parent
CORE = "mọi dự án"
HEADING = "## Mô tả skill khi cài"
RECORD = "skill_listing"  # manifest.json: skill đã xét, để lần cài sau chỉ xét skill mới
GUARD_HOOK = ".claude/hooks/pre-bash-guard.sh"  # settings đăng ký hook này = harness khung đã cài từ trước
KEY = "skillOverrides"
NAME_ONLY = "name-only"
HIDDEN = ("off", "user-invocable-only")
DESC_CAP = 1536  # `skillListingMaxDescChars` mặc định của Claude Code
BUDGET = 8000  # 1 % cửa sổ 200 nghìn token, ước 4 ký tự một token (quy đổi là giả định của khung)
EVAL = """đo skill có tự kích hoạt (GỌI MODEL, tốn tiền; khung không tự chạy): cài thử một dự án, `--cases > cases.jsonl`,
rồi với từng dòng chạy trong dự án đó, một lần khi có và một lần khi xoá khoá skillOverrides:
  claude -p "<prompt>" --output-format stream-json --verbose --max-turns 2 --permission-mode plan
đạt khi luồng ra có lời gọi công cụ Skill đúng tên ở cột `skill`; lặp 3 lần mỗi câu."""


class Before(NamedTuple):
    record: list[str] | None
    installed: bool  # đã có skill khung trước lần cài này
    overrides: dict[str, Any] | None


class Size(NamedTuple):
    skills: int  # số skill model nhìn thấy
    chars: int  # tên + mô tả trước khi host cắt
    cut: int  # số mô tả ít nhất phải bỏ để vừa ngân sách


def full_table(src: Path) -> dict[str, list[str]]:
    """Bảng "hồ sơ → skill giữ mô tả"; nguồn khung tối giản không có catalog → rỗng."""
    try:
        text = (src / "framework" / "skill-catalog.md").read_text(encoding="utf-8")
    except FileNotFoundError:
        return {}
    section = text.partition(f"\n{HEADING}\n")[2].split("\n## ", 1)[0]
    rows = re.findall(r"(?m)^\| (mọi dự án|`[\w-]+`) \| (.+?) \|$", section)
    return {key.strip("`"): re.findall(r"`([\w-]+)`", cell) for key, cell in rows}


def full_skills(src: Path, profiles: Iterable[str]) -> set[str]:
    table = full_table(src)
    if CORE not in table:  # không biết lõi thì không thu gọn gì
        raise ValueError(f"framework/skill-catalog.md thiếu bảng '{HEADING}'")
    return {name for key in (CORE, *profiles) for name in table.get(key, [])}


def project_profiles(target: Path, pack: dict[str, Any] | None = None) -> list[str]:
    """Hồ sơ của gói, không thì của `BLUEPRINT.md`; chưa biết → rỗng (chỉ lõi giữ mô tả)."""
    if pack:
        return [str(name) for name in pack.get("profiles", [])]
    try:
        head = (target / "BLUEPRINT.md").read_text(encoding="utf-8")[:2000]
    except (OSError, UnicodeDecodeError):
        return []
    line = re.search(r"(?m)^profile: (.+)$", head)
    return re.findall(r"[a-z][a-z-]*", line[1]) if line else []


def framework_skills(src: Path, target: Path) -> list[str]:
    """Skill khung đang nằm ở dự án đúng từng byte; bản dự án đã sửa là của họ, không thu gọn."""
    out = []
    for source in sorted((src / ".claude" / "skills").glob("*/SKILL.md")):
        own = target / ".claude" / "skills" / source.parent.name / "SKILL.md"
        if own.is_file() and own.read_bytes() == source.read_bytes():
            out.append(source.parent.name)
    return out


def read_settings(path: Path) -> dict[str, Any] | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def _overrides(settings: dict[str, Any] | None) -> dict[str, Any] | None:
    found = (settings or {}).get(KEY)
    return found if isinstance(found, dict) else None


def snapshot(installer: ModuleType, target: Path) -> Before:
    """Chụp TRƯỚC bước harness: `--force-harness` chép đè settings.json."""
    record = installer.load_manifest_doc(target).get(RECORD)
    settings = read_settings(target / ".claude" / "settings.json")
    # Harness khung đã cài từ trước: còn tệp guard, hoặc settings đã đăng ký hook guard.
    registered = GUARD_HOOK in json.dumps((settings or {}).get("hooks"))
    installed = registered or (target / ".claude" / "hooks" / "guard.py").is_file()
    return Before(record if isinstance(record, list) else None, installed, _overrides(settings))


def _write(installer: ModuleType, path: Path, settings: dict[str, Any]) -> None:
    text = installer.settings_text(path.read_bytes().decode("utf-8"), settings)
    installer.write_atomic(path, text, keep_mode=True)


def compact(
    installer: ModuleType, target: Path, names: list[str], profiles: list[str], kept: dict[str, Any] | None = None
) -> int:
    """Thêm `name-only` cho `names` ngoài phần giữ mô tả và chưa có lựa chọn (`kept`: lựa chọn cần trả lại sau khi bị
    chép đè). Trả số mục thêm; settings không đọc được hay là symlink thì để nguyên."""
    path = target / ".claude" / "settings.json"
    settings = read_settings(path)
    if settings is None or path.is_symlink() or installer.parent_symlink(path):
        return 0
    chosen = kept if kept is not None else _overrides(settings)
    full = full_skills(installer.SRC, profiles)
    added = {name: NAME_ONLY for name in names if name not in full and name not in (chosen or {})}
    wanted = None if chosen is None and not added else {**(chosen or {}), **added}
    if wanted is not None and wanted != settings.get(KEY):
        _write(installer, path, settings | {KEY: wanted})
    return len(added)


def after_harness(installer: ModuleType, target: Path, before: Before, pack: dict[str, Any] | None) -> None:
    """Cài mới: thu gọn. Cài lại: chỉ skill mới của bản này. Dự án cài trước khung này: không đổi, nói cách bật."""
    if CORE not in full_table(installer.SRC):
        return
    owned = framework_skills(installer.SRC, target)
    opted = before.record is not None or not before.installed
    names = [name for name in owned if name not in (before.record or [])] if opted else []
    added = compact(installer, target, names, project_profiles(target, pack), before.overrides)
    if not opted:
        installer.log(
            "  bảng skill: giữ nguyên như trước (mọi mô tả). Muốn gọn theo hồ sơ: "
            f"python3 {installer.SRC / 'scripts' / 'xt_skill_listing.py'} {target}"
        )
        return
    installer.update_manifest_doc(target, **{RECORD: sorted({*(before.record or []), *owned})})
    if added:
        installer.log(
            f"  bảng skill: {added} skill chỉ để tên (`{KEY}` ở .claude/settings.json; đổi ở đó hoặc bằng /skills)"
        )


def _description(text: str) -> tuple[str, bool]:
    head = text.split("\n---", 1)[0]
    values = dict(re.findall(r"(?m)^([\w-]+): *(.*)$", head))
    joined = values.get("description", "").strip("\"'") + values.get("when_to_use", "").strip("\"'")
    return joined[:DESC_CAP], values.get("disable-model-invocation") == "true"


def measure(target: Path, budget: int) -> Size:
    """Cỡ bảng skill dự án của `target`, theo `skillOverrides` (settings.local.json thắng)."""
    chosen: dict[str, Any] = {}
    for name in ("settings.json", "settings.local.json"):
        chosen |= _overrides(read_settings(target / ".claude" / name)) or {}
    names, described = 0, []
    count = 0
    for path in sorted((target / ".claude" / "skills").glob("*/SKILL.md")):
        name = path.parent.name
        text, manual = _description(path.read_text(encoding="utf-8"))
        state = chosen.get(name, "on")
        if manual or state in HIDDEN:
            continue
        count += 1
        names += len(name)
        if state != NAME_ONLY:
            described.append(len(text))
    used, kept = names, 0
    for size in sorted(described):
        if used + size > budget:
            break
        used, kept = used + size, kept + 1
    return Size(count, names + sum(described), len(described) - kept)


def cases(src: Path) -> list[dict[str, str]]:
    """Bộ ca kích hoạt: câu người dùng hay nói của `tests/test_skill_routing.py` (một nguồn)."""
    tree = ast.parse((src / "tests" / "test_skill_routing.py").read_text(encoding="utf-8"))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(getattr(t, "id", "") == "PROMPTS" for t in node.targets):
            prompts = ast.literal_eval(node.value)
            return [{"skill": skill, "prompt": prompt} for skill, said in sorted(prompts.items()) for prompt in said]
    raise ValueError("không thấy PROMPTS ở tests/test_skill_routing.py")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Thu gọn bảng skill của dự án đã cài theo hồ sơ",
        epilog=EVAL,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("target", nargs="?", type=Path, help="thư mục dự án đã cài")
    parser.add_argument("--measure", action="store_true", help="chỉ đo, không ghi")
    parser.add_argument(
        "--budget", type=int, default=BUDGET, help="ngân sách ký tự của bảng skill (mặc định %(default)s)"
    )
    parser.add_argument("--cases", action="store_true", help="in bộ ca kích hoạt (JSONL)")
    args = parser.parse_args(argv)
    try:
        if args.cases:
            print("\n".join(json.dumps(row, ensure_ascii=False) for row in cases(ROOT)))
            return 0
        if args.target is None:
            parser.error("cần thư mục dự án")
        if args.measure:
            size = measure(args.target, args.budget)
            print(f"{size.skills} skill · {size.chars} ký tự · ngân sách {args.budget}: cắt ít nhất {size.cut} mô tả")
            return 0
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import install

        owned = framework_skills(ROOT, args.target)
        if not owned or read_settings(args.target / ".claude" / "settings.json") is None:
            raise ValueError(f"{args.target}: chưa có skill khung hoặc .claude/settings.json không đọc được")
        added = compact(install, args.target, owned, project_profiles(args.target))
        install.update_manifest_doc(args.target, **{RECORD: owned})
    except (OSError, ValueError) as exc:
        print(f"✗ {exc}", file=sys.stderr)
        return 2
    print(f"{added} skill chỉ để tên; lựa chọn đã có giữ nguyên")
    return 0


if __name__ == "__main__":
    sys.exit(main())
