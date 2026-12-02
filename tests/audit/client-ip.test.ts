import { describe, expect, it } from "vitest";

import { trustedClientIp } from "@/src/http/client-ip";

describe("IP từ proxy tin cậy", () => {
  const headers = new Headers({
    "x-forwarded-for": "203.0.113.8, 10.0.0.1",
    "x-real-ip": "198.51.100.7",
  });

  it("không dùng header do client gửi khi chưa cấu hình", () => {
    expect(trustedClientIp(headers, undefined)).toBeNull();
  });

  it("chỉ dùng header đã cấu hình và xử lý giá trị trống", () => {
    expect(trustedClientIp(headers, "x-real-ip")).toBe("198.51.100.7");
    expect(trustedClientIp(headers, "x-forwarded-for")).toBe("203.0.113.8");
    expect(trustedClientIp(headers, "missing")).toBeNull();
    expect(
      trustedClientIp(new Headers({ "x-real-ip": " , 10.0.0.1" }), "x-real-ip"),
    ).toBeNull();
  });
});
