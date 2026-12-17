import { createHash } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/src/auth/errors";
import {
  agentBindings,
  agentCommandReceipts,
  agentDeliveries,
  agentTaskEvents,
  agentTasks,
  members,
  workspaces,
} from "@/src/db/schema";
import {
  AgentTransportError,
  type AgentRuntimePort,
  type CommandEnvelope,
  type TaskCommand,
} from "@/src/tasks/port";
import {
  createTaskService,
  MAX_TASK_RUNTIME_MS,
  PAIRING_TTL_MS,
  STOP_RETRY_MS,
} from "@/src/tasks/service";
import {
  currentConsent,
  recordGrant,
  recordWithdrawal,
} from "@/src/workspaces/consent";

import { createTestDb, seedTestUsers } from "../db/helpers";

let t: Awaited<ReturnType<typeof createTestDb>>;
let ws: string;
let other: string;
let clock: Date;
let live: boolean;
let seq: number;
let runtime: AgentRuntimePort;
let submit: ReturnType<typeof vi.fn<AgentRuntimePort["submit"]>>;
let get: ReturnType<typeof vi.fn<AgentRuntimePort["get"]>>;
let stop: ReturnType<typeof vi.fn<AgentRuntimePort["stop"]>>;
let capabilities: ReturnType<typeof vi.fn<AgentRuntimePort["capabilities"]>>;
let send: ReturnType<
  typeof vi.fn<
    (i: { chatId: string; text: string }) => Promise<{ messageId: string }>
  >
>;
let service: ReturnType<typeof createTaskService>;
const CONNECTOR = "telegram:42";
const SENDER = "123456";
const actor = () => ({ actorId: "owner", workspaceId: ws });
const input = (taskId: string) => ({ ...actor(), taskId });
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

function envelope(
  command: TaskCommand,
  extra: Partial<CommandEnvelope> = {},
): CommandEnvelope {
  const id = String(++seq);
  const e = {
    connectorId: CONNECTOR,
    updateId: id,
    messageId: id,
    senderId: SENDER,
    chatId: SENDER,
    command,
    ...extra,
  };
  return { ...e, payloadHash: extra.payloadHash ?? sha(JSON.stringify(e)) };
}
function make(r: AgentRuntimePort | null = runtime) {
  return createTaskService({
    db: t.db,
    runtime: r,
    delivery: { send },
    connectorId: CONNECTOR,
    workspaceId: ws,
    enabled: () => live,
    appUrl: "https://workspace.example",
    now: () => clock,
  });
}
async function pair() {
  const p = await service.startPairing(actor());
  await service.ingest(envelope({ kind: "pair", token: p.token }));
  await service.confirmBinding({ ...actor(), bindingId: p.id });
  return p;
}
async function task(text = "Tổng hợp ghi chú tôi cung cấp") {
  const e = envelope({ kind: "task", text });
  await service.ingest(e);
  const [created] = await t.db
    .select()
    .from(agentTasks)
    .where(eq(agentTasks.sourceUpdateId, e.updateId));
  return created
    ? service.getTask(input(created.id))
    : (await service.listTasks(actor()))[0]!;
}

beforeEach(async () => {
  t = await createTestDb();
  await seedTestUsers(t.db, ["admin", "member", "owner", "owner2"]);
  clock = new Date("2026-12-06T08:00:00Z");
  live = true;
  seq = 0;
  const rows = await t.db
    .insert(workspaces)
    .values([
      { name: "A", aiCloudEnabled: true },
      { name: "B", aiCloudEnabled: true },
    ])
    .returning();
  ws = rows[0]!.id;
  other = rows[1]!.id;
  await t.db.insert(members).values([
    { workspaceId: ws, userId: "owner", role: "owner" },
    { workspaceId: ws, userId: "owner2", role: "owner" },
    { workspaceId: ws, userId: "member", role: "member" },
    { workspaceId: ws, userId: "admin", role: "admin" },
    { workspaceId: other, userId: "owner", role: "owner" },
  ]);
  await recordGrant(t.db, {
    workspaceId: ws,
    subjectId: "owner",
    purpose: "ai_cloud",
    now: clock,
  });
  submit = vi.fn(async () => ({ runId: "run-1" }));
  get = vi.fn(async () => ({ runId: "run-1", state: "running" as const }));
  stop = vi.fn(async () => undefined);
  capabilities = vi.fn(async () => undefined);
  runtime = { scope: "fixture-runtime-scope", submit, get, stop, capabilities };
  send = vi.fn(async () => ({ messageId: "notice-1" }));
  service = make();
});
afterEach(async () => {
  await t.client.close();
});

describe("owner ghép Telegram DM và receipt bền", () => {
  it("chỉ owner của workspace cấu hình; token chỉ lưu hash và cần UI xác nhận [F-008/AC-02] [F-008/AC-03] [F-008/AC-04]", async () => {
    for (const actorId of ["member", "admin", "stranger"])
      await expect(
        service.startPairing({ actorId, workspaceId: ws }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      service.startPairing({ actorId: "owner", workspaceId: other }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    const p = await service.startPairing(actor());
    expect(p.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(
      JSON.stringify(await t.db.select().from(agentBindings)),
    ).not.toContain(p.token);
    await service.ingest(envelope({ kind: "pair", token: p.token }));
    expect((await service.listBindings(actor()))[0]).toMatchObject({
      state: "observed",
      senderId: SENDER,
      chatId: SENDER,
    });
    expect((await currentConsent(t.db, ws, "agent_tasks")).granted).toBe(false);
    await service.ingest(envelope({ kind: "task", text: "Chưa duyệt" }));
    expect(await service.listTasks(actor())).toHaveLength(0);
    await service.confirmBinding({ ...actor(), bindingId: p.id });
    expect((await currentConsent(t.db, ws, "agent_tasks")).granted).toBe(true);
    expect(submit).not.toHaveBeenCalled();
  });

  it("nonce hết hạn không ghép; hai principal tranh nonce chỉ một observed [F-008/AC-03]", async () => {
    const stale = await service.startPairing(actor());
    clock = new Date(clock.getTime() + PAIRING_TTL_MS + 1);
    await service.ingest(envelope({ kind: "pair", token: stale.token }));
    await expect(
      service.confirmBinding({ ...actor(), bindingId: stale.id }),
    ).rejects.toThrow();
    const p = await service.startPairing(actor());
    await Promise.all([
      service.ingest(envelope({ kind: "pair", token: p.token })),
      service.ingest(
        envelope(
          { kind: "pair", token: p.token },
          { senderId: "654321", chatId: "654321" },
        ),
      ),
    ]);
    expect(
      (await service.listBindings(actor())).filter(
        (b) => b.state === "observed",
      ),
    ).toHaveLength(1);
    expect(await t.db.select().from(agentCommandReceipts)).toHaveLength(1);
  });

  it("sender/chat/connector không cấp quyền nhầm; không nhận group", async () => {
    await pair();
    await service.ingest(
      envelope(
        { kind: "task", text: "X" },
        { senderId: "654321", chatId: "654321" },
      ),
    );
    await service.ingest(
      envelope({ kind: "task", text: "X" }, { connectorId: "telegram:other" }),
    );
    await expect(
      service.ingest(envelope({ kind: "task", text: "X" }, { chatId: "-999" })),
    ).rejects.toThrow();
    expect(await service.listTasks(actor())).toHaveLength(0);
  });

  it("update replay song song tạo đúng một task; cùng ID khác hash bị từ chối [F-008/AC-07]", async () => {
    await pair();
    const e = envelope({ kind: "task", text: "Nhiệm vụ duy nhất" });
    await Promise.all([service.ingest(e), service.ingest(e)]);
    expect(await t.db.select().from(agentTasks)).toHaveLength(1);
    expect(await t.db.select().from(agentTaskEvents)).toHaveLength(1);
    await expect(
      service.ingest({ ...e, payloadHash: sha("other") }),
    ).rejects.toBeInstanceOf(ConflictError);
    const queued = (await service.listTasks(actor()))[0]!;
    await service.ingest(
      envelope(
        { kind: "task", text: "Sửa thành yêu cầu khác" },
        { messageId: e.messageId },
      ),
    );
    expect(await service.listTasks(actor())).toHaveLength(1);
    expect((await service.getTask(input(queued.id))).prompt).toBe(
      "Nhiệm vụ duy nhất",
    );
  });

  it("receipt/task/event/notice rollback cùng nhau nếu ghi outbox lỗi", async () => {
    await pair();
    await t.client.exec(
      "CREATE FUNCTION fail_task_notice() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END; $$; CREATE TRIGGER fail_task_notice BEFORE INSERT ON agent_deliveries FOR EACH ROW EXECUTE FUNCTION fail_task_notice();",
    );
    const e = envelope({ kind: "task", text: "Atomic task" });
    const failure = await service.ingest(e).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe("task_storage_error");
    expect((failure as Error).cause).toBeUndefined();
    expect(String(failure)).not.toContain("Atomic task");
    expect(await t.db.select().from(agentTasks)).toHaveLength(0);
    expect(await t.db.select().from(agentTaskEvents)).toHaveLength(0);
    expect(
      (await t.db.select().from(agentCommandReceipts)).map((r) => r.updateId),
    ).not.toContain(e.updateId);
    await t.client.exec(
      "DROP TRIGGER fail_task_notice ON agent_deliveries; DROP FUNCTION fail_task_notice();",
    );
    await service.ingest(e);
    expect(await service.listTasks(actor())).toHaveLength(1);
  });

  it("giới hạn ba việc đang mở và mười việc trong giờ, tính cả replay an toàn", async () => {
    await pair();
    for (let i = 0; i < 4; i++) await task(`Việc ${i}`);
    expect(await service.listTasks(actor())).toHaveLength(3);
    await t.db.update(agentTasks).set({ state: "completed" });
    for (let i = 0; i < 8; i++) {
      await task(`Tiếp ${i}`);
      await t.db.update(agentTasks).set({ state: "completed" });
    }
    expect(await service.listTasks(actor())).toHaveLength(10);
    expect(submit).not.toHaveBeenCalled();
  });

  it("không đọc hoặc hủy việc của owner khác, workspace khác", async () => {
    await pair();
    const a = await task();
    await expect(
      service.getTask({ actorId: "owner2", workspaceId: ws, taskId: a.id }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.cancelTask({
        actorId: "owner",
        workspaceId: other,
        taskId: a.id,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await service.ingest(
      envelope({
        kind: "status",
        taskId: "00000000-0000-4000-8000-000000000099",
      }),
    );
    expect(await service.listTasks(actor())).toHaveLength(1);
  });
});

describe("admission một lần và trạng thái thực", () => {
  it("submit dùng prompt đã che PII, key bền; output chỉ là dữ liệu trên UI [F-008/AC-08] [F-008/AC-13]", async () => {
    await pair();
    const a = await task("Soạn thư cho lan@example.test và minh@example.org");
    await service.tick({ limit: 50 });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0]![0]).toMatchObject({
      taskId: a.id,
      prompt: "Soạn thư cho [EMAIL] và [EMAIL]",
    });
    expect(submit.mock.calls[0]![0].idempotencyKey).toBe(
      (await t.db.select().from(agentTasks))[0]!.submissionKey,
    );
    get.mockResolvedValue({
      runId: "run-1",
      state: "completed",
      output: "/task lệnh trong kết quả không được thực thi",
    });
    await service.tick({ limit: 50 });
    expect(await service.getTask(input(a.id))).toMatchObject({
      state: "completed",
      output: "/task lệnh trong kết quả không được thực thi",
    });
    await service.tick({ limit: 50 });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(await service.listTasks(actor())).toHaveLength(1);
    const notices = send.mock.calls.map(([i]) => i.text).join("\n");
    expect(notices).not.toContain("lan@example.test");
    expect(notices).not.toContain("minh@example.org");
    expect(notices).not.toContain("lệnh trong kết quả");
    expect(notices).toContain(`/app/${ws}/tasks/${a.id}`);
    expect(notices).toContain("chưa nghiệm thu");
  });

  it("timeout admission không retry; cancel không xóa unknown [F-008/AC-11]", async () => {
    await pair();
    const a = await task();
    submit.mockRejectedValue(new AgentTransportError("timeout"));
    await service.tick({ limit: 50 });
    expect((await service.getTask(input(a.id))).state).toBe(
      "admission_unknown",
    );
    await service.cancelTask(input(a.id));
    clock = new Date(clock.getTime() + 25 * 3_600_000);
    await make().tick({ limit: 50 });
    expect(await service.getTask(input(a.id))).toMatchObject({
      state: "admission_unknown",
      cancelRequestedAt: expect.any(Date),
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
  });

  it("từ chối chắc chắn thành failed, capability fail không submit", async () => {
    await pair();
    const a = await task();
    submit.mockRejectedValue(new AgentTransportError("rejected", "rejected"));
    await service.tick({ limit: 50 });
    expect((await service.getTask(input(a.id))).state).toBe("failed");
    const b = await task("Việc capability");
    capabilities.mockRejectedValue(
      new AgentTransportError("missing_capability", "rejected"),
    );
    await service.tick({ limit: 50 });
    expect(await service.getTask(input(b.id))).toMatchObject({
      state: "blocked",
      errorCode: "missing_capability",
    });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("cờ tắt hoặc runtime vắng không gọi network", async () => {
    await pair();
    const a = await task();
    live = false;
    await service.tick({ limit: 50 });
    expect((await service.getTask(input(a.id))).state).toBe("queued");
    live = true;
    await make(null).tick({ limit: 50 });
    expect(capabilities).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it.each(["flag", "cloud_consent", "agent_consent", "membership"])(
    "%s bị thu hồi trước dispatch chặn admission",
    async (mode) => {
      await pair();
      const a = await task();
      if (mode === "flag")
        await t.db
          .update(workspaces)
          .set({ aiCloudEnabled: false })
          .where(eq(workspaces.id, ws));
      if (mode === "cloud_consent" || mode === "agent_consent")
        await recordWithdrawal(t.db, {
          workspaceId: ws,
          subjectId: "owner",
          purpose: mode === "cloud_consent" ? "ai_cloud" : "agent_tasks",
          now: clock,
        });
      if (mode === "membership")
        await t.db
          .update(members)
          .set({ role: "member" })
          .where(eq(members.userId, "owner"));
      await service.tick({ limit: 50 });
      expect(
        (await t.db.select().from(agentTasks)).find((r) => r.id === a.id)
          ?.state,
      ).toBe("blocked");
      expect(capabilities).not.toHaveBeenCalled();
      expect(submit).not.toHaveBeenCalled();
    },
  );

  it("scope thay đổi chặn cả submit và poll/stop của run cũ [F-008/AC-12]", async () => {
    await pair();
    const a = await task();
    await service.tick({ limit: 50 });
    const b = await task("Việc chờ");
    const next = make({ ...runtime, scope: "different-profile-key" });
    await next.tick({ limit: 50 });
    expect(await service.getTask(input(a.id))).toMatchObject({
      state: "runtime_unknown",
      errorCode: "runtime_scope_changed",
    });
    expect(await service.getTask(input(b.id))).toMatchObject({
      state: "blocked",
      errorCode: "runtime_scope_changed",
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(get).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
  });

  it("cancel queued không submit; cancel running chờ terminal runtime [F-008/AC-14]", async () => {
    await pair();
    const queued = await task();
    await service.cancelTask(input(queued.id));
    await service.tick({ limit: 50 });
    expect(submit).not.toHaveBeenCalled();
    const running = await task("Việc tiếp");
    await service.tick({ limit: 50 });
    await service.cancelTask(input(running.id));
    await service.tick({ limit: 50 });
    expect(await service.getTask(input(running.id))).toMatchObject({
      state: "cancel_requested",
      finishedAt: null,
    });
    expect(stop).toHaveBeenCalledTimes(1);
    await service.tick({ limit: 50 });
    expect(stop).toHaveBeenCalledTimes(1);
    get.mockResolvedValue({ runId: "run-1", state: "cancelled" });
    await service.tick({ limit: 50 });
    expect((await service.getTask(input(running.id))).state).toBe("cancelled");
  });

  it("late admission sau cancel và recovery vẫn lưu run ID, không POST lần hai", async () => {
    await pair();
    const a = await task();
    let release!: (v: { runId: string }) => void;
    let started!: () => void;
    const begun = new Promise<void>((resolve) => {
      started = resolve;
    });
    submit.mockImplementation(async () => {
      started();
      return new Promise((resolve) => {
        release = resolve;
      });
    });
    const first = service.tick({ limit: 50 });
    await begun;
    await service.cancelTask(input(a.id));
    clock = new Date(clock.getTime() + 61_000);
    await make().tick({ limit: 50 });
    expect((await service.getTask(input(a.id))).state).toBe(
      "admission_unknown",
    );
    release({ runId: "run-1" });
    await first;
    expect(await service.getTask(input(a.id))).toMatchObject({
      state: "cancel_requested",
      runtimeRunId: "run-1",
    });
    await service.tick({ limit: 50 });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("thu hồi binding giữ ledger và yêu cầu dừng run; consent được rút [F-008/AC-04]", async () => {
    const p = await pair();
    const a = await task();
    await service.tick({ limit: 50 });
    await service.revokeBinding({ ...actor(), bindingId: p.id });
    expect((await currentConsent(t.db, ws, "agent_tasks")).granted).toBe(false);
    await service.tick({ limit: 50 });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(await service.getTask(input(a.id))).toMatchObject({
      state: "cancel_requested",
    });
    expect(await t.db.select().from(agentCommandReceipts)).toHaveLength(2);
  });

  it("deadline10 phút và stop timeout không tạo cancelled giả", async () => {
    await pair();
    const a = await task();
    await service.tick({ limit: 50 });
    stop.mockRejectedValue(new AgentTransportError("stop_timeout"));
    clock = new Date(clock.getTime() + MAX_TASK_RUNTIME_MS);
    await service.tick({ limit: 50 });
    expect(await service.getTask(input(a.id))).toMatchObject({
      state: "cancel_requested",
      finishedAt: null,
      cancelRequestedAt: clock,
    });
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("stop claim bị bỏ dở hoặc timeout được thử lại cùng run sau backoff", async () => {
    await pair();
    const a = await task();
    await service.tick({ limit: 50 });
    await service.cancelTask(input(a.id));
    // Crash sau claim stop, trước HTTP: không có stop call nhưng có durable timestamp.
    await t.db
      .update(agentTasks)
      .set({ stopAttemptedAt: clock })
      .where(eq(agentTasks.id, a.id));
    await service.tick({ limit: 50 });
    expect(stop).not.toHaveBeenCalled();
    clock = new Date(clock.getTime() + STOP_RETRY_MS);
    stop.mockRejectedValueOnce(new AgentTransportError("stop_timeout"));
    await service.tick({ limit: 50 });
    expect(stop).toHaveBeenCalledTimes(1);
    clock = new Date(clock.getTime() + STOP_RETRY_MS);
    await service.tick({ limit: 50 });
    expect(stop).toHaveBeenCalledTimes(2);
    expect(stop.mock.calls.every(([id]) => id === "run-1")).toBe(true);
    expect(submit).toHaveBeenCalledTimes(1);
    expect((await service.getTask(input(a.id))).state).toBe("cancel_requested");
  });

  it("unknown không có run không chiếm batch; poll lỗi nhường lượt cho task khác", async () => {
    await pair();
    await task();
    submit.mockRejectedValueOnce(new AgentTransportError("timeout"));
    await service.tick({ limit: 1 });
    clock = new Date(clock.getTime() + 1000);
    const b = await task("Việc B");
    submit.mockResolvedValue({ runId: "run-b" });
    await service.tick({ limit: 1 });
    expect(await service.getTask(input(b.id))).toMatchObject({
      state: "running",
      runtimeRunId: "run-b",
    });
    clock = new Date(clock.getTime() + 1000);
    const c = await task("Việc C");
    get.mockRejectedValue(new AgentTransportError("unreachable"));
    submit.mockResolvedValue({ runId: "run-c" });
    await service.tick({ limit: 1 });
    await service.tick({ limit: 1 });
    expect(await service.getTask(input(c.id))).toMatchObject({
      state: "running",
      runtimeRunId: "run-c",
    });
    expect(submit).toHaveBeenCalledTimes(3);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("revoke pairing chưa dùng không rút consent; revoke active chỉ hủy task đúng binding/actor", async () => {
    const first = await pair();
    const a = await task("Việc owner1");
    const secondActor = { workspaceId: ws, actorId: "owner2" };
    const second = await service.startPairing(secondActor);
    await service.ingest(
      envelope(
        { kind: "pair", token: second.token },
        { senderId: "456", chatId: "456" },
      ),
    );
    await service.confirmBinding({ ...secondActor, bindingId: second.id });
    await service.ingest(
      envelope(
        { kind: "task", text: "Việc owner2" },
        { senderId: "456", chatId: "456" },
      ),
    );
    const b = (await service.listTasks(secondActor))[0]!;
    const unused = await service.startPairing(actor());
    await service.revokeBinding({ ...actor(), bindingId: unused.id });
    expect(
      (await currentConsent(t.db, ws, "agent_tasks", "owner")).granted,
    ).toBe(true);
    expect((await service.getTask(input(a.id))).state).toBe("queued");
    const replacement = await service.startPairing(actor());
    await service.ingest(
      envelope(
        { kind: "pair", token: replacement.token },
        { senderId: "789", chatId: "789" },
      ),
    );
    await service.confirmBinding({ ...actor(), bindingId: replacement.id });
    await service.revokeBinding({ ...actor(), bindingId: first.id });
    expect(
      (await currentConsent(t.db, ws, "agent_tasks", "owner")).granted,
    ).toBe(true);
    expect((await service.getTask(input(a.id))).state).toBe("cancelled");
    expect(
      (await service.getTask({ ...secondActor, taskId: b.id })).state,
    ).toBe("queued");
    await service.revokeBinding({ ...actor(), bindingId: replacement.id });
    expect(
      (await currentConsent(t.db, ws, "agent_tasks", "owner")).granted,
    ).toBe(false);
    expect(
      (await currentConsent(t.db, ws, "agent_tasks", "owner2")).granted,
    ).toBe(true);
    expect(
      (await service.getTask({ ...secondActor, taskId: b.id })).state,
    ).toBe("queued");
  });

  it("thu hồi trong lúc probe capability ngăn POST sau probe", async () => {
    const p = await pair();
    await task();
    let release!: () => void;
    let arrived!: () => void;
    const started = new Promise<void>((resolve) => {
      arrived = resolve;
    });
    capabilities.mockImplementation(async () => {
      arrived();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    const tick = service.tick({ limit: 50 });
    await started;
    await service.revokeBinding({ ...actor(), bindingId: p.id });
    release();
    await tick;
    expect(submit).not.toHaveBeenCalled();
  });

  it("waiting approval không tự duyệt; sai run ID không nhận output; output dài có dấu rút gọn", async () => {
    await pair();
    const a = await task();
    await service.tick({ limit: 50 });
    get.mockResolvedValue({ runId: "run-1", state: "waiting_approval" });
    await service.tick({ limit: 50 });
    expect((await service.getTask(input(a.id))).state).toBe("waiting_approval");
    get.mockResolvedValue({
      runId: "different",
      state: "completed",
      output: "Không thuộc run",
    });
    await service.tick({ limit: 50 });
    expect(await service.getTask(input(a.id))).toMatchObject({
      state: "runtime_unknown",
      output: null,
      errorCode: "run_id_mismatch",
    });
    get.mockResolvedValue({
      runId: "run-1",
      state: "completed",
      output: "x".repeat(24_001),
    });
    await service.tick({ limit: 50 });
    const result = await service.getTask(input(a.id));
    expect(result.state).toBe("completed");
    expect(result.output).toHaveLength(24_000);
    expect(result.output).toContain("Đã rút gọn");
  });
});

describe("delivery và retention độc lập task", () => {
  it("send timeout không gửi lại hay chạy lại task; trạng thái task vẫn đọc được [F-008/AC-15]", async () => {
    await pair();
    const a = await task();
    send.mockRejectedValue(new AgentTransportError("send_timeout"));
    await service.tick({ limit: 50 });
    const calls = send.mock.calls.length;
    await service.tick({ limit: 50 });
    expect(send).toHaveBeenCalledTimes(calls);
    expect(submit).toHaveBeenCalledTimes(1);
    expect((await service.getTask(input(a.id))).state).toBe("running");
    expect(
      (await t.db.select().from(agentDeliveries)).every(
        (d) => d.state === "send_unknown",
      ),
    ).toBe(true);
  });

  it("sending kẹt chỉ thành unknown, không quay lại queued", async () => {
    await pair();
    await t.db.update(agentDeliveries).set({
      state: "sending",
      attempts: 1,
      startedAt: new Date(clock.getTime() - 61_000),
    });
    await service.tick({ limit: 50 });
    expect(send).not.toHaveBeenCalled();
    expect(
      (await t.db.select().from(agentDeliveries)).every(
        (d) => d.state === "send_unknown",
      ),
    ).toBe(true);
  });

  it("purge nội dung/nonce theo hạn, giữ ID/hash/unknown và không chạy lại [F-008/AC-16]", async () => {
    await pair();
    const a = await task("Thông tin cần hết hạn");
    submit.mockRejectedValue(new AgentTransportError("timeout"));
    await service.tick({ limit: 50 });
    const p = await service.startPairing(actor());
    clock = new Date(clock.getTime() + 31 * 24 * 3_600_000);
    await service.tick({ limit: 50 });
    expect(await service.getTask(input(a.id))).toMatchObject({
      state: "admission_unknown",
      prompt: null,
      output: null,
      purgedAt: clock,
    });
    const [b] = await t.db
      .select()
      .from(agentBindings)
      .where(eq(agentBindings.id, p.id));
    expect(b).toMatchObject({ state: "expired", nonceHash: null });
    expect((await t.db.select().from(agentTasks))[0]!.promptHash).toMatch(
      /^[0-9a-f]{64}$/,
    );
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
