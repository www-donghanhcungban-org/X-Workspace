import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("AUD-DATA-013/014 · sao lưu theo bộ", () => {
  let root: string, backup: string, blobs: string;
  const run = (stamp: string, env: Record<string, string | undefined> = {}) =>
    spawnSync("bash", ["scripts/backup.sh"], {
      encoding: "utf8",
      env: {
        NODE_ENV: "test",
        PATH: root + ":" + process.env.PATH,
        DATABASE_URL: "test",
        BACKUP_DIR: backup,
        BLOB_DIR: blobs,
        STAMP: stamp,
        BACKUP_KEEP: "1",
        ...env,
      },
    });
  const first = "20261228T010000Z",
    second = "20261228T020000Z",
    third = "20261228T030000Z";
  const snapshot = () =>
    readdirSync(backup)
      .filter((x) => x !== "FAILED")
      .map((x) => [x, readFileSync(join(backup, x), "base64")]);
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "xw-backup-"));
    backup = join(root, "backups");
    blobs = join(root, "blob data");
    mkdirSync(blobs);
    writeFileSync(join(blobs, "a"), "blob");
    const fake = (name: string, body: string) =>
      writeFileSync(join(root, name), "#!/bin/bash\n" + body + "\n", {
        mode: 0o700,
      });
    fake("date", 'echo "$STAMP"');
    fake("pg_dump", 'echo "$STAMP" > "${2#--file=}"');
    fake("pg_restore", 'test "$1" = --list && test -s "$2" && test -z "$FAIL"');
    expect(run(first).status).toBe(0);
  });
  afterEach(() => rmSync(root, { force: true, recursive: true }));
  it.each([
    { BACKUP_KEEP: "0" },
    { BACKUP_KEEP: "-1" },
    { BACKUP_KEEP: "1+1" },
    { BACKUP_KEEP: "08" },
    { BLOB_DIR: "missing" },
    { FAIL: "yes" },
    { STAMP: first },
  ])("giữ nguyên bản cũ khi lỗi %j", (env) => {
    const before = snapshot();
    expect(run(second, env).status).not.toBe(0);
    expect(existsSync(join(backup, "FAILED"))).toBe(true);
    expect(snapshot()).toEqual(before);
  });
  it("không nén chính thư mục sao lưu", () => {
    const before = snapshot();
    expect(run(second, { BLOB_DIR: root }).status).not.toBe(0);
    expect(snapshot()).toEqual(before);
  });
  it("không xoay khi tạo bảng băm thất bại", () => {
    const before = snapshot();
    writeFileSync(join(root, "sha256sum"), "#!/bin/bash\nexit 1\n", {
      mode: 0o700,
    });
    expect(run(second).status).not.toBe(0);
    expect(existsSync(join(backup, "FAILED"))).toBe(true);
    expect(snapshot()).toEqual(before);
  });
  it("xoay đủ bộ, đối chiếu băm và nội dung tệp", () => {
    expect(run(second, { BACKUP_KEEP: "2" }).status).toBe(0);
    expect(
      readdirSync(backup).filter((x) => x.startsWith("SHA256SUMS-")),
    ).toHaveLength(2);
    expect(run(third).status).toBe(0);
    expect(
      readdirSync(backup)
        .filter((x) => !x.startsWith("."))
        .sort(),
    ).toEqual([
      "SHA256SUMS-" + third,
      "blobs-" + third + ".tgz",
      "db-" + third + ".dump",
    ]);
    expect(
      spawnSync("sha256sum", ["-c", "SHA256SUMS-" + third], { cwd: backup })
        .status,
    ).toBe(0);
    expect(
      spawnSync(
        "tar",
        ["xOf", join(backup, "blobs-" + third + ".tgz"), "blob data/a"],
        { encoding: "utf8" },
      ).stdout,
    ).toBe("blob");
  });
  it("chỉ sao lưu DB khi không khai kho tệp", () => {
    const original = snapshot();
    expect(run(second, { BLOB_DIR: "" }).status).toBe(0);
    expect(snapshot()).toEqual(expect.arrayContaining(original));
    expect(
      readFileSync(join(backup, "SHA256SUMS-" + second), "utf8"),
    ).not.toContain("blobs-");
  });
});
