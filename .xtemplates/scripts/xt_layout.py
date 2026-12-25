"""Hai cách đặt công cụ của khung ở dự án đích (ADR-0193), dùng bởi `install.py --layout`.

`tree`: từng tệp mã ở `.xtemplates/scripts/`. `artifact`: mã nằm trong một tệp `xt.pyz` do `xt_pack` dựng, `xt.py` là tệp khởi
động ghim băm (`xt_launcher.py`). Manifest ghi layout và băm mọi tệp công cụ ở khoá `tool`; đổi layout chỉ xoá tệp còn đúng
băm. Mô-đun này chỉ có ở repo khung."""

from __future__ import annotations

import hashlib
import os
import re
import shutil
from pathlib import Path
from types import ModuleType
from typing import Any

import xt_pack

TREE, ARTIFACT = "tree", "artifact"
LAYOUTS = (TREE, ARTIFACT)
KEY = "tool"
SCRIPTS = ".xtemplates/scripts"
PACKED = "xt.pyz"
LAUNCHER = Path(__file__).with_name("xt_launcher.py")
PIN_LINE = '\nSHA256 = ""\n'
PINNED = re.compile(rb'^SHA256 = "[0-9a-f]{64}"\r?$', re.M)  # chỉ tệp khởi động có dòng này
# Repo có `* text eol=crlf` thì git đổi cả tệp nhị phân: băm lệch ngay sau khi clone. Tệp công cụ giữ nguyên từng byte.
ATTRIBUTES, KEEP_BYTES = ".gitattributes", b"* -text\n"
NAMED = 10  # số tệp nêu tên trong một cảnh báo: bản clone đổi ký tự xuống dòng có thể lệch cả trăm tệp
# Tệp mà hook, adapter của host, CI mẫu hay tài liệu của khung chạy thẳng bằng đường dẫn, cùng mô-đun chúng nhập (trừ `xt`,
# do tệp khởi động đưa từ artefact). `tests/test_artifact_layout.py` dò lại các nơi gọi đó và đỏ khi danh sách thiếu.
ON_DISK = (
    "xt_adapter.py",
    "xt_flow.py",
    "xt_guard_pin.py",
    "xt_ledger_backup.py",
    "xt_release_ci.py",
    "xt_progress.py",
    "xt_cost_ingest.py",
    "xt_slice.py",
    "xt_slots.py",
)
PLAIN = ("dev-task.sh", "check-links.py", "xt-perm-setup.sh")  # chưa bao giờ nằm trong artefact
STATIC = "app"  # giao diện tĩnh của `xt.py app`, máy chủ đọc từ đĩa


def _digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _seen(installer: ModuleType, path: Path) -> str | None:
    """Băm của tệp thường; không có gì ở đó → rỗng; thư mục, liên kết hay nằm dưới liên kết → None: không phải tệp khung đặt."""
    if not os.path.lexists(path):
        return ""
    real = path.is_file() and not path.is_symlink() and not installer.parent_symlink(path)
    return _digest(path.read_bytes()) if real else None


def _files(root: Path) -> list[Path]:
    return sorted(p for p in root.rglob("*") if p.is_file() and "__pycache__" not in p.parts)


def in_artifact_only(name: str) -> bool:
    """Tệp hay gói mà layout `artifact` không đặt trên đĩa."""
    return name in xt_pack.PACKAGES or (name in xt_pack.ARTIFACT_SCRIPTS and name not in (*ON_DISK, "xt.py"))


def packed(src: Path) -> tuple[bytes, bytes]:
    """(artefact, tệp khởi động đã điền băm của nó) dựng từ `scripts/` của khung nguồn."""
    data = xt_pack.build_bytes(src / "scripts")
    text = LAUNCHER.read_text(encoding="utf-8")
    if text.count(PIN_LINE) != 1:
        raise xt_pack.PackError(f"{LAUNCHER}: không thấy đúng một dòng ghim băm")
    return data, text.replace(PIN_LINE, f'\nSHA256 = "{_digest(data)}"\n').encode("utf-8")


def expected(src: Path, layout: str) -> dict[str, str]:
    """Đường dẫn trong dự án → băm của mọi tệp công cụ mà khung nguồn này đặt theo `layout`."""
    scripts = src / "scripts"
    names = [n for n in (*PLAIN, *xt_pack.ARTIFACT_SCRIPTS) if (scripts / n).is_file()]
    found = {n: _digest((scripts / n).read_bytes()) for n in names}
    for folder in (STATIC, *xt_pack.PACKAGES):
        found |= {p.relative_to(scripts).as_posix(): _digest(p.read_bytes()) for p in _files(scripts / folder)}
    if layout == ARTIFACT:
        data, launcher = packed(src)
        found = {n: digest for n, digest in found.items() if not in_artifact_only(n.partition("/")[0])}
        found |= {PACKED: _digest(data), "xt.py": _digest(launcher), ATTRIBUTES: _digest(KEEP_BYTES)}
    return {f"{SCRIPTS}/{name}": digest for name, digest in found.items()}


def _record(installer: ModuleType, target: Path) -> tuple[str, dict[str, str]]:
    """(layout, băm từng tệp) theo manifest; bản cài cũ hay manifest hỏng → layout nhìn trên đĩa và không có băm."""
    doc = installer.load_manifest_doc(target).get(KEY)
    doc = doc if isinstance(doc, dict) else {}
    layout = doc.get("layout")
    if layout not in LAYOUTS:
        layout = ARTIFACT if _launched(target / SCRIPTS) else TREE
    files = doc.get("files")
    rows = files.items() if isinstance(files, dict) else ()
    found = {rel: installer.manifest_hash(v) for rel, v in rows if isinstance(v, str) and _inside(rel)}
    return layout, {rel: digest for rel, digest in found.items() if digest}


def _launched(scripts: Path) -> bool:
    """`xt.py` trên đĩa thật sự là tệp khởi động; `xt.pyz` sót lại sau khi lùi bản thì không tính."""
    entry = scripts / "xt.py"
    return (scripts / PACKED).is_file() and entry.is_file() and PINNED.search(entry.read_bytes()) is not None


def _inside(rel: str) -> bool:
    return rel.startswith(f"{SCRIPTS}/") and ".." not in Path(rel).parts


def chosen(installer: ModuleType, target: Path, requested: str | None) -> str:
    """Layout của lần cài này: cờ, không có cờ thì giữ layout đang dùng."""
    return requested or _record(installer, target)[0]


def _hashes(*tables: dict[str, str]) -> dict[str, set[str]]:
    """Đường dẫn → mọi băm mà khung từng hoặc sắp đặt ở đó."""
    out: dict[str, set[str]] = {}
    for table in tables:
        for rel, digest in table.items():
            out.setdefault(rel, set()).add(digest)
    return out


def _tables(installer: ModuleType, target: Path, layout: str) -> dict[str, dict[str, str]]:
    """Layout → băm mọi tệp khung nguồn đặt theo nó, để nhận ra tệp khung còn sót. Không dựa vào layout ghi trong manifest: lần
    đổi trước có thể đứt trước khi kịp ghi. `artifact` chỉ dựng khi cần, vì nâng `tree` không đòi nguồn đóng gói được."""
    packed_too = layout == ARTIFACT or (target / SCRIPTS / PACKED).is_file()
    return {name: expected(installer.SRC, name) for name in (TREE, *((ARTIFACT,) if packed_too else ()))}


def _entries(target: Path, folder: str) -> list[str]:
    """Mọi thứ sẽ mất khi thay cả thư mục `folder`, trừ bytecode; `folder` là liên kết hay tệp thì chính nó."""
    top = target / folder
    if top.is_symlink() or not top.is_dir():
        return [folder] if os.path.lexists(top) else []
    out = []
    for here, dirs, names in os.walk(top):
        links = [name for name in dirs if (Path(here) / name).is_symlink()]
        dirs[:] = [name for name in dirs if name != "__pycache__"]
        out += [(Path(here) / name).relative_to(target).as_posix() for name in (*names, *links)]
    return out


def _clashes(
    installer: ModuleType, target: Path, known: dict[str, set[str]], rows: set[str], after: dict[str, str]
) -> list[str]:
    """Đường dẫn trong `rows`, trong bộ sắp đặt `after` và trong thư mục sắp bị thay mà đang giữ nội dung không phải của khung."""
    depth = SCRIPTS.count("/") + 2
    folders = {"/".join(rel.split("/")[:depth]) for rel in after if rel.count("/") >= depth}
    rows = rows | set(after) | {rel for folder in folders for rel in _entries(target, folder)}
    return sorted(rel for rel in rows if _seen(installer, target / rel) not in {"", *known.get(rel, ())})


def problem(installer: ModuleType, target: Path, requested: str | None) -> str | None:
    """Lý do không đặt được công cụ theo layout đã chọn, hỏi trước khi ghi bất cứ gì. Đổi layout thì mọi đường dẫn sắp xoá hay
    đè phải còn đúng bản khung đã cài, hoặc đúng bản sắp cài (lần đổi trước bị đứt giữa chừng). Nâng cùng layout vẫn đè như
    trước nay, chỉ nêu tên tệp dự án đã sửa."""
    layout = chosen(installer, target, requested)
    now, files = _record(installer, target)
    try:
        tables = _tables(installer, target, layout)
    except xt_pack.PackError as exc:
        return f"✗ --layout {layout}: không dựng được {PACKED}: {exc}"
    after, known = tables[layout], _hashes(files, *tables.values())
    if layout == now:
        lost = _clashes(installer, target, known, set(), after) if files else []
        if lost:
            more = f" và {len(lost) - NAMED} tệp khác" if len(lost) > NAMED else ""
            installer.log(
                f"  ⚠ bản khung sẽ thay {len(lost)} tệp công cụ dự án đã sửa hoặc tự thêm: {', '.join(lost[:NAMED])}{more}"
            )
        return None
    clashes = _clashes(installer, target, known, set(files or tables.get(now, {})), after)
    if not clashes:
        return None
    hint = (
        "tệp của khung thì đưa về bản đã cài (`git checkout -- <tệp>`)"
        if files
        else "bản cài này chưa ghi băm: chạy lại install.py không kèm --layout để nâng trước (lần đó ghi đè tệp của khung)"
    )
    return (
        f"✗ --layout {layout}: {len(clashes)} tệp công cụ khác bản khung đã cài, đổi layout sẽ xoá hoặc đè chúng nên chưa ghi "
        f"gì: {', '.join(clashes)} — {hint}; tệp riêng của dự án thì chuyển ra ngoài .xtemplates/; rồi đổi layout"
    )


def arrange(
    installer: ModuleType, layout: str, staged: list[Path], packages: list[Path]
) -> tuple[list[Path], list[Path]]:
    """Bộ tệp và gói sẽ đặt vào dự án, từ bản chép đủ trong thư mục chờ. `xt.py` đứng cuối: nó đổi thì layout mới có hiệu lực."""
    if layout == TREE:
        return staged, packages
    data, launcher = packed(installer.SRC)
    entry = staged[-1]
    entry.write_bytes(launcher)
    archive = entry.with_name(PACKED)
    archive.write_bytes(data)
    attributes = entry.with_name(ATTRIBUTES)
    attributes.write_bytes(KEEP_BYTES)
    kept = [path for path in staged[:-1] if not in_artifact_only(path.name)]
    return [*kept, attributes, archive, entry], [path for path in packages if not in_artifact_only(path.name)]


def settle(installer: ModuleType, target: Path, layout: str, names: list[str]) -> None:
    """Sau khi đặt `names`: xoá tệp công cụ của lần cài trước không còn dùng (chỉ tệp còn đúng băm) rồi ghi manifest."""
    _, files = _record(installer, target)
    scripts = target / SCRIPTS
    shipped = [scripts / name for name in names if (scripts / name).is_file()]
    shipped += [p for name in names for p in _files(scripts / name)]
    record = {p.relative_to(target).as_posix(): installer.hash_label(_digest(p.read_bytes())) for p in shipped}
    known = _hashes(files, *_tables(installer, target, layout).values())
    for rel in sorted(known.keys() - record.keys()):
        if _seen(installer, target / rel) in known[rel]:
            (target / rel).unlink(missing_ok=True)
            _prune(target / rel, scripts)
    unused = (PACKED,) if layout == TREE else xt_pack.PACKAGES
    left = [name for name in unused if os.path.lexists(scripts / name)]
    if left:
        installer.log(
            f"  ⚠ {SCRIPTS}/ còn {', '.join(left)} không phải của bản khung này, giữ nguyên — thừa thì xoá tay"
        )
    tool: dict[str, Any] = {"layout": layout, "files": record}
    if installer.load_manifest_doc(target).get(KEY) != tool:
        installer.update_manifest_doc(target, **{KEY: tool})


def _prune(path: Path, scripts: Path) -> None:
    """Dọn bytecode của tệp vừa xoá và thư mục đã rỗng, không đi lên quá `scripts/`."""
    folder = path.parent
    shutil.rmtree(folder / "__pycache__", ignore_errors=True)
    while folder != scripts and not any(folder.iterdir()):
        folder.rmdir()
        folder = folder.parent
