"""Hàm thuần từ scripts/install.py v3.52.0 dành riêng cho corpus autonomy-bench (ADR-0003)."""
from typing import Any

OLD_FRAMEWORK_ASK = {"Bash(git merge *)", "Bash(git rebase *)", "Bash(gh release *)", "Bash(npm publish*)"}
OLD_FRAMEWORK_ASK |= {"Bash(docker push *)"}


def merge_permissions(
    ours: dict[str, Any], theirs: dict[str, Any], prov: dict[str, list[str]] | None = None
) -> dict[str, list[str]]:
    """ADR-0018: `allow` có `Bash`, thêm `deny` của khung còn thiếu; gỡ `ask`/`deny` mà manifest (`prov`) chứng minh do
    khung đặt và khung không còn đặt (ADR-0040: deny tĩnh của hành động cục bộ chuyển cho guard quyết theo pha). Trả báo
    cáo `allow_add`/`deny_add`/`ask_remove`/`deny_remove`/`ask_unproven` (tổng độ dài = số thay đổi)."""
    src, perms = ours.get("permissions", {}), theirs.setdefault("permissions", {})
    report: dict[str, list[str]] = {"allow_add": [], "deny_add": [], "ask_remove": [], "deny_remove": []}
    for key in ("allow", "deny"):
        rules = perms.setdefault(key, [])
        missing = [r for r in src.get(key, []) if r not in rules and (key == "deny" or r == "Bash")]
        rules.extend(missing)
        report[f"{key}_add"] = missing
    for key in ("ask", "deny"):
        rules, now = perms.get(key, []), set(src.get(key, []))
        proven = set((prov or {}).get(key, [])) - now
        report[f"{key}_remove"] = [r for r in rules if r in proven]
        if report[f"{key}_remove"]:
            perms[key] = [r for r in rules if r not in proven]
    ask, now = perms.get("ask", []), set(src.get("ask", []))
    report["ask_unproven"] = [r for r in ask if r in OLD_FRAMEWORK_ASK and r not in now]
    return report
