import { createHash } from "node:crypto";

import { z } from "zod";

import { defaultLogger } from "../log/process";
import {
  AgentTransportError,
  TASK_OUTPUT_MAX,
  TASK_PROMPT_MAX,
  type AgentRuntimePort,
  type RuntimeSnapshot,
} from "./port";

/**
 * Hermes v0.23.6, a6d60eda2aa6d0bf59189a79647ca8e35600a141:
 * gateway/platforms/api_server{,_runs,_authority_runs}.py.
 * Runs dùng tool/profile của server; API không giới hạn công cụ theo từng request.
 * Adapter này không cấp hay chứng nhận sandbox, memory isolation hoặc quyền tool.
 */
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 256_000;
const RUN_ID = /^run_[A-Za-z0-9_-]{1,192}$/;
const TASK_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const IDEMPOTENCY_KEY = /^[!-~]{1,255}$/;

const RunState = z.enum([
  "started",
  "queued",
  "running",
  "waiting_for_approval",
  "stopping",
  "completed",
  "failed",
  "cancelled",
  "interrupted",
  "unknown",
]);

const AcceptedRun = z.object({
  run_id: z.string().regex(RUN_ID),
  status: RunState,
  replayed: z.boolean(),
});

const Run = z.object({
  run_id: z.string().regex(RUN_ID),
  status: RunState,
  output: z.string().max(MAX_RESPONSE_BYTES).optional(),
  completed: z.boolean().optional(),
  partial: z.boolean().optional(),
  interrupted: z.boolean().optional(),
  turn_exit_reason: z.string().max(200).optional(),
  // Không đưa nội dung lỗi/công cụ hoặc steer chưa áp dụng ra ngoài adapter.
  error: z.unknown().optional(),
  pending_steer: z.unknown().optional(),
});

const Capabilities = z.object({
  object: z.literal("hermes.api_server.capabilities"),
  platform: z.literal("hermes-agent"),
  features: z.object({
    run_submission: z.literal(true),
    run_status: z.literal(true),
    run_stop: z.literal(true),
    runs_idempotency: z.object({
      supported: z.literal(true),
      durable: z.literal(true),
      retention_seconds: z.number().finite().positive(),
    }),
  }),
});

function invalidConfig(): never {
  throw new AgentTransportError("hermes.invalid_config", "rejected");
}

/** Chấp nhận gateway root hoặc /v1, kể cả prefix /p/<profile>. */
function apiBase(raw: string): URL {
  let base: URL;
  try {
    base = new URL(raw);
  } catch {
    return invalidConfig();
  }
  const host = base.hostname.toLowerCase();
  const loopback =
    host === "localhost" ||
    host === "[::1]" ||
    /^127\.\d+\.\d+\.\d+$/.test(host);
  if (
    !["https:", "http:"].includes(base.protocol) ||
    (base.protocol === "http:" && !loopback) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    raw.includes("?") ||
    raw.includes("#")
  )
    return invalidConfig();
  base.pathname = `${base.pathname.replace(/\/+$/, "").replace(/\/v1$/, "")}/v1/`;
  return base;
}

function hasValue(value: unknown): boolean {
  if (value === undefined || value === null || value === false) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
}

function snapshot(value: unknown, expectedRunId: string): RuntimeSnapshot {
  const parsed = Run.safeParse(value);
  if (!parsed.success || parsed.data.run_id !== expectedRunId)
    throw new AgentTransportError("hermes.invalid_response");
  const run = parsed.data;
  const base = { runId: run.run_id };
  switch (run.status) {
    case "started":
    case "queued":
    case "running":
      return { ...base, state: "running" };
    case "waiting_for_approval":
      return { ...base, state: "waiting_approval" };
    case "stopping":
      return { ...base, state: "stopping" };
    case "unknown":
      return {
        ...base,
        state: "unknown",
        errorCode: "hermes.execution_unknown",
      };
    case "interrupted":
      // Owner/shutdown interruption nêu kết quả chưa hoàn tất, không chứng minh rollback.
      return { ...base, state: "unknown", errorCode: "hermes.interrupted" };
    case "cancelled":
      return { ...base, state: "cancelled" };
    case "failed":
      return { ...base, state: "failed", errorCode: "hermes.run_failed" };
    case "completed":
      if (
        run.completed === false ||
        run.partial === true ||
        run.interrupted === true ||
        hasValue(run.error) ||
        hasValue(run.pending_steer) ||
        /budget|limit|truncat|max_turn|exhaust|interrupt|error|fail|partial/i.test(
          run.turn_exit_reason ?? "",
        )
      )
        return {
          ...base,
          state: "failed",
          errorCode: "hermes.incomplete_result",
        };
      if (!run.output?.trim())
        return { ...base, state: "failed", errorCode: "hermes.empty_result" };
      // Chỉ phản ánh báo cáo runtime; service không được suy ra đã kiểm/test tác động.
      return {
        ...base,
        state: "completed",
        output:
          run.output.length <= TASK_OUTPUT_MAX
            ? run.output
            : run.output.slice(0, TASK_OUTPUT_MAX - 100) +
              "\n\n[Kết quả đã rút gọn do giới hạn hiển thị; xem bản đầy đủ tại runtime Hermes.]",
      };
  }
}

export function createHermesRuntime(opts: {
  baseUrl: string;
  apiKey: string;
  runtimeId: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): AgentRuntimePort {
  const base = apiBase(opts.baseUrl);
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (
    !/^[!-~]{16,4096}$/.test(opts.apiKey) ||
    !opts.runtimeId.trim() ||
    opts.runtimeId.length > 256 ||
    /[\x00-\x1f\x7f]/.test(opts.runtimeId) ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 60_000
  )
    return invalidConfig();
  const doFetch = opts.fetch ?? fetch;
  // Runtime marker do operator quản lý: fingerprint không chứng nhận cấu hình server.
  const scope = createHash("sha256")
    .update(JSON.stringify([base.href, opts.apiKey, opts.runtimeId]))
    .digest("hex");

  async function request(
    path: string,
    options: {
      method?: "GET" | "POST";
      body?: unknown;
      idempotencyKey?: string;
      admission?: boolean;
      expectedStatus?: number;
    } = {},
  ): Promise<unknown> {
    const deadlineSignal = AbortSignal.timeout(timeoutMs);
    const controller = new AbortController();
    const signal = AbortSignal.any([deadlineSignal, controller.signal]);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let readDone = false;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
        reject(new AgentTransportError("hermes.timeout"));
      }, timeoutMs);
    });
    const operation = async (): Promise<unknown> => {
      const response = await doFetch(new URL(path, base), {
        method: options.method ?? "GET",
        redirect: "error",
        signal,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${opts.apiKey}`,
          ...(options.body !== undefined
            ? { "Content-Type": "application/json" }
            : {}),
          ...(options.idempotencyKey
            ? { "Idempotency-Key": options.idempotencyKey }
            : {}),
        },
        ...(options.body !== undefined
          ? { body: JSON.stringify(options.body) }
          : {}),
      });
      if (signal.aborted) throw new AgentTransportError("hermes.timeout");
      if (response.status !== (options.expectedStatus ?? 200)) {
        // 409 có thể chỉ ra một admission cũ; 408/5xx không chứng minh chưa chạy.
        const rejected =
          options.admission &&
          [400, 401, 403, 404, 405, 413, 415, 422, 429].includes(
            response.status,
          );
        void response.body
          ?.cancel()
          .catch(() => defaultLogger().warn("hermes.stream_cleanup_failed"));
        throw new AgentTransportError(
          `hermes.http.${response.status}`,
          rejected ? "rejected" : "unknown",
        );
      }
      const advertisedLength = Number(response.headers.get("content-length"));
      if (advertisedLength > MAX_RESPONSE_BYTES || !response.body) {
        void response.body
          ?.cancel()
          .catch(() => defaultLogger().warn("hermes.stream_cleanup_failed"));
        throw new AgentTransportError("hermes.invalid_response");
      }
      reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8", { fatal: true });
      let bytes = 0;
      let text = "";
      for (;;) {
        const chunk = await reader.read();
        if (signal.aborted) throw new AgentTransportError("hermes.timeout");
        if (chunk.done) {
          readDone = true;
          break;
        }
        bytes += chunk.value.byteLength;
        if (bytes > MAX_RESPONSE_BYTES)
          throw new AgentTransportError("hermes.invalid_response");
        try {
          text += decoder.decode(chunk.value, { stream: true });
        } catch {
          throw new AgentTransportError("hermes.invalid_response");
        }
      }
      try {
        text += decoder.decode();
        return JSON.parse(text) as unknown;
      } catch {
        throw new AgentTransportError("hermes.invalid_response");
      }
    };
    try {
      return await Promise.race([operation(), timeout]);
    } catch (error) {
      if (deadlineSignal.aborted || timedOut)
        throw new AgentTransportError("hermes.timeout");
      if (error instanceof AgentTransportError) throw error;
      throw new AgentTransportError("hermes.network");
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (!readDone) {
        controller.abort();
        void reader
          ?.cancel()
          .catch(() => defaultLogger().warn("hermes.stream_cleanup_failed"));
      }
    }
  }

  function checkRunId(runId: string) {
    if (!RUN_ID.test(runId))
      throw new AgentTransportError("hermes.invalid_run_id", "rejected");
  }

  return {
    scope,
    async capabilities() {
      const result = Capabilities.safeParse(await request("capabilities"));
      if (!result.success)
        throw new AgentTransportError(
          "hermes.capabilities_missing",
          "rejected",
        );
    },
    async submit(input) {
      if (
        !TASK_ID.test(input.taskId) ||
        !IDEMPOTENCY_KEY.test(input.idempotencyKey) ||
        !input.prompt.trim() ||
        input.prompt.length > TASK_PROMPT_MAX
      )
        throw new AgentTransportError("hermes.invalid_input", "rejected");
      const result = AcceptedRun.safeParse(
        await request("runs", {
          method: "POST",
          expectedStatus: 202,
          admission: true,
          idempotencyKey: input.idempotencyKey,
          body: {
            input: input.prompt,
            session_id: `xw-task-${input.taskId}`,
          },
        }),
      );
      if (!result.success)
        throw new AgentTransportError("hermes.invalid_response");
      return { runId: result.data.run_id };
    },
    async get(runId) {
      checkRunId(runId);
      return snapshot(await request(`runs/${runId}`), runId);
    },
    async stop(runId) {
      checkRunId(runId);
      const result = Run.safeParse(
        await request(`runs/${runId}/stop`, { method: "POST" }),
      );
      if (!result.success || result.data.run_id !== runId)
        throw new AgentTransportError("hermes.invalid_response");
      if (
        ![
          "stopping",
          "completed",
          "failed",
          "cancelled",
          "interrupted",
        ].includes(result.data.status)
      )
        throw new AgentTransportError("hermes.stop_not_acknowledged");
    },
  };
}
