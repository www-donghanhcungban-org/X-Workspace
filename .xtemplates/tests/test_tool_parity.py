"""T-5961. Sự kiện giả kiểm matcher, bộ chuyển đổi và kết luận của guard."""

from __future__ import annotations

import json
import os
import re
import sys
import unittest
import unittest.mock as mock
from pathlib import Path
from typing import Any, NamedTuple

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import xt_adapter as ad
from xt_support_matrix import TOOLS

sys.path.insert(0, str(ROOT / "tests"))
from nonet import guard_loader, isolate_network

HARNESS = ROOT / "framework" / "templates" / "harness"
REPO = ROOT.parent  # gốc dự án (khung nằm ở .xtemplates/, ADR-0003)


class Host(NamedTuple):
    config: str
    event: str
    tool_key: str
    args_key: str
    tools: tuple[str, str, str]
    path_key: str


HOSTS = {
    "codex": Host(
        "codex-hooks.json", "PreToolUse", "tool_name", "tool_input", ("apply_patch", "apply_patch", "Bash"), ""
    ),
    "gemini": Host(
        "gemini-settings.json",
        "BeforeTool",
        "tool_name",
        "tool_input",
        ("write_file", "replace", "run_shell_command"),
        "file_path",
    ),
    "copilot": Host("copilot-xt.json", "preToolUse", "toolName", "toolArgs", ("create", "edit", "bash"), "path"),
    "grok": Host(
        "grok-xt.json", "PreToolUse", "toolName", "toolInput", ("search_replace", "search_replace", "bash"), "file_path"
    ),
    "cursor": Host(
        "cursor-hooks.json", "preToolUse", "tool_name", "tool_input", ("Write", "Write", "Shell"), "file_path"
    ),
    "opencode": Host("opencode-xt.ts", "tool.execute.before", "tool", "args", ("write", "edit", "bash"), "filePath"),
    "opencode2": Host("opencode-v2-xt.ts", "execute.before", "tool", "args", ("write", "edit", "shell"), "path"),
}


class ToolGuideTest(unittest.TestCase):
    # Bảng tên công cụ ngày 30/12, bao gồm hai tên đã ngừng.
    REFERENCE = (
        "Agent Artifact AskUserQuestion Bash CodeHost CronCreate CronDelete CronList Edit "
        "EndConversation EnterPlanMode EnterWorktree ExitPlanMode ExitWorktree Glob Grep ListAgents "
        "ListConnectors ListMcpResourcesTool ListPlugins ListSkills LSP McpEvents Monitor "
        "NotebookEdit PowerShell propose_skills PushNotification Read ReadMcpResourceTool "
        "ReadNotifications RemoteTrigger REPL ReportFindings ScheduleWakeup SearchMcpRegistry "
        "SearchPlugins SearchSkills SendFeedback SendMessage SendUserFile ShareOnboardingGuide "
        "Skill SubagentHandback SuggestConnectors SuggestPluginInstall SuggestSkills TaskCreate "
        "TaskGet TaskList TaskOutput TaskStop TaskUpdate TodoWrite ToolSearch WaitForMcpServers "
        "WebFetch WebSearch Workflow Write"
    ).split()

    def test_guide_covers_hosts_and_operations(self):
        guide = (HARNESS / "tool-equivalents.md").read_text(encoding="utf-8")
        files, other = guide.split("## Các thao tác khác")
        hosts = {key for _, key, _ in TOOLS if key}
        self.assertEqual(set(HOSTS), hosts)
        rows = [line.split("|")[1:-1] for line in files.splitlines() if line.startswith("| ")][1:]
        self.assertCountEqual([row[0].strip() for row in rows], ["Claude Code", *hosts])
        for row in rows:
            self.assertEqual(len(row), 6)
            self.assertTrue(all(cell.strip() for cell in row))
        names = [line.split("|")[1] for line in other.splitlines() if line.startswith("| ")][1:]
        self.assertCountEqual(
            ["Write", "Edit", "Read", "Glob", "Grep", "Bash", *(s.strip() for n in names for s in n.split(","))],
            self.REFERENCE,
        )


def payload(host: Host, op: int, value: str) -> dict[str, Any]:
    tool = host.tools[op]
    if op == 2:
        args = {"command": value}
    elif tool == "apply_patch":
        action = f"Add File: {value}\n+nội dung mới" if op == 0 else f"Update File: {value}\n@@\n-cũ\n+mới"
        args = {"command": f"*** Begin Patch\n*** {action}\n*** End Patch\n"}
    elif tool == "search_replace":
        args = {host.path_key: value, "old_string": "" if op == 0 else "cũ", "new_string": "mới"}
    elif op == 1 and tool != "Write":
        old, new = {
            "toolArgs": ("old_str", "new_str"),
            "args": ("oldString", "newString"),
        }.get(host.args_key, ("old_string", "new_string"))
        args = {host.path_key: value, old: "cũ", new: "mới"}
        if tool == "replace":
            args["instruction"] = "Thay đúng một dòng"
    else:
        args = {host.path_key: value, "content": "nội dung mới"}
    return {
        host.tool_key: tool,
        host.args_key: json.dumps(args) if host.args_key == "toolArgs" else args,
        "workspaceRoot" if tool == "search_replace" else "cwd": str(REPO),
    }


def verdict(host: str, stdout: str) -> tuple[bool, str]:
    out = json.loads(stdout) if stdout else {}
    if host in {"codex", "copilot"}:
        body = out["hookSpecificOutput"] if host == "codex" and out else out
        return body.get("permissionDecision") == "deny", body.get("permissionDecisionReason", "")
    if host == "cursor":
        return out["permission"] == "deny", out.get("user_message", "")
    return out.get("decision") == "deny", out.get("reason", "")


class ToolParityTest(unittest.TestCase):
    def setUp(self):
        isolate_network(self)
        self.guard = guard_loader(ad.load_guard)(str(REPO))
        self.assertIsNotNone(self.guard)
        self.enterContext(mock.patch.dict(os.environ, {"XT_GUARD_POLICY": ""}))
        self.enterContext(mock.patch.object(ad, "project_roots", return_value=[str(REPO)]))
        self.journal = self.enterContext(mock.patch.object(ad, "write_journal"))

    def reference(self, op: int, value: str) -> dict:
        tool = ("Write", "Edit", "Bash")[op]
        mode, key, script = ("bash", "command", "pre-bash") if op == 2 else ("edit", "file_path", "pre-edit")
        config = json.loads((REPO / ".claude/settings.json").read_text(encoding="utf-8"))
        matched = [b for b in config["hooks"]["PreToolUse"] if re.fullmatch(b["matcher"], tool)]
        self.assertTrue(any(f"/{script}-guard.sh" in h["command"] for b in matched for h in b["hooks"]))
        out = self.guard._rule_decision(
            mode, {"tool_name": tool, "tool_input": {key: value}, "cwd": str(REPO)}, str(REPO)
        )
        return self.guard.apply_policy(out)

    def assert_hook_routes(self, name: str, host: Host, tool: str):
        raw = (HARNESS / host.config).read_text(encoding="utf-8")
        if host.config.endswith(".ts"):
            # Plugin đăng ký mọi tool vào callback, không có matcher JSON.
            self.assertIn(f'"{host.event}"', raw)
            self.assertIn("scripts/xt_adapter.py", raw)
            self.assertRegex(raw, rf"\badapter(?:\}} {name} |, \"{name}\"\])")
            self.assertIn('if (out.decision === "deny") throw', raw)
            return
        hooks = json.loads(raw)["hooks"][host.event]
        matched = [entry for entry in hooks if "matcher" not in entry or re.fullmatch(entry["matcher"], tool)]
        commands = [h.get("command") or h["bash"] for entry in matched for h in entry.get("hooks", [entry])]
        self.assertTrue(any(re.search(rf"xt_adapter\.py[\"']?\s+{name}$", cmd) for cmd in commands), (tool, commands))

    def check_event(self, name: str, tool: str, args: dict, deny: bool):
        host = HOSTS[name]
        self.assert_hook_routes(name, host, tool)
        event = {
            host.tool_key: tool,
            host.args_key: json.dumps(args) if name == "copilot" else args,
            "cwd": str(REPO),
        }
        out, code = ad.run(name, event, lambda _root: self.guard)
        self.assertEqual(code, 0)
        got, reason = verdict(name, out)
        self.assertEqual(got, deny, reason)
        return reason

    def test_native_delete_and_move_check_removal_of_source(self):
        for source, deny in ((".claude/hooks/guard.py", True), ("docs/mẫu thử.md", False)):
            with self.subTest(tool="Delete", source=source):
                self.check_event("cursor", "Delete", {"file_path": source}, deny)
            for name, tool, key in (
                ("codex", "apply_patch", "command"),
                ("copilot", "apply_patch", "input"),
                ("opencode", "apply_patch", "patchText"),
                ("opencode2", "patch", "patchText"),
            ):
                for action in (
                    f"*** Delete File: {source}",
                    f"*** Update File: {source}\n*** Move to: docs/new.md\n@@\n-a\n+b",
                ):
                    with self.subTest(name=name, action=action):
                        patch = f"*** Begin Patch\n*** Add File: docs/first.md\n+ok\n{action}\n*** End Patch"
                        self.check_event(name, tool, {key: patch}, deny)

    def test_missing_write_destination_is_denied(self):
        for name, host in HOSTS.items():
            with self.subTest(name=name):
                self.assertIn("UNPARSED", self.check_event(name, host.tools[0], {}, True))

    def test_patch_target_and_source_are_distinct(self):
        for header in ("*** Add File:", "*** Update File:", "*** Move to:"):
            for target, deny in ((".autopilot/state.json", True), ("docs/nội dung.md", False)):
                with self.subTest(header=header, target=target):
                    move = "*** Update File: docs/from.md\n" if "Move" in header else ""
                    body = "+b" if "Add" in header else "@@\n-a\n+b"
                    patch = f"*** Begin Patch\n{move}{header} {target}\n{body}\n*** End Patch"
                    self.check_event("codex", "apply_patch", {"command": patch}, deny)

    def test_patch_update_alone_is_not_a_removal(self):
        for header in ("*** Add File:", "*** Update File:"):
            with self.subTest(header=header):
                patch = f"{header} .claude/hooks/guard.py\n@@\n-a\n+b\n"
                self.check_event("codex", "apply_patch", {"command": patch}, False)
        removed: list[str] = []
        ad.patch_paths("*** Move to: orphan\n*** Delete File: a\n*** Update File: b\n*** Move to: c", removed)
        self.assertEqual(removed, ["a", "b"])

    def test_create_edit_and_shell_match_claude(self):
        cases = (
            (0, str(REPO / "docs" / "tool-parity-new.md"), False),
            (0, str(REPO / ".autopilot" / "tool-parity-new.json"), True),
            (1, str(REPO / "README.md"), False),
            (1, str(REPO / ".autopilot" / "state.json"), True),
            (2, "git status", False),
            (2, "git push --force origin feat", True),
        )
        for op, value, deny in cases:
            reference = self.reference(op, value)
            self.assertEqual(reference.get("decision") == "deny", deny, reference)
            for name, host in HOSTS.items():
                with self.subTest(host=name, tool=host.tools[op], deny=deny):
                    self.assert_hook_routes(name, host, host.tools[op])
                    self.journal.reset_mock()
                    out, code = ad.run(name, payload(host, op, value), lambda _root: self.guard)
                    self.assertEqual(code, 0)
                    got, reason = verdict(name, out)
                    self.assertEqual(got, deny, reason)
                    if deny:
                        self.assertIn(reference["reason"], reason)
                    self.journal.assert_called_once()
                    calls, _ = self.journal.call_args.args
                    self.assertTrue(calls, "guard chưa nhận thao tác")
                    core = calls[0][1]
                    self.assertEqual(core["tool"], "bash" if op == 2 else "edit")
                    self.assertEqual(core["command" if op == 2 else "path"], value)
