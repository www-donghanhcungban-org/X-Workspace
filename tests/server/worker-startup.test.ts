import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  shouldValidate: vi.fn(() => true),
  config: { RUN_WORKERS: "true" },
  start: vi.fn(),
  error: vi.fn(),
  install: vi.fn(),
}));
vi.mock("@/src/config/env", () => ({
  processEnv: () => ({}),
  shouldValidateAtStartup: mocks.shouldValidate,
  loadEnvOrExit: () => mocks.config,
}));
vi.mock("@/src/log/process", () => ({
  installProcessHandlers: mocks.install,
  defaultLogger: () => ({ error: mocks.error }),
}));
vi.mock("@/src/jobs/start", () => ({ startWorkers: mocks.start }));
vi.mock("@/src/server/shutdown", () => ({
  createShutdown: () => ({ trigger: vi.fn() }),
}));

import { register } from "@/instrumentation";

afterEach(() => {
  vi.restoreAllMocks();
  mocks.start.mockReset();
  mocks.shouldValidate.mockReturnValue(true);
  mocks.config.RUN_WORKERS = "true";
});

describe("khởi động worker", () => {
  it("worker lỗi thì startup thất bại và không đưa lỗi gốc ra ngoài", async () => {
    mocks.start.mockRejectedValueOnce(new Error("secret-example"));
    await expect(register()).rejects.toThrow("Không khởi động được worker nền");
    expect(mocks.error).toHaveBeenCalled();
  });
  it("worker được chủ động tắt thì vẫn khởi động web", async () => {
    mocks.config.RUN_WORKERS = "false";
    mocks.start.mockResolvedValueOnce(undefined);
    const once = vi.spyOn(process, "once").mockReturnValue(process);
    await expect(register()).resolves.toBeUndefined();
    expect(once).toHaveBeenCalledWith("SIGTERM", expect.any(Function));
  });
  it("build không khởi động worker", async () => {
    mocks.shouldValidate.mockReturnValueOnce(false);
    await register();
    expect(mocks.start).not.toHaveBeenCalled();
  });
});
