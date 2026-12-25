"""Cài và nâng theo giao dịch (ADR-0187, SPEC-upgrade-by-scale §3): lập kế hoạch schema 2, áp dụng đúng kế hoạch, phục hồi khi
đứt giữa chừng. Chạy bằng `install.py --write-plan | --apply-plan | --recover`; đường cài mặc định không đổi.

Kế hoạch không viết lại luật cài: bộ cài đang có chạy trên một bản chép của dự án rồi so hai cây. Lúc áp dụng làm lại đúng
việc đó, kết quả phải trùng từng thao tác với kế hoạch rồi mới ghi. Journal, bản sao lưu và biên nhận ở `<đích>/.xt-install/`
(tự bỏ qua trong git). Chỉ stdlib."""

from __future__ import annotations

import argparse
import contextlib
import datetime as dt
import fcntl
import hashlib
import io
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import uuid
from collections.abc import Callable, Iterator
from pathlib import Path
from types import ModuleType
from typing import Any

SCHEMA = 2
ENGINE = 1
STATE = ".xt-install"
SKIPPED = frozenset(
    (".git", "node_modules", ".venv", "__pycache__")
)  # không chép, không so; thao tác rơi vào đây thì từ chối
HIDDEN = SKIPPED | {STATE}  # `.xt-install` của dự án con là bản sao lưu duy nhất của nó: bỏ qua ở mọi độ sâu
SHORT_NAME = re.compile(r"(git|xt-ins|node_m)~\d+")  # tên 8.3 của `.git`, `.xt-install`, `node_modules`
HOME_DIRS = ("", "receipts", "active", "active/stage", "active/backup")
HOME_FILES = (".gitignore", "active/transaction.json", "active/journal.jsonl", "active/receipt.json")
SOURCE_ROOTS = (
    *("framework", "research", "scripts", ".claude/settings.json", ".claude/hooks", ".claude/skills", ".claude/agents"),
    *(".github", "xt.yaml", "VERSION", "CHANGELOG.md", "CHANGELOG-ARCHIVE.md"),
)
HARNESS_ROOTS = (".claude/", ".codex/", ".agents/", ".gemini/", ".cursor/", ".grok/", ".opencode/", ".github/")
PROPOSAL = ".xtemplates-new"
ENVELOPE = {"schema", "engine_version", "source", "target", "options", "operations", "plan_digest"}
TARGET_KEYS = {"root", "git_state", "head", "manifest_before_sha256"}
OPERATION_KEYS = {"id", "depends_on", "kind", "path", "ownership", "before", "after"}
OPERATION_ID = re.compile(r"op-\d{4,}")  # thành tên tệp trong `stage/` và `backup/`
TRANSACTION_ID = re.compile(r"[0-9a-f]{32}")
SHA256 = re.compile(r"[0-9a-f]{64}")
SOURCE: dict[str, type | tuple[type, ...]] = {
    "framework_version": str,
    "pack_id": (str, type(None)),
    "pack_version": (str, type(None)),
    "tree_sha256": str,
    "provenance": object,
}
OPTIONS: dict[str, type | tuple[type, ...]] = {
    "force_harness": bool,
    "no_harness": bool,
    "with_github": bool,
    "codex_models": bool,
    "label": (str, type(None)),
    "preset": (str, type(None)),
    "pack": (str, type(None)),
    "layout": (str, type(None)),
    "harness": list,
}
UNFINISHED = (
    "RECOVERY_REQUIRED",
    "MANUAL_CONFLICT",
    "IO_ERROR",
)  # exit 1; lý do khác là tiền điều kiện chưa đạt, exit 2

Snapshot = dict[str, Any] | None  # None: không có gì ở đường dẫn đó
Operation = dict[str, Any]


class Stop(Exception):
    """Dừng có lý do máy đọc được; `paths` là các đường dẫn liên quan."""

    def __init__(self, reason: str, detail: str, paths: list[str] | None = None) -> None:
        super().__init__(detail)
        self.reason, self.detail, self.paths = reason, detail, paths or []


# --- Ảnh chụp ---


def look(path: Path) -> Snapshot:
    """Loại, mode và SHA-256 của đúng đường dẫn này, không đi theo liên kết."""
    try:
        info = path.lstat()
    except (FileNotFoundError, NotADirectoryError):
        return None
    mode = stat.S_IMODE(info.st_mode)
    if stat.S_ISREG(info.st_mode):
        return {"type": "file", "mode": mode, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
    if stat.S_ISLNK(info.st_mode):
        return {"type": "symlink", "mode": mode, "sha256": hashlib.sha256(os.fsencode(os.readlink(path))).hexdigest()}
    return {"type": "dir" if stat.S_ISDIR(info.st_mode) else "other", "mode": mode, "sha256": None}


def tree(root: Path, hidden: frozenset[str] = HIDDEN) -> dict[str, Snapshot]:
    """Ảnh chụp mọi đường dẫn, trừ tên trong `hidden`, `.git` của gốc và ruột của repo lồng bên trong (worktree, submodule)."""
    out: dict[str, Snapshot] = {}
    skip = hidden | {".git"}
    for folder, dirs, files in os.walk(root):
        here = Path(folder)
        if here != root and ".git" in (*dirs, *files):
            dirs[:] = []
            continue
        dirs[:] = [name for name in dirs if name not in skip]
        for name in (*dirs, *files):
            if name not in skip:
                out[(here / name).relative_to(root).as_posix()] = look(here / name)
    return out


def canonical(doc: object) -> bytes:
    return json.dumps(doc, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def digest(plan: dict[str, Any]) -> str:
    return hashlib.sha256(canonical({k: v for k, v in plan.items() if k != "plan_digest"})).hexdigest()


def source_digest(src: Path) -> str:
    """Mã băm mọi tệp mà bộ cài đọc: đường dẫn, bit chạy, nội dung. Tính trên cây đã giải nén, không trên tệp `.tar.gz`."""
    rows = []
    for name in SOURCE_ROOTS:
        root = src / name
        for path in [root] if root.is_file() else sorted(root.rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts:
                info = os.access(path, os.X_OK), hashlib.sha256(path.read_bytes()).hexdigest()
                rows.append([path.relative_to(src).as_posix(), *info])
    return hashlib.sha256(canonical(rows)).hexdigest()


# --- Lập kế hoạch ---


def git_state(installer: ModuleType, target: Path) -> tuple[str, str | None]:
    top = installer.git_rev_parse(target, "--show-toplevel")
    if top is None:
        if (target / ".git").exists():
            raise Stop("UNSUPPORTED", "có .git nhưng git không đọc được repo; chạy `git status` ở đích để xem lỗi")
        return "not_git", None
    if Path(top).resolve() != target:
        raise Stop("UNSUPPORTED", f"đích nằm trong repo git {top}; kế hoạch schema 2 chỉ nhận gốc repo")
    head = installer.git_rev_parse(target, "--verify", "--quiet", "HEAD")
    return ("commit" if head else "unborn"), head


def _unwanted(root: Path) -> Callable[[str, list[str]], set[str]]:
    """Phần không chép: thư mục bỏ qua, journal, tệp đặc biệt (thiết bị, FIFO, socket) và ruột của repo lồng bên trong."""

    def ignore(folder: str, names: list[str]) -> set[str]:
        here = Path(folder)
        if here != root and ".git" in names:
            return set(names)
        return {name for name in names if name in HIDDEN or _special(here / name)}

    return ignore


def _special(path: Path) -> bool:
    mode = path.lstat().st_mode
    return not (stat.S_ISREG(mode) or stat.S_ISLNK(mode) or stat.S_ISDIR(mode))


def _copy_project(installer: ModuleType, target: Path, shadow: Path, state: str) -> None:
    """Bản chép để chạy thử. Repo git: `clone --shared` cho cùng HEAD và nhánh mà không chạm `.git` của dự án."""
    if state != "not_git":
        argv = ["git", "clone", "--quiet", "--shared", "--no-checkout", "--template=", "--", str(target), str(shadow)]
        done = subprocess.run(argv, capture_output=True, text=True, timeout=300, check=False, env=installer.git_env())
        if done.returncode:
            raise Stop("IO_ERROR", f"không chép được repo git để lập kế hoạch: {done.stderr.strip()}")
        exclude = target / (installer.git_rev_parse(target, "--git-path", "info/exclude") or "")
        if exclude.is_file():
            (shadow / ".git" / "info").mkdir(exist_ok=True)
            shutil.copyfile(exclude, shadow / ".git" / "info" / "exclude")
    shutil.copytree(target, shadow, symlinks=True, ignore=_unwanted(target), dirs_exist_ok=True)


def _run_installer(installer: Any, shadow: Path, options: dict[str, Any], pack: dict[str, Any] | None) -> str:
    """Chạy bộ cài trên bản chép và trả lại lời nó nói: tệp phải gộp, tệp giữ nguyên, bước làm tay."""
    said = io.StringIO()
    installer.CODEX_MODELS = options["codex_models"]
    installer.LAYOUT = options["layout"]
    ceiling = os.environ.get("GIT_CEILING_DIRECTORIES")
    os.environ["GIT_CEILING_DIRECTORIES"] = str(shadow.parent)  # thư mục tạm có thể nằm trong một repo khác
    try:
        with contextlib.redirect_stderr(said), contextlib.redirect_stdout(said):
            code = installer.install(
                shadow,
                options["force_harness"],
                options["no_harness"],
                options["label"],
                options["with_github"],
                options["preset"],
                adapters=options["harness"],
                no_git_hooks=True,
                pack=pack,
                done_hint=False,
            )
    finally:
        if ceiling is None:
            del os.environ["GIT_CEILING_DIRECTORIES"]
        else:
            os.environ["GIT_CEILING_DIRECTORIES"] = ceiling
    if code:
        raise Stop("UNSUPPORTED", said.getvalue().strip())
    return said.getvalue()


def _banned(rel: str) -> bool:
    """Đường dẫn đi vào thư mục không theo dõi. Ổ Windows (`/mnt/c` trong WSL) coi `.GIT`, `.git.` và tên ngắn `GIT~1` là
    `.git`, nên so không phân biệt hoa thường, bỏ dấu chấm và khoảng trắng cuối."""
    parts = [part.casefold().rstrip(". ") for part in Path(rel).parts]
    return any(part in HIDDEN or SHORT_NAME.fullmatch(part) for part in parts)


def _kind(rel: str, before: Snapshot, after: Snapshot) -> str:
    types = (before["type"] if before else None, after["type"] if after else None)
    if _banned(rel):
        raise Stop("UNSUPPORTED", f"{rel}: bộ cài muốn ghi vào thư mục mà kế hoạch không theo dõi", [rel])
    match types:
        case (None | "file" | "symlink", "file"):
            return "propose" if rel.endswith(PROPOSAL) else "create" if before is None else "replace"
        case ("file" | "symlink", None):
            return "delete"
        case (None, "dir"):
            return "mkdir"
        case ("dir", None):
            return "rmdir"
        case ("dir", "dir"):
            return "chmod"
    raise Stop("UNSUPPORTED", f"{rel}: đổi {types[0]} thành {types[1]} chưa ghi được vào journal", [rel])


class Owners:
    """Ai sở hữu một đường dẫn, và những tệp khung biết nhưng giữ nguyên."""

    def __init__(self, installer: ModuleType, target: Path, pack: dict[str, Any] | None) -> None:
        self.installer = installer
        self.starter = {rel for rel, _ in installer.pack_tree(pack["id"], "starter")} if pack else set()
        self.managed = {rel for rel, _ in installer.pack_tree(pack["id"], "managed")} if pack else set()
        self.managed |= installer.pack_managed_paths(target)
        for record in installer.recorded_packs(target).values():
            listed = record.get("starter") if isinstance(record, dict) else None
            self.starter |= {rel for rel in listed or [] if isinstance(rel, str)}
        doc = installer.load_manifest_doc(target)
        groups = [doc.get(key) for key in ("files", "codex_files")]
        self.known = self.starter | self.managed | {rel for g in groups if isinstance(g, dict) for rel in g}

    def of(self, rel: str) -> str:
        if rel in (self.installer.MANIFEST, self.installer.MANIFEST_V2):
            return "manifest"
        rules = (
            ("proposal", rel.endswith(PROPOSAL)),
            ("framework", rel == ".xtemplates" or rel.startswith(".xtemplates/")),
            ("starter", rel in self.starter),
            ("managed", rel in self.managed),
            ("harness", f"{rel}/".startswith(HARNESS_ROOTS)),
        )
        return next((name for name, hit in rules if hit), "project")


ORDER = {"mkdir": 0, "create": 1, "replace": 1, "propose": 1, "delete": 3, "chmod": 4, "rmdir": 5, "keep": 6}


def _sort_key(op: Operation) -> tuple[int, int, str]:
    """Tạo thư mục từ ngoài vào, ghi tệp, manifest sau cùng trong nhóm ghi, rồi xoá tệp và thư mục từ trong ra."""
    depth = op["path"].count("/")
    return (
        2 if op["ownership"] == "manifest" else ORDER[op["kind"]],
        -depth if op["kind"] == "rmdir" else 0,
        op["path"],
    )


def _link(ops: list[Operation]) -> None:
    """Đánh số và nối phụ thuộc: tệp chờ thư mục cha được tạo, manifest chờ mọi thao tác ghi, xoá thư mục chờ con của nó."""
    ids: dict[str, str] = {}
    written: list[str] = []
    for n, op in enumerate(ops, 1):
        op["id"] = f"op-{n:04d}"
        parent = ids.get(str(Path(op["path"]).parent))
        op["depends_on"] = [parent] if parent else []
        if op["ownership"] == "manifest" and written:
            op["depends_on"] = [written[-1]]
        if op["kind"] == "rmdir":
            op["depends_on"] = [ids[rel] for rel in ids if str(Path(rel).parent) == op["path"]]
        if op["kind"] != "keep":
            ids[op["path"]] = op["id"]
            written.append(op["id"])


def _nested_repo(target: Path, rel: str) -> bool:
    """`rel` là, hoặc nằm trong, một repo git lồng bên trong dự án."""
    return any(os.path.lexists(target / part / ".git") for part in (rel, *map(str, Path(rel).parents)) if part != ".")


def operations(target: Path, shadow: Path, owners: Owners) -> list[Operation]:
    old, new = (
        tree(target),
        tree(shadow, frozenset(("__pycache__",))),
    )  # bản chép: bộ cài ghi vào chỗ bỏ qua thì phải thấy
    ops: list[Operation] = []
    device = target.lstat().st_dev
    for rel in sorted(old.keys() | new.keys()):
        before, after = old.get(rel), new.get(rel)
        if before is not None and before["type"] == "other" and after is None:
            continue  # tệp đặc biệt của dự án, không chép và không đụng
        if before != after:
            if _nested_repo(target, rel):
                raise Stop("UNSUPPORTED", f"{rel}: bộ cài muốn ghi vào một repo git lồng trong dự án", [rel])
            ops.append({"kind": _kind(rel, before, after), "path": rel, "before": before, "after": after})
            home = next(p for p in (target / rel).parents if p.exists())
            if home.lstat().st_dev != device:
                raise Stop("UNSUPPORTED", f"{rel}: nằm trên hệ tệp khác gốc dự án", [rel])
        elif rel in owners.known and before is not None and before["type"] != "dir":
            ops.append({"kind": "keep", "path": rel, "before": before, "after": after})
    for op in ops:
        op["ownership"] = owners.of(op["path"])
    ops.sort(key=_sort_key)
    _link(ops)
    return ops


def _trial_prefix(target: Path) -> str:
    return f"xt-plan-{hashlib.sha256(os.fsencode(target)).hexdigest()[:16]}-"


def _sweep_trials(target: Path) -> None:
    """Dọn bản chép thử mà tiến trình bị giết để lại; nó chứa cả tệp git bỏ qua. Gọi khi đang giữ khoá đích, nên bản chép mang
    tên của đích này chắc chắn không còn ai dùng."""
    for path in Path(tempfile.gettempdir()).glob(f"{_trial_prefix(target)}*"):
        shutil.rmtree(path, ignore_errors=True)


@contextlib.contextmanager
def derived(installer: ModuleType, target: Path, options: dict[str, Any]) -> Iterator[tuple[dict[str, Any], Path, str]]:
    """Kế hoạch tính từ nguồn và đích lúc này, cây đã cài thử chứa mọi byte sẽ ghi, và lời của bộ cài."""
    state, head = git_state(installer, target)
    try:
        pack = installer.load_pack(options["pack"]) if options["pack"] else None
    except ValueError as exc:
        raise Stop("UNSUPPORTED", f"--pack: {exc}") from exc
    problem = (
        installer.target_error(target, options["with_github"])
        or installer.pack_resume_error(target, pack)
        or installer.harness_hosts_error(options["harness"])
        or (None if options["preset"] in (None, *installer.INSTALL_PRESETS) else f"preset lạ: {options['preset']}")
        or (None if options["layout"] in (None, "tree", "artifact") else f"layout lạ: {options['layout']}")
    )
    if problem:
        raise Stop("UNSUPPORTED", problem)
    if Path(tempfile.gettempdir()).resolve().is_relative_to(target):
        raise Stop(
            "UNSUPPORTED", "thư mục tạm nằm trong dự án nên bản chép thử sẽ chép cả chính nó; đặt TMPDIR ra chỗ khác"
        )
    with tempfile.TemporaryDirectory(prefix=_trial_prefix(target)) as work:
        shadow = Path(work).resolve() / "project"
        _copy_project(installer, target, shadow, state)
        said = _run_installer(installer, shadow, options, pack).replace(str(shadow), str(target))
        version = installer.source_version()
        manifest = look(target / installer.MANIFEST_V2)
        plan: dict[str, Any] = {
            "schema": SCHEMA,
            "engine_version": ENGINE,
            "source": {
                "framework_version": version,
                "pack_id": options["pack"],
                "pack_version": version if pack else None,  # gói phát hành cùng khung, chưa có phiên bản riêng
                "tree_sha256": source_digest(installer.SRC),
                "provenance": installer.load_manifest_doc(shadow).get("source"),
            },
            "target": {
                "root": str(target),
                "git_state": state,
                "head": head,
                "manifest_before_sha256": manifest["sha256"] if manifest else None,
            },
            "options": options,
            "operations": operations(target, shadow, Owners(installer, target, pack)),
        }
        plan["plan_digest"] = digest(plan)
        yield plan, shadow, said


# --- Đọc kế hoạch ---


def _no_duplicates(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    doc = dict(pairs)
    if len(doc) != len(pairs):
        raise ValueError("khoá trùng")
    return doc


def _no_float(text: str) -> object:
    raise ValueError(f"số không nguyên: {text}")


def _typed(doc: object, shape: dict[str, type | tuple[type, ...]]) -> bool:
    return (
        isinstance(doc, dict) and set(doc) == set(shape) and all(isinstance(doc[k], kind) for k, kind in shape.items())
    )


def _plan_problem(doc: object) -> str | None:
    if not isinstance(doc, dict) or set(doc) != ENVELOPE or doc["schema"] != SCHEMA or doc["engine_version"] != ENGINE:
        return "không phải kế hoạch schema 2 của bộ cài này"
    try:
        signed = digest(doc)
    except (ValueError, RecursionError) as exc:  # JSON có thể mang nửa cặp surrogate, không mã hoá được UTF-8
        return f"nội dung không mã hoá được: {exc}"
    if doc["plan_digest"] != signed:
        return "plan_digest không khớp nội dung"
    if not _typed(doc["options"], OPTIONS) or not all(isinstance(host, str) for host in doc["options"]["harness"]):
        return "options sai khoá hoặc sai kiểu"
    if not _typed(doc["source"], SOURCE) or not SHA256.fullmatch(doc["source"]["tree_sha256"]):
        return "source sai khoá hoặc sai kiểu"
    if not isinstance(doc["target"], dict) or set(doc["target"]) != TARGET_KEYS:
        return "target sai khoá"
    rows: list[Any] = doc["operations"] if isinstance(doc["operations"], list) else [None]
    if not all(map(_sound, rows)):
        return "operations sai dạng hoặc có đường dẫn ra ngoài dự án"
    return _clash(rows)


def _sound(op: object) -> bool:
    return (
        isinstance(op, dict)
        and set(op) == OPERATION_KEYS
        and isinstance(op["id"], str)
        and OPERATION_ID.fullmatch(op["id"]) is not None
        and _inside(op["path"])
        and all(op[side] is None or _snapshot(op[side]) for side in ("before", "after"))
        and op["kind"] == _expected_kind(op)
    )


def _expected_kind(op: Operation) -> str | None:
    """Kiểu thao tác mà hai ảnh chụp cho phép, theo đúng bảng lúc lập kế hoạch."""
    before, after = op["before"], op["after"]
    if before == after:
        return "keep" if before is not None and before["type"] != "dir" else None
    try:
        return _kind(op["path"], before, after)
    except Stop:
        return None


def _clash(ops: list[Operation]) -> str | None:
    """Thao tác trùng nhau, hoặc nằm dưới một đường dẫn mà chính kế hoạch cho là tệp hay liên kết: hoàn tác thao tác cha sẽ
    dựng liên kết lên rồi thao tác con ghi xuyên qua nó."""
    by_path = {op["path"]: op for op in ops}
    if len(by_path) != len(ops) or len({op["id"] for op in ops}) != len(ops):
        return "operations trùng id hoặc đường dẫn"
    solid = {rel for rel, op in by_path.items() if any(op[k] and op[k]["type"] != "dir" for k in ("before", "after"))}
    below = [rel for rel in by_path if not solid.isdisjoint(map(str, Path(rel).parents))]
    return f"{below[0]} nằm dưới một tệp hay liên kết của chính kế hoạch" if below else None


def _snapshot(doc: object) -> bool:
    if not isinstance(doc, dict) or set(doc) != {"type", "mode", "sha256"}:
        return False
    if type(doc["mode"]) is not int or not 0 <= doc["mode"] <= 0o7777:
        return False
    if doc["type"] == "dir":
        return doc["sha256"] is None
    return doc["type"] in ("file", "symlink") and SHA256.fullmatch(str(doc["sha256"])) is not None


def _inside(rel: object) -> bool:
    """Đường dẫn tương đối, viết gọn, trong dự án, ngoài `.git`, `.xt-install` và các thư mục bỏ qua."""
    if not isinstance(rel, str) or rel in ("", ".") or rel.startswith("/") or "\0" in rel:
        return False
    return Path(rel).as_posix() == rel and ".." not in Path(rel).parts and not _banned(rel)


def _decode(path: Path) -> object:
    return json.loads(
        path.read_text(encoding="utf-8"),
        object_pairs_hook=_no_duplicates,
        parse_float=_no_float,
        parse_constant=_no_float,
    )


def read_plan(path: Path) -> dict[str, Any]:
    try:
        doc = _decode(path)
    except (OSError, ValueError, RecursionError) as exc:
        raise Stop("INVALID_PLAN", f"không đọc được kế hoạch: {exc}") from exc
    problem = _plan_problem(doc)
    if problem or not isinstance(doc, dict):
        raise Stop("INVALID_PLAN", str(problem))
    return doc


# --- Ghi bền ---


def sync_dir(path: Path) -> None:
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def write_durable(path: Path, data: bytes, mode: int = 0o600) -> None:
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "wb") as handle:
        handle.write(data)
        os.fchmod(handle.fileno(), mode)
        handle.flush()
        os.fsync(handle.fileno())


def copy_entry(src: Path, dst: Path) -> None:
    """Chép một tệp hay liên kết cùng mode, ghi bền."""
    if src.is_symlink():
        os.symlink(os.readlink(src), dst)
    else:
        write_durable(dst, src.read_bytes(), stat.S_IMODE(src.stat().st_mode))


# --- Giao dịch ---


def _invalid(detail: str) -> Stop:
    return Stop(
        "INVALID_STATE",
        f"{detail}. Chưa ghi gì. Thư mục {STATE} đến cùng repo hay gói tải về thì xoá nó; là lần cài dở của chính bạn thì giữ "
        "lại, cất thay đổi chưa commit rồi dùng git để đưa dự án về bản cũ",
    )


def check_home(installer: ModuleType, target: Path) -> None:
    """`.xt-install/` phải do chính máy này tạo: là thư mục thật, không đi qua liên kết, không nằm trong git."""
    home = target / STATE
    for names, wanted in ((HOME_DIRS, "dir"), (HOME_FILES, "file")):
        for name in names:
            seen = look(home / name)
            if seen is not None and seen["type"] != wanted:
                raise _invalid(f"{(Path(STATE) / name).as_posix()} là liên kết hoặc sai loại")
    tracked, error = _tracked(installer, target)
    if tracked:
        raise _invalid(f"{STATE} đang được git theo dõi")
    if error is not None and os.path.lexists(home):
        raise Stop(
            "INVALID_STATE",
            f"git không trả lời nên chưa biết {STATE} có đến cùng repo không: {error}. Chưa ghi gì. Sửa lỗi git rồi chạy lại",
        )


def _tracked(installer: ModuleType, target: Path) -> tuple[bool, str | None]:
    """Git có theo dõi `.xt-install/` không, và lỗi khi có `.git` mà git không trả lời được (khác chủ, hết giờ, thiếu git)."""
    argv = ["git", "-C", str(target), "ls-files", "--", STATE]
    try:
        done = subprocess.run(
            argv, capture_output=True, text=True, errors="replace", timeout=30, check=False, env=installer.git_env()
        )
    except (OSError, subprocess.SubprocessError) as exc:
        error = str(exc)
    else:
        if done.returncode == 0:
            return bool(done.stdout.strip()), None
        error = f"mã thoát {done.returncode} {done.stderr.strip()}"
    governed = any(os.path.lexists(folder / ".git") for folder in (target, *target.parents))
    return False, error if governed else None


def through_link(target: Path, rel: str) -> bool:
    """Một thư mục giữa gốc dự án và `rel` là liên kết: ghi vào `rel` có thể rơi ra ngoài dự án."""
    return any((target / parent).is_symlink() for parent in Path(rel).parents if parent.name)


def blocker(installer: ModuleType, target: Path) -> str | None:
    """Lý do đường cài mặc định phải dừng: còn giao dịch dở, hoặc `.xt-install/` không đáng tin."""
    target = target.resolve()  # như `run`: đường tới dự án được phép đi qua liên kết
    try:
        check_home(installer, target)
        if not pending(target):
            return None
        Transaction(target)
        return f"{target} còn một lần --apply-plan dở — chạy `install.py {target} --recover` trước (chưa ghi gì)"
    except Stop as exc:
        return exc.detail


class Transaction:
    """Giao dịch đang mở ở `.xt-install/active`: kế hoạch, journal chỉ nối thêm, bản chờ ghi và bản sao lưu."""

    def __init__(self, target: Path) -> None:
        self.target = target
        self.home = target / STATE
        self.active = self.home / "active"
        try:
            doc = _decode(self.active / "transaction.json")
        except (OSError, ValueError, RecursionError) as exc:
            raise _invalid(f"không đọc được transaction.json: {exc}") from exc
        if not isinstance(doc, dict) or set(doc) != {"transaction_id", "plan"}:
            raise _invalid("transaction.json sai khoá")
        problem = _plan_problem(doc["plan"])
        if problem or not TRANSACTION_ID.fullmatch(str(doc["transaction_id"])):
            raise _invalid(f"transaction.json: {problem or 'transaction_id sai dạng'}")
        self.id: str = doc["transaction_id"]
        self.plan: dict[str, Any] = doc["plan"]
        self.ops: list[Operation] = [op for op in self.plan["operations"] if op["kind"] != "keep"]
        linked = [op["path"] for op in self.ops if through_link(target, op["path"])]
        if linked:
            raise _invalid(
                f"{linked[0]} đi qua một liên kết nên có thể nằm ngoài dự án; nếu bạn vừa đổi thư mục cha thành liên kết thì "
                "đưa nó về thư mục thật rồi chạy lại"
            )
        self.receipt = self.home / "receipts" / f"{self.id}.json"
        self.moved: list[str] = []  # tệp không còn đúng dấu vết ở bước kiểm cuối
        self.entries, self.end = self._read_journal()

    def _read_journal(self) -> tuple[list[dict[str, str]], int]:
        """Các dòng đã ghi trọn và độ dài của chúng; dòng cuối chưa có xuống dòng là ghi dở nên bỏ."""
        try:
            data = (self.active / "journal.jsonl").read_bytes()
            rows = [json.loads(line) for line in data.split(b"\n")[:-1]]
        except (OSError, ValueError, RecursionError) as exc:
            raise _invalid(f"không đọc được journal: {exc}") from exc
        if not rows or not all(isinstance(row, dict) and all(isinstance(v, str) for v in row.values()) for row in rows):
            raise _invalid("journal có dòng sai dạng")
        return rows, data.rfind(b"\n") + 1

    def note(self, **entry: str) -> None:
        """Nối một dòng và ghi bền. Phần ghi dở của lần trước bị cắt bỏ, nếu không dòng mới dính vào nó và hỏng cả journal."""
        row = canonical(entry) + b"\n"
        with (self.active / "journal.jsonl").open("r+b") as handle:
            if handle.seek(0, os.SEEK_END) != self.end:
                handle.truncate(self.end)
                os.fsync(handle.fileno())
            handle.seek(self.end)
            handle.write(row)
            handle.flush()
            os.fsync(handle.fileno())
        self.end += len(row)
        self.entries.append(entry)

    def notes(self, key: str) -> set[str]:
        """Giá trị `key` đã ghi bền."""
        return {entry[key] for entry in self.entries if key in entry}

    def activate(self) -> None:
        for op in self.ops:
            path = self.target / op["path"]
            self.note(intent=op["id"])
            # so ngay trước khi đổi, sau lần ghi bền vốn chậm
            if through_link(self.target, op["path"]) or look(path) != op["before"]:
                self.note(dropped=op["id"])
                raise Stop("STALE_PLAN", "tệp đổi trong lúc áp dụng", [op["path"]])
            self._do(op, path)
            sync_dir(path.parent)
        self.note(state="verifying")

    def _do(self, op: Operation, path: Path) -> None:
        staged = self.active / "stage" / op["id"]
        match op["kind"]:
            case "mkdir":
                os.rename(staged, path)
            case "delete":
                path.unlink()
            case "chmod":
                path.chmod(op["after"]["mode"])
            case "rmdir":
                _remove_dir(path)
            case _:
                os.replace(staged, path)

    def changed_after(self) -> list[str]:
        """Đường dẫn không còn đúng dấu vết sau cài."""
        ops = self.plan["operations"]
        return [op["path"] for op in ops if look(self.target / op["path"]) != op["after"]]

    def commit(self) -> str:
        if not self.receipt.exists():
            manifest = next(
                (op["after"] for op in self.plan["operations"] if op["path"].endswith("/manifest.json")), None
            )
            self.receipt.parent.mkdir(exist_ok=True)
            doc = {
                "transaction_id": self.id,
                "plan_digest": self.plan["plan_digest"],
                "tree_sha256": self.plan["source"]["tree_sha256"],
                "manifest_after_sha256": manifest["sha256"] if manifest else None,
                "state": "committed",
                "verified_at": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
            }
            draft = self.active / "receipt.json"
            write_durable(draft, json.dumps(doc, indent=2, sort_keys=True).encode("utf-8") + b"\n", 0o644)
            os.replace(draft, self.receipt)
            sync_dir(self.receipt.parent)
        return self.close("committed")

    def close(self, state: str) -> str:
        """Ghi bền trạng thái cuối rồi mới dọn bản sao lưu."""
        self.note(state=state)
        trash = self.home / f"trash-{self.id}"
        os.rename(self.active, trash)
        sync_dir(self.home)
        shutil.rmtree(trash)
        return state

    def conflicts(self, started: set[str]) -> list[str]:
        """Đường dẫn đã đụng tới mà nay khác cả hai dấu vết, và tệp lạ nằm trong thư mục do giao dịch tạo."""
        ours = {op["path"] for op in self.ops}
        out = []
        for op in self.ops:
            if op["id"] not in started:
                continue
            path = self.target / op["path"]
            now = look(path)
            if now not in (op["before"], op["after"]):
                out.append(op["path"])
            elif op["kind"] == "mkdir" and now is not None:
                out += [rel for rel in _children(op, path) if rel not in ours]
        return sorted(out)

    def _conflict(self, paths: list[str]) -> Stop:
        return Stop(
            "MANUAL_CONFLICT",
            f"tệp bị sửa ngoài giao dịch nên không đè; bản cũ ở {self.active / 'backup'}. Đưa tệp về bản cũ hoặc bản "
            "mới, chuyển tệp lạ ra chỗ khác, rồi chạy lại --recover",
            paths,
        )

    def roll_back(self) -> str:
        started = self.notes("intent") - self.notes("dropped")
        found = self.conflicts(started)
        if found:
            raise self._conflict(found)
        self.note(state="restoring")
        self.receipt.unlink(missing_ok=True)
        for op in reversed(self.ops):
            if op["id"] in started:
                self._undo(op, self.target / op["path"])
        return self.close("restored")

    def _undo(self, op: Operation, path: Path) -> None:
        """Trả một đường dẫn về bản cũ. So lại dấu vết ngay trước khi đổi: người dùng có thể vừa sửa nó sau lần kiểm chung."""
        before = op["before"]
        if look(path) == before and not through_link(self.target, op["path"]):
            return
        spare = self._prepare_undo(op)
        if through_link(self.target, op["path"]) or look(path) != op["after"]:
            raise self._conflict([op["path"]])
        match op["kind"]:
            case "mkdir":
                left = _children(op, path)
                if left:
                    raise self._conflict(left)
                _remove_dir(path)
            case "chmod":
                path.chmod(before["mode"])
            case _ if before is None:
                path.unlink()
            case _:
                os.replace(spare, path)
        sync_dir(path.parent)

    def _prepare_undo(self, op: Operation) -> Path:
        """Dựng sẵn bản cũ ở `undo` để bước đổi chỉ còn một lần đổi tên."""
        spare = self.active / "undo"
        if spare.is_dir() and not spare.is_symlink():
            spare.rmdir()
        spare.unlink(missing_ok=True)
        if op["kind"] == "rmdir":
            spare.mkdir()
            spare.chmod(op["before"]["mode"])
        elif op["kind"] in ("replace", "propose", "delete") and op["before"]:
            copy_entry(self.active / "backup" / op["id"], spare)
            if look(spare) != op["before"]:
                raise Stop("MANUAL_CONFLICT", "bản sao lưu không còn nguyên vẹn, không dùng để đè", [op["path"]])
        return spare

    def settle(self) -> str:
        """Đưa giao dịch dở về `committed` hoặc `restored`; gọi lại bao nhiêu lần cũng ra cùng kết quả."""
        states = self.notes("state")
        for final in ("restored", "committed"):
            if final in states:
                return self.close(final)
        if "verifying" in states and "restoring" not in states:
            self.moved = self.changed_after()
            if not self.moved:
                return self.commit()
        return self.roll_back()


def _children(op: Operation, path: Path) -> list[str]:
    """Đường dẫn con trực tiếp, trừ bytecode."""
    return sorted(f"{op['path']}/{name}" for name in os.listdir(path) if name != "__pycache__")


def _remove_dir(path: Path) -> None:
    shutil.rmtree(path / "__pycache__", ignore_errors=True)  # bytecode không nằm trong ảnh chụp
    path.rmdir()


def sweep(home: Path) -> None:
    """Dọn phần chưa mở thành giao dịch hoặc đã xong; `active` và biên nhận không bị đụng."""
    for pattern in ("prepare-*", "trash-*"):
        for path in home.glob(pattern):
            shutil.rmtree(path)


def open_transaction(target: Path, plan: dict[str, Any], shadow: Path) -> Transaction:
    """Chuẩn bị xong hết ở `prepare-*` rồi mới đổi tên thành `active`: đứt trước đó thì coi như chưa có gì xảy ra."""
    home = target / STATE
    home.mkdir(exist_ok=True)
    write_durable(home / ".gitignore", b"*\n", 0o644)
    sweep(home)
    transaction_id = uuid.uuid4().hex
    work = home / f"prepare-{transaction_id}"
    for name in ("stage", "backup"):
        (work / name).mkdir(parents=True)
    for op in plan["operations"]:
        if op["kind"] == "mkdir":
            (work / "stage" / op["id"]).mkdir()
            (work / "stage" / op["id"]).chmod(op["after"]["mode"])
        elif op["kind"] in ("create", "replace", "propose"):
            copy_entry(shadow / op["path"], work / "stage" / op["id"])
        if op["kind"] in ("replace", "propose", "delete") and op["before"]:
            saved = work / "backup" / op["id"]
            copy_entry(target / op["path"], saved)
            if look(saved) != op["before"]:
                raise Stop("STALE_PLAN", "tệp đổi trong lúc sao lưu", [op["path"]])
    write_durable(work / "transaction.json", canonical({"transaction_id": transaction_id, "plan": plan}))
    write_durable(work / "journal.jsonl", canonical({"state": "prepared"}) + b"\n")
    for folder in (work / "stage", work / "backup", work):
        sync_dir(folder)
    os.rename(work, home / "active")
    sync_dir(home)
    return Transaction(target)


@contextlib.contextmanager
def locked(target: Path) -> Iterator[None]:
    """Cùng khoá `flock` trên thư mục đích với đường cài mặc định, nên hai đường không bao giờ ghi cùng lúc."""
    fd = os.open(target, os.O_RDONLY | os.O_DIRECTORY)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise Stop("TARGET_BUSY", "một lần cài khác đang chạy vào đích này") from exc
        yield
    finally:
        os.close(fd)


def pending(target: Path) -> bool:
    return (target / STATE / "active").is_dir()


def _committed(target: Path, plan: dict[str, Any]) -> str | None:
    """Mã giao dịch đã cài đúng kế hoạch này và đích còn nguyên dấu vết sau cài."""
    for path in sorted((target / STATE / "receipts").glob("*.json")):
        try:
            receipt = _decode(path)
        except (OSError, ValueError, RecursionError):
            continue  # biên nhận hỏng không chứng minh được gì
        same = isinstance(receipt, dict) and receipt.get("plan_digest") == plan["plan_digest"]
        if same and all(look(target / op["path"]) == op["after"] for op in plan["operations"]):
            return path.stem
    return None


def _check_target(installer: ModuleType, target: Path, plan: dict[str, Any]) -> None:
    if plan["target"]["root"] != str(target):
        raise Stop("STALE_PLAN", f"kế hoạch lập cho {plan['target']['root']}", ["."])
    if [*git_state(installer, target)] != [plan["target"]["git_state"], plan["target"]["head"]]:
        raise Stop("STALE_PLAN", "HEAD của dự án đã đổi từ lúc lập kế hoạch", ["HEAD"])
    moved = [op["path"] for op in plan["operations"] if look(target / op["path"]) != op["before"]]
    if moved:
        raise Stop("STALE_PLAN", "tệp đã đổi từ lúc lập kế hoạch; giữ nguyên, hãy lập lại", moved)


def _check_derived(plan: dict[str, Any], fresh: dict[str, Any]) -> None:
    if plan["source"] != fresh["source"]:
        raise Stop("SOURCE_MISMATCH", "nguồn khung khác lúc lập kế hoạch")
    if plan["operations"] != fresh["operations"]:
        rows = [{canonical(op): op["path"] for op in doc["operations"]} for doc in (plan, fresh)]
        paths = sorted({rows[i][key] for i, j in ((0, 1), (1, 0)) for key in rows[i].keys() - rows[j].keys()})
        raise Stop("OWNERSHIP_CONFLICT", "thao tác suy từ nguồn và đích lúc này khác kế hoạch; hãy lập lại", paths)


def apply(installer: ModuleType, target: Path, plan: dict[str, Any]) -> dict[str, Any]:
    if pending(target):
        raise Stop("RECOVERY_REQUIRED", "còn một giao dịch dở; chạy --recover trước")
    done = _committed(target, plan)
    if done:
        return {"state": "committed", "transaction_id": done}
    if source_digest(installer.SRC) != plan["source"].get("tree_sha256"):
        raise Stop("SOURCE_MISMATCH", "tệp của khung khác lúc lập kế hoạch")
    _check_target(installer, target, plan)
    with derived(installer, target, plan["options"]) as (fresh, shadow, said):
        _check_derived(plan, fresh)
        transaction = open_transaction(target, plan, shadow)
    why: dict[str, Any] = {}
    try:
        transaction.activate()
    except (Stop, OSError) as exc:
        why = _reason(exc)
    try:
        state = transaction.settle()
        if state == "committed":
            print(said, end="", file=sys.stderr)
            return {"state": state, "transaction_id": transaction.id}
        stale = Stop("STALE_PLAN", "tệp đổi trong lúc áp dụng nên đã trả về bản cũ", transaction.moved)
        return {"state": state, "transaction_id": transaction.id, **(why or _reason(stale))}
    except (Stop, OSError) as exc:
        return {"state": "recovery_required", "transaction_id": transaction.id, **_reason(exc)}


def recover(target: Path) -> dict[str, Any]:
    if not pending(target):
        sweep(target / STATE)
        return {"state": "clean", "transaction_id": None}
    transaction = Transaction(target)
    digest_ = transaction.plan["plan_digest"]
    try:
        return {"state": transaction.settle(), "transaction_id": transaction.id, "plan_digest": digest_}
    except (Stop, OSError) as exc:
        found = {"state": "recovery_required", "transaction_id": transaction.id, "plan_digest": digest_}
        return found | _reason(exc)


def _reason(exc: Stop | OSError) -> dict[str, Any]:
    if isinstance(exc, Stop):
        return {"reason": exc.reason, "detail": exc.detail, "paths": exc.paths}
    return {"reason": "IO_ERROR", "detail": str(exc), "paths": [str(exc.filename)] if exc.filename else []}


# --- Dòng lệnh ---


def flags_error(args: argparse.Namespace) -> str | None:
    """Ba chế độ loại trừ nhau. `--apply-plan` và `--recover` lấy mọi lựa chọn từ kế hoạch nên không nhận cờ nào khác."""
    modes = [flag for flag in ("write_plan", "apply_plan", "recover") if getattr(args, flag) not in (None, False)]
    allowed = {"target", *modes[:1]}
    if modes[0] == "write_plan":
        allowed |= {"force_harness", "no_harness", "label", "with_github", "preset", "harness", "pack"}
        allowed |= {"codex_models", "no_git_hooks", "stage_init", "layout"}
    extra = [name for name, value in vars(args).items() if name not in allowed and value not in (None, False, "")]
    shown = ", ".join(f"--{name.replace('_', '-')}" for name in extra)
    return f"--{modes[0].replace('_', '-')} không đi cùng {shown}" if extra else None


def write_plan(installer: ModuleType, target: Path, args: argparse.Namespace, hosts: list[str]) -> dict[str, Any]:
    path = Path(args.write_plan).resolve()
    if path.is_relative_to(target):
        raise Stop("INVALID_PLAN", "tệp kế hoạch phải nằm ngoài dự án đích")
    if args.stage_init:
        raise Stop("UNSUPPORTED", "--stage-init ghi sổ giai đoạn ngoài journal; chạy `xt.py stage init` sau khi cài")
    if installer.git_hooks_plan(target, args.no_harness, args.no_git_hooks)["action"] != "skipped":
        raise Stop("UNSUPPORTED", "git hook nằm ngoài cây dự án nên chưa ghi được vào journal; thêm --no-git-hooks")
    if pending(target):
        raise Stop("RECOVERY_REQUIRED", "còn một giao dịch dở; chạy --recover trước")
    options = {
        "force_harness": args.force_harness,
        "no_harness": args.no_harness,
        "with_github": args.with_github,
        "codex_models": bool(installer.CODEX_MODELS),
        "label": args.label,
        "preset": args.preset,
        "pack": args.pack,
        "layout": args.layout,
        "harness": hosts,
    }
    with derived(installer, target, options) as (plan, _, said):
        data = json.dumps(plan, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    installer.write_bytes_atomic(path, data.encode("utf-8"))
    print(f"Chạy thử, chưa đổi tệp nào của dự án. Lúc áp dụng bộ cài sẽ báo:\n{said}", end="", file=sys.stderr)
    counts: dict[str, int] = {}
    for op in plan["operations"]:
        counts[op["kind"]] = counts.get(op["kind"], 0) + 1
    return {"state": "planned", "plan_digest": plan["plan_digest"], "operations": counts}


def _execute(installer: ModuleType, target: Path, args: argparse.Namespace, hosts: list[str]) -> dict[str, Any]:
    if sys.platform != "linux":
        raise Stop("UNSUPPORTED", "cài theo giao dịch mới kiểm trên Linux; hãy dùng đường cài mặc định")
    if not target.is_dir():
        raise Stop("UNSUPPORTED", f"không phải thư mục: {target}")
    with locked(target):
        check_home(installer, target)
        _sweep_trials(target)
        if args.recover:
            return recover(target)
        if args.write_plan is not None:
            return write_plan(installer, target, args, hosts)
        plan = read_plan(Path(args.apply_plan))
        try:
            return {"plan_digest": plan["plan_digest"], **apply(installer, target, plan)}
        except (Stop, OSError) as exc:
            return {"state": "refused", "plan_digest": plan["plan_digest"], **_reason(exc)}


def run(installer: ModuleType, args: argparse.Namespace, hosts: list[str]) -> int:
    """In một JSON: `state`, `reason`, `plan_digest`, `transaction_id`. Thoát 0 = trạng thái cuối đã kiểm; 1 = lỗi ghi hoặc còn
    giao dịch dở; 2 = tiền điều kiện chưa đạt."""
    result: dict[str, Any] = {"reason": None, "plan_digest": None, "transaction_id": None}
    try:
        result |= _execute(installer, Path(args.target).resolve(), args, hosts)
    except (Stop, OSError) as exc:
        result |= {"state": "refused", **_reason(exc)}
    print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
    return 0 if result["reason"] is None else 1 if result["reason"] in UNFINISHED else 2
