import { pathToFileURL } from "node:url";

/**
 * Chạy bằng node --env-file=.env scripts/telegram-webhook.mjs [--apply].
 * Mặc định chỉ kiểm getMe/getWebhookInfo; --apply mới đăng ký webhook.
 * Không in token, secret, raw response hoặc URL đang cấu hình ở bên ngoài.
 * @param {Record<string, string | undefined>} cfg
 * @param {{apply?: boolean, fetchImpl?: typeof fetch}} options
 */
export async function configureTelegramWebhook(
  cfg,
  { apply = false, fetchImpl = fetch } = {},
) {
  const token = cfg.TELEGRAM_BOT_TOKEN ?? "";
  const botId = cfg.TELEGRAM_BOT_ID ?? "";
  const secret = cfg.TELEGRAM_WEBHOOK_SECRET ?? "";
  let endpoint;
  try {
    const base = new URL(cfg.BETTER_AUTH_URL ?? "");
    if (
      base.protocol !== "https:" ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    )
      throw new Error();
    endpoint = new URL("/api/webhooks/telegram", base).href;
  } catch {
    throw new Error(
      "BETTER_AUTH_URL phải là HTTPS công khai, không chứa thông tin xác thực.",
    );
  }
  if (
    !/^[1-9]\d{0,19}:[A-Za-z0-9_-]{20,}$/.test(token) ||
    token.split(":")[0] !== botId
  )
    throw new Error(
      "TELEGRAM_BOT_TOKEN và TELEGRAM_BOT_ID không hợp lệ hoặc không khớp.",
    );
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(secret))
    throw new Error("TELEGRAM_WEBHOOK_SECRET không hợp lệ.");
  if (apply && cfg.AGENT_TASKS_ENABLED !== "true")
    throw new Error(
      "Bật AGENT_TASKS_ENABLED sau khi cấu hình runtime trước khi đăng ký webhook.",
    );

  async function call(method, body) {
    try {
      const r = await fetchImpl(
        `https://api.telegram.org/bot${token}/${method}`,
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(15_000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body ?? {}),
        },
      );
      if (!r.ok || !r.body) throw new Error();
      const reader = r.body.getReader();
      const chunks = [];
      let length = 0;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          length += chunk.value.byteLength;
          if (length > 65_536) throw new Error();
          chunks.push(Buffer.from(chunk.value));
        }
      } finally {
        // Cleanup không được giữ lời gọi chờ vô hạn hoặc ghi lỗi gốc có token trong URL.
        void reader
          .cancel()
          .catch(() =>
            process.stderr.write("telegram.setup_stream_cleanup_failed\n"),
          );
        reader.releaseLock();
      }
      const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (data.ok !== true) throw new Error();
      return data.result;
    } catch {
      throw new Error(
        `Telegram ${method} chưa được xác nhận; không tự thử lại.`,
      );
    }
  }
  const me = await call("getMe");
  if (
    !me ||
    me.is_bot !== true ||
    !Number.isSafeInteger(me.id) ||
    String(me.id) !== botId
  )
    throw new Error("getMe trả về bot khác cấu hình; chưa thay đổi webhook.");
  if (apply) {
    const saved = await call("setWebhook", {
      url: endpoint,
      secret_token: secret,
      allowed_updates: ["message"],
      drop_pending_updates: false,
    });
    if (saved !== true) throw new Error("Chưa xác nhận đăng ký webhook.");
  }
  const info = await call("getWebhookInfo");
  if (
    !info ||
    typeof info.url !== "string" ||
    !Number.isSafeInteger(info.pending_update_count)
  )
    throw new Error("Phản hồi kiểm webhook không đúng hợp đồng.");
  return {
    verifiedBotId: botId,
    webhookMatches: info.url === endpoint,
    pendingUpdates: info.pending_update_count,
    applied: apply,
  };
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  if (process.argv.slice(2).some((arg) => arg !== "--apply")) {
    process.stderr.write(
      "Cách dùng: node --env-file=.env scripts/telegram-webhook.mjs [--apply]\n",
    );
    process.exitCode = 1;
  } else {
    try {
      // Cùng luật đường ra với ứng dụng (F-011): bắt buộc proxy, trừ khi đã tắt.
      const { createSocialEgress } =
        await import("../src/security/social-fetch.ts");
      const egress = createSocialEgress({
        SOCIAL_PROXY_ENABLED:
          process.env.SOCIAL_PROXY_ENABLED?.trim() === "false"
            ? "false"
            : "true",
        SOCIAL_PROXY_URL: process.env.SOCIAL_PROXY_URL?.trim() || undefined,
      });
      if (egress.mode === "blocked")
        throw new Error(
          "Chưa có SOCIAL_PROXY_URL nên không gọi Telegram. Đặt proxy, hoặc SOCIAL_PROXY_ENABLED=false để nối thẳng.",
        );
      const result = await configureTelegramWebhook(process.env, {
        apply: process.argv.includes("--apply"),
        fetchImpl: egress.fetch,
      });
      process.stdout.write(`${JSON.stringify(result)}\n`);
      if (!result.webhookMatches) process.exitCode = 1;
    } catch (e) {
      process.stderr.write(
        `${e instanceof Error ? e.message : "Không xác nhận được webhook."}\n`,
      );
      process.exitCode = 1;
    }
  }
}
