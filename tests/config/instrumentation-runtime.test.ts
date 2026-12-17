import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { register } from "@/instrumentation";

const startup = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/src/server/instrumentation-node", () => ({ register: startup }));

describe("điểm vào instrumentation", () => {
  it.each(["edge", "node"])("chọn đúng tệp cho %s", (target) => {
    const output = execFileSync(
      process.execPath,
      [
        ...(target === "edge" ? ["--conditions=edge-light"] : []),
        "--input-type=module",
        "-e",
        'console.log(import.meta.resolve("#startup"))',
      ],
      { encoding: "utf8" },
    );
    expect(output.trim()).toBe(
      pathToFileURL(`src/server/instrumentation-${target}.ts`).href,
    );
  });

  it("chờ khởi động Node và chuyển tiếp lỗi", async () => {
    startup.mockRejectedValueOnce(new Error("startup failed"));
    await expect(register()).rejects.toThrow("startup failed");
    expect(startup).toHaveBeenCalledOnce();
  });
});
