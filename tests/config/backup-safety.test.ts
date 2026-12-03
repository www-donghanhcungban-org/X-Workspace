import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function run(over: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "xw-backup-safety-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const old = join(dir, "db-20260101T000000Z.dump");
  writeFileSync(old, "du-lieu-cu");
  const result = spawnSync("bash", ["scripts/backup.sh"], {
    env: {
      ...process.env,
      DATABASE_URL: "postgresql://example.invalid/test",
      BACKUP_DIR: dir,
      BACKUP_ALERT_WEBHOOK: "",
      BLOB_DIR: "",
      PATH: `${bin}:${process.env.PATH}`,
      ...over,
    },
    encoding: "utf8",
  });
  return { result, old, dir };
}

describe("backup từ chối cấu hình nguy hiểm", () => {
  it.each(["0", "-1", "abc", "1000000", "01"])(
    "từ chối BACKUP_KEEP=%s và giữ bản cũ",
    (keep) => {
      const { result, old, dir } = run({ BACKUP_KEEP: keep });
      expect(result.status).not.toBe(0);
      expect(readFileSync(old, "utf8")).toBe("du-lieu-cu");
      expect(readFileSync(join(dir, "FAILED"), "utf8")).toContain(
        "BACKUP_KEEP",
      );
    },
  );
  it("BLOB_DIR được khai nhưng thiếu thì báo thất bại trước khi dump", () => {
    const { result, old, dir } = run({
      BLOB_DIR: join(tmpdir(), "xw-backup-khong-ton-tai-" + process.pid),
    });
    expect(result.status).not.toBe(0);
    expect(readFileSync(old, "utf8")).toBe("du-lieu-cu");
    expect(readFileSync(join(dir, "FAILED"), "utf8")).toContain("BLOB_DIR");
  });
});
