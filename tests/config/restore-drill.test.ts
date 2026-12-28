import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("AUD-DATA-015 · giới hạn dọn dẹp khi diễn tập", () => {
  let root: string;
  const log = () => readFileSync(join(root, "log"), "utf8");
  const run = (fail = "") =>
    promisify(execFile)("bash", ["scripts/restore-drill.sh", "test.dump"], {
      env: {
        NODE_ENV: "test",
        PATH: root + ":" + process.env.PATH,
        ADMIN_URL:
          fail === "url"
            ? "postgres://local/postgres?dbname=other"
            : "postgres://local/postgres",
        LOG: join(root, "log"),
        FAIL: fail,
      },
    });
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "xw-drill-"));
    const fake = (name: string, body: string) =>
      writeFileSync(join(root, name), "#!/bin/bash\n" + body + "\n", {
        mode: 0o700,
      });
    fake("date", "echo 100");
    fake(
      "psql",
      `echo "$*" >> "$LOG"
 case "$*" in
 *"CREATE DATABASE"*) test "$FAIL" != create ;;
 *"DROP DATABASE"*) test "$FAIL" != drop ;;
 *) if [[ "$FAIL" = empty ]]; then echo 0; else echo 1; fi ;;
 esac`,
    );
    fake("pg_restore", 'echo "$*" >> "$LOG"\ntest "$FAIL" != restore');
  });
  afterEach(() => rmSync(root, { force: true, recursive: true }));
  it.each(["url", "empty"])(
    "không báo thành công với đích không an toàn hoặc rỗng %s",
    async (mode) => {
      await expect(run(mode)).rejects.toThrow();
    },
  );
  it("không xóa khi tên đã tồn tại", async () => {
    await expect(run("create")).rejects.toThrow();
    expect(log()).toContain("CREATE DATABASE");
    expect(log()).not.toMatch(/DROP DATABASE|pg_restore|--dbname/);
  });
  it("hai lượt cùng giây dùng hai đích tách biệt", async () => {
    await Promise.all([run(), run()]);
    const names = [...log().matchAll(/CREATE DATABASE (\w+)/g)].map(
      (m) => m[1],
    );
    expect(new Set(names).size).toBe(2);
    for (const name of names) {
      expect(log()).toContain("--dbname=postgres://local/" + name + " ");
      expect(log()).toContain("DROP DATABASE IF EXISTS " + name + "\n");
    }
  });
  it("dọn đúng đích sau lỗi phục hồi", async () => {
    await expect(run("restore")).rejects.toThrow();
    const name = log().match(/CREATE DATABASE (\w+)/)?.[1];
    expect(log()).toContain("DROP DATABASE IF EXISTS " + name + "\n");
  });
  it("báo lỗi khi không dọn được đích thử", async () => {
    await expect(run("drop")).rejects.toThrow();
  });
});
