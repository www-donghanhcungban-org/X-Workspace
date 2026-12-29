import { isCrossSiteMutation } from "@/src/security/csrf";
import { newNonce, securityHeaders } from "@/src/security/headers";
import { handleError } from "@/src/http/errors";
import { trustedClientIp } from "@/src/http/client-ip";
import { loadEnv, processEnv } from "@/src/config/env";
import { MAX_WEBHOOK_BYTES } from "@/src/inbox/webhook";
import { defaultLogger } from "@/src/log/process";
import { logSecurityEvent } from "@/src/log/security-events";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER } from "@/src/providers/socialapi";
import { timed } from "@/src/observability/instrument";
import { getContainer } from "@/src/server/runtime";

/**
 * Webhook SocialAPI cho một kết nối. Không dùng phiên đăng nhập: xác thực bằng chữ ký HMAC (xem
 * `src/inbox/webhook.ts`). Phải đọc BYTE THÔ vì chữ ký tính trên thân gốc, không phải JSON đã dựng lại.
 */
export const POST = timed(
  "POST",
  "/api/webhooks/socialapi/[connectionId]",
  async (req: Request, ctx: { params: Promise<{ connectionId: string }> }) => {
    // Route nhận luồng trực tiếp, không qua bước đệm của Next Proxy.
    const response = isCrossSiteMutation(req.method, req.headers)
      ? new Response("Forbidden", { status: 403 })
      : await handle(req, ctx);
    const headers = securityHeaders({
      nonce: newNonce(),
      dev: processEnv().NODE_ENV !== "production",
    });
    for (const [key, value] of Object.entries(headers))
      response.headers.set(key, value);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  },
);

/** Đếm byte khi đọc, kể cả khi thiếu Content-Length. Giữ nguyên byte ký. */
async function readRawBody(req: Request): Promise<Buffer | null> {
  const reader = req.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  try {
    let body = Buffer.alloc(0);
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return body.subarray(0, size);
      if (value.byteLength > MAX_WEBHOOK_BYTES - size) {
        void reader
          .cancel()
          .catch(() =>
            defaultLogger().warn("socialapi.webhook_stream_cleanup_failed"),
          );
        return null;
      }
      if (size + value.byteLength > body.length) {
        const capacity = Math.max(size + value.byteLength, body.length * 2);
        const next = Buffer.alloc(Math.min(capacity, MAX_WEBHOOK_BYTES));
        body.copy(next);
        body = next;
      }
      body.set(value, size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

async function handle(
  req: Request,
  ctx: { params: Promise<{ connectionId: string }> },
) {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_WEBHOOK_BYTES)
    return Response.json({ status: "too_large" }, { status: 413 });

  try {
    const { connectionId } = await ctx.params;
    const rawBody = await readRawBody(req);
    if (rawBody === null)
      return Response.json({ status: "too_large" }, { status: 413 });
    const { status, body } = await getContainer().services.webhooks.handle({
      connectionId,
      rawBody,
      timestamp: req.headers.get(TIMESTAMP_HEADER),
      signature: req.headers.get(SIGNATURE_HEADER),
    });
    if (status === 401)
      logSecurityEvent(defaultLogger(), {
        event: "webhook.signature_invalid",
        outcome: "denied",
        targetType: "connection",
        sourceIp: trustedClientIp(
          req.headers,
          loadEnv(processEnv()).CLIENT_IP_HEADER,
        ),
        userAgent: req.headers.get("user-agent"),
        requestId: crypto.randomUUID(),
      });
    return Response.json(body, { status });
  } catch (error) {
    // Lỗi CSDL/bất ngờ: 500 chung để SocialAPI thử lại theo lịch của họ (tối đa 10 lần).
    const { status, body } = handleError(error, {
      log: defaultLogger(),
      requestId: crypto.randomUUID(),
    });
    return Response.json(body, { status });
  }
}
