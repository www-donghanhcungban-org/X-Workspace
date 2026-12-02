import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  clientIpHeader: undefined as string | undefined,
  logSecurityEvent: vi.fn(),
}));
vi.mock("@/src/config/env", () => ({
  processEnv: () => ({}),
  loadEnv: () => ({ CLIENT_IP_HEADER: mock.clientIpHeader }),
}));
vi.mock("@/src/server/runtime", () => ({
  getContainer: () => ({
    services: {
      webhooks: {
        handle: async () => ({ status: 401, body: { status: "unauthorized" } }),
      },
    },
  }),
}));
vi.mock("@/src/log/security-events", () => ({
  logSecurityEvent: mock.logSecurityEvent,
}));
vi.mock("@/src/log/process", () => ({ defaultLogger: () => ({}) }));
vi.mock("@/src/observability/instrument", () => ({
  timed: (_method: string, _path: string, handler: unknown) => handler,
}));

import { POST } from "@/app/api/webhooks/socialapi/[connectionId]/route";

describe("IP của webhook bị từ chối", () => {
  beforeEach(() => {
    mock.clientIpHeader = undefined;
    mock.logSecurityEvent.mockClear();
  });

  async function send() {
    return POST(
      new Request("http://localhost/api/webhooks/socialapi/conn", {
        method: "POST",
        headers: {
          "x-forwarded-for": "203.0.113.8",
          "x-real-ip": "198.51.100.7",
        },
        body: "{}",
      }),
      { params: Promise.resolve({ connectionId: "conn" }) },
    );
  }

  it("không ghi IP khi chưa cấu hình header", async () => {
    expect((await send()).status).toBe(401);
    expect(mock.logSecurityEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ sourceIp: null }),
    );
  });

  it("ghi IP từ header được cấu hình", async () => {
    mock.clientIpHeader = "x-real-ip";
    expect((await send()).status).toBe(401);
    expect(mock.logSecurityEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ sourceIp: "198.51.100.7" }),
    );
  });
});
