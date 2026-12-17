import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  agentCommandReceipts,
  agentDeliveries,
  agentTasks,
  members,
  workspaces,
} from "@/src/db/schema";
import { createHermesRuntime } from "@/src/tasks/hermes";
import type { CommandDeliveryPort } from "@/src/tasks/port";
import { createTaskService } from "@/src/tasks/service";
import { createTelegramWebhook } from "@/src/tasks/telegram";
import { currentConsent, recordGrant } from "@/src/workspaces/consent";

import { createTestDb, seedTestUsers } from "../db/helpers";

const WS = "10000000-0000-4000-8000-000000000001";
const OWNER = "owner-flow";
const CONNECTOR = "telegram:123";
const SECRET = "flow-webhook-secret-test-only";
const HERMES_KEY = "hermes-flow-key-test-only";
const RUN_ID = "run_flow_fixture_001";
const NOW = new Date("2026-12-06T00:00:00.000Z");
const OWNER_INPUT = { workspaceId: WS, actorId: OWNER };
const PROMPT = "Tổng hợp bản ghi nội bộ của dự án, nhãn riêng: ban-ghi-kin.";
const OUTPUT = "Kết quả chi tiết riêng tư từ bản ghi dự án.";
const CAPABILITY = {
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
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const update = (id: number, text: string) => ({
  update_id: id,
  message: {
    message_id: id,
    date: NOW.getTime() / 1000,
    from: { id: 42, is_bot: false, first_name: "Owner" },
    chat: { id: 42, type: "private" },
    text,
  },
});

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, [OWNER]);
  await t.db
    .insert(workspaces)
    .values({ id: WS, name: "Flow workspace", aiCloudEnabled: true });
  await t.db
    .insert(members)
    .values({ workspaceId: WS, userId: OWNER, role: "owner" });
  await recordGrant(t.db, {
    workspaceId: WS,
    subjectId: OWNER,
    purpose: "ai_cloud",
    now: NOW,
  });
});
afterEach(async () => {
  await t.client.close();
});

function fixture({ timeout = false }: { timeout?: boolean } = {}) {
  let enabled = true;
  let receiptNumber = 100;
  const send = vi.fn<CommandDeliveryPort["send"]>(async () => ({
    messageId: String(receiptNumber++),
  }));
  const fetchImpl = vi.fn(
    async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const path = new URL(String(url)).pathname;
      if (
        path === "/p/owner-workspace/v1/capabilities" &&
        init?.method === "GET"
      )
        return json(CAPABILITY);
      if (path === "/p/owner-workspace/v1/runs" && init?.method === "POST") {
        if (timeout)
          return new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener(
              "abort",
              () =>
                reject(
                  new Error("fixture connection timed out after admission"),
                ),
              { once: true },
            );
          });
        return json(
          { run_id: RUN_ID, status: "started", replayed: false },
          202,
        );
      }
      if (
        path === `/p/owner-workspace/v1/runs/${RUN_ID}` &&
        init?.method === "GET"
      )
        return json({
          run_id: RUN_ID,
          status: "completed",
          completed: true,
          output: OUTPUT,
        });
      throw new Error("Unexpected fixture request");
    },
  );
  const runtime = createHermesRuntime({
    baseUrl: "https://hermes.test/p/owner-workspace/v1",
    apiKey: HERMES_KEY,
    runtimeId: "workspace-profile-v0.23.6",
    timeoutMs: timeout ? 5 : 1_000,
    fetch: fetchImpl,
  });
  const options = {
    db: t.db,
    runtime,
    delivery: { send },
    connectorId: CONNECTOR,
    workspaceId: WS,
    enabled: () => enabled,
    appUrl: "https://workspace.test",
    now: () => NOW,
  };
  const service = createTaskService(options);
  const receive = (body: unknown, target = service) =>
    createTelegramWebhook({
      secret: SECRET,
      connectorId: CONNECTOR,
      enabled: () => enabled,
      ingest: target.ingest,
    }).handle({
      rawBody: Buffer.from(JSON.stringify(body)),
      secretHeader: SECRET,
    });
  const pair = async () => {
    const started = await service.startPairing(OWNER_INPUT);
    expect(await receive(update(1, `/start ${started.token}`))).toEqual({
      status: 200,
      body: { status: "ok" },
    });
    expect((await service.listBindings(OWNER_INPUT))[0]).toMatchObject({
      id: started.id,
      state: "observed",
      senderId: "42",
      chatId: "42",
    });
    expect((await currentConsent(t.db, WS, "agent_tasks")).granted).toBe(false);
    await service.confirmBinding({ ...OWNER_INPUT, bindingId: started.id });
    expect((await currentConsent(t.db, WS, "agent_tasks")).granted).toBe(true);
  };
  return {
    service,
    receive,
    pair,
    send,
    fetchImpl,
    reopen: () => createTaskService(options),
    disable: () => {
      enabled = false;
    },
  };
}

describe("Owner DM → task ledger → Hermes Runs → thông báo riêng", () => {
  it("[F-008/AC-18] ghép/xác nhận/consent rồi giao việc, xem kết quả; redelivery sau restart không sinh run hoặc notice trùng", async () => {
    const f = fixture();
    await f.pair();
    const command = update(2, `/task ${PROMPT}`);
    expect(await f.receive(command)).toEqual({
      status: 200,
      body: { status: "ok" },
    });
    await f.receive(command);
    const [created] = await t.db.select().from(agentTasks);
    expect(created).toMatchObject({
      workspaceId: WS,
      actorId: OWNER,
      prompt: PROMPT,
      state: "queued",
      sourceUpdateId: "2",
      sourceMessageId: "2",
      attempts: 0,
    });
    expect(f.fetchImpl).not.toHaveBeenCalled();

    expect(await f.service.tick({ limit: 50 })).toMatchObject({
      submitted: 1,
      polled: 0,
    });
    expect(
      await f.service.getTask({ ...OWNER_INPUT, taskId: created!.id }),
    ).toMatchObject({ state: "running", runtimeRunId: RUN_ID, output: null });
    const admission = f.fetchImpl.mock.calls.find(
      ([, init]) => init?.method === "POST",
    );
    expect(String(admission?.[0])).toBe(
      "https://hermes.test/p/owner-workspace/v1/runs",
    );
    expect(admission?.[1]).toMatchObject({
      redirect: "error",
      headers: {
        Authorization: `Bearer ${HERMES_KEY}`,
        "Idempotency-Key": created!.submissionKey,
      },
    });
    expect(JSON.parse(String(admission?.[1]?.body))).toEqual({
      input: PROMPT,
      session_id: `xw-task-${created!.id}`,
    });

    expect(await f.service.tick({ limit: 50 })).toMatchObject({
      submitted: 0,
      polled: 1,
    });
    const completed = await f.service.getTask({
      ...OWNER_INPUT,
      taskId: created!.id,
    });
    expect(completed).toMatchObject({
      state: "completed",
      output: OUTPUT,
      runtimeRunId: RUN_ID,
    });
    expect(completed.events.map((event) => event.state)).toEqual(
      expect.arrayContaining(["queued", "submitting", "running", "completed"]),
    );

    const restored = f.reopen();
    const sentBeforeReplay = f.send.mock.calls.length;
    await f.receive(command, restored);
    await restored.tick({ limit: 50 });
    expect(f.send).toHaveBeenCalledTimes(sentBeforeReplay);
    expect(await t.db.select().from(agentTasks)).toHaveLength(1);
    expect(
      await t.db
        .select()
        .from(agentCommandReceipts)
        .where(eq(agentCommandReceipts.updateId, "2")),
    ).toHaveLength(1);

    await f.receive(update(3, `/status ${created!.id}`), restored);
    await restored.tick({ limit: 50 });
    const lastNotice = f.send.mock.calls.at(-1)?.[0];
    expect(lastNotice?.chatId).toBe("42");
    expect(lastNotice?.text).toContain("chưa nghiệm thu");
    expect(lastNotice?.text).toContain(`/app/${WS}/tasks/${created!.id}`);
    expect(
      f.send.mock.calls.every(
        ([input]) =>
          input.chatId === "42" &&
          !input.text.includes(PROMPT) &&
          !input.text.includes(OUTPUT),
      ),
    ).toBe(true);
    expect(
      f.fetchImpl.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(1);
    const notices = await t.db.select().from(agentDeliveries);
    expect(
      notices.every(
        (row) => row.state === "sent" && row.providerMessageId !== null,
      ),
    ).toBe(true);
  });

  it("[F-008/AC-11] timeout sau POST giữ admission_unknown bền; redelivery và worker tick không thử chạy lại", async () => {
    const f = fixture({ timeout: true });
    await f.pair();
    const command = update(2, PROMPT);
    await f.receive(command);
    await f.service.tick({ limit: 50 });
    const [task] = await t.db.select().from(agentTasks);
    expect(task).toMatchObject({
      state: "admission_unknown",
      attempts: 1,
      runtimeRunId: null,
      errorCode: "hermes.timeout",
    });
    const restored = f.reopen();
    await f.receive(command, restored);
    await restored.tick({ limit: 50 });
    await restored.tick({ limit: 50 });
    expect(
      await restored.getTask({ ...OWNER_INPUT, taskId: task!.id }),
    ).toMatchObject({ state: "admission_unknown", runtimeRunId: null });
    expect(await t.db.select().from(agentTasks)).toHaveLength(1);
    expect(
      f.fetchImpl.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(1);
    expect(f.fetchImpl.mock.calls).toHaveLength(2);
    expect(
      f.send.mock.calls.some(
        ([input]) =>
          input.chatId === "42" && input.text.includes("Chưa xác định"),
      ),
    ).toBe(true);
  });

  it("[F-008/AC-14] /cancel qua webhook dừng đúng run; redelivery giữ stop claim và chờ runtime xác nhận cancelled", async () => {
    const f = fixture();
    let runtimeStatus: "running" | "cancelled" = "running";
    const originalFetch = f.fetchImpl.getMockImplementation()!;
    const runPath = `/p/owner-workspace/v1/runs/${RUN_ID}`;
    f.fetchImpl.mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === runPath && init?.method === "GET")
        return json({ run_id: RUN_ID, status: runtimeStatus });
      if (path === `${runPath}/stop` && init?.method === "POST")
        return json({ run_id: RUN_ID, status: "stopping" });
      return originalFetch(url, init);
    });
    const postsTo = (path: string) =>
      f.fetchImpl.mock.calls.filter(
        ([url, init]) =>
          init?.method === "POST" && new URL(String(url)).pathname === path,
      );

    await f.pair();
    await f.receive(update(2, `/task ${PROMPT}`));
    await f.service.tick({ limit: 50 });
    await f.service.tick({ limit: 50 });
    const [running] = await t.db.select().from(agentTasks);
    expect(running).toMatchObject({
      state: "running",
      runtimeRunId: RUN_ID,
      attempts: 1,
      cancelRequestedAt: null,
      stopAttemptedAt: null,
    });

    const cancel = update(3, `/cancel ${running!.id}`);
    expect(await f.receive(cancel)).toEqual({
      status: 200,
      body: { status: "ok" },
    });
    expect(
      await f.service.getTask({ ...OWNER_INPUT, taskId: running!.id }),
    ).toMatchObject({
      state: "cancel_requested",
      cancelRequestedAt: NOW,
      finishedAt: null,
    });
    expect(postsTo(`${runPath}/stop`)).toHaveLength(0);
    expect(await f.service.tick({ limit: 50 })).toMatchObject({
      submitted: 0,
      stopped: 1,
      polled: 1,
    });
    const [stopping] = await t.db.select().from(agentTasks);
    expect(stopping).toMatchObject({
      state: "cancel_requested",
      runtimeRunId: RUN_ID,
      stopAttemptedAt: NOW,
      cancelRequestedAt: NOW,
      finishedAt: null,
      attempts: 1,
    });

    const restored = f.reopen();
    expect(await f.receive(cancel, restored)).toEqual({
      status: 200,
      body: { status: "ok" },
    });
    // Cùng update đã có receipt: không sửa task/version hay xoá mốc claim stop.
    expect(await t.db.select().from(agentTasks)).toEqual([stopping]);
    expect(
      await t.db
        .select()
        .from(agentCommandReceipts)
        .where(eq(agentCommandReceipts.updateId, "3")),
    ).toHaveLength(1);
    expect(await restored.tick({ limit: 50 })).toMatchObject({
      submitted: 0,
      stopped: 0,
      polled: 1,
    });
    expect(
      await restored.getTask({ ...OWNER_INPUT, taskId: running!.id }),
    ).toMatchObject({ state: "cancel_requested", finishedAt: null });
    expect(postsTo(`${runPath}/stop`)).toHaveLength(1);
    expect(postsTo("/p/owner-workspace/v1/runs")).toHaveLength(1);

    runtimeStatus = "cancelled";
    await restored.tick({ limit: 50 });
    expect(
      await restored.getTask({ ...OWNER_INPUT, taskId: running!.id }),
    ).toMatchObject({
      state: "cancelled",
      runtimeRunId: RUN_ID,
      cancelRequestedAt: NOW,
      finishedAt: NOW,
    });
    expect(await t.db.select().from(agentTasks)).toHaveLength(1);
    expect(postsTo(`${runPath}/stop`)).toHaveLength(1);
    expect(postsTo("/p/owner-workspace/v1/runs")).toHaveLength(1);
  });

  it("feature tắt chặn webhook và không chạm Hermes hay delivery dù task đã queued", async () => {
    const f = fixture();
    await f.pair();
    await f.receive(update(2, PROMPT));
    f.disable();
    expect(await f.receive(update(3, "Lệnh sau khi tắt"))).toEqual({
      status: 503,
      body: { status: "disabled" },
    });
    expect(await f.service.tick({ limit: 50 })).toMatchObject({
      disabled: 1,
      submitted: 0,
      polled: 0,
      sent: 0,
    });
    const tasks = await t.db.select().from(agentTasks);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      state: "queued",
      attempts: 0,
      runtimeRunId: null,
    });
    expect(f.fetchImpl).not.toHaveBeenCalled();
    expect(f.send).not.toHaveBeenCalled();
  });
});
