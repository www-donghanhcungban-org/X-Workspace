import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { loadEnv } from "@/src/config/env";
import { errorLabel } from "@/src/actions/labels";
import { createContainer } from "@/src/server/container";

const env = (extra: Record<string, string> = {}) =>
  loadEnv({
    ...extra,
    DATABASE_URL: "postgres://u:p@localhost:5432/db",
    BETTER_AUTH_SECRET: "x".repeat(40),
    BETTER_AUTH_URL: "http://localhost:3000",
    APP_SECRET_KEY: randomBytes(32).toString("base64"),
  });

describe("createContainer", () => {
  it("dựng đủ dịch vụ mà không nối DB ngay (pool nối lười)", async () => {
    const c = createContainer(env());
    expect(Object.keys(c.services).sort()).toEqual([
      "accountRights",
      "accounts",
      "actions",
      "ai",
      "aiDrafts",
      "answers",
      "connections",
      "coverage",
      "drafts",
      "erasure",
      "evidence",
      "inbox",
      "knowledge",
      "modules",
      "posts",
      "replyContext",
      "retailImport",
      "retailStores",
      "retention",
      "search",
      "tasks",
      "telegramWebhook",
      "threads",
      "webhooks",
      "workspaces",
    ]);
    await c.close();
  });

  it("F-011/AC-06: cho giao diện biết trạng thái proxy; lỗi do proxy có lời giải thích riêng", async () => {
    for (const [extra, mode] of [
      [{}, "blocked"],
      [{ SOCIAL_PROXY_URL: "http://vpn:8888" }, "proxy"],
      [{ SOCIAL_PROXY_ENABLED: "false" }, "direct"],
    ] as const) {
      const c = createContainer(env(extra));
      expect(c.socialEgress).toBe(mode);
      await c.close();
    }
    for (const code of ["client.proxy_required", "client.proxy_unavailable"])
      expect(errorLabel(code)).toMatch(/chưa được gửi.*proxy/);
  });

  it("resolveProvider dựng đúng provider theo id; id lạ trả undefined", async () => {
    const c = createContainer(env());
    expect(c.resolveProvider("demo", "bất-kỳ")?.id).toBe("demo");
    expect(c.resolveProvider("socialapi", "sk-key")?.id).toBe("socialapi");
    expect(c.resolveProvider("khong-co", "k")).toBeUndefined();
    await c.close();
  });

  it("registry liệt kê demo và socialapi để kiểm kết nối hợp lệ", async () => {
    const c = createContainer(env());
    expect(c.registry.list().map((p) => p.id)).toEqual(["demo", "socialapi"]);
    await c.close();
  });

  it("RUN_WORKERS mặc định true, hiểu được false", () => {
    expect(env().RUN_WORKERS).toBe("true");
    expect(
      loadEnv({
        DATABASE_URL: "postgres://u:p@localhost:5432/db",
        BETTER_AUTH_SECRET: "x".repeat(40),
        BETTER_AUTH_URL: "http://localhost:3000",
        APP_SECRET_KEY: randomBytes(32).toString("base64"),
        RUN_WORKERS: "false",
      }).RUN_WORKERS,
    ).toBe("false");
  });
});
