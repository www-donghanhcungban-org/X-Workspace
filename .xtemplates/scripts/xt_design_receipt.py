"""Receipt của prototype (T-5710, D-871, ADR-0168).

Receipt riêng cho bản prototype, KHÔNG đi qua sổ triển khai `docs/ops/DEPLOYS.json` và không dùng chung dạng với
receipt triển khai (`dev_receipt` ở `xt_deploy.py`): nhờ vậy không ai lấy prototype làm bản thật và validator đóng
của vùng cổng cứng deploy giữ nguyên. Receipt là JSON đóng: khoá thừa hay thiếu đều là lỗi.

Khoá: `schema`, `kind` (cố định `prototype`), `source` {`head`, `dirty`}, `manifest` {`path`, `sha256`},
`sample_data` {`version`, `sha256`}, `environment` {`os`, `runner`}, `browser` {`name`, `version`}, `widths`,
`started`, `evidence` [{`path`, `sha256`}].

Kiểm lệch (T-5731, F-157, D-872): `check_drift` băm SHA-256 từng tệp khai ở `sources` của manifest prototype đã duyệt
(dạng `{"đường/dẫn": "<sha256>"}`, do `pack_prototype.py --evidence` ghi) và so với mã giao diện hiện tại. Ảnh chụp
KHÔNG làm cổng (kết quả so ảnh khác nhau theo hệ điều hành và trình duyệt); ảnh chỉ nằm trong receipt làm bằng chứng
cho người xem. Hạn chế: chỉ phủ các tệp `sources` khai; không bắt lệch do phụ thuộc hay CSS sinh lúc dựng.
`sources` thiếu hoặc rỗng là lỗi, không phải "không lệch". Lệch có chủ ý thì phải trình lại để duyệt
(stage design-submit); mô-đun này không ghi lời duyệt.

Lệnh: `build` (ghi JSON ra stdout hoặc `--out`), `check <receipt.json> --root <dir> [--drift]`
(`--drift`: kiểm thêm lệch nguồn theo manifest mà receipt trỏ tới), `drift <manifest.json> --root <dir>`.
Exit code: 0 = hợp lệ/không lệch, 1 = receipt sai, lệch tệp thật hoặc lệch nguồn, 2 = lỗi dùng (tham số, tệp không
đọc được).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Any, Callable, Sequence

SCHEMA = 1
KIND = "prototype"
RUNNERS = ("ci", "local")
MIN_WIDTHS = 2
TOP_KEYS = frozenset(
    {
        "schema",
        "kind",
        "source",
        "manifest",
        "sample_data",
        "environment",
        "browser",
        "widths",
        "started",
        "evidence",
    }
)
# Khoá chỉ có ở receipt triển khai: thấy một trong các khoá này (hoặc cặp `env`+`subject`) là sai dạng.
DEPLOY_ONLY_KEYS = ("served_digest", "smoke", "rollback")
SHA256_RE = re.compile(r"[0-9a-f]{64}")
HEAD_RE = re.compile(r"[0-9a-f]{40}")
STARTED_RE = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z")
STARTED_FORMAT = "%Y-%m-%dT%H:%M:%SZ"

Doc = dict[str, Any]


def _is_text(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _keys(value: Doc, expected: frozenset[str], where: str) -> list[str]:
    errors = [f"{where}: thiếu khoá `{key}`" for key in sorted(expected - value.keys())]
    errors += [f"{where}: thừa khoá `{key}`" for key in sorted(value.keys() - expected)]
    return errors


def _object(value: object, expected: frozenset[str], where: str) -> list[str]:
    if not isinstance(value, dict):
        return [f"{where}: phải là đối tượng JSON"]
    return _keys(value, expected, where)


def _sha(value: object, where: str) -> list[str]:
    if isinstance(value, str) and SHA256_RE.fullmatch(value):
        return []
    return [f"{where}: phải là SHA-256 gồm 64 ký tự hex thường"]


def safe_relpath(value: object) -> bool:
    """Đường dẫn tương đối, dùng `/`, không tuyệt đối, không `..`, không NUL (không đọc ngoài root)."""
    if not (isinstance(value, str) and _is_text(value)):
        return False
    path = PurePosixPath(value)
    if "\\" in value or "\0" in value or path.is_absolute() or ".." in path.parts:
        return False
    return bool(path.parts) and not re.match(r"[A-Za-z]:", value)


def _path(value: object, where: str) -> list[str]:
    if safe_relpath(value):
        return []
    return [f"{where}: phải là đường dẫn tương đối trong root, không tuyệt đối, không `..`"]


def _file_ref(value: object, where: str) -> list[str]:
    errors = _object(value, frozenset({"path", "sha256"}), where)
    if errors or not isinstance(value, dict):
        return errors
    return _path(value["path"], f"{where}.path") + _sha(value["sha256"], f"{where}.sha256")


def _check_source(value: object) -> list[str]:
    errors = _object(value, frozenset({"head", "dirty"}), "source")
    if errors or not isinstance(value, dict):
        return errors
    if not (isinstance(value["head"], str) and HEAD_RE.fullmatch(value["head"])):
        errors.append("source.head: phải là SHA commit gồm 40 ký tự hex thường")
    if type(value["dirty"]) is not bool:
        errors.append("source.dirty: phải là true hoặc false")
    return errors


def _check_manifest(value: object) -> list[str]:
    return _file_ref(value, "manifest")


def _check_sample(value: object) -> list[str]:
    errors = _object(value, frozenset({"version", "sha256"}), "sample_data")
    if errors or not isinstance(value, dict):
        return errors
    if not _is_text(value["version"]):
        errors.append("sample_data.version: phải là chuỗi không rỗng")
    return errors + _sha(value["sha256"], "sample_data.sha256")


def _check_environment(value: object) -> list[str]:
    errors = _object(value, frozenset({"os", "runner"}), "environment")
    if errors or not isinstance(value, dict):
        return errors
    if not _is_text(value["os"]):
        errors.append("environment.os: phải là chuỗi không rỗng")
    if value["runner"] not in RUNNERS:
        errors.append(f"environment.runner: phải là một trong {', '.join(RUNNERS)}")
    return errors


def _check_browser(value: object) -> list[str]:
    errors = _object(value, frozenset({"name", "version"}), "browser")
    if errors or not isinstance(value, dict):
        return errors
    return [f"browser.{key}: phải là chuỗi không rỗng" for key in ("name", "version") if not _is_text(value[key])]


def _check_widths(value: object) -> list[str]:
    if not isinstance(value, list):
        return ["widths: phải là danh sách số nguyên"]
    if any(type(width) is not int or width <= 0 for width in value):
        return ["widths: mỗi phần tử phải là số nguyên dương"]
    errors: list[str] = []
    if len(value) < MIN_WIDTHS:
        errors.append(f"widths: cần ít nhất {MIN_WIDTHS} bề rộng")
    if any(low >= high for low, high in zip(value, value[1:])):
        errors.append("widths: phải tăng dần và không trùng")
    return errors


def _check_started(value: object) -> list[str]:
    if isinstance(value, str) and STARTED_RE.fullmatch(value):
        try:
            datetime.strptime(value, STARTED_FORMAT)
        except ValueError:
            pass
        else:
            return []
    return ["started: phải là ISO 8601 UTC dạng YYYY-MM-DDTHH:MM:SSZ"]


def _check_evidence(value: object) -> list[str]:
    if not isinstance(value, list):
        return ["evidence: phải là danh sách (có thể rỗng)"]
    errors: list[str] = []
    for index, item in enumerate(value):
        errors += _file_ref(item, f"evidence[{index}]")
    return errors


CHECKS: dict[str, Callable[[object], list[str]]] = {
    "source": _check_source,
    "manifest": _check_manifest,
    "sample_data": _check_sample,
    "environment": _check_environment,
    "browser": _check_browser,
    "widths": _check_widths,
    "started": _check_started,
    "evidence": _check_evidence,
}


def looks_like_deploy_receipt(doc: object) -> bool:
    """Có dấu hiệu receipt triển khai: `served_digest`/`smoke`/`rollback`, hoặc cặp `env` + `subject`."""
    if not isinstance(doc, dict):
        return False
    return any(key in doc for key in DEPLOY_ONLY_KEYS) or ("env" in doc and "subject" in doc)


def validate(doc: object) -> list[str]:
    """Danh sách lỗi tiếng Việt; rỗng nghĩa là receipt prototype hợp lệ."""
    if not isinstance(doc, dict):
        return ["receipt: phải là đối tượng JSON"]
    if looks_like_deploy_receipt(doc):
        return ["receipt: dạng receipt triển khai, không phải receipt prototype (D-871: hai dạng tách riêng)"]
    errors = _keys(doc, TOP_KEYS, "receipt")
    if "schema" in doc and not (type(doc["schema"]) is int and doc["schema"] == SCHEMA):
        errors.append(f"schema: phải là số nguyên {SCHEMA}")
    if "kind" in doc and doc["kind"] != KIND:
        errors.append(f"kind: phải là `{KIND}`")
    for key, check in CHECKS.items():
        if key in doc:
            errors += check(doc[key])
    return errors


def build(
    *,
    head: str,
    dirty: bool,
    manifest_path: str,
    manifest_sha256: str,
    sample_version: str,
    sample_sha256: str,
    os_name: str,
    runner: str,
    browser_name: str,
    browser_version: str,
    widths: Sequence[int],
    started: str,
    evidence: Sequence[tuple[str, str]] = (),
) -> Doc:
    """Dựng receipt từ đối số rõ ràng, không đọc môi trường; gọi `validate` để kiểm kết quả."""
    return {
        "schema": SCHEMA,
        "kind": KIND,
        "source": {"head": head, "dirty": dirty},
        "manifest": {"path": manifest_path, "sha256": manifest_sha256},
        "sample_data": {"version": sample_version, "sha256": sample_sha256},
        "environment": {"os": os_name, "runner": runner},
        "browser": {"name": browser_name, "version": browser_version},
        "widths": list(widths),
        "started": started,
        "evidence": [{"path": path, "sha256": digest} for path, digest in evidence],
    }


def _digest_of(root: Path, rel: str) -> tuple[str, str | None]:
    """(digest, lỗi): đọc tệp thường trong root; symlink/`..` thoát root hay tệp thiếu → lỗi."""
    target = root / rel
    try:
        resolved = target.resolve(strict=True)
        if not resolved.is_relative_to(root.resolve()):
            return "", "thoát khỏi root"
        if not resolved.is_file():
            return "", "không phải tệp thường"
        with resolved.open("rb") as handle:
            return hashlib.file_digest(handle, "sha256").hexdigest(), None
    except OSError as exc:
        return "", f"không đọc được ({exc.strerror or type(exc).__name__})"


def _file_refs(doc: Doc) -> list[tuple[str, dict[str, str]]]:
    refs = [("manifest", doc["manifest"])]
    return refs + [(f"evidence[{index}]", item) for index, item in enumerate(doc["evidence"])]


def check_files(root: Path, doc: object) -> list[str]:
    """Đối chiếu `manifest.sha256` và từng `evidence` với tệp thật dưới `root`; receipt sai dạng thì trả lỗi của `validate`."""
    errors = validate(doc)
    if errors:
        return errors
    assert isinstance(doc, dict)
    for name, ref in _file_refs(doc):
        digest, problem = _digest_of(root, ref["path"])
        if problem:
            errors.append(f"{name}: `{ref['path']}` {problem}")
        elif digest != ref["sha256"]:
            errors.append(f"{name}: `{ref['path']}` lệch SHA-256 (receipt {ref['sha256']}, thật {digest})")
    return errors


DRIFT_RESUBMIT = "phải trình lại để duyệt (stage design-submit) nếu thay đổi có chủ ý"
DRIFT_LIMIT = (
    "hạn chế: chỉ phủ các tệp `sources` khai trong manifest; không bắt lệch do phụ thuộc hay CSS sinh lúc dựng; "
    "ảnh chụp không làm cổng (D-872)"
)


def _manifest_sources(manifest_doc: object) -> tuple[dict[str, str], list[str]]:
    """(`sources`, lỗi dạng): `sources` phải là đối tượng {đường dẫn tương đối: SHA-256} không rỗng."""
    if not isinstance(manifest_doc, dict):
        return {}, ["manifest: phải là đối tượng JSON"]
    if "sources" not in manifest_doc:
        return {}, ["manifest: thiếu khoá `sources`, không có gì để đối chiếu (không coi là không lệch)"]
    sources = manifest_doc["sources"]
    if not isinstance(sources, dict) or not sources:
        return {}, [
            "manifest.sources: phải là đối tượng {đường dẫn: SHA-256} không rỗng (rỗng không coi là không lệch)"
        ]
    errors: list[str] = []
    for rel, approved in sources.items():
        where = f"manifest.sources[`{rel}`]"
        errors += _path(rel, where) + _sha(approved, where)
    return sources, errors


def check_drift(root: Path, manifest_doc: object) -> list[str]:
    """Lệch giữa tệp hiện tại dưới `root` và SHA-256 ở `sources` của manifest đã duyệt (D-872); rỗng = không lệch.

    Chỉ băm nguồn, không so ảnh. Hạn chế: chỉ phủ các tệp `sources` khai; không bắt lệch do phụ thuộc hay CSS sinh
    lúc dựng. Tệp thiếu, symlink hay đường dẫn thoát root đều là lỗi. Không ghi lời duyệt.
    """
    sources, errors = _manifest_sources(manifest_doc)
    if errors:
        return errors
    for rel, approved in sorted(sources.items()):
        current, problem = _digest_of(root, rel)
        if problem:
            errors.append(f"sources: `{rel}` {problem} (SHA đã duyệt {approved}); {DRIFT_RESUBMIT}")
        elif current != approved:
            errors.append(f"sources: `{rel}` lệch (SHA đã duyệt {approved}, SHA hiện tại {current}); {DRIFT_RESUBMIT}")
    return errors


def _now() -> str:
    return datetime.now(UTC).strftime(STARTED_FORMAT)


def _parse_widths(text: str) -> list[int]:
    try:
        return [int(part) for part in text.split(",")]
    except ValueError:
        raise argparse.ArgumentTypeError("--widths: danh sách số nguyên cách nhau bằng dấu phẩy") from None


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="xt_design_receipt", description="Receipt của prototype (D-871)")
    sub = parser.add_subparsers(dest="command", required=True)
    build_cmd = sub.add_parser("build", help="dựng receipt, ghi JSON ra stdout hoặc --out")
    build_cmd.add_argument("--root", type=Path, default=Path("."), help="gốc dự án để băm tệp (mặc định: .)")
    build_cmd.add_argument("--head", required=True, help="SHA commit nguồn (40 hex)")
    build_cmd.add_argument("--dirty", action="store_true", help="cây làm việc còn thay đổi chưa commit")
    build_cmd.add_argument("--manifest", required=True, help="đường dẫn manifest (tương đối root)")
    build_cmd.add_argument("--sample-version", required=True, help="phiên bản dữ liệu mẫu")
    build_cmd.add_argument("--sample-data", required=True, help="tệp dữ liệu mẫu (tương đối root), để băm")
    build_cmd.add_argument("--os", dest="os_name", default=sys.platform, help="hệ điều hành (mặc định: sys.platform)")
    build_cmd.add_argument("--runner", choices=RUNNERS, required=True)
    build_cmd.add_argument("--browser", required=True, help="tên trình duyệt")
    build_cmd.add_argument("--browser-version", required=True)
    build_cmd.add_argument("--widths", type=_parse_widths, required=True, help="vd 390,1280")
    build_cmd.add_argument("--started", help="ISO 8601 UTC (mặc định: bây giờ)")
    build_cmd.add_argument("--evidence", action="append", default=[], help="tệp ảnh/bản ghi, lặp được")
    build_cmd.add_argument("--out", type=Path, help="ghi vào tệp thay vì stdout")
    check_cmd = sub.add_parser("check", help="kiểm receipt và đối chiếu tệp thật")
    check_cmd.add_argument("receipt", type=Path)
    check_cmd.add_argument("--root", type=Path, default=Path("."), help="gốc dự án (mặc định: .)")
    check_cmd.add_argument("--drift", action="store_true", help="kiểm thêm lệch nguồn theo manifest receipt trỏ tới")
    drift_cmd = sub.add_parser("drift", help="kiểm lệch mã giao diện so với `sources` của manifest đã duyệt (D-872)")
    drift_cmd.add_argument("manifest", type=Path)
    drift_cmd.add_argument("--root", type=Path, default=Path("."), help="gốc dự án (mặc định: .)")
    return parser


def _hash_args(root: Path, rels: Sequence[str]) -> list[str] | str:
    digests: list[str] = []
    for rel in rels:
        if not safe_relpath(rel):
            return f"đường dẫn không hợp lệ: {rel}"
        digest, problem = _digest_of(root, rel)
        if problem:
            return f"`{rel}` {problem}"
        digests.append(digest)
    return digests


def _run_build(args: argparse.Namespace) -> int:
    paths = [args.manifest, args.sample_data, *args.evidence]
    digests = _hash_args(args.root, paths)
    if isinstance(digests, str):
        print(f"lỗi: {digests}", file=sys.stderr)
        return 2
    doc = build(
        head=args.head,
        dirty=args.dirty,
        manifest_path=args.manifest,
        manifest_sha256=digests[0],
        sample_version=args.sample_version,
        sample_sha256=digests[1],
        os_name=args.os_name,
        runner=args.runner,
        browser_name=args.browser,
        browser_version=args.browser_version,
        widths=args.widths,
        started=args.started or _now(),
        evidence=list(zip(args.evidence, digests[2:])),
    )
    errors = validate(doc)
    if errors:
        print("\n".join(f"lỗi: {line}" for line in errors), file=sys.stderr)
        return 2
    text = json.dumps(doc, ensure_ascii=False, indent=2) + "\n"
    if args.out is None:
        sys.stdout.write(text)
        return 0
    try:
        args.out.write_text(text, encoding="utf-8")
    except OSError as exc:
        print(f"lỗi: không ghi được {args.out}: {exc.strerror}", file=sys.stderr)
        return 2
    return 0


class _UsageError(Exception):
    """Lỗi dùng (exit 2): root không phải thư mục, tệp JSON không đọc được."""


def _load_json(path: Path, label: str) -> object:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise _UsageError(f"không đọc được {label} {path}: {exc}") from None


def _require_root(root: Path) -> None:
    if not root.is_dir():
        raise _UsageError(f"root không phải thư mục: {root}")


def _report(errors: list[str]) -> int:
    for line in errors:
        print(f"lỗi: {line}", file=sys.stderr)
    return 1 if errors else 0


def _drift_report(root: Path, manifest: Path) -> int:
    errors = check_drift(root, _load_json(manifest, "manifest"))
    print(DRIFT_LIMIT, file=sys.stderr)
    return _report(errors)


def _run_check(args: argparse.Namespace) -> int:
    _require_root(args.root)
    doc = _load_json(args.receipt, "receipt")
    errors = check_files(args.root, doc)
    if errors or not args.drift:
        return _report(errors)
    assert isinstance(doc, dict)
    return _drift_report(args.root, args.root / doc["manifest"]["path"])


def _run_drift(args: argparse.Namespace) -> int:
    _require_root(args.root)
    return _drift_report(args.root, args.manifest)


COMMANDS: dict[str, Callable[[argparse.Namespace], int]] = {
    "build": _run_build,
    "check": _run_check,
    "drift": _run_drift,
}


def main(argv: Sequence[str] | None = None) -> int:
    try:
        args = _parser().parse_args(argv)
    except SystemExit as exc:
        return exc.code if isinstance(exc.code, int) else 2
    try:
        return COMMANDS[args.command](args)
    except _UsageError as exc:
        print(f"lỗi: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
