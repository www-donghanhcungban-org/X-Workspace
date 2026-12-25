"""T-5796: task mở của mọi `docs/autopilot/PLAN-*.md` đối chiếu với sổ `docs/autopilot/OPEN-TASKS.md` (chỉ đọc).

Liệt kê task mở kèm tuổi, nhóm, người chặn; `--check` thoát 1 khi sổ trôi (task không có hàng, hàng lạc, thiếu hạn, hàng
trùng, quá hạn), thoát 2 khi không đọc được đầu vào. Task đóng mà không làm (`[~]`) giữ hàng `bỏ` để còn dấu vết."""

from __future__ import annotations

import argparse
import dataclasses
import datetime as dt
import json
import re
import subprocess
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

if __name__ == "__main__":
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(Path(__file__).resolve().parent))  # `xt` cạnh tệp này

import xt

ACTIVE = "docs/autopilot"
ARCHIVE = xt.PLAN_ARCHIVE_DIR
LEDGER = f"{ACTIVE}/OPEN-TASKS.md"
RUNNING_PREFIX = "PLAN-comprehensive-upgrade"  # PLAN đang chạy: task của nó chưa phải tồn đọng
GROUPS = ("làm", "hoãn", "bỏ")
DROPPED = "bỏ"
COLUMNS = 6
TASK_ID_RE = re.compile(r"T-\d{3,}")
PLAN_NAME_RE = re.compile(r"PLAN-[^\]\[()/|\s]+\.md")
NAME_DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}")

Key = tuple[str, str]  # (tên tệp PLAN, ID task)


class PlanOpenError(Exception):
    """Không đọc được đầu vào: exit 2."""


@dataclasses.dataclass(frozen=True)
class Row:
    task: str
    plan: str
    group: str
    due: str
    blocker: str
    reason: str
    cells: int

    @property
    def key(self) -> Key:
        return self.plan, self.task

    @property
    def label(self) -> str:
        return f"{self.task} ({self.plan})"


def _parse_row(line: str) -> Row | None:
    cells = [c.strip() for c in line.strip().strip("|").split("|")]
    if not TASK_ID_RE.fullmatch(cells[0]):
        return None  # tiêu đề, dòng kẻ
    filled = cells + [""] * (COLUMNS - len(cells))
    name = PLAN_NAME_RE.search(filled[1])
    group, due, blocker = filled[2:5]
    reason = " | ".join(filled[5:]).strip()
    return Row(cells[0], name[0] if name else "", group, due, blocker, reason, len(cells))


def read_ledger(root: Path) -> list[Row]:
    try:
        text = (root / LEDGER).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise PlanOpenError(f"không đọc được {LEDGER}: {exc}") from exc
    return [row for line in text.splitlines() if line.startswith("|") and (row := _parse_row(line))]


def read_tasks(root: Path, directory: str) -> dict[Key, str]:
    """(PLAN, ID) → trạng thái ô (` `, `x`, `~`) của mọi PLAN trong `directory`, đúng thứ tự tên tệp."""
    tasks: dict[Key, str] = {}
    for plan in sorted((root / directory).glob("PLAN-*.md")):
        if plan.name.startswith(RUNNING_PREFIX):
            continue
        try:
            parsed = xt.parse_plan(plan)
        except (OSError, UnicodeDecodeError) as exc:
            raise PlanOpenError(f"không đọc được {plan.name}: {exc}") from exc
        tasks.update({(plan.name, t["id"]): t["state"] for t in parsed})
    return tasks


def open_tasks(tasks: dict[Key, str]) -> list[Key]:
    return [key for key, state in tasks.items() if state in xt.PLAN_OPEN_STATES]


def _due(text: str) -> dt.date | None:
    if not NAME_DATE_RE.fullmatch(text):
        return None
    try:
        return dt.date.fromisoformat(text)
    except ValueError:
        return None


def _shape_problems(row: Row) -> list[str]:
    if row.cells < COLUMNS:
        return [f"{row.label}: hàng hỏng, cần {COLUMNS} ô"]
    problems = []
    if not row.plan:
        problems.append(f"{row.task}: hàng không ghi tên PLAN")
    if row.group not in GROUPS:
        problems.append(f"{row.label}: nhóm `{row.group}` không thuộc {', '.join(GROUPS)}")
    if row.blocker not in ("không", "chủ") and not TASK_ID_RE.fullmatch(row.blocker):
        problems.append(f"{row.label}: người chặn `{row.blocker}` không phải `không`, `chủ` hay ID task")
    if not row.reason:
        problems.append(f"{row.label}: thiếu lý do")
    return problems


def _dropped_problem(row: Row, state: str | None) -> str | None:
    if state is None:
        return f"{row.label}: hàng `bỏ` trỏ tới task không có"
    if state in xt.PLAN_OPEN_STATES:
        return f"{row.label}: hàng `bỏ` nhưng PLAN chưa đổi dấu sang `[~]`"
    if state != "~":
        return f"{row.label}: hàng `bỏ` nhưng PLAN đánh dấu là đã làm (`[{state}]`)"
    return None


def _live_problem(row: Row, state: str | None, today: dt.date) -> str | None:
    if state is None:
        return f"{row.label}: hàng trỏ tới task không có trong {ACTIVE}"
    if state not in xt.PLAN_OPEN_STATES:
        return f"{row.label}: hàng trỏ tới task đã đóng, gỡ hàng"
    due = _due(row.due)
    if due is None:
        return f"{row.label}: thiếu hạn YYYY-MM-DD"
    if today > due:
        return f"{row.label}: nhóm `{row.group}` quá hạn {row.due}"
    return None


def check(root: Path, today: dt.date) -> list[str]:
    rows = read_ledger(root)
    active = read_tasks(root, ACTIVE)
    everywhere = {**read_tasks(root, ARCHIVE), **active}
    problems: list[str] = []
    seen: set[Key] = set()
    for row in rows:
        if row.key in seen:
            problems.append(f"{row.label}: hàng trùng")
        seen.add(row.key)
        shape = _shape_problems(row)
        problems += shape
        if shape:
            continue
        if row.group == DROPPED:
            found = _dropped_problem(row, everywhere.get(row.key))
        else:
            found = _live_problem(row, active.get(row.key), today)
        problems += [found] if found else []
    missing = [key for key in open_tasks(active) if key not in seen]
    return problems + [f"{task} ({plan}): task mở chưa có hàng trong {LEDGER}" for plan, task in missing]


def _first_commit_date(root: Path, plan: str, task: str) -> str:
    cmd = ["git", "-C", str(root), "log", "--reverse", "--format=%as", f"-S`{task}`", "--", f"{ACTIVE}/{plan}"]
    try:
        done = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return done.stdout.partition("\n")[0] if done.returncode == 0 else ""


def age_days(root: Path, plan: str, task: str, today: dt.date) -> int | None:
    """Tuổi tính từ ngày trong tên PLAN, không có thì từ commit đầu tiên mang ID; không biết được → None."""
    named = NAME_DATE_RE.search(plan)
    born = _due(named[0] if named else _first_commit_date(root, plan, task))
    return None if born is None else (today - born).days


def listing(root: Path, today: dt.date) -> list[dict[str, Any]]:
    rows = {row.key: row for row in read_ledger(root)}
    found = []
    for plan, task in open_tasks(read_tasks(root, ACTIVE)):
        row = rows.get((plan, task))
        found.append(
            {
                "id": task,
                "plan": plan,
                "age_days": age_days(root, plan, task, today),
                "group": row.group if row else None,
                "blocker": row.blocker if row else None,
                "due": row.due if row else None,
            }
        )
    return found


def _line(item: dict[str, Any]) -> str:
    shown = {key: "?" if value is None else value for key, value in item.items()}
    return (
        f"{shown['id']}  {shown['plan']}  {shown['age_days']} ngày  {shown['group']}"
        f"  chặn: {shown['blocker']}  hạn: {shown['due']}"
    )


def _run(args: argparse.Namespace) -> int:
    today = args.today or dt.date.today()
    if args.check:
        problems = check(args.root, today)
        for problem in problems:
            print(f"✗ {problem}", file=sys.stderr)
        if not problems:
            print(f"✓ {LEDGER} khớp task mở của mọi PLAN (ngày {today.isoformat()})")
        return 1 if problems else 0
    found = listing(args.root, today)
    if args.json:
        print(json.dumps(found, ensure_ascii=False, indent=2))
    else:
        print("\n".join([*map(_line, found), f"{len(found)} task mở"]))
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="xt_plan_open.py", description="Task mở của mọi PLAN và sổ đối soát")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="thoát 1 khi sổ trôi khỏi các PLAN")
    mode.add_argument("--json", action="store_true", help="danh sách dạng JSON")
    parser.add_argument("--today", type=dt.date.fromisoformat, help="ngày so hạn, YYYY-MM-DD (mặc định: hôm nay)")
    args = parser.parse_args(argv)
    try:
        return _run(args)
    except PlanOpenError as exc:
        print(f"✗ {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
