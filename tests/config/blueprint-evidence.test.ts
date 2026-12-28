import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (file: string) => readFileSync(file, "utf8");
const workflow = (name: string) => read(".github/workflows/" + name + ".yml");

it("mỗi ghi chú kiểm tự động của mục đã đạt có đúng một lệnh", () => {
  const invalid = read("BLUEPRINT.md")
    .split("\n")
    .filter((line) => {
      if (!line.startsWith("- [x] ")) return false;
      const notes = line.split(" — Kiểm: ").slice(1);
      if (!notes.length) return false;
      const command = notes[0]!.split(
        / — (?:Bằng chứng|Miễn|Không áp dụng|Thiếu):/,
      )[0]!;
      return notes.length !== 1 || !/^`[^`]+`[^`]*$/.test(command);
    })
    .map((line) => line.split("`")[1]);
  expect(invalid).toEqual([]);
});

it("BASE-DEP-009 quét chính ảnh vừa build và chặn HIGH/CRITICAL có bản vá", () => {
  const scan = workflow("image-scan");
  expect(scan).toContain("run: docker build -t xw-image-scan:ci .");
  expect(scan).toContain("uses: aquasecurity/trivy-action@");
  expect(scan).toContain("image-ref: xw-image-scan:ci");
  expect(scan).toContain("severity: HIGH,CRITICAL");
  expect(scan).toContain('exit-code: "1"');
});
it("BASE-DOC-005, XC-DX-001 chạy cài và kiểm thử theo README", () => {
  const smoke = workflow("readme-smoke");
  for (const command of ["npm ci", "npm test"]) {
    expect(read("README.md")).toContain(command);
    expect(smoke).toContain("run: " + command);
  }
});
it("BASE-DOC-006, WF-DOC-002 kiểm cả anchor nội bộ và liên kết ngoài", () => {
  const links = workflow("link-check");
  expect(links).toContain("args: --offline --include-fragments");
  expect(links).toContain("args: --include-fragments");
  expect(links).toContain("schedule:");
});
it("FE-PERF-009 không thêm script ngoài ngân sách", () => {
  const pages = execFileSync("git", ["ls-files", "-z", "app/*.tsx"], {
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
  expect(pages.length).toBeGreaterThan(0);
  for (const page of pages)
    expect(read(page), page).not.toMatch(/<script\b|["']next\/script["']/i);
});
it("DB-PERF-008 cấu hình vacuum cho cả bốn bảng ghi nhiều", () => {
  const migration = read("drizzle/0025_autovacuum_tuning.sql");
  for (const table of [
    "messages",
    "inbox_items",
    "action_ledger",
    "audit_events",
  ]) {
    expect(migration).toContain(
      'ALTER TABLE "' +
        table +
        '" SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_threshold = 1000)',
    );
  }
  expect(read("docs/ops/runbooks/db-autovacuum.md")).toContain("datfrozenxid");
});
