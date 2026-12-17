import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { actionLedger } from "@/src/db/schema";
import { SendRejectedError } from "@/src/providers/types";
import { NOW, setup, type Env } from "./helpers";

let e: Env;
beforeEach(async () => {
  e = await setup();
});
afterEach(async () => {
  await e.t.client.close();
});

async function request(draftId: string, key: string) {
  return e.actions.requestSend({
    actorId: "member",
    workspaceId: e.ws,
    draftId,
    expectedDraftVersion: 1,
    expectedContextRevision: await e.rev(),
    idempotencyKey: key,
  });
}

it("không xếp nháp khác khi hội thoại đã có lần gửi chưa rõ", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  e.send.mockImplementationOnce(async () => {
    await gate;
    return { messageIds: ["old"] };
  });
  const first = await request(await e.draft(), "old");
  const running = e.actions.dispatch({ actionId: first.id });
  await vi.waitFor(() => expect(e.send).toHaveBeenCalledTimes(1));
  e.state.now = new Date(NOW.getTime() + 600_000);
  await e.actions.recoverStuck({ olderThanMs: 600_000 });
  await expect(request(await e.draft(), "new")).rejects.toMatchObject({
    reason: "conversation_send_pending",
  });
  release();
  await running;
  expect(e.send).toHaveBeenCalledTimes(1);
});

it("không gửi việc cũ đã xếp hàng khi hội thoại có lần gửi chưa rõ", async () => {
  const first = await request(await e.draft(), "first");
  const draftId = await e.draft();
  const [row] = await e.t.db
    .select()
    .from(actionLedger)
    .where(eq(actionLedger.id, first.id));
  await e.t.db
    .update(actionLedger)
    .set({ state: "send_unknown", errorCode: "interrupted" })
    .where(eq(actionLedger.id, first.id));
  const [queued] = await e.t.db
    .insert(actionLedger)
    .values({
      ...row!,
      id: crypto.randomUUID(),
      draftId,
      idempotencyKey: "queued",
    })
    .returning();
  expect(await e.actions.dispatch({ actionId: queued!.id })).toEqual({
    status: "deferred",
  });
  expect(e.send).not.toHaveBeenCalled();
  const [after] = await e.t.db
    .select()
    .from(actionLedger)
    .where(eq(actionLedger.id, queued!.id));
  expect(after!.state).toBe("queued");
});

it("bản ghi confirmed_not_sent cũ vẫn chặn gửi bằng nháp khác", async () => {
  const first = await request(await e.draft(), "old");
  await e.t.db
    .update(actionLedger)
    .set({ state: "failed", errorCode: "confirmed_not_sent" })
    .where(eq(actionLedger.id, first.id));
  await expect(request(await e.draft(), "new")).rejects.toMatchObject({
    reason: "conversation_send_pending",
  });
  expect(e.send).not.toHaveBeenCalled();
});

it("xác nhận đã gửi không mở khóa khi worker cũ vẫn có thể gửi muộn", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  e.send.mockImplementationOnce(async () => {
    await gate;
    return { messageIds: ["late"] };
  });
  const first = await request(await e.draft(), "old");
  const running = e.actions.dispatch({ actionId: first.id });
  await vi.waitFor(() => expect(e.send).toHaveBeenCalledTimes(1));
  e.state.now = new Date(NOW.getTime() + 600_000);
  await e.actions.recoverStuck({ olderThanMs: 600_000 });
  await e.actions.resolveUnknown({
    actorId: "admin",
    workspaceId: e.ws,
    actionId: first.id,
    outcome: "sent",
  });
  // Mã lịch sử đã lưu từ lần đối soát cũ phải còn khi phản hồi gửi tới.
  await e.t.db
    .update(actionLedger)
    .set({ providerMessageIds: ["history"] })
    .where(eq(actionLedger.id, first.id));
  const nextDraft = await e.draft();
  try {
    await expect(request(nextDraft, "new")).rejects.toMatchObject({
      reason: "conversation_send_pending",
    });
  } finally {
    release();
    await running;
  }
  expect(
    await e.actions.get({
      actorId: "admin",
      workspaceId: e.ws,
      actionId: first.id,
    }),
  ).toMatchObject({
    state: "confirmed",
    providerMessageIds: ["history", "late"],
    errorCode: null,
  });
  expect((await request(nextDraft, "after-return")).state).toBe("queued");
});

it("từ chối muộn gỡ khóa sau khi người đã xác nhận gửi", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  e.send.mockImplementationOnce(async () => {
    await gate;
    throw new SendRejectedError("http.400", "rejected");
  });
  const first = await request(await e.draft(), "old-rejection");
  const running = e.actions.dispatch({ actionId: first.id });
  await vi.waitFor(() => expect(e.send).toHaveBeenCalledTimes(1));
  e.state.now = new Date(NOW.getTime() + 600_000);
  await e.actions.recoverStuck({ olderThanMs: 600_000 });
  await e.actions.resolveUnknown({
    actorId: "admin",
    workspaceId: e.ws,
    actionId: first.id,
    outcome: "sent",
  });
  const nextDraft = await e.draft();
  try {
    await expect(request(nextDraft, "before-rejection")).rejects.toMatchObject({
      reason: "conversation_send_pending",
    });
  } finally {
    release();
    await running;
  }
  expect((await request(nextDraft, "after-rejection")).state).toBe("queued");
});

it.each([true, false])(
  "kiểm lại khóa sau khi chờ giao dịch, cùng nháp: %s",
  async (same) => {
    const other = await request(await e.draft(), "other");
    const draft = await e.draft();
    const winner = same ? draft : await e.draft();
    const transaction = e.t.db.transaction.bind(e.t.db);
    let winnerId: string | undefined;
    vi.spyOn(e.t.db, "transaction").mockImplementationOnce(
      async (fn, config) => {
        // Lượt khác ghi cùng khóa sau lần đọc đầu. Một việc cũ cũng vừa mất phản hồi.
        winnerId = (await request(winner, "shared")).id;
        await e.t.db
          .update(actionLedger)
          .set({ state: "send_unknown" })
          .where(eq(actionLedger.id, other.id));
        return transaction(fn, config);
      },
    );
    const retry = request(draft, "shared");
    if (same) {
      const action = await retry;
      expect(action).toMatchObject({ id: winnerId, created: false });
    } else {
      await expect(retry).rejects.toMatchObject({
        reason: "idempotency_conflict",
      });
    }
    expect(e.send).not.toHaveBeenCalled();
  },
);

it("giữ khóa theo đích ngoài khi hội thoại cũ đã bị xóa", async () => {
  const first = await request(await e.draft(), "before");
  const queued = await request(await e.draft(), "waiting");
  await e.t.db
    .update(actionLedger)
    .set({ conversationId: null, draftId: null, state: "send_unknown" })
    .where(eq(actionLedger.id, first.id));
  await expect(request(await e.draft(), "after")).rejects.toMatchObject({
    reason: "conversation_send_pending",
  });
  expect(await e.actions.dispatch({ actionId: queued.id })).toEqual({
    status: "deferred",
  });
  expect(await e.actions.dispatchDue({ limit: 1 })).toMatchObject({
    deferred: 0,
  });
  expect(e.send).not.toHaveBeenCalled();
});

it("worker dừng trước mạng sau recover không để khóa treo", async () => {
  const first = await request(await e.draft(), "old");
  const transaction = e.t.db.transaction.bind(e.t.db);
  vi.spyOn(e.t.db, "transaction").mockImplementationOnce(async (fn, config) => {
    const result = await transaction(fn, config);
    // Claim đã commit, precheck chưa chạy.
    e.state.now = new Date(NOW.getTime() + 600_000);
    expect(await e.actions.recoverStuck({ olderThanMs: 600_000 })).toBe(1);
    await e.addMessage({ sentAt: e.state.now });
    return result;
  });
  expect(await e.actions.dispatch({ actionId: first.id })).toEqual({
    status: "failed",
  });
  expect(
    await e.actions.get({
      actorId: "admin",
      workspaceId: e.ws,
      actionId: first.id,
    }),
  ).toMatchObject({ state: "failed", errorCode: "context_changed" });
  expect((await request(await e.draft(), "new")).state).toBe("queued");
  expect(e.send).not.toHaveBeenCalled();
});
