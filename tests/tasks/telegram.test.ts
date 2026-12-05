import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const routeMocks = vi.hoisted(() => ({
  handle: vi.fn(),
  preflight: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
}));
vi.mock("@/src/server/runtime", () => ({
  getContainer: () => ({
    services: {
      telegramWebhook: {
        handle: routeMocks.handle,
        preflight: routeMocks.preflight,
      },
    },
  }),
}));
vi.mock("@/src/observability/instrument", () => ({
  timed: (_method: string, _path: string, handler: unknown) => handler,
}));
vi.mock("@/src/log/process", () => ({
  defaultLogger: () => ({ error: routeMocks.error, warn: routeMocks.warn }),
}));

import { POST } from "@/app/api/webhooks/telegram/route";
import {
  AgentTransportError,
  TASK_PROMPT_MAX,
  TELEGRAM_NOTICE_MAX,
} from "@/src/tasks/port";
import {
  createTelegramTransport,
  createTelegramWebhook,
  MAX_TELEGRAM_WEBHOOK_BYTES,
  parseTelegramUpdate,
  TELEGRAM_SECRET_HEADER,
  TELEGRAM_WEBHOOK_READ_TIMEOUT_MS,
} from "@/src/tasks/telegram";

const CONNECTOR = "telegram:owner-bot";
const SECRET = "s".repeat(32);
const TOKEN = "123456:FAKE_BOT_TOKEN_FOR_TESTS_ONLY";
const PAIR_TOKEN = "p".repeat(43);
const TASK_ID = "8A91BB83-4778-4C9F-9EB0-D0FA91716B9F";
const OWNER_ID = 123456;
const dm = (text = "/task Tổng hợp dự án") => ({
  update_id: 42,
  message: {
    message_id: 7,
    date: 1_800_000_000,
    from: { id: OWNER_ID, is_bot: false, first_name: "Chủ workspace" },
    chat: { id: OWNER_ID, type: "private", first_name: "Chủ workspace" },
    text,
  },
});
const json = (body: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers });
const receipt = () => ({
  ok: true,
  result: { message_id: 9, chat: { id: OWNER_ID, type: "private" } },
});
const notice = { chatId: String(OWNER_ID), text: "Tác vụ đang chạy." };
function transport(fetchImpl: ReturnType<typeof vi.fn>, timeoutMs?: number) {
  return createTelegramTransport({
    token: TOKEN,
    fetch: fetchImpl as unknown as typeof fetch,
    timeoutMs,
  });
}

describe("Telegram command envelope", () => {
  it("DM trực tiếp giữ ID ổn định, không giữ tên hiển thị", () => {
    const envelope = parseTelegramUpdate(dm(), CONNECTOR);
    expect(envelope).toEqual({
      connectorId: CONNECTOR,
      updateId: "42",
      messageId: "7",
      senderId: String(OWNER_ID),
      chatId: String(OWNER_ID),
      command: { kind: "task", text: "Tổng hợp dự án" },
      payloadHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(JSON.stringify(envelope)).not.toContain("Chủ workspace");
  });

  it("hash canonical không phụ thuộc thứ tự JSON/metadata nhưng đổi khi lệnh hoặc routing đổi", () => {
    const original = dm("  ba\u0301o ca\u0301o  ");
    const reordered = {
      message: {
        text: "báo cáo",
        chat: { type: "private", id: OWNER_ID, first_name: "Tên mới" },
        from: { is_bot: false, id: OWNER_ID },
        date: 1,
        message_id: 7,
      },
      update_id: 42,
    };
    const first = parseTelegramUpdate(original, CONNECTOR);
    expect(parseTelegramUpdate(reordered, CONNECTOR)).toEqual(first);
    for (const changed of [
      parseTelegramUpdate(dm("Lệnh khác"), CONNECTOR),
      parseTelegramUpdate({ ...original, update_id: 43 }, CONNECTOR),
      parseTelegramUpdate(original, "telegram:other"),
      parseTelegramUpdate(
        { ...original, message: { ...original.message, message_id: 8 } },
        CONNECTOR,
      ),
      parseTelegramUpdate(
        {
          ...original,
          message: {
            ...original.message,
            from: { ...original.message.from, id: OWNER_ID + 1 },
            chat: { ...original.message.chat, id: OWNER_ID + 1 },
          },
        },
        CONNECTOR,
      ),
    ])
      expect(changed?.payloadHash).not.toBe(first?.payloadHash);
  });

  it.each([
    [`/start ${PAIR_TOKEN}`, { kind: "pair", token: PAIR_TOKEN }],
    [
      "/task Kiểm tra\nviệc còn mở",
      { kind: "task", text: "Kiểm tra\nviệc còn mở" },
    ],
    ["Hãy tóm tắt dự án", { kind: "task", text: "Hãy tóm tắt dự án" }],
    [`/status ${TASK_ID}`, { kind: "status", taskId: TASK_ID.toLowerCase() }],
    [`/cancel ${TASK_ID}`, { kind: "cancel", taskId: TASK_ID.toLowerCase() }],
    ["/help", { kind: "help" }],
    ["/unknown thực hiện lệnh này", { kind: "help" }],
    ["/task@another_bot chạy", { kind: "help" }],
    ["/start", { kind: "help" }],
    ["/start token quá ngắn", { kind: "help" }],
    ["/task", { kind: "help" }],
    ["/status không-phải-uuid", { kind: "help" }],
    [`/cancel ${TASK_ID} phần-thêm`, { kind: "help" }],
  ])(
    "parse %s có chủ đích, không biến slash sai thành task",
    (text, command) => {
      expect(
        parseTelegramUpdate(dm(text as string), CONNECTOR)?.command,
      ).toEqual(command);
    },
  );

  it("giới hạn prompt và từ chối nội dung rỗng/điều khiển", () => {
    for (const text of [
      "",
      " \n\t ",
      "lệnh\u0000ẩn",
      "a".repeat(TASK_PROMPT_MAX + 1),
      `/task ${"a".repeat(TASK_PROMPT_MAX + 1)}`,
    ])
      expect(parseTelegramUpdate(dm(text), CONNECTOR)).toBeNull();
    for (const prefix of ["", "/task "])
      expect(
        parseTelegramUpdate(dm(prefix + "a".repeat(TASK_PROMPT_MAX)), CONNECTOR)
          ?.command.kind,
      ).toBe("task");
  });

  it.each([null, [], 12, "message", {}, { update_id: 1 }])(
    "bỏ qua payload không phải message: %j",
    (body) => expect(parseTelegramUpdate(body, CONNECTOR)).toBeNull(),
  );

  it("ID số an toàn, không nhận string/fraction/negative hay ID khác chat", () => {
    for (const bad of ["42", 0.5, -1, Number.MAX_SAFE_INTEGER + 1, null]) {
      expect(
        parseTelegramUpdate({ ...dm(), update_id: bad }, CONNECTOR),
      ).toBeNull();
      const message = dm().message;
      for (const override of [
        { message_id: bad },
        { from: { ...message.from, id: bad } },
        { chat: { ...message.chat, id: bad } },
      ])
        expect(
          parseTelegramUpdate(
            { ...dm(), message: { ...message, ...override } },
            CONNECTOR,
          ),
        ).toBeNull();
    }
    const update = dm();
    update.message.chat.id += 1;
    expect(parseTelegramUpdate(update, CONNECTOR)).toBeNull();
    expect(
      parseTelegramUpdate({ ...dm(), update_id: 0 }, CONNECTOR)?.updateId,
    ).toBe("0");
    expect(parseTelegramUpdate(dm(), "../not-a-connector")).toBeNull();
  });

  it("không nhận bot, nhóm, channel, hay sender chưa xác minh là người [F-008/AC-06]", () => {
    const message = dm().message;
    for (const override of [
      { from: { ...message.from, is_bot: true } },
      { from: { id: OWNER_ID } },
      { from: null },
      { chat: { id: OWNER_ID, type: "group" } },
      { chat: { id: OWNER_ID, type: "supergroup" } },
      { chat: { id: OWNER_ID, type: "channel" } },
      { message_id: 0 },
      { from: { id: 0, is_bot: false }, chat: { id: 0, type: "private" } },
    ])
      expect(
        parseTelegramUpdate(
          { ...dm(), message: { ...message, ...override } },
          CONNECTOR,
        ),
      ).toBeNull();
  });

  it.each([
    "forward_origin",
    "forward_from",
    "forward_from_chat",
    "forward_date",
    "sender_chat",
    "via_bot",
    "reply_to_message",
    "external_reply",
    "quote",
    "edit_date",
    "photo",
    "document",
    "voice",
    "caption",
    "business_connection_id",
    "is_topic_message",
    "guest_query_id",
  ])("không thực thi văn bản có nguồn/loại không hỗ trợ: %s", (field) => {
    expect(
      parseTelegramUpdate(
        { ...dm(), message: { ...dm().message, [field]: {} } },
        CONNECTOR,
      ),
    ).toBeNull();
  });

  it.each([
    "edited_message",
    "channel_post",
    "edited_channel_post",
    "callback_query",
    "business_message",
  ])("không thực thi update loại %s kể cả có message đi kèm", (field) =>
    expect(
      parseTelegramUpdate({ ...dm(), [field]: dm().message }, CONNECTOR),
    ).toBeNull(),
  );
});

describe("Telegram webhook authentication và durable ACK [F-008/AC-05]", () => {
  function webhook(
    enabled = vi.fn(() => true),
    ingest = vi.fn(async () => {}),
    secret = SECRET,
  ) {
    return {
      enabled,
      ingest,
      handler: createTelegramWebhook({
        secret,
        connectorId: CONNECTOR,
        enabled,
        ingest,
      }),
    };
  }
  const call = (
    handler: ReturnType<typeof createTelegramWebhook>,
    rawBody = Buffer.from(JSON.stringify(dm())),
    secretHeader: string | null = SECRET,
  ) => handler.handle({ rawBody, secretHeader });

  it.each([null, "", "wrong", "s".repeat(31), "s".repeat(33)])(
    "forged/missing secret %s không chạm ingest hoặc enabled",
    async (secretHeader) => {
      const { handler, enabled, ingest } = webhook();
      expect(
        await call(handler, Buffer.from("not-json"), secretHeader),
      ).toEqual({ status: 401, body: { status: "unauthorized" } });
      expect(enabled).not.toHaveBeenCalled();
      expect(ingest).not.toHaveBeenCalled();
    },
  );

  it("secret chưa cấu hình không thể vượt auth bằng header rỗng", async () => {
    const { handler, ingest } = webhook(undefined, undefined, "");
    expect((await call(handler, undefined, "")).status).toBe(401);
    expect(ingest).not.toHaveBeenCalled();
  });

  it("trần byte áp dụng cả lời gọi nội bộ, không ingest nội dung quá lớn", async () => {
    const { handler, ingest } = webhook();
    expect(
      (await call(handler, Buffer.alloc(MAX_TELEGRAM_WEBHOOK_BYTES + 1)))
        .status,
    ).toBe(413);
    expect(ingest).not.toHaveBeenCalled();
  });

  it("temporarily disabled trả 503 để không ACK làm mất task", async () => {
    const { handler, ingest } = webhook(vi.fn(() => false));
    expect(await call(handler)).toEqual({
      status: 503,
      body: { status: "disabled" },
    });
    expect(ingest).not.toHaveBeenCalled();
  });

  it("malformed JSON/UTF-8/rỗng không tới ingest", async () => {
    const { handler, ingest } = webhook();
    for (const body of [
      Buffer.from(""),
      Buffer.from("{"),
      Buffer.from([0xc3, 0x28]),
    ])
      expect((await call(handler, body)).status).toBe(400);
    expect(ingest).not.toHaveBeenCalled();
  });

  it("update không hỗ trợ ACK ignored, không chạy task", async () => {
    const { handler, ingest } = webhook();
    expect(
      await call(
        handler,
        Buffer.from(JSON.stringify({ update_id: 1, callback_query: {} })),
      ),
    ).toEqual({ status: 200, body: { status: "ignored" } });
    expect(ingest).not.toHaveBeenCalled();
  });

  it("ACK sau ingest bền; redelivery giữ cùng envelope để service dedupe", async () => {
    let finish!: () => void;
    const persisted = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const ingest = vi.fn(() => persisted);
    const { handler } = webhook(undefined, ingest);
    const acknowledged = vi.fn();
    const first = call(handler).then(acknowledged);
    await Promise.resolve();
    expect(ingest).toHaveBeenCalledTimes(1);
    expect(acknowledged).not.toHaveBeenCalled();
    finish();
    await first;
    expect(acknowledged).toHaveBeenCalledWith({
      status: 200,
      body: { status: "ok" },
    });
    await call(handler);
    expect(ingest.mock.calls[0]).toEqual(ingest.mock.calls[1]);
  });

  it("ingest thất bại không bị nuốt thành ACK thành công", async () => {
    const failure = new Error("durable write failed");
    const { handler } = webhook(
      undefined,
      vi.fn(async () => {
        throw failure;
      }),
    );
    await expect(call(handler)).rejects.toBe(failure);
  });

  it("handle kiểm lại feature sau preflight, không dùng quyền đã cũ lúc đọc body", async () => {
    let enabled = true;
    const ingest = vi.fn(async () => {});
    const handler = createTelegramWebhook({
      secret: SECRET,
      connectorId: CONNECTOR,
      enabled: () => enabled,
      ingest,
    });
    expect(handler.preflight(SECRET)).toBeNull();
    enabled = false;
    expect(await call(handler)).toEqual({
      status: 503,
      body: { status: "disabled" },
    });
    expect(ingest).not.toHaveBeenCalled();
  });
});

describe("Telegram notification transport", () => {
  it("POST một lần tới Telegram cố định; plain text, tắt preview; chỉ nhận receipt đúng DM [F-008/AC-15]", async () => {
    const f = vi.fn(async () => json(receipt()));
    expect(await transport(f).send(notice)).toEqual({ messageId: "9" });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(init).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(init.body))).toEqual({
      chat_id: notice.chatId,
      text: notice.text,
      link_preview_options: { is_disabled: true },
    });
  });

  it("reject trước mạng đối với group/username/unsafe ID, text rỗng hoặc quá dài", async () => {
    const f = vi.fn(async () => json(receipt()));
    const delivery = transport(f);
    for (const override of [
      { chatId: "@owner" },
      { chatId: "-123" },
      { chatId: "0" },
      { chatId: "0123456" },
      { chatId: "9007199254740992" },
      { text: "" },
      { text: " \n " },
      { text: "nội dung\u0000ẩn" },
      { text: "a".repeat(TELEGRAM_NOTICE_MAX + 1) },
    ])
      await expect(
        delivery.send({ ...notice, ...override }),
      ).rejects.toMatchObject({
        code: "telegram.invalid_input",
        outcome: "rejected",
      });
    expect(f).not.toHaveBeenCalled();
    await expect(
      delivery.send({ ...notice, text: "a".repeat(TELEGRAM_NOTICE_MAX) }),
    ).resolves.toEqual({ messageId: "9" });
  });

  it("token không đúng định dạng/timeout không hợp lệ không lọt ra lỗi", () => {
    for (const token of ["", "bad", `${TOKEN}/redirect?token=secret`]) {
      let failure: unknown;
      try {
        createTelegramTransport({ token });
      } catch (error) {
        failure = error;
      }
      expect(failure).toMatchObject({
        code: "telegram.invalid_configuration",
        outcome: "rejected",
      });
      expect(String(failure)).not.toContain("token=secret");
    }
    for (const timeoutMs of [0, -1, 0.5, 60_001, Infinity])
      expect(() =>
        createTelegramTransport({ token: TOKEN, timeoutMs }),
      ).toThrow("telegram.invalid_configuration");
  });

  it.each([400, 401, 403, 404, 422, 429])(
    "HTTP %i + ok:false là rejected, không lộ provider body hay retry",
    async (status) => {
      const f = vi.fn(async () =>
        json(
          { ok: false, description: `secret ${TOKEN}`, error_code: status },
          status,
        ),
      );
      const failure = await transport(f)
        .send(notice)
        .catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(AgentTransportError);
      expect(failure).toMatchObject({
        code: `telegram.http.${status}`,
        outcome: "rejected",
      });
      expect(String(failure)).not.toContain(TOKEN);
      expect(JSON.stringify(failure)).not.toContain(TOKEN);
      expect(f).toHaveBeenCalledTimes(1);
    },
  );

  it.each([408, 500, 502, 503, 504])(
    "HTTP %i không chứng minh chưa gửi: unknown",
    async (status) => {
      const f = vi.fn(async () => json({ ok: false }, status));
      await expect(transport(f).send(notice)).rejects.toMatchObject({
        outcome: "unknown",
      });
      expect(f).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    [200, {}],
    [200, []],
    [200, { ok: false }],
    [200, { ok: true }],
    [200, { ok: true, result: null }],
    [400, { ok: false, result: receipt().result }],
    [400, { ok: true, result: receipt().result }],
    [302, receipt()],
  ])(
    "partial/mâu thuẫn receipt HTTP %i phải unknown: %j",
    async (status, body) => {
      const f = vi.fn(async () => json(body, status as number));
      await expect(transport(f).send(notice)).rejects.toMatchObject({
        outcome: "unknown",
      });
      expect(f).toHaveBeenCalledTimes(1);
    },
  );

  it("không nhận receipt sai người nhận hoặc ID message mơ hồ", async () => {
    for (const result of [
      { message_id: 9, chat: { id: OWNER_ID + 1, type: "private" } },
      { message_id: 9, chat: { id: String(OWNER_ID), type: "private" } },
      { message_id: 9, chat: { id: OWNER_ID, type: "group" } },
      { message_id: 9, chat: { id: OWNER_ID } },
      { message_id: "9", chat: { id: OWNER_ID, type: "private" } },
      {
        message_id: Number.MAX_SAFE_INTEGER + 1,
        chat: { id: OWNER_ID, type: "private" },
      },
      { message_id: 0, chat: { id: OWNER_ID, type: "private" } },
    ])
      await expect(
        transport(vi.fn(async () => json({ ok: true, result }))).send(notice),
      ).rejects.toMatchObject({
        code: "telegram.invalid_receipt",
        outcome: "unknown",
      });
  });

  it("JSON hỏng/body rỗng trên 2xx hoặc 4xx đều không đủ chứng minh kết quả", async () => {
    for (const status of [200, 400])
      for (const body of ["", "<html>secret</html>", '{"ok":true', null])
        await expect(
          transport(vi.fn(async () => new Response(body, { status }))).send(
            notice,
          ),
        ).rejects.toMatchObject({
          code: "telegram.invalid_response",
          outcome: "unknown",
        });
  });

  it("lỗi network không mang URL chứa token hay nội dung upstream", async () => {
    const f = vi.fn(async () => {
      throw new Error(
        `request https://api.telegram.org/bot${TOKEN}/sendMessage failed`,
      );
    });
    const failure = await transport(f)
      .send(notice)
      .catch((error: unknown) => error);
    expect(failure).toMatchObject({
      code: "telegram.network",
      outcome: "unknown",
    });
    expect(String(failure)).not.toContain(TOKEN);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("timeout abort một request và giữ outcome unknown, không thử lại", async () => {
    const f = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener(
            "abort",
            () => reject(new Error(`timeout ${TOKEN}`)),
            { once: true },
          );
        }),
    );
    await expect(transport(f, 5).send(notice)).rejects.toMatchObject({
      code: "telegram.timeout",
      outcome: "unknown",
    });
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]?.[1].signal?.aborted).toBe(true);
  });

  it("native deadline abort trước watchdog vẫn là timeout unknown, không giữ lỗi gốc", async () => {
    const deadline = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(deadline.signal);
    const f = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener(
            "abort",
            () => reject(init.signal?.reason),
            { once: true },
          );
          queueMicrotask(() => deadline.abort(new Error(`timeout ${TOKEN}`)));
        }),
    );
    try {
      const failure = await transport(f, 1_000)
        .send(notice)
        .catch((error: unknown) => error);
      expect(failure).toMatchObject({
        code: "telegram.timeout",
        outcome: "unknown",
      });
      expect(String(failure)).not.toContain(TOKEN);
      expect(timeout).toHaveBeenCalledWith(1_000);
      expect(f).toHaveBeenCalledTimes(1);
      expect(f.mock.calls[0]?.[1].signal?.aborted).toBe(true);
    } finally {
      timeout.mockRestore();
    }
  });

  it("chặn response quá trần kể cả provider khai content-length thấp", async () => {
    for (const response of [
      json(receipt(), 200, { "content-length": "65537" }),
      new Response(" ".repeat(65_537), { headers: { "content-length": "1" } }),
    ])
      await expect(
        transport(vi.fn(async () => response)).send(notice),
      ).rejects.toMatchObject({
        code: "telegram.invalid_response",
        outcome: "unknown",
      });
  });

  it("timeout vẫn kết thúc nếu fetch không phản ứng với abort", async () => {
    const f = vi.fn(() => new Promise<Response>(() => {}));
    await expect(transport(f, 5).send(notice)).rejects.toMatchObject({
      code: "telegram.timeout",
      outcome: "unknown",
    });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("response stream treo bị cancel khi hết giờ, không giữ worker chờ vô hạn", async () => {
    const cancel = vi.fn();
    const f = vi.fn(
      async () => new Response(new ReadableStream<Uint8Array>({ cancel })),
    );
    await expect(transport(f, 5).send(notice)).rejects.toMatchObject({
      code: "telegram.timeout",
      outcome: "unknown",
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("Telegram route giới hạn stream trước ingest", () => {
  beforeEach(() => {
    routeMocks.handle.mockReset();
    routeMocks.preflight.mockReset();
    routeMocks.error.mockReset();
    routeMocks.preflight.mockImplementation(
      createTelegramWebhook({
        secret: SECRET,
        connectorId: CONNECTOR,
        enabled: () => true,
        ingest: async () => {},
      }).preflight,
    );
    routeMocks.handle.mockResolvedValue({
      status: 200,
      body: { status: "ok" },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function request(body?: BodyInit, headers: Record<string, string> = {}) {
    return new Request("https://workspace.test/api/webhooks/telegram", {
      method: "POST",
      body,
      headers: { [TELEGRAM_SECRET_HEADER]: SECRET, ...headers },
      duplex: "half",
    } as RequestInit);
  }

  it("chuyển raw bytes và secret header cho service, dùng status từ service", async () => {
    const raw = JSON.stringify(dm());
    routeMocks.handle.mockResolvedValue({
      status: 401,
      body: { status: "unauthorized" },
    });
    const response = await POST(request(raw));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ status: "unauthorized" });
    expect(routeMocks.handle).toHaveBeenCalledExactlyOnceWith({
      rawBody: Buffer.from(raw),
      secretHeader: SECRET,
    });
  });

  it("body rỗng đã xác thực vẫn qua service, không tự ACK", async () => {
    routeMocks.handle.mockResolvedValue({
      status: 400,
      body: { status: "invalid" },
    });
    expect((await POST(request())).status).toBe(400);
    expect(routeMocks.handle).toHaveBeenCalledExactlyOnceWith({
      rawBody: Buffer.alloc(0),
      secretHeader: SECRET,
    });
  });

  it.each([null, "forged"])(
    "auth %s bị từ chối trước cả truy cập body/getReader",
    async (secret) => {
      const req = new Request("https://workspace.test/api/webhooks/telegram", {
        method: "POST",
        body: "không đọc nội dung này",
        headers: secret === null ? {} : { [TELEGRAM_SECRET_HEADER]: secret },
      });
      const getReader = vi.spyOn(req.body!, "getReader");
      const bodyAccess = vi.spyOn(req, "body", "get");
      expect((await POST(req)).status).toBe(401);
      expect(bodyAccess).not.toHaveBeenCalled();
      expect(getReader).not.toHaveBeenCalled();
      expect(routeMocks.handle).not.toHaveBeenCalled();
    },
  );

  it("feature disabled trả503 trước đọc body dù secret đúng", async () => {
    routeMocks.preflight.mockImplementation(
      createTelegramWebhook({
        secret: SECRET,
        connectorId: CONNECTOR,
        enabled: () => false,
        ingest: async () => {},
      }).preflight,
    );
    const req = request("không đọc");
    const bodyAccess = vi.spyOn(req, "body", "get");
    expect((await POST(req)).status).toBe(503);
    expect(bodyAccess).not.toHaveBeenCalled();
    expect(routeMocks.handle).not.toHaveBeenCalled();
  });

  it("từ chối Content-Length hỏng hoặc vượt trần trước ingest", async () => {
    for (const [value, status] of [
      ["wat", 400],
      ["-1", 400],
      ["32769", 413],
      ["9".repeat(400), 413],
    ] as const)
      expect(
        (await POST(request("{}", { "content-length": value }))).status,
      ).toBe(status);
    expect(routeMocks.handle).not.toHaveBeenCalled();
  });

  it.each<Record<string, string>>([{}, { "content-length": "1" }])(
    "actual stream vượt trần bị cancel kể cả khai nhỏ: %j",
    async (headers) => {
      const cancelled = vi.fn();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(MAX_TELEGRAM_WEBHOOK_BYTES));
          controller.enqueue(new Uint8Array(1));
        },
        cancel: cancelled,
      });
      expect((await POST(request(stream, headers))).status).toBe(413);
      expect(cancelled).toHaveBeenCalledOnce();
      expect(routeMocks.handle).not.toHaveBeenCalled();
    },
  );

  it("đúng trần, nhiều chunks được chuyển nguyên vẹn", async () => {
    const chunk = new Uint8Array(MAX_TELEGRAM_WEBHOOK_BYTES / 2).fill(32);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(chunk);
        controller.enqueue(chunk);
        controller.close();
      },
    });
    expect((await POST(request(stream))).status).toBe(200);
    expect(routeMocks.handle).toHaveBeenCalledExactlyOnceWith({
      rawBody: Buffer.alloc(MAX_TELEGRAM_WEBHOOK_BYTES, 32),
      secretHeader: SECRET,
    });
  });

  it("stream đã xác thực bị treo trả408 đúng deadline, cancel và không ingest phần thiếu", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"update_id":1,'));
      },
      cancel,
    });
    const pending = POST(request(stream));
    await vi.advanceTimersByTimeAsync(TELEGRAM_WEBHOOK_READ_TIMEOUT_MS);
    const response = await pending;
    expect(response.status).toBe(408);
    expect(await response.json()).toEqual({ status: "timeout" });
    expect(cancel).toHaveBeenCalledOnce();
    expect(routeMocks.handle).not.toHaveBeenCalled();
  });

  it("stream lỗi trả400 chung, không đưa thông tin lỗi stream vào log hoặc ingest", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error(`internal ${SECRET}`));
      },
    });
    const response = await POST(request(stream));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ status: "invalid" });
    expect(routeMocks.handle).not.toHaveBeenCalled();
    expect(routeMocks.error).not.toHaveBeenCalled();
  });

  it("ingest lỗi dùng shared handleError, không trả error/secret nội bộ", async () => {
    routeMocks.handle.mockRejectedValue(new Error(`internal ${SECRET}`));
    const response = await POST(request("{}"));
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toMatchObject({
      error: { code: "internal", request_id: expect.any(String) },
    });
    expect(JSON.stringify(body)).not.toContain(SECRET);
    expect(routeMocks.error).toHaveBeenCalledOnce();
    const logged = routeMocks.error.mock.calls[0]?.[1].error;
    expect(String(logged)).toBe("Error: telegram.webhook_failed");
    expect(String(logged)).not.toContain(SECRET);
  });
});
