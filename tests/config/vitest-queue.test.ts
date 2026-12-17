import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** scripts/vitest-ci.sh xếp hàng qua devq khi chạy cục bộ và không bao giờ làm test đỏ vì hàng đợi hỏng. */
describe("vitest-ci.sh xếp hàng qua devq", () => {
  let dir: string;
  const script = join(process.cwd(), "scripts/vitest-ci.sh");

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "vitest-queue-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const fake = (name: string, body: string) => {
    const file = join(dir, name);
    writeFileSync(file, `#!/bin/sh\n${body}\n`);
    chmodSync(file, 0o755);
  };

  const run = (env: Record<string, string>, devqStatus = 0) => {
    fake(
      "devq",
      `if [ "$1" = status ]; then exit ${devqStatus}; fi\necho "devq $*" >>"${dir}/calls"\nexit 0`,
    );
    fake(
      "node",
      `echo "node $* workers=\${VITEST_MAX_WORKERS:-}" >>"${dir}/calls"\nexit 0`,
    );
    const clean: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      ...env,
    };
    for (const key of [
      "CI",
      "DEVQUEUE_JOB_ID",
      "XT_DEVQ",
      "XT_CI_SHARD_INDEX",
      "XT_CI_COVERAGE_SHARD",
      "XT_JOBS",
      "VITEST_MAX_WORKERS",
    ])
      if (!(key in env)) delete clean[key];
    const result = spawnSync("bash", [script, "--coverage"], {
      env: clean,
      encoding: "utf-8",
    });
    let calls = "";
    try {
      calls = readFileSync(join(dir, "calls"), "utf-8");
    } catch {
      /* không có lời gọi nào */
    }
    return { status: result.status, calls };
  };

  it("chạy cục bộ: đi qua devq run với 6G/1800s, gọi lại chính script (devq chạy lệnh con)", () => {
    const { status, calls } = run({});
    expect(status).toBe(0);
    expect(calls).toContain(
      `devq run --memory 6G --timeout 1800 -- bash ${script} --coverage`,
    );
    expect(calls).not.toContain("node ");
  });

  it.each([
    ["CI", { CI: "1" }],
    ["DEVQUEUE_JOB_ID", { DEVQUEUE_JOB_ID: "abc" }],
    ["XT_DEVQ=off", { XT_DEVQ: "off" }],
  ])("%s: chạy vitest trực tiếp, không qua devq", (_name, env) => {
    const { status, calls } = run(env);
    expect(status).toBe(0);
    expect(calls).not.toContain("devq run");
    expect(calls).toContain(
      "node node_modules/vitest/vitest.mjs run --coverage",
    );
  });

  it("daemon không phản hồi: chạy trực tiếp thay vì làm test đỏ", () => {
    const { status, calls } = run({}, 1);
    expect(status).toBe(0);
    expect(calls).not.toContain("devq run");
  });

  it("cho phép đổi bộ nhớ và thời hạn", () => {
    const { calls } = run({ XT_DEVQ_MEMORY: "3G", XT_DEVQ_TIMEOUT: "60" });
    expect(calls).toContain("devq run --memory 3G --timeout 60 --");
  });

  it("truyền ngân sách worker cho Vitest và giữ các đối số khác", () => {
    const { status, calls } = run({ CI: "1", XT_JOBS: "2" });
    expect(status).toBe(0);
    expect(calls).toContain("run --coverage workers=2");
  });

  it.each([
    ["1", "1"],
    ["8", "2"],
  ])("giới hạn worker khi đã đặt %s", (limit, expected) => {
    const { calls } = run({
      CI: "1",
      XT_JOBS: "2",
      VITEST_MAX_WORKERS: limit,
      XT_CI_SHARD_INDEX: "3",
    });
    expect(calls).toContain(`run --shard=3/8 --coverage workers=${expected}`);
  });

  it.each(["0", "-1", "abc", "1.5"])(
    "từ chối XT_JOBS không hợp lệ: %s",
    (jobs) => {
      const { status, calls } = run({ CI: "1", XT_JOBS: jobs });
      expect(status).toBe(2);
      expect(calls).not.toContain("node ");
    },
  );
});
