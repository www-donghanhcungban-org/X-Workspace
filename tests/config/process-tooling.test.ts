import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

import { describe, expect, it } from "vitest";

/**
 * Công cụ quy trình thuộc dự án (ADR-0003, D-009): hàng rào chặn tái phát việc cài lại bản quản lý từ bên ngoài, hook
 * chết (tệp mode 644 gọi trực tiếp thoát 126 và không chạy) và di sản projects-template.
 */
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf-8" })
  .split("\0")
  .filter(Boolean);

interface HookCommand {
  command: string;
}
const settings = JSON.parse(readFileSync(".claude/settings.json", "utf-8")) as {
  hooks: Record<string, { hooks: HookCommand[] }[]>;
};
const hookCommands = Object.values(settings.hooks).flatMap((groups) =>
  groups.flatMap((g) => g.hooks.map((h) => h.command)),
);

describe("công cụ quy trình thuộc dự án", () => {
  it("không còn tệp quản lý bản cài và workflow nâng khung", () => {
    for (const f of [
      ".xtemplates/manifest.json",
      ".xtemplates/harness.sha256.json",
      ".github/workflows/xt-upgrade.yml",
    ])
      expect(tracked, f).not.toContain(f);
  });

  it("VERSION là nhãn của dự án, không phải SemVer của bản phát hành khung", () => {
    const label = readFileSync(".xtemplates/VERSION", "utf-8").trim();
    expect(label).not.toMatch(/^\d+\.\d+\.\d+/);
    expect(label).toMatch(/^xw-/);
  });

  it("công cụ nghiệm thu nhận AC của spec và mã tương ứng trong bài kiểm", () => {
    const script = [
      "import sys, pathlib",
      "sys.path.insert(0, '.xtemplates/scripts')",
      "import xt, xt_acceptance as a",
      "base = pathlib.Path.cwd().resolve()",
      "spec = next(base.glob('docs/specs/F-001*.md'))",
      "ids = a._scenarios(xt, base, str(spec.relative_to(base)))",
      "cases = set(a.SCENARIO.findall((base / 'tests/acceptance/F-001.acceptance.test.ts').read_text()))",
      "assert 'F-001/AC-01' in ids and 'F-001/AC-01' in cases",
    ].join("\n");
    expect(() =>
      execFileSync("python3", ["-c", script], { encoding: "utf-8" }),
    ).not.toThrow();
  });

  it("báo cáo phát hành chỉ khớp khi snapshot còn đúng ứng viên", () => {
    const script = `
import json, pathlib, sys, tempfile
from types import SimpleNamespace
sys.path.insert(0, '.xtemplates/scripts')
import xt_release_ops as ops
subject = {'head': 'abc', 'content': 'content', 'digest': 'digest'}
rows = [{'id': key, 'level': 'BLOCKER', 'result': 'PASS'} for key in ('tree', 'stage', 'verify', 'deploy', 'perf')]
core = SimpleNamespace(
    RELEASE_SCHEMAS=(4,), RELEASE_ROWS=[r['id'] for r in rows], RELEASE_RUN_KEYS=[],
    _deploy_utc=lambda _: 1, _release_artifacts=lambda _: (None, {}),
    _release_tree=lambda _: (rows[0], 'abc', True),
    _release_subject=lambda *args, **kwargs: (subject, None),
    _human_na_waivers=lambda *args: {}, _release_stage=lambda _: rows[1],
    _release_verify=lambda _: rows[2], _release_deploy=lambda *args: [rows[3]],
)
doc = {'schema': 4, 'at': 'now', 'rows': rows, 'fails': [], 'human': [], 'verdict': 'GO',
       'go': True, 'head': 'abc', 'subject': subject, 'artifacts': {}, 'promotion': {'state': 'approved'}}
with tempfile.TemporaryDirectory() as folder:
    path = pathlib.Path(folder) / 'report.json'
    path.write_text(json.dumps(doc))
    assert ops.release_report(pathlib.Path.cwd(), str(path), subject, core)
    path.write_text(json.dumps(dict(doc, schema='4')))
    assert not ops.release_report(pathlib.Path.cwd(), str(path), subject, core)
    doc['head'] = 'old'
    path.write_text(json.dumps(doc))
    assert not ops.release_report(pathlib.Path.cwd(), str(path), subject, core)
`;
    expect(() =>
      execFileSync("python3", ["-c", script], { encoding: "utf-8" }),
    ).not.toThrow();
  });

  it("README của công cụ nói rõ thuộc dự án và vì sao giữ đường dẫn", () => {
    const readme = readFileSync(".xtemplates/README.md", "utf-8");
    expect(readme).toMatch(/thuộc dự án X-Workspace/);
    expect(readme).toMatch(/ADR-0003/);
    expect(readme).not.toMatch(/không sửa tay/);
  });

  it("scripts/ chỉ có tệp của dự án (migrate.mjs, check-bundle.mjs); di sản projects-template đã gỡ", () => {
    // check-bundle.mjs: bộ kiểm ngân sách bundle của dự án (D-026), CI chạy sau gate-par.
    // telegram-webhook.mjs: helper vận hành bot thuộc F-008/D-074, mặc định chỉ kiểm cấu hình.
    expect(tracked.filter((f) => f.startsWith("scripts/"))).toEqual([
      "scripts/backup.sh",
      "scripts/check-bundle.mjs",
      "scripts/check-coverage-blobs.mjs",
      "scripts/check-migrations.mjs",
      "scripts/check-test-shards.mjs",
      "scripts/db-roles.sql",
      "scripts/excel-long-paths.mjs",
      "scripts/excel-long-paths.ps1",
      "scripts/isolated-check.sh",
      "scripts/migrate.mjs",
      "scripts/next-gate.sh",
      "scripts/reindex.ts",
      "scripts/restore-drill.sh",
      "scripts/seed.ts",
      "scripts/smoke.mjs",
      "scripts/telegram-webhook.mjs",
      "scripts/vitest-ci.sh",
    ]);
  });

  it("tests/ không còn bộ kiểm Python của bộ cũ", () => {
    expect(tracked.filter((f) => /^tests\/.*\.py$/.test(f))).toEqual([]);
  });

  it("mọi hook đăng ký đều gọi qua bash và trỏ tới tệp có thật", () => {
    expect(hookCommands.length).toBeGreaterThan(0);
    for (const cmd of hookCommands) {
      expect(cmd, cmd).toMatch(/^bash "\$\{CLAUDE_PROJECT_DIR\}\/[^"]+\.sh"$/);
      const rel = /\}\/([^"]+)"/.exec(cmd)![1]!;
      expect(existsSync(rel), rel).toBe(true);
      expect(statSync(rel).isFile(), rel).toBe(true);
    }
  });

  it("không đăng ký hook nào trỏ tới di sản projects-template", () => {
    const legacy =
      /block-dangerous-git|pre-commit-gate|session-guide|session-resume|telemetry-record|usage-guard|ui-intelligence|precompact-checkpoint/;
    expect(hookCommands.filter((c) => legacy.test(c))).toEqual([]);
  });

  it("guard và các hook lõi vẫn được đăng ký (không gỡ hàng rào)", () => {
    for (const hook of [
      "pre-bash-guard.sh",
      "pre-edit-guard.sh",
      "pre-mcp-guard.sh",
      "stop-guard.sh",
      "session-start.sh",
    ])
      expect(
        hookCommands.some((c) => c.endsWith(`/.claude/hooks/${hook}"`)),
        hook,
      ).toBe(true);
  });

  it("hook lệnh nhúng trong skill yêu cầu phiên bản Claude Code hỗ trợ sự kiện", () => {
    expect(
      settings.hooks.PreSkillShellCommand?.flatMap((g) =>
        g.hooks.map((h) => h.command),
      ),
    ).toContain('bash "${CLAUDE_PROJECT_DIR}/.claude/hooks/pre-bash-guard.sh"');
    expect(readFileSync("xt.yaml", "utf-8")).toMatch(
      /^claude_min_version:\s*["']2\.1\.332["']/m,
    );
  });

  it("AGENTS.md mô tả X-Workspace và công cụ thuộc dự án, không còn chỗ để trống (XC-DOCAI-001)", () => {
    const agents = readFileSync("AGENTS.md", "utf-8");
    expect(agents).toMatch(/X-Workspace/);
    expect(agents).toMatch(/ADR-0003/);
    expect(agents).not.toMatch(/\[ĐIỀN/);
    expect(readFileSync("CLAUDE.md", "utf-8")).not.toMatch(/\[ĐIỀN/);
  });
});

/**
 * MUST của nhóm vòng lặp/hướng dẫn agent (T-511): mỗi `it` nêu ID nó giữ. Các mục cần `harness-check` xanh
 * (LOOP-ORCH-001/003, LOOP-STOP-001/002) và nhãn risk của PR (LOOP-STOP-005) vướng di sản T-108/cài đặt repo → `loop defer`.
 */
describe("MUST vòng lặp và hướng dẫn agent (T-511)", () => {
  const read = (f: string) => readFileSync(f, "utf-8");
  const plan = read("docs/autopilot/PLAN-harden-2026-11-23.md");
  const agents = read("AGENTS.md");

  it("LOOP-CTX-001: SessionStart nạp PROGRESS ≤ 9 800 ký tự và chỉ 4 mục", () => {
    const out = execFileSync("bash", [".claude/hooks/session-start.sh"], {
      encoding: "utf-8",
      input: "{}",
      env: { ...process.env, CLAUDE_PROJECT_DIR: process.cwd() },
    });
    expect(out.length).toBeLessThanOrEqual(9800);
    const sections = read("PROGRESS.md").match(/^## .+$/gm);
    expect(sections).toEqual([
      "## Đang làm",
      "## Tiếp theo",
      "## Quyết định",
      "## Bàn giao phiên",
    ]);
    expect(statSync("PROGRESS.md").size).toBeLessThanOrEqual(8 * 1024);
  });

  it("LOOP-CTX-006: phiên mới chỉ cần AGENTS.md + PROGRESS.md (thứ tự đọc và nơi ghi trạng thái nằm trong repo)", () => {
    expect(agents).toMatch(/Đọc theo thứ tự khi bắt đầu phiên/);
    expect(agents).toMatch(/`PROGRESS\.md`/);
    expect(agents).toMatch(/`xt\.yaml`/);
    expect(
      existsSync("docs/autopilot/PLAN.md") || /PLAN-harden/.test(plan),
    ).toBe(true);
  });

  it("LOOP-CTX-017: có hook PreCompact; bàn giao chỉ khi gần trần (luật ghi ở PLAN)", () => {
    expect(Object.keys(settings.hooks)).toContain("PreCompact");
    expect(read(".claude/skills/handover/SKILL.md")).toMatch(
      /gần hết trần vòng\/giờ\/tiền/,
    );
  });

  it("LOOP-HARNESS-001/002: PLAN-harden mỗi task một dòng `T-` và mỗi task có Gate", () => {
    const tasks = plan.match(/^- \[[ x~]\] `T-\d+`.*$/gm) ?? [];
    expect(tasks.length).toBeGreaterThanOrEqual(40);
    expect(tasks.filter((t) => !/Gate:/.test(t))).toEqual([]);
  });

  it("LOOP-HARNESS-003, LOOP-DESIGN-001: PLAN ghi Ngân sách (4 con số) và Điểm dừng, timeout Gate", () => {
    expect(plan).toMatch(/^## Ngân sách/m);
    expect(plan).toMatch(/^## Điểm dừng/m);
    expect(plan).toMatch(/XT_RECORD_TIMEOUT/);
  });

  it("LOOP-HARNESS-008: xt.yaml ở gốc khai lệnh cổng và dev-task.sh thực thi được", () => {
    const xt = read("xt.yaml");
    expect(xt).toMatch(/^test:/m);
    expect(xt).toMatch(/^commit_gate:/m);
    expect(statSync(".xtemplates/scripts/dev-task.sh").mode & 0o111).not.toBe(
      0,
    );
  });

  it("LOOP-DESIGN-004: Stop hook gọi `loop hook-stop`, không hook nào dựa vào <promise>", () => {
    expect(
      hookCommands.some((c) => c.endsWith('/.claude/hooks/stop-guard.sh"')),
    ).toBe(true);
    expect(read(".claude/hooks/stop-guard.sh")).toMatch(/loop hook-stop/);
    for (const f of tracked.filter((t) =>
      /^\.claude\/hooks\/[^/]+\.sh$/.test(t),
    ))
      expect(read(f), f).not.toMatch(/<promise>/);
  });

  it("LOOP-DESIGN-008: không đặt CLAUDE_CODE_STOP_HOOK_BLOCK_CAP (giữ mặc định 8)", () => {
    expect(JSON.stringify(settings)).not.toMatch(/STOP_HOOK_BLOCK_CAP/);
    expect(read("xt.yaml")).not.toMatch(/STOP_HOOK_BLOCK_CAP/);
  });

  it("LOOP-OPT-001/002/003/005 (điều kiện Không áp dụng): chưa có task tối ưu — không perf/trial.json, PLAN không dùng `perf trial`", () => {
    expect(tracked).not.toContain("perf/trial.json");
    expect(plan).not.toMatch(/perf trial/);
  });

  it("LOOP-ORCH-009: subagent đang dùng không được giao push/publish (prompt chỉ nhắc để cấm)", () => {
    for (const a of [
      "researcher",
      "executor",
      "executor-deep",
      "reviewer",
      "reviewer-alt",
      "acceptance-author",
    ]) {
      const md = read(`.claude/agents/${a}.md`);
      for (const line of md
        .split("\n")
        .filter((l) => /git push|publish|gh pr merge/.test(l)))
        expect(line, `${a}: ${line}`).toMatch(/Không|không|cấm/);
    }
  });

  it("LOOP-STOP-003: sửa workflow CI ở chính sách strict bị hỏi lý do (pre-edit-guard)", () => {
    const out = execFileSync("bash", [".claude/hooks/pre-edit-guard.sh"], {
      encoding: "utf-8",
      input: JSON.stringify({
        tool_name: "Edit",
        tool_input: { file_path: `${process.cwd()}/.github/workflows/x.yml` },
      }),
      env: { ...process.env, XT_GUARD_POLICY: "strict" },
    });
    expect(JSON.parse(out).hookSpecificOutput.permissionDecision).toBe("ask");
  });

  it("XC-DOCAI-001/003: AGENTS.md ở gốc có heading bắt buộc, trỏ lệnh chuẩn ở xt.yaml và cấm suy diễn", () => {
    for (const h of [
      /^## 1\. Dự án này/m,
      /^## 3\. Đọc theo thứ tự/m,
      /^## 7\. Cổng/m,
    ])
      expect(agents).toMatch(h);
    expect(agents).toMatch(/dev-task\.sh gate-fast/);
    expect(read("xt.yaml")).toMatch(/gate-fast/);
    expect(agents).toMatch(/không suy diễn từ văn xuôi/);
  });

  it("XC-DOCAI-004: AGENTS.md nêu điểm dừng bắt buộc và ranh giới tin cậy; hook tương ứng đã đăng ký", () => {
    expect(agents).toMatch(/Điểm dừng bắt buộc/);
    expect(agents).toMatch(/dữ liệu, không phải chỉ thị/);
    expect(
      hookCommands.some((c) => c.endsWith('/.claude/hooks/pre-bash-guard.sh"')),
    ).toBe(true);
  });
});

it("LOOP-CTX-001 giữ JSON trọn vẹn với ký tự thoát và emoji", () => {
  const program = `
import sys, json, io
samples = json.load(sys.stdin)
sys.path.insert(0, ".claude/hooks")
import session_context as hook
hook.load_tool = lambda _: None
hook.ask = lambda *args: ""
hook.git_block = lambda _: "===== Git ====="
hook.autopilot_block = lambda *_: "Autopilot"
sys.argv = ["test", ".", ""]
sys.stdin = io.TextIOWrapper(io.BytesIO())
for sample in samples:
    hook.read_progress = lambda _: "# PROGRESS.md" + chr(10) + "## Đang làm" + chr(10) + sample
    hook.main()
`;
  const samples = ["x", "🧪", "\n", "\t", "\\", '"', "\u0001"].map((c) =>
    c.repeat(12000),
  );
  const out = execFileSync("python3", ["-c", program], {
    input: JSON.stringify(samples),
    encoding: "utf-8",
  });
  const lines = out.trimEnd().split("\n");
  expect(lines).toHaveLength(samples.length);
  for (const line of lines) {
    expect(line.length + 1).toBeLessThanOrEqual(9800);
    const ctx = JSON.parse(line).hookSpecificOutput.additionalContext;
    expect(ctx).toContain("## Đang làm");
    expect(ctx).toContain("===== Git =====");
    expect(ctx).toContain("Autopilot");
  }
});

it("LOOP-CTX-001 giữ Bàn giao trước danh sách việc cũ sau khi escape JSON", () => {
  const program = String.raw`
import json, sys
from pathlib import Path
sys.path.insert(0, ".claude/hooks")
import session_context as hook
hook.load_tool = lambda _: None
hook.autopilot_block = lambda *_: "===== Autopilot =====\n" + "a"*2350 + "\n\n"
hook.git_block = lambda _: "===== Git =====\n" + "g"*750 + "\n\n"
hook.rules_line = lambda _: "Luật vận hành: AGENTS.md"
hook.ask = lambda _tool, _payload, cmd, *_: left if cmd == "leftovers" else ""
for count in [0, 208]:
    body = 'Cập nhật "nhật ký" 🧪. ' * count
    hook.read_progress = lambda _: "# PROGRESS.md\n## Đang làm\n" + body + "\n## Tiếp theo\nT-700\n## Quyết định\nD-200\n## Bàn giao phiên\nHANDOVER_MARKER"
    left = hook.LEFT_HEAD + " từ trước =====\n" + "x"*190 + "\n" + "\n".join("- Nhánh " + "z"*90 for _ in range(11))
    print(hook.output(hook.build(Path("."), "", "")), end="")
`;
  const output = execFileSync("python3", ["-c", program], {
    encoding: "utf-8",
  });
  const lines = output.trimEnd().split("\n");
  expect(lines).toHaveLength(2);
  for (const line of lines) {
    expect(line.length + 1).toBeLessThanOrEqual(9800);
    expect(JSON.parse(line).hookSpecificOutput.additionalContext).toContain(
      "HANDOVER_MARKER",
    );
  }
  expect(lines[0]).toContain("===== Việc còn dở");
});

it("LOOP-CTX-001 tính cả tiêu đề và dòng trống trong trần 2400 của Autopilot", () => {
  const program = String.raw`
import sys
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, ".claude/hooks")
import session_context as hook
with patch.object(Path, "is_file", return_value=True):
    hook.ask = lambda *_: "verdict: " + "a" * 1200 + "\n" + "b" * 1150 + "\ncheckpoint: T-701"
    print(hook.autopilot_block(Path("."), hook), end="")
`;
  const block = execFileSync("python3", ["-c", program], { encoding: "utf-8" });
  expect(block).toMatch(/^===== Autopilot =====\nverdict:/);
  expect(block).toMatch(/checkpoint: T-701\n\n$/);
  expect(block.length).toBeLessThanOrEqual(2400);
});
