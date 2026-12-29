import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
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
    const lock = address + ".recover";
    try {
      writeFileSync(address, "");
      mkdirSync(lock);
      await expect(claimInstance(address, vi.fn())).rejects.toThrow(
        "Không thể dọn socket",
      );
      expect(existsSync(lock)).toBe(true);
      expect(existsSync(address)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
