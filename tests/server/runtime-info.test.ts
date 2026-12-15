import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// SEC-LOG-002: "ở đâu" của request (IP, user-agent, mã yêu cầu) cho sự kiện bảo mật và audit trail đến từ MỘT hàm.
// Test này chạy hàm thật (các test khác mock `@/src/server/runtime`), nên đột biến kiểu tin `X-Forwarded-For` của
// client sẽ làm nó đỏ.
const hdr = vi.hoisted(() => ({ value: new Headers() as Headers | Error }));
const auditProvider = vi.hoisted(() => ({
  fn: undefined as undefined | (() => Promise<unknown>),
}));
vi.mock("next/headers", () => ({
  headers: async () => {
    if (hdr.value instanceof Error) throw hdr.value;
    return hdr.value;
  },
}));
vi.mock("next/navigation", () => ({ notFound: () => {}, redirect: () => {} }));
vi.mock("@/src/audit/record", () => ({
  setAuditContextProvider: (fn: () => Promise<unknown>) => {
    auditProvider.fn = fn;
  },
}));
vi.mock("@/src/auth/server", () => ({ getAuth: () => ({}) }));
vi.mock("@/src/server/container", () => ({ createContainer: () => ({}) }));

const { getContainer, requestSecurityInfo } =
  await import("@/src/server/runtime");

const ENV_KEYS =
  /^(DATABASE_URL|BETTER_AUTH_|APP_SECRET_KEY|CLIENT_IP_HEADER|AI_|AGENT_)/;
const saved = { ...process.env };
function setEnv(extra: Record<string, string | undefined>) {
  for (const k of Object.keys(process.env))
    if (ENV_KEYS.test(k)) delete process.env[k];
  Object.assign(process.env, {
    DATABASE_URL: "postgres://u:p@localhost:5432/db",
    BETTER_AUTH_SECRET: "x".repeat(40),
    BETTER_AUTH_URL: "http://localhost:3000",
    APP_SECRET_KEY: Buffer.alloc(32, 7).toString("base64"),
    ...extra,
  });
  for (const [k, v] of Object.entries(extra))
    if (v === undefined) delete process.env[k];
}

beforeEach(() => setEnv({}));
afterEach(() => {
  for (const k of Object.keys(process.env))
    if (ENV_KEYS.test(k)) delete process.env[k];
  Object.assign(process.env, saved);
});

describe("requestSecurityInfo", () => {
  it("không cấu hình CLIENT_IP_HEADER → bỏ X-Forwarded-For do client gửi, giữ UA và mã yêu cầu", async () => {
    hdr.value = new Headers({
      "x-forwarded-for": "198.51.100.66",
      "user-agent": "UA",
      "x-request-id": "r1",
    });
    expect(await requestSecurityInfo()).toEqual({
      sourceIp: null,
      userAgent: "UA",
      requestId: "r1",
    });
  });

  it("CLIENT_IP_HEADER đặt → chỉ lấy header đó, phần tử đầu, và bỏ qua X-Forwarded-For", async () => {
    setEnv({ CLIENT_IP_HEADER: "x-real-ip" });
    hdr.value = new Headers({
      "x-forwarded-for": "198.51.100.66",
      "x-real-ip": "203.0.113.7, 192.0.2.1",
    });
    expect((await requestSecurityInfo()).sourceIp).toBe("203.0.113.7");
  });

  it("cấu hình hỏng → vẫn giữ UA và mã yêu cầu, bỏ IP (thất bại đóng)", async () => {
    setEnv({ DATABASE_URL: undefined, CLIENT_IP_HEADER: "x-real-ip" });
    hdr.value = new Headers({
      "x-real-ip": "203.0.113.7",
      "user-agent": "UA",
      "x-request-id": "r2",
    });
    expect(await requestSecurityInfo()).toEqual({
      sourceIp: null,
      userAgent: "UA",
      requestId: "r2",
    });
  });

  it("ngoài phạm vi request (job nền) → null cả ba, không ném", async () => {
    hdr.value = new Error("outside request scope");
    expect(await requestSecurityInfo()).toEqual({
      sourceIp: null,
      userAgent: null,
      requestId: null,
    });
  });
});

describe("audit trail dùng cùng nguồn", () => {
  it("provider đăng ký ở getContainer trả cùng ba trường; ngoài request thì undefined", async () => {
    setEnv({ CLIENT_IP_HEADER: "x-real-ip" });
    getContainer();
    hdr.value = new Headers({
      "x-forwarded-for": "198.51.100.66",
      "x-real-ip": "203.0.113.7",
      "user-agent": "UA",
      "x-request-id": "r3",
    });
    expect(await auditProvider.fn!()).toEqual({
      sourceIp: "203.0.113.7",
      userAgent: "UA",
      requestId: "r3",
    });
    hdr.value = new Error("outside request scope");
    expect(await auditProvider.fn!()).toBeUndefined();
  });
});
