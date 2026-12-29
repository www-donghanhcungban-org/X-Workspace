import { request } from "node:http";

import { expect, test } from "@playwright/test";

const path = "/api/webhooks/socialapi/00000000-0000-4000-8000-000000000001";

test("AUD-SEC-002: trả 413 ngay khi quá 256 KiB dù bên gửi chưa kết thúc", async ({
  baseURL,
}) => {
  const response = await new Promise<import("node:http").IncomingMessage>(
    (resolve, reject) => {
      const req = request(new URL(path, baseURL), { method: "POST" }, resolve);
      req.on("error", reject);
      req.setTimeout(5000, () =>
        req.destroy(new Error("Chưa trả 413 trước EOF")),
      );
      req.write(Buffer.alloc(256 * 1024 + 1));
      // Cố ý không gọi end. Giải phóng socket sau khi nhận được phản hồi.
      req.on("response", (res) => {
        res.resume();
        res.on("end", () => req.destroy());
      });
    },
  );
  expect(response.statusCode).toBe(413);
  expect(response.headers["cache-control"]).toContain("no-store");
  expect(response.headers["x-content-type-options"]).toBe("nosniff");
});

test("webhook từ trình duyệt khác nguồn bị từ chối trước khi xử lý", async ({
  request,
}) => {
  const response = await request.post(path, {
    headers: { "Sec-Fetch-Site": "cross-site" },
    data: "x",
  });
  expect(response.status()).toBe(403);
  expect(response.headers()["cache-control"]).toContain("no-store");
});
