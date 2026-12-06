import { describe, expect, it, vi } from "vitest";

import { configureTelegramWebhook } from "../../scripts/telegram-webhook.mjs";

const config = () => ({
  BETTER_AUTH_URL: "https://workspace.example.test",
  AGENT_TASKS_ENABLED: "true",
  TELEGRAM_BOT_ID: "123",
  TELEGRAM_BOT_TOKEN: "123:" + "a".repeat(32),
  TELEGRAM_WEBHOOK_SECRET: "s".repeat(40),
});
const response = (result: unknown) => Response.json({ ok: true, result });

describe("operator Telegram webhook setup", () => {
  it("mặc định chỉ đọc; apply xác minh getMe trước, không bỏ pending updates", async () => {
    const requests: { method: string; body: unknown }[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (url, init) => {
      const method = String(url).split("/").at(-1)!;
      requests.push({ method, body: JSON.parse(String(init?.body)) });
      if (method === "getMe") return response({ id: 123, is_bot: true });
      if (method === "setWebhook") return response(true);
      return response({
        url: "https://workspace.example.test/api/webhooks/telegram",
        pending_update_count: 2,
      });
    });
    expect(await configureTelegramWebhook(config(), { fetchImpl })).toEqual({
      verifiedBotId: "123",
      webhookMatches: true,
      pendingUpdates: 2,
      applied: false,
    });
    expect(requests.map((r) => r.method)).toEqual(["getMe", "getWebhookInfo"]);
    requests.length = 0;
    await configureTelegramWebhook(config(), { fetchImpl, apply: true });
    expect(requests.map((r) => r.method)).toEqual([
      "getMe",
      "setWebhook",
      "getWebhookInfo",
    ]);
    expect(requests[1]!.body).toMatchObject({
      drop_pending_updates: false,
      allowed_updates: ["message"],
      secret_token: config().TELEGRAM_WEBHOOK_SECRET,
    });
  });

  it("wrong bot hoặc feature tắt không thay webhook", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      response({ id: 456, is_bot: true }),
    );
    await expect(
      configureTelegramWebhook(config(), { fetchImpl, apply: true }),
    ).rejects.toThrow(/bot khác/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    fetchImpl.mockClear();
    await expect(
      configureTelegramWebhook(
        { ...config(), AGENT_TASKS_ENABLED: "false" },
        { fetchImpl, apply: true },
      ),
    ).rejects.toThrow(/AGENT_TASKS_ENABLED/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("lỗi chứa token từ transport không bị in hoặc tự retry", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new Error(config().TELEGRAM_BOT_TOKEN);
    });
    await expect(
      configureTelegramWebhook(config(), { fetchImpl }),
    ).rejects.toThrow("Telegram getMe chưa được xác nhận; không tự thử lại.");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("cleanup reject có diagnostic tĩnh; cancel treo không giữ setup hoặc tạo HTTP retry", async () => {
    const stderr = vi
      .spyOn(process.stderr, "write")
      .mockImplementation(() => true);
    try {
      for (const mode of ["reject", "hang"] as const) {
        const cancel = vi.fn(() =>
          mode === "reject"
            ? Promise.reject(
                new Error(
                  `https://api.telegram.org/bot${config().TELEGRAM_BOT_TOKEN}/getMe: private body`,
                ),
              )
            : new Promise<void>(() => undefined),
        );
        const fetchImpl = vi.fn<typeof fetch>(
          async () =>
            new Response(
              new ReadableStream<Uint8Array>({
                start(controller) {
                  controller.enqueue(new Uint8Array(65_537));
                },
                cancel,
              }),
            ),
        );
        await expect(
          configureTelegramWebhook(config(), { fetchImpl }),
        ).rejects.toThrow(
          "Telegram getMe chưa được xác nhận; không tự thử lại.",
        );
        await Promise.resolve();
        expect(cancel).toHaveBeenCalledTimes(1);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
      }
      expect(stderr.mock.calls).toEqual([
        ["telegram.setup_stream_cleanup_failed\n"],
      ]);
      expect(JSON.stringify(stderr.mock.calls)).not.toContain(
        config().TELEGRAM_BOT_TOKEN,
      );
    } finally {
      stderr.mockRestore();
    }
  }, 1_000);
});
