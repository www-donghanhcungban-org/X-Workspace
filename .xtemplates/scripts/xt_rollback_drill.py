"""Diễn tập lùi bản của CHÍNH repo khung (khoá `rollback` trong xt.yaml, hàng `release-check`). Không đi theo bản cài.

Dự án đích lùi bằng `git revert` commit nâng (ADR-0187). Lệnh này thử đường thứ hai, cài lại bằng bản khung cũ, trên một dự án
tạm: cài cây đang có, sửa một file của dự án, cài lại bằng thẻ phát hành liền trước, rồi đòi mã và guard về đúng bản cũ, file dự án còn
nguyên và CLI cũ chạy được. Không có thẻ để lùi về (clone nông) là đỏ, không phải bỏ qua."""

from __future__ import annotations

import os
import re
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

from xt_distribution import repo_env

TAG_RE = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+")
MARKER = "dòng của dự án, lùi bản không được mất"
# mã khung mà bản cài phải giữ đúng từng byte sau khi lùi: (đường dẫn ở khung cũ, đường dẫn ở dự án)
RESTORED = (("scripts/xt.py", ".xtemplates/scripts/xt.py"), (".claude/hooks/guard.py", ".claude/hooks/guard.py"))
TIMEOUT = 600  # giây cho mỗi bước


class DrillError(Exception):
    """Lùi bản không về được — thông điệp nói bước nào."""


def _run(step: str, argv: list[str], cwd: Path) -> str:
    env = repo_env(os.environ)
    try:
        done = subprocess.run(argv, cwd=cwd, env=env, capture_output=True, text=True, timeout=TIMEOUT, check=False)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise DrillError(f"{step}: không chạy xong ({exc})") from exc
    if done.returncode != 0:
        raise DrillError(f"{step}: exit {done.returncode} — {(done.stderr or done.stdout).strip()[-600:]}")
    return done.stdout


def previous_tag(root: Path) -> str:
    """Thẻ phát hành cao nhất không trỏ vào HEAD: ở ứng viên chưa gắn thẻ hay vừa gắn thẻ đều ra bản liền trước."""
    head = _run("đọc HEAD", ["git", "rev-parse", "HEAD"], root).strip()
    listing = _run(
        "đọc thẻ", ["git", "tag", "--sort=-v:refname", "--format=%(refname:short) %(*objectname) %(objectname)"], root
    )
    for line in listing.splitlines():
        name, *objects = line.split()
        if TAG_RE.fullmatch(name) and objects[0] != head:
            return name
    raise DrillError("không có thẻ phát hành nào để lùi về (clone nông hoặc chưa fetch thẻ)")


def _install(step: str, framework: Path, project: Path) -> None:
    _run(
        step, [sys.executable, "-I", str(framework / "scripts" / "install.py"), str(project), "--no-git-hooks"], project
    )


def _check(old: Path, project: Path, expected_progress: bytes) -> None:
    version = (old / "VERSION").read_text(encoding="utf-8").strip()
    label = (project / ".xtemplates" / "VERSION").read_text(encoding="utf-8").split()
    if label[:1] != [version]:
        raise DrillError(f".xtemplates/VERSION ghi {' '.join(label)!r}, cần {version}")
    for source, installed in RESTORED:
        if not (project / installed).is_file() or (project / installed).read_bytes() != (old / source).read_bytes():
            raise DrillError(f"{installed} không về đúng bản cũ")
    if (project / "PROGRESS.md").read_bytes() != expected_progress:
        raise DrillError("PROGRESS.md của dự án bị ghi đè khi lùi bản")
    out = _run("chạy CLI bản cũ", [sys.executable, "-I", RESTORED[0][1], "--version"], project)
    if out.split()[:2] != ["xt.py", version]:
        raise DrillError(f"CLI sau khi lùi báo {out.strip()!r}, cần {version}")


def drill(root: Path, work: Path) -> str:
    """Chạy diễn tập trong `work`; trả thẻ đã lùi về được, không được → DrillError."""
    tag = previous_tag(root)
    old, project, archive = work / "old", work / "project", work / "old.tar"
    project.mkdir()
    _run("xuất thẻ cũ", ["git", "archive", "--format=tar", "-o", str(archive), tag], root)
    with tarfile.open(archive) as bundle:
        bundle.extractall(old, filter="data")
    _run("tạo repo dự án", ["git", "init", "-q"], project)
    _install("cài bản đang có", root, project)
    progress = project / "PROGRESS.md"
    expected_progress = progress.read_bytes() + f"\n{MARKER}\n".encode("utf-8")
    progress.write_bytes(expected_progress)
    _install(f"cài lại bằng {tag}", old, project)
    _check(old, project, expected_progress)
    return tag


def main(root: Path | None = None) -> int:
    root = root or Path(__file__).resolve().parent.parent
    with tempfile.TemporaryDirectory(prefix="xt-rollback-") as work:
        try:
            tag = drill(root, Path(work))
        except (DrillError, OSError, tarfile.TarError) as exc:
            print(f"✗ diễn tập lùi bản đỏ: {exc}", file=sys.stderr)
            return 1
    print(f"✓ lùi về {tag}: mã, guard và nhãn về bản cũ; file của dự án còn nguyên")
    return 0


if __name__ == "__main__":
    sys.exit(main())
