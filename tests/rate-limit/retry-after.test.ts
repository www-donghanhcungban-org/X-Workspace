import { describe, expect, it } from "vitest";

import { withStandardRetryAfter } from "@/src/server/retry-after";

describe("withStandardRetryAfter (BE-REL-006, RFC 6585 §4)", () => {
  it("thêm Retry-After chuẩn khi 429 có X-Retry-After", async () => {
    const res = new Response("too many", {
      status: 429,
      headers: { "X-Retry-After": "42" },
    });
    const out = await withStandardRetryAfter(res);
    expect(out.headers.get("Retry-After")).toBe("42");
    expect(out.status).toBe(429);
  });

  it("không ghi đè Retry-After đã có sẵn", async () => {
    const res = new Response("too many", {
      status: 429,
      headers: { "X-Retry-After": "42", "Retry-After": "7" },
    });
    const out = await withStandardRetryAfter(res);
    expect(out.headers.get("Retry-After")).toBe("7");
  });

  it("không đổi response khi không phải 429", async () => {
    const res = new Response("ok", {
      status: 200,
      headers: { "X-Retry-After": "42" },
    });
    const out = await withStandardRetryAfter(res);
    expect(out.headers.get("Retry-After")).toBeNull();
  });

  it("không đổi response 429 không có X-Retry-After", async () => {
    const res = new Response("too many", { status: 429 });
    const out = await withStandardRetryAfter(res);
    expect(out.headers.get("Retry-After")).toBeNull();
  });
});
