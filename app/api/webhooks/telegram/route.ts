import { handleError } from "@/src/http/errors";
import { defaultLogger } from "@/src/log/process";
import { timed } from "@/src/observability/instrument";
import { getContainer } from "@/src/server/runtime";
import {
  MAX_TELEGRAM_WEBHOOK_BYTES,
  TELEGRAM_SECRET_HEADER,
  TELEGRAM_WEBHOOK_READ_TIMEOUT_MS,
} from "@/src/tasks/telegram";

export const POST = timed("POST", "/api/webhooks/telegram", handle);

type BodyResult = { rawBody: Buffer } | { status: number; body: object };

/** Không tin Content-Length; chặn cả stream chậm và stream vượt trần thực. */
async function readBody(req: Request): Promise<BodyResult> {
  const declared = req.headers.get("content-length");
  if (declared !== null && !/^[0-9]+$/.test(declared))
    return { status: 400, body: { status: "invalid" } };
  if (declared !== null && Number(declared) > MAX_TELEGRAM_WEBHOOK_BYTES) {
    void req.body
      ?.cancel()
      .catch(() =>
        defaultLogger().warn("telegram.webhook_stream_cleanup_failed"),
      );
    return { status: 413, body: { status: "too_large" } };
  }
  const reader = req.body?.getReader();
  if (!reader) return { rawBody: Buffer.alloc(0) };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<BodyResult>((resolve) => {
    timer = setTimeout(() => {
      resolve({ status: 408, body: { status: "timeout" } });
      void reader
        .cancel()
        .catch(() =>
          defaultLogger().warn("telegram.webhook_stream_cleanup_failed"),
        );
    }, TELEGRAM_WEBHOOK_READ_TIMEOUT_MS);
  });
  const read = async (): Promise<BodyResult> => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return { rawBody: Buffer.concat(chunks) };
        size += value.byteLength;
        if (size > MAX_TELEGRAM_WEBHOOK_BYTES) {
          void reader
            .cancel()
            .catch(() =>
              defaultLogger().warn("telegram.webhook_stream_cleanup_failed"),
            );
          return { status: 413, body: { status: "too_large" } };
        }
        chunks.push(value);
      }
    } catch {
      return { status: 400, body: { status: "invalid" } };
    } finally {
      reader.releaseLock();
    }
  };
  try {
    return await Promise.race([read(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

async function handle(req: Request) {
  try {
    const webhook = getContainer().services.telegramWebhook;
    const secretHeader = req.headers.get(TELEGRAM_SECRET_HEADER);
    const denied = webhook.preflight(secretHeader);
    if (denied) return Response.json(denied.body, { status: denied.status });
    const input = await readBody(req);
    if ("status" in input)
      return Response.json(input.body, { status: input.status });
    const { status, body } = await webhook.handle({
      rawBody: input.rawBody,
      secretHeader,
    });
    return Response.json(body, { status });
  } catch {
    // Lỗi DB có thể chứa SQL/params gồm nonce hoặc prompt: chỉ log mã tĩnh.
    const { status, body } = handleError(new Error("telegram.webhook_failed"), {
      log: defaultLogger(),
      requestId: crypto.randomUUID(),
    });
    return Response.json(body, { status });
  }
}
