import { createServer } from "node:http";
import { expect, it, vi } from "vitest";
import { stopOnSigterm } from "../src/server.ts";

it("bỏ qua SIGTERM khi đang đóng pool", () => {
  const server = createServer();
  const destroy = vi.fn(() => new Promise<void>(() => {}));
  const close = vi.spyOn(server, "close").mockImplementation((done) => {
    done?.();
    return server;
  });
  const before = new Set(process.listeners("SIGTERM"));
  vi.useFakeTimers();
  stopOnSigterm(server, { destroy });
  const handler = process.listeners("SIGTERM").find((fn) => !before.has(fn));
  try {
    if (!handler) throw new Error("thiếu handler");
    handler("SIGTERM");
    handler("SIGTERM");
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
  } finally {
    if (handler) process.off("SIGTERM", handler);
    vi.useRealTimers();
    close.mockRestore();
  }
});
