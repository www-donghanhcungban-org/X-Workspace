"""Validate and bind release evidence against a candidate checkout."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import xt_evidence

Doc = dict[str, Any]


def release_rows(core: Any, doc: Any) -> dict[str, Doc]:
    """Kiểm schema, đủ các hàng nền và kết luận từ cùng một snapshot. Caller đối chiếu ứng viên riêng."""
    if (
        not isinstance(doc, dict)
        or xt_evidence.release_doc_problem(doc, core.RELEASE_SCHEMAS)
        or not isinstance(doc.get("rows"), list)
        or core._deploy_utc(doc.get("at")) is None
    ):
        raise ValueError("--release cần báo cáo đầy đủ từ release-check --json")
    rows = doc["rows"]
    if not all(
        isinstance(r, dict)
        and isinstance(r.get("id"), str)
        and r.get("level") in ("BLOCKER", "SHOULD")
        and (
            r.get("result") in ("PASS", "FAIL", "N/A")
            or (r.get("result"), r.get("level")) == ("WARN", "SHOULD")
        )
        for r in rows
    ):
        raise ValueError("Hàng nghiệm thu không hợp lệ")
    by_id = {r["id"]: r for r in rows}
    if len(by_id) != len(rows) or not set(core.RELEASE_ROWS).issubset(by_id):
        raise ValueError("Thiếu hoặc trùng hàng trong báo cáo nghiệm thu")
    fails = [
        r["id"] for r in rows if r.get("level") == "BLOCKER" and r["result"] == "FAIL"
    ]
    waived = doc.get("waived", {})
    waivable = {
        key
        for key, _ in core.RELEASE_RUN_KEYS
        if by_id[key]["result"] == "N/A" and by_id[key]["level"] == "BLOCKER"
    }
    if not isinstance(waived, dict) or not set(waived) <= waivable:
        raise ValueError("Danh sách miễn không hợp lệ")
    human = [
        r["id"]
        for r in rows
        if r.get("level") == "BLOCKER"
        and r["result"] == "N/A"
        and r["id"] not in waived
    ]
    verdict = "NO-GO" if fails else "GO (chờ người)" if human else "GO"
    if (doc.get("fails"), doc.get("human"), doc.get("verdict")) != (
        fails,
        human,
        verdict,
    ) or doc.get("go") is not (not fails):
        raise ValueError("Kết luận của báo cáo không khớp các hàng nghiệm thu")
    return by_id


def bind_release_document(core: Any, base: Path, doc: Any) -> Doc:
    """Đối chiếu đúng snapshot caller đã đọc với checkout và nguồn bằng chứng cục bộ."""
    by_id = release_rows(core, doc)
    artifact_row, artifacts = core._release_artifacts(base)
    tree, head, readable = core._release_tree(base)
    subject, why = core._release_subject(
        base,
        artifacts,
        head,
        tree_readable=readable,
        tree_clean=tree["result"] == "PASS",
    )
    if (
        not readable
        or why
        or not head
        or doc.get("head") != head
        or doc.get("subject") != subject
        or doc.get("artifacts") != artifacts
    ):
        raise ValueError(
            "Snapshot release không khớp HEAD, cây mã hoặc artifact hiện tại; chạy lại release-check"
        )
    if doc.get("waived", {}) != core._human_na_waivers(base, doc["rows"], subject):
        raise ValueError("Miễn N/A không khớp chữ ký §5 của người trên ứng viên")
    # Các nguồn này có thể thay đổi dù cùng commit (sổ vòng không theo git hoặc sổ giai đoạn được miễn vân tay).
    local_rows = [
        tree,
        core._release_stage(base),
        core._release_verify(base),
        *core._release_deploy(base, subject),
    ]
    if artifact_row is not None:
        local_rows.append(artifact_row)
    for now in local_rows:
        prior = by_id.get(now["id"], {})
        if (prior.get("result"), prior.get("level")) != (now["result"], now["level"]):
            raise ValueError(
                f"Hàng {now['id']} đã đổi sau khi ghi báo cáo; chạy lại release-check"
            )
    return {
        **{key: doc[key] for key in ("head", "fails", "human", "verdict")},
        "reported_tree": tree["result"],
        "reported_perf": by_id["perf"]["result"],
        "reported_subject": {
            key: subject[key] for key in ("head", "content", "digest")
        },
    }
