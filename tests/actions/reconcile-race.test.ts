import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SendRejectedError, type ProviderMessage } from "@/src/providers/types";

import { type Env, H, NOW, setup } from "./helpers";

let e: Env;
beforeEach(async () => {
  e = await setup();
});
afterEach(async () => {
  await e.t.client.close();
});

const match: ProviderMessage = {
  id: "manual",
  identityWeak: false,
  providerMessageId: "remote",
  direction: "outgoing",
  author: "Shop",
  text: "Dạ còn ạ",
  sentAt: NOW.toISOString(),
};

async function interruptedSend() {
  const actor = { actorId: "member", workspaceId: e.ws };
  const draftId = await e.draft(match.text);
  const a = await e.actions.requestSend({
    ...actor,
    expectedContextRevision: await e.rev(),
    expectedDraftVersion: 1,
    draftId,
    idempotencyKey: "race",
  });
  const send = Promise.withResolvers<void>();
  e.send.mockImplementationOnce(async () => {
    await send.promise;
    throw new SendRejectedError("http.400", "rejected");
  });
  const dispatch = e.actions.dispatch({ actionId: a.id });
  await vi.waitFor(() => expect(e.send).toHaveBeenCalledTimes(1));
  e.state.now = new Date(NOW.getTime() + H);
  expect(await e.actions.recoverStuck({ olderThanMs: H })).toBe(1);

  const reconcile = () =>
    e.actions.reconcileDue({ limit: 10, minAgeMs: 1, maxAgeMs: 24 * H });
  const get = () => e.actions.get({ ...actor, actionId: a.id });
  return { send, dispatch, reconcile, get };
}

it("đối soát đã xác nhận trước thì từ chối muộn không ghi đè và không gửi lại", async () => {
  const { send, dispatch, reconcile, get } = await interruptedSend();
  e.list.mockResolvedValue({ items: [match], nextCursor: null });
  const counts = await reconcile();
  send.resolve();
  expect(await dispatch).toEqual({ status: "skipped" });
  expect(counts).toEqual({ confirmed: 1, not_found: 0, error: 0, skipped: 0 });
  expect(await get()).toMatchObject({
    state: "confirmed",
    reconcileResult: "found",
    providerMessageIds: [match.id],
  });
  expect(e.send).toHaveBeenCalledTimes(1);
});

it.each(["found", "not_found", "ambiguous", "incomplete", "error"])(
  "đối soát %s chỉ đếm skipped khi từ chối muộn đã kết thúc hành động",
  async (result) => {
    const { send, dispatch, reconcile, get } = await interruptedSend();
    // Chỉ cho lần gửi trả lời giữa lúc đối soát đã đọc send_unknown và lúc nhận lịch sử.
    e.list.mockImplementation(async () => {
      send.resolve();
      await dispatch;
      if (result === "error") throw new Error("history unavailable");
      const items =
        result === "found"
          ? [match]
          : result === "ambiguous"
            ? [match, { ...match, id: "other" }]
            : [];
      return { items, nextCursor: result === "incomplete" ? "more" : null };
    });
    const counts = await reconcile();
    expect(await dispatch).toEqual({ status: "failed" });
    expect(await get()).toMatchObject({
      state: "failed",
      reconcileResult: null,
      providerMessageIds: [],
    });
    expect(e.send).toHaveBeenCalledTimes(1);
    expect(counts).toEqual({
      confirmed: 0,
      not_found: 0,
      error: 0,
      skipped: 1,
    });
  },
);
