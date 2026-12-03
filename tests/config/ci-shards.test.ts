import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = join(process.cwd(), "scripts/check-test-shards.mjs");
function fixture(actual = ["/repo/tests/a.test.ts", "/repo/tests/b.test.ts"]) {
  const dir = mkdtempSync(join(tmpdir(), "xw-ci-shards-"));
  const expected = join(dir, "expected.json");
  const gate = join(dir, "gate.json");
  const coverage = join(dir, "coverage.json");
  writeFileSync(
    expected,
    JSON.stringify(
      ["a", "b"].map((x) => ({ file: `/repo/tests/${x}.test.ts` })),
    ),
  );
  writeFileSync(
    gate,
    JSON.stringify({
      testResults: actual.map((name) => ({
        name,
        assertionResults: [{ status: "passed" }],
      })),
    }),
  );
  writeFileSync(
    coverage,
    JSON.stringify({
      testResults: actual.map((name) => ({
        name,
        assertionResults: [{ status: "passed" }],
      })),
    }),
  );
  return [expected, gate, coverage];
}

describe("gộp các shard test", () => {
  it("README smoke chạy đủ tám phần và từ chối kết quả thiếu hoặc lỗi", () => {
    const workflow = readFileSync(".github/workflows/readme-smoke.yml", "utf8");
    expect(workflow).toContain("shard: [1, 2, 3, 4, 5, 6, 7, 8]");
    expect(workflow).toContain("XT_CI_SHARD_INDEX: ${{ matrix.shard }}");
    expect(workflow).toContain("needs.readme-smoke-shards.result");
    expect(workflow).toContain('run: test "$RESULT" = success');
    expect(workflow).toContain("scripts/check-test-shards.mjs");
    expect(workflow).toContain("for i in {1..8}; do test -s");
  });
  it("nhận kết quả chạy đủ mọi tệp đúng một lần", () => {
    expect(
      execFileSync(process.execPath, [script, ...fixture()], {
        encoding: "utf8",
      }),
    ).toContain("coverage: đã chạy đủ 2 tệp");
  });
  it("từ chối tệp chỉ có kiểm thử bị bỏ qua", () => {
    const args = fixture();
    writeFileSync(
      args[1]!,
      JSON.stringify({
        testResults: [
          {
            name: "/repo/tests/a.test.ts",
            assertionResults: [{ status: "passed" }],
          },
          {
            name: "/repo/tests/b.test.ts",
            assertionResults: [{ status: "skipped" }],
          },
        ],
      }),
    );
    expect(spawnSync(process.execPath, [script, ...args]).status).not.toBe(0);
  });
  it("từ chối kết quả thiếu, trùng và ngoài danh sách", () => {
    for (const actual of [
      [],
      ["/repo/tests/a.test.ts", "/repo/tests/a.test.ts"],
      ["/repo/tests/a.test.ts", "/repo/tests/c.test.ts"],
    ]) {
      expect(
        spawnSync(process.execPath, [script, ...fixture(actual)]).status,
      ).not.toBe(0);
    }
  });
});

describe("kiểm tra dữ liệu coverage", () => {
  it("từ chối shard mất coverage và tổng coverage rỗng", () => {
    const dir = mkdtempSync(join(tmpdir(), "xw-coverage-blobs-"));
    const scriptCoverage = join(
      process.cwd(),
      "scripts/check-coverage-blobs.mjs",
    );
    const summary = join(dir, "summary.json");
    const metric = { total: 1, covered: 1 };
    writeFileSync(
      summary,
      JSON.stringify({
        total: {
          lines: metric,
          statements: metric,
          functions: metric,
          branches: metric,
        },
      }),
    );
    // Dữ liệu chỉ chứa kiểu JSON cơ bản: flatted dùng cùng representation cho nội dung này.
    const requireModule = createRequire(import.meta.url);
    const flatted = requireModule("flatted") as {
      stringify(value: unknown): string;
    };
    const blob = (coverage: unknown) =>
      flatted.stringify(["5.1.2", [], [], coverage]);
    writeFileSync(
      join(dir, "blob-1-1.json"),
      blob({ "/repo/src/a.ts": { s: { 0: 1 } } }),
    );
    expect(
      spawnSync(process.execPath, [scriptCoverage, dir, "1", summary]).status,
    ).toBe(0);
    writeFileSync(join(dir, "blob-1-1.json"), blob(undefined));
    expect(
      spawnSync(process.execPath, [scriptCoverage, dir, "1", summary]).status,
    ).not.toBe(0);
    writeFileSync(
      join(dir, "blob-1-1.json"),
      blob({ "/repo/src/a.ts": { s: { 0: 1 } } }),
    );
    writeFileSync(
      summary,
      JSON.stringify({
        total: { lines: {}, statements: {}, functions: {}, branches: {} },
      }),
    );
    expect(
      spawnSync(process.execPath, [scriptCoverage, dir, "1", summary]).status,
    ).not.toBe(0);
    writeFileSync(summary, JSON.stringify({ total: {} }));
    expect(
      spawnSync(process.execPath, [scriptCoverage, dir, "1", summary]).status,
    ).not.toBe(0);
  });
});
