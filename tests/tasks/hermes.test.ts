import { describe, expect, it, vi } from "vitest";

const diagnostics = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock("@/src/log/process", () => ({
  defaultLogger: () => diagnostics,
}));

import { createHermesRuntime } from "@/src/tasks/hermes";
import {
  AgentTransportError,
  TASK_OUTPUT_MAX,
  TASK_PROMPT_MAX,
} from "@/src/tasks/port";

const KEY = "hermes-test-secret-123456789";
const RUN_ID = "run_0123456789abcdef0123456789abcdef";
const input = {
  taskId: "task-1",
  prompt: "Tóm tắt văn bản này.",
  idempotencyKey: "task-1-attempt-1",
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const capability = {
  object: "hermes.api_server.capabilities",
  platform: "hermes-agent",
  features: {
    run_submission: true,
    run_status: true,
    run_stop: true,
    runs_idempotency: {
      supported: true,
      durable: true,
      retention_seconds: 86_400,
    },
  },
};
const make = (
  f: ReturnType<typeof vi.fn>,
  overrides: Partial<Parameters<typeof createHermesRuntime>[0]> = {},
) =>
  createHermesRuntime({
    baseUrl: "http://127.0.0.1:8642",
    apiKey: KEY,
    runtimeId: "xw-profile-v0.23.6",
    fetch: f as typeof fetch,
    ...overrides,
  });

describe("Hermes Runs contract tại stable v0.23.6", () => {
  it("probe capabilities dùng bearer và chỉ kiểm contract đã được công bố [F-008/AC-10]", async () => {
    const f = vi.fn(async () => json(capability));
    await expect(make(f).capabilities()).resolves.toBeUndefined();
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe("http://127.0.0.1:8642/v1/capabilities");
    expect(init).toMatchObject({
      method: "GET",
      redirect: "error",
      headers: { Authorization: `Bearer ${KEY}` },
    });
  });

  it.each([
    { run_submission: false },
    { run_status: false },
    { run_stop: false },
    {
      runs_idempotency: {
        supported: false,
        durable: true,
        retention_seconds: 86_400,
      },
    },
    {
      runs_idempotency: {
        supported: true,
        durable: false,
        retention_seconds: 86_400,
      },
    },
    {
      runs_idempotency: {
        supported: true,
        durable: true,
        retention_seconds: 0,
      },
    },
  ])("từ chối runtime thiếu capability bắt buộc: %j", async (override) => {
    const f = vi.fn(async () =>
      json({
        ...capability,
        features: { ...capability.features, ...override },
      }),
    );
    await expect(make(f).capabilities()).rejects.toMatchObject({
      code: "hermes.capabilities_missing",
      outcome: "rejected",
    });
  });

  it("submit đúng wire input/session/Idempotency-Key, không gửi tool restrictions giả [F-008/AC-09]", async () => {
    const f = vi.fn(async () =>
      json({ run_id: RUN_ID, status: "started", replayed: false }, 202),
    );
    expect(await make(f).submit(input)).toEqual({ runId: RUN_ID });
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe("http://127.0.0.1:8642/v1/runs");
    expect(init).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${KEY}`,
        "Idempotency-Key": input.idempotencyKey,
      },
    });
    expect(JSON.parse(String(init.body))).toEqual({
      input: input.prompt,
      session_id: "xw-task-task-1",
    });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("chấp nhận replay cùng run do server trả mà không tạo request thứ hai", async () => {
    const f = vi.fn(async () =>
      json({ run_id: RUN_ID, status: "completed", replayed: true }, 202),
    );
    expect(await make(f).submit(input)).toEqual({ runId: RUN_ID });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it.each([
    { taskId: "../foreign" },
    { prompt: " \n" },
    { prompt: "x".repeat(TASK_PROMPT_MAX + 1) },
    { idempotencyKey: "has space" },
    { idempotencyKey: "x".repeat(256) },
  ])("chặn input không hợp lệ trước mạng", async (override) => {
    const f = vi.fn();
    await expect(
      make(f).submit({ ...input, ...override }),
    ).rejects.toMatchObject({
      code: "hermes.invalid_input",
      outcome: "rejected",
    });
    expect(f).not.toHaveBeenCalled();
  });

  it.each([400, 401, 403, 404, 422, 429])(
    "HTTP %i từ chối admission, không tự retry",
    async (status) => {
      const f = vi.fn(async () =>
        json({ error: { message: KEY, code: KEY } }, status),
      );
      const error = await make(f)
        .submit(input)
        .catch((e: unknown) => e);
      expect(error).toMatchObject({
        code: `hermes.http.${status}`,
        outcome: "rejected",
      });
      expect(String(error)).not.toContain(KEY);
      expect(f).toHaveBeenCalledTimes(1);
    },
  );

  it.each([302, 408, 409, 500, 502, 503])(
    "HTTP %i không chứng minh chưa admission; không retry mù",
    async (status) => {
      const f = vi.fn(async () => json({ error: { message: KEY } }, status));
      await expect(make(f).submit(input)).rejects.toMatchObject({
        code: `hermes.http.${status}`,
        outcome: "unknown",
      });
      expect(f).toHaveBeenCalledTimes(1);
    },
  );

  it("transport error không mang URL/key/body ra exception", async () => {
    const f = vi.fn(async () => {
      throw new Error(`failed https://example.test/${KEY}`);
    });
    const error = await make(f)
      .submit(input)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AgentTransportError);
    expect(error).toMatchObject({ code: "hermes.network", outcome: "unknown" });
    expect(String(error)).not.toContain(KEY);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it.each([
    { run_id: RUN_ID, status: "started" },
    { run_id: "../foreign", status: "started", replayed: false },
    { run_id: RUN_ID, status: "future-status", replayed: false },
    { id: RUN_ID, status: "started", replayed: false },
  ])("phản hồi submit sai schema là admission unknown", async (body) => {
    const f = vi.fn(async () => json(body, 202));
    await expect(make(f).submit(input)).rejects.toMatchObject({
      code: "hermes.invalid_response",
      outcome: "unknown",
    });
  });

  it("poll canonical projection không cần object/created_at của legacy store", async () => {
    const f = vi.fn(async () =>
      json({
        run_id: RUN_ID,
        status: "completed",
        session_id: "xw-task-task-1",
        admission_id: "admission-1",
        execution_generation: 1,
        pending_controls: [],
        output: "Bản tóm tắt.",
        usage: {},
      }),
    );
    expect(await make(f).get(RUN_ID)).toEqual({
      runId: RUN_ID,
      state: "completed",
      output: "Bản tóm tắt.",
    });
    expect(String((f.mock.calls[0] as unknown[])[0])).toBe(
      `http://127.0.0.1:8642/v1/runs/${RUN_ID}`,
    );
  });

  it.each([
    ["queued", "running"],
    ["started", "running"],
    ["running", "running"],
    ["waiting_for_approval", "waiting_approval"],
    ["stopping", "stopping"],
    ["cancelled", "cancelled"],
    ["failed", "failed"],
    ["unknown", "unknown"],
    ["interrupted", "unknown"],
  ])(
    "map %s sang %s; không tự approve hoặc gọi lại run",
    async (status, state) => {
      const f = vi.fn(async () =>
        json({ run_id: RUN_ID, status, error: `unsafe ${KEY}` }),
      );
      const result = await make(f).get(RUN_ID);
      expect(result.state).toBe(state);
      expect(JSON.stringify(result)).not.toContain(KEY);
      expect(f).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    { completed: false },
    { partial: true },
    { interrupted: true },
    { turn_exit_reason: "max_turns_budget_exhausted" },
    { pending_steer: ["chưa áp dụng"] },
    { error: { message: KEY } },
  ])(
    "completed kèm kết quả thiếu không trở thành task thành công",
    async (flags) => {
      const f = vi.fn(async () =>
        json({
          run_id: RUN_ID,
          status: "completed",
          output: "Chưa xong",
          ...flags,
        }),
      );
      expect(await make(f).get(RUN_ID)).toEqual({
        runId: RUN_ID,
        state: "failed",
        errorCode: "hermes.incomplete_result",
      });
    },
  );

  it("completed rỗng không cung cấp kết quả cho task chỉ văn bản [F-008/AC-13]", async () => {
    const f = vi.fn(async () =>
      json({ run_id: RUN_ID, status: "completed", output: " " }),
    );
    expect(await make(f).get(RUN_ID)).toMatchObject({
      state: "failed",
      errorCode: "hermes.empty_result",
    });
  });

  it.each([
    { run_id: "run_other", status: "completed", output: "foreign" },
    { run_id: RUN_ID, status: "new-terminal-state", output: "x" },
    { run_id: RUN_ID, status: "completed", output: { text: "x" } },
  ])("poll sai ID/schema không báo completed", async (body) => {
    const f = vi.fn(async () => json(body));
    await expect(make(f).get(RUN_ID)).rejects.toMatchObject({
      code: "hermes.invalid_response",
      outcome: "unknown",
    });
  });

  it("kết quả dài được giới hạn có nhãn rút gọn, không biến một run hoàn tất thành unknown vô hạn", async () => {
    const f = vi.fn(async () =>
      json({
        run_id: RUN_ID,
        status: "completed",
        output: "x".repeat(TASK_OUTPUT_MAX + 1),
      }),
    );
    const result = await make(f).get(RUN_ID);
    expect(result.state).toBe("completed");
    expect(result.output!.length).toBeLessThanOrEqual(TASK_OUTPUT_MAX);
    expect(result.output).toContain("Kết quả đã rút gọn");
    expect(result.output).not.toBe("x".repeat(TASK_OUTPUT_MAX));
  });

  it("404 khi poll không chứng minh run chưa từng chạy", async () => {
    const f = vi.fn(async () => json({}, 404));
    await expect(make(f).get(RUN_ID)).rejects.toMatchObject({
      code: "hermes.http.404",
      outcome: "unknown",
    });
  });

  it("stop POST không body, chỉ nhận ack; không khẳng định đã dừng", async () => {
    const f = vi.fn(async () =>
      json({ run_id: RUN_ID, status: "stopping", admission_id: "a1" }),
    );
    await expect(make(f).stop(RUN_ID)).resolves.toBeUndefined();
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe(`http://127.0.0.1:8642/v1/runs/${RUN_ID}/stop`);
    expect(init.method).toBe("POST");
    expect(init.body).toBeUndefined();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it.each(["completed", "failed", "cancelled", "interrupted"])(
    "stop run đã terminal %s là ack hợp lệ",
    async (status) => {
      const f = vi.fn(async () => json({ run_id: RUN_ID, status }));
      await expect(make(f).stop(RUN_ID)).resolves.toBeUndefined();
    },
  );

  it.each(["running", "queued", "unknown", "waiting_for_approval"])(
    "stop trả %s chưa có ack",
    async (status) => {
      const f = vi.fn(async () => json({ run_id: RUN_ID, status }));
      await expect(make(f).stop(RUN_ID)).rejects.toMatchObject({
        code: "hermes.stop_not_acknowledged",
        outcome: "unknown",
      });
    },
  );

  it("stop không chấp nhận receipt của run khác", async () => {
    const f = vi.fn(async () =>
      json({ run_id: "run_foreign", status: "stopping" }),
    );
    await expect(make(f).stop(RUN_ID)).rejects.toMatchObject({
      code: "hermes.invalid_response",
    });
  });

  it("run ID không thể tạo path hoặc query khác", async () => {
    const f = vi.fn();
    await expect(make(f).get("run_1/../other?key=x")).rejects.toMatchObject({
      code: "hermes.invalid_run_id",
    });
    await expect(make(f).stop("run_1/stop")).rejects.toMatchObject({
      code: "hermes.invalid_run_id",
    });
    expect(f).not.toHaveBeenCalled();
  });
});

describe("Hermes transport và scope", () => {
  it.each([
    "http://example.test",
    "http://192.168.1.10:8642",
    "ftp://127.0.0.1",
    "https://user:password@example.test",
    "https://example.test?key=secret",
    "https://example.test#fragment",
    "not-a-url",
  ])("từ chối endpoint không phù hợp %s trước mạng", (baseUrl) => {
    const f = vi.fn();
    expect(() => make(f, { baseUrl })).toThrow(AgentTransportError);
    expect(f).not.toHaveBeenCalled();
  });

  it.each([
    "http://localhost:8642",
    "http://[::1]:8642",
    "https://hermes.example.test/p/work/v1",
  ])("cho loopback HTTP hoặc HTTPS có profile prefix %s", (baseUrl) => {
    expect(() => make(vi.fn(), { baseUrl })).not.toThrow();
  });

  it("scope ổn định với URL tương đương, đổi endpoint/key/runtime marker thì đổi scope [F-008/AC-12]", () => {
    const f = vi.fn();
    const original = make(f).scope;
    expect(make(f, { baseUrl: "http://127.0.0.1:8642/v1/" }).scope).toBe(
      original,
    );
    expect(make(f, { baseUrl: "http://127.0.0.1:8642/" }).scope).toBe(original);
    expect(make(f, { apiKey: `${KEY}-rotated` }).scope).not.toBe(original);
    expect(make(f, { runtimeId: "other-profile-v0.23.6" }).scope).not.toBe(
      original,
    );
    expect(make(f, { baseUrl: "https://other.test" }).scope).not.toBe(original);
    expect(original).toMatch(/^[a-f0-9]{64}$/);
    expect(original).not.toContain(KEY);
  });

  it.each([
    { apiKey: "short" },
    { apiKey: `${KEY}\nheader` },
    { runtimeId: " " },
    { timeoutMs: 0 },
  ])("reject config không hợp lệ", (override) => {
    expect(() => make(vi.fn(), override)).toThrow(AgentTransportError);
  });

  it("bounded body từ chối declared length quá lớn", async () => {
    const f = vi.fn(
      async () =>
        new Response("{}", { headers: { "Content-Length": "99999999" } }),
    );
    await expect(make(f).get(RUN_ID)).rejects.toMatchObject({
      code: "hermes.invalid_response",
    });
  });

  it("bounded stream từ chối body quá lớn dù không có Content-Length", async () => {
    const cancel = vi.fn();
    const f = vi.fn(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array(256_001));
            },
            cancel,
          }),
        ),
    );
    await expect(make(f).get(RUN_ID)).rejects.toMatchObject({
      code: "hermes.invalid_response",
    });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("JSON sai không lọt raw body vào lỗi", async () => {
    const f = vi.fn(async () => new Response(`not json: ${KEY}`));
    const error = await make(f)
      .get(RUN_ID)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: "hermes.invalid_response",
      outcome: "unknown",
    });
    expect(String(error)).not.toContain(KEY);
  });

  it("deadline bao phủ cả response body, abort/cancel và không retry", async () => {
    const cancel = vi.fn();
    const f = vi.fn(
      async () =>
        new Response(new ReadableStream<Uint8Array>({ cancel }), {
          status: 202,
        }),
    );
    await expect(
      make(f, { timeoutMs: 10 }).submit(input),
    ).rejects.toMatchObject({ code: "hermes.timeout", outcome: "unknown" });
    const init = (f.mock.calls[0] as unknown as [URL, RequestInit])[1];
    expect(init.signal?.aborted).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("deadline bao phủ fetch chưa trả response", async () => {
    const f = vi.fn(() => new Promise<Response>(() => undefined));
    await expect(
      make(f, { timeoutMs: 10 }).submit(input),
    ).rejects.toMatchObject({ code: "hermes.timeout", outcome: "unknown" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("native deadline abort trước watchdog vẫn là timeout unknown, không giữ lỗi gốc", async () => {
    const deadline = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(deadline.signal);
    const f = vi.fn(
      (_url: URL, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener(
            "abort",
            () => reject(init.signal?.reason),
            { once: true },
          );
          queueMicrotask(() => deadline.abort(new Error(`timeout ${KEY}`)));
        }),
    );
    try {
      const failure = await make(f, { timeoutMs: 1_000 })
        .submit(input)
        .catch((error: unknown) => error);
      expect(failure).toMatchObject({
        code: "hermes.timeout",
        outcome: "unknown",
      });
      expect(String(failure)).not.toContain(KEY);
      expect(timeout).toHaveBeenCalledWith(1_000);
      expect(f).toHaveBeenCalledTimes(1);
      expect(f.mock.calls[0]?.[1].signal?.aborted).toBe(true);
    } finally {
      timeout.mockRestore();
    }
  });

  it("cleanup reject chỉ ghi diagnostic tĩnh, giữ timeout unknown và một HTTP attempt", async () => {
    diagnostics.warn.mockClear();
    const cancel = vi.fn(async () => {
      throw new Error(`https://hermes.test/${KEY}: response bí mật`);
    });
    const f = vi.fn(
      async () =>
        new Response(new ReadableStream<Uint8Array>({ cancel }), {
          status: 202,
        }),
    );
    await expect(
      make(f, { timeoutMs: 10 }).submit(input),
    ).rejects.toMatchObject({
      code: "hermes.timeout",
      outcome: "unknown",
    });
    await Promise.resolve();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(diagnostics.warn.mock.calls).toEqual([
      ["hermes.stream_cleanup_failed"],
    ]);
    expect(JSON.stringify(diagnostics.warn.mock.calls)).not.toContain(KEY);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
