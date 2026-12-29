import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { claimInstance, instanceAddress } from "../../companion/instance";

it("AUD-CODE-040/056 hai lượt cùng dọn socket cũ vẫn chỉ có một chủ nhận lệnh", async () => {
  const dir = mkdtempSync(join(tmpdir(), "xw-stale-"));
  const address = instanceAddress(dir);
  const show = vi.fn();
  const releases: Array<() => void> = [];
  try {
    if (process.platform !== "win32") writeFileSync(address, "");
    const acquire = async () => {
      const release = await claimInstance(address, show);
      if (release) releases.push(release);
      return release;
    };
    await Promise.all([acquire(), acquire(), acquire()]);
    expect(releases).toHaveLength(1);
    expect(await acquire()).toBeNull();
    await vi.waitFor(() => expect(show).toHaveBeenCalledTimes(3));
  } finally {
    for (const release of releases) release();
    rmSync(dir, { recursive: true, force: true });
  }
});

it.runIf(process.platform !== "win32")(
  "AUD-CODE-056 không chiếm khoá khi một lượt khác đang dọn",
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "xw-locked-"));
    const address = instanceAddress(dir);
    const lock = address + ".lock";
    const owner = new DatabaseSync(lock);
    try {
      writeFileSync(address, "");
      owner.exec("BEGIN IMMEDIATE");
      await expect(claimInstance(address, vi.fn())).rejects.toThrow(
        "Không thể dọn socket",
      );
      expect(existsSync(lock)).toBe(true);
      expect(existsSync(address)).toBe(true);
    } finally {
      owner.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

it.runIf(process.platform !== "win32")(
  "AUD-CODE-084/085 chờ trước bind và lấy lại khóa khi chủ bị dừng đột ngột",
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "xw-bind-"));
    const address = instanceAddress(dir);
    const child = spawn(
      process.execPath,
      [
        "-e",
        `
      const db = new (require("node:sqlite").DatabaseSync)(process.argv[1] + ".lock");
      db.exec("BEGIN IMMEDIATE");
      process.stdout.write("ready");
      setInterval(() => {}, 1000);
    `,
        address,
      ],
      { stdio: ["ignore", "pipe", "inherit"] },
    );
    const exit = once(child, "exit");
    let pending: ReturnType<typeof claimInstance> | undefined;
    try {
      await once(child.stdout, "data");
      pending = claimInstance(address, vi.fn());
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(existsSync(address)).toBe(false);
      child.kill("SIGKILL");
      await exit;
      expect(await pending).toBeTypeOf("function");
    } finally {
      if (!child.killed) child.kill("SIGKILL");
      await exit;
      (await pending)?.();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

it("AUD-CODE-049 một chủ, hai hồ sơ độc lập và tự nhả khoá sau khi chủ bị dừng", async () => {
  const child = spawn(
    process.execPath,
    ["tests/companion/windows-control.mjs"],
    {
      stdio: ["ignore", "ignore", "inherit"],
      timeout: 15000,
    },
  );
  const [code] = await once(child, "exit");
  expect(code).toBe(0);
}, 20000);
