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
  const nextDraft = await e.draft();
  try {
    await expect(request(nextDraft, "new")).rejects.toMatchObject({
      reason: "conversation_send_pending",
    });
  } finally {
    release();
    await running;
  }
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
