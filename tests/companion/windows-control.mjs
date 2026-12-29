// Chạy trực tiếp bằng Node trên Windows hoặc qua Vitest trên Linux.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import {
  existsSync,
  readdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { claimInstance, instanceAddress } from "../../companion/instance.ts";

if (process.send) {
  const release = await claimInstance(
    instanceAddress(process.argv[2], "win32"),
    () => process.send("show"),
  );
  process.send(release ? "owner" : "sent");
  if (release) process.on("disconnect", release);
  else process.disconnect();
} else {
  const home = mkdtempSync(join(tmpdir(), "xw-win-"));
  const other = mkdtempSync(join(tmpdir(), "xw-win-"));
  const address = instanceAddress(home, "win32");
  const children = [];
  let shown = 0;
  let releaseOther;
  try {
    assert.equal(address, join(home, "control.windows"));
    releaseOther = await claimInstance(instanceAddress(other, "win32"), () =>
      assert.fail("sai hồ sơ"),
    );
    assert.ok(releaseOther);
    // Chủ thoát sau khi nhận khóa nhưng trước lượt đọc yêu cầu đầu tiên.
    const old = await claimInstance(address, () => assert.fail("chủ đã thoát"));
    const pending = claimInstance(address, () =>
      assert.fail("phát lại yêu cầu cũ"),
    );
    const inbox = address + ".requests";
    for (
      let i = 0;
      i < 50 && !readdirSync(inbox).some((name) => name.endsWith(".show"));
      i++
    )
      await delay(2);
    assert.ok(readdirSync(inbox).some((name) => name.endsWith(".show")));
    old();
    const replacement = await pending;
    assert.ok(replacement, "phải lấy lại khóa khi chủ chưa nhận yêu cầu");
    await delay(300);
    replacement();
    assert.ok(!readdirSync(inbox).some((name) => name.endsWith(".show")));
    const claims = Array.from({ length: 4 }, () => {
      const child = fork(new URL(import.meta.url), [home]);
      children.push(child);
      child.on("message", (value) => {
        if (value === "show") shown++;
      });
      return once(child, "message", { signal: AbortSignal.timeout(10000) });
    });
    const replies = (await Promise.all(claims)).map(([value]) => value);
    assert.deepEqual(replies.slice().sort(), ["owner", "sent", "sent", "sent"]);
    const ignored = join(address + ".requests", "manual.show");
    writeFileSync(ignored, "không phải yêu cầu");
    for (let i = 0; i < 100 && shown < 3; i++) await delay(50);
    assert.equal(shown, 3);
    assert.ok(existsSync(ignored));
    const owner = children[replies.indexOf("owner")];
    const exit = once(owner, "exit");
    owner.kill("SIGKILL");
    await exit;
    const next = await claimInstance(address, () => {});
    assert.ok(next);
    next();
    console.log(
      "OK: 1 chủ, 3 yêu cầu, 2 hồ sơ tách biệt, lấy lại khoá sau khi dừng đột ngột",
    );
  } finally {
    releaseOther?.();
    await Promise.all(
      children.map(async (child) => {
        if (child.exitCode !== null || child.signalCode !== null) return;
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }),
    );
    for (const dir of [home, other])
      rmSync(dir, { recursive: true, force: true });
  }
}
