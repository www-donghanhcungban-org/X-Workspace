import { SocialProxyError } from "../security/social-fetch";
import { createHash, timingSafeEqual } from "node:crypto";

import { defaultLogger } from "../log/process";
import {
  AgentTransportError,
  TASK_PROMPT_MAX,
  TELEGRAM_NOTICE_MAX,
  type CommandDeliveryPort,
  type CommandEnvelope,
  type TaskCommand,
} from "./port";

export const MAX_TELEGRAM_WEBHOOK_BYTES = 32 * 1024;
export const TELEGRAM_WEBHOOK_READ_TIMEOUT_MS = 5_000;
export const TELEGRAM_SECRET_HEADER = "x-telegram-bot-api-secret-token";
const MAX_RESPONSE_BYTES = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 15_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAIR_TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
const CONNECTOR = /^[A-Za-z0-9_.:-]{1,128}$/;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function integerId(value: unknown, zeroAllowed = false): string | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= (zeroAllowed ? 0 : 1)
    ? String(value)
    : null;
}

function privateChatId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[1-9][0-9]{0,15}$/.test(value) &&
    BigInt(value) <= BigInt(Number.MAX_SAFE_INTEGER)
  );
}

function commandFromText(raw: string): TaskCommand | null {
  const text = raw.normalize("NFC").trim();
  if (!text || CONTROL.test(text)) return null;
  if (!text.startsWith("/"))
    return text.length <= TASK_PROMPT_MAX ? { kind: "task", text } : null;

  const match = /^(\/\S+)(?:\s+([\s\S]*))?$/.exec(text);
  if (!match) return { kind: "help" };
  const name = match[1];
  const arg = (match[2] ?? "").trim();
  if (name === "/start" && PAIR_TOKEN.test(arg))
    return { kind: "pair", token: arg };
  if (name === "/task") {
    if (!arg) return { kind: "help" };
    return arg.length <= TASK_PROMPT_MAX ? { kind: "task", text: arg } : null;
  }
  if ((name === "/status" || name === "/cancel") && UUID.test(arg))
    return {
      kind: name.slice(1) as "status" | "cancel",
      taskId: arg.toLowerCase(),
    };
  // Slash không biết/sai cú pháp không được biến thành tác vụ thực thi.
  return { kind: "help" };
}

const TEXT_MESSAGE_FIELDS = new Set([
  "message_id",
  "date",
  "from",
  "chat",
  "text",
  "entities",
  "link_preview_options",
  "has_protected_content",
]);

/**
 * Chỉ nhận DM văn bản do người dùng trực tiếp gửi. Chủ workspace được xác minh
 * tiếp ở TaskService bằng binding; tên hiển thị không đi vào envelope.
 * Forward, reply/quote, business/guest, topic, edit và media đều chưa được hỗ trợ.
 */
export function parseTelegramUpdate(
  body: unknown,
  connectorId: string,
): CommandEnvelope | null {
  if (!CONNECTOR.test(connectorId)) return null;
  const update = object(body);
  if (
    !update ||
    Object.keys(update).some((key) => key !== "update_id" && key !== "message")
  )
    return null;
  const updateId = integerId(update.update_id, true);
  const message = object(update.message);
  if (
    updateId === null ||
    !message ||
    Object.keys(message).some((key) => !TEXT_MESSAGE_FIELDS.has(key)) ||
    typeof message.text !== "string"
  )
    return null;
  const from = object(message.from);
  const chat = object(message.chat);
  if (!from || from.is_bot !== false || !chat || chat.type !== "private")
    return null;
  const messageId = integerId(message.message_id);
  const senderId = integerId(from.id);
  const chatId = integerId(chat.id);
  if (messageId === null || senderId === null || chatId !== senderId)
    return null;
  const command = commandFromText(message.text);
  if (!command) return null;
  const canonical = {
    connectorId,
    updateId,
    messageId,
    senderId,
    chatId,
    command,
  };
  return {
    ...canonical,
    payloadHash: createHash("sha256")
      .update(JSON.stringify(canonical))
      .digest("hex"),
  };
}

/** Xác thực secret trước parse; ACK chỉ sau khi ingest bền hoàn tất. */
export function createTelegramWebhook({
  secret,
  connectorId,
  enabled,
  ingest,
}: {
  secret: string;
  connectorId: string;
  enabled: () => boolean;
  ingest: (envelope: CommandEnvelope) => Promise<void>;
}) {
  const configured = /^[A-Za-z0-9_-]{1,256}$/.test(secret);
  const expected = createHash("sha256").update(secret).digest();
  function preflight(
    secretHeader: string | null,
  ): { status: number; body: object } | null {
    // So sánh digest cùng độ dài, không rò prefix hay độ dài secret đã cấu hình.
    const supplied = createHash("sha256")
      .update(secretHeader ?? "")
      .digest();
    const matches = timingSafeEqual(expected, supplied);
    if (!configured || secretHeader === null || !matches)
      return { status: 401, body: { status: "unauthorized" } };
    if (!enabled()) return { status: 503, body: { status: "disabled" } };
    return null;
  }
  return {
    /** Route dùng trước khi đọc stream; handle kiểm lại để chống bypass/race cờ. */
    preflight,
    async handle(input: {
      rawBody: Buffer;
      secretHeader: string | null;
    }): Promise<{ status: number; body: object }> {
      const denied = preflight(input.secretHeader);
      if (denied) return denied;
      if (input.rawBody.length > MAX_TELEGRAM_WEBHOOK_BYTES)
        return { status: 413, body: { status: "too_large" } };
      let payload: unknown;
      try {
        payload = JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(input.rawBody),
        );
      } catch {
        return { status: 400, body: { status: "invalid" } };
      }
      const envelope = parseTelegramUpdate(payload, connectorId);
      if (!envelope) return { status: 200, body: { status: "ignored" } };
      await ingest(envelope);
      return { status: 200, body: { status: "ok" } };
    },
  };
}

async function responseJson(
  response: Response,
  signal: AbortSignal,
): Promise<unknown> {
  if (signal.aborted) {
    void response.body
      ?.cancel()
      .catch(() => defaultLogger().warn("telegram.stream_cleanup_failed"));
    throw new AgentTransportError("telegram.timeout");
  }
  const declared = response.headers.get("content-length");
  if (declared !== null && Number(declared) > MAX_RESPONSE_BYTES) {
    void response.body
      ?.cancel()
      .catch(() => defaultLogger().warn("telegram.stream_cleanup_failed"));
    throw new AgentTransportError("telegram.invalid_response");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new AgentTransportError("telegram.invalid_response");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const abort = () => {
    void reader
      .cancel()
      .catch(() => defaultLogger().warn("telegram.stream_cleanup_failed"));
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (signal.aborted) throw new AgentTransportError("telegram.timeout");
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        void reader
          .cancel()
          .catch(() => defaultLogger().warn("telegram.stream_cleanup_failed"));
        throw new AgentTransportError("telegram.invalid_response");
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener("abort", abort);
    reader.releaseLock();
  }
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    );
  } catch {
    throw new AgentTransportError("telegram.invalid_response");
  }
}

/**
 * Một request sendMessage, không retry. Receipt phải thuộc đúng private chat.
 * Token chỉ dùng ở URL cố định Telegram; không giữ exception/body phía provider.
 */
export function createTelegramTransport({
  token,
  fetch: fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: {
  token: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): CommandDeliveryPort {
  if (
    !/^[1-9][0-9]{0,19}:[A-Za-z0-9_-]{20,200}$/.test(token) ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 60_000
  )
    throw new AgentTransportError("telegram.invalid_configuration", "rejected");
  const endpoint = `https://api.telegram.org/bot${token}/sendMessage`;
  return {
    async send({ chatId, text }) {
      if (
        !privateChatId(chatId) ||
        typeof text !== "string" ||
        !text.trim() ||
        text.length > TELEGRAM_NOTICE_MAX ||
        CONTROL.test(text)
      )
        throw new AgentTransportError("telegram.invalid_input", "rejected");
      const deadlineSignal = AbortSignal.timeout(timeoutMs);
      const controller = new AbortController();
      const signal = AbortSignal.any([deadlineSignal, controller.signal]);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new AgentTransportError("telegram.timeout"));
        }, timeoutMs);
      });
      const operation = async () => {
        const response = await fetchImpl(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            link_preview_options: { is_disabled: true },
          }),
          signal,
          redirect: "error",
        });
        const result = object(await responseJson(response, signal));
        if (signal.aborted) throw new AgentTransportError("telegram.timeout");
        if (
          response.status >= 400 &&
          response.status < 500 &&
          response.status !== 408 &&
          result?.ok === false &&
          result.result === undefined
        )
          throw new AgentTransportError(
            `telegram.http.${response.status}`,
            "rejected",
          );
        if (!response.ok || result?.ok !== true)
          throw new AgentTransportError("telegram.invalid_response");
        const message = object(result.result);
        const chat = object(message?.chat);
        const messageId = integerId(message?.message_id);
        if (
          messageId === null ||
          chat?.type !== "private" ||
          integerId(chat.id) !== chatId
        )
          throw new AgentTransportError("telegram.invalid_receipt");
        return { messageId };
      };
      try {
        return await Promise.race([operation(), deadline]);
      } catch (error) {
        if (signal.aborted) throw new AgentTransportError("telegram.timeout");
        if (error instanceof AgentTransportError) throw error;
        // Proxy chặn hoặc hỏng trước khi mở được đường: chắc chắn chưa gửi, không cần đối soát.
        if (error instanceof SocialProxyError)
          throw new AgentTransportError(`telegram.${error.code}`, "rejected");
        throw new AgentTransportError("telegram.network");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
