import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SocialApiError } from "@/src/providers/socialapi";
import type { ProviderMessage } from "@/src/providers/types";

import { type Env, NOW, setup } from "./helpers";

// AC-RM-14 (docs/work/2026-12-06-reliable-messaging-agent): văn bản giống nhau không phải biên nhận. Mơ hồ → giữ
// send_unknown để người quyết định; một tin từ xa không được gán cho hai action.
let e: Env;
beforeEach(async () => {
  e = await setup();
});
afterEach(async () => {
  await e.t.client.close();
});

const M = () => ({ actorId: "member", workspaceId: e.ws });
const out = (text: string, afterMs: number, id: string): ProviderMessage => ({
  id,
  identityWeak: false,
  providerMessageId: "u",
  direction: "outgoing",
  author: "Shop",
  text,
  sentAt: new Date(NOW.getTime() + afterMs).toISOString(),
});
const listReturns = (...items: ProviderMessage[]) =>
  e.list.mockResolvedValue({ items, nextCursor: null });

async function unknown(text: string) {
  e.send.mockRejectedValueOnce(new SocialApiError("x", 0, "client.timeout"));
  const draftId = await e.draft(text);
  const a = await e.actions.requestSend({
    expectedContextRevision: await e.rev(),
    expectedDraftVersion: 1,
    ...M(),
    draftId,
    idempotencyKey: `k-${crypto.randomUUID()}`,
  });
  await e.actions.dispatch({ actionId: a.id });
  return a;
}
const get = (id: string) => e.actions.get({ ...M(), actionId: id });

describe("đối soát không tự xác nhận khi mơ hồ", () => {
  it("hai tin gửi đi cùng chữ sau lúc gửi (vd nhân viên gõ tay giống hệt) → giữ send_unknown, kết quả ambiguous", async () => {
    const a = await unknown("Dạ còn ạ");
    listReturns(out("Dạ còn ạ", 5_000, "m-1"), out("Dạ còn ạ", 9_000, "m-2"));
    expect(await e.actions.reconcile({ actionId: a.id })).toEqual({
      status: "not_found",
    });
    expect(await get(a.id)).toMatchObject({
      state: "send_unknown",
      providerMessageIds: [],
      reconcileResult: "ambiguous",
    });
    expect(e.send).toHaveBeenCalledTimes(1);
  });

  it("một tin từ xa chỉ được gán cho một action: action thứ hai cùng chữ không nhận lại tin đã gắn", async () => {
    const a1 = await unknown("Dạ còn ạ");
    listReturns(out("Dạ còn ạ", 5_000, "m-shared"));
    expect(await e.actions.reconcile({ actionId: a1.id })).toEqual({
      status: "confirmed",
    });
    const a2 = await unknown("Dạ còn ạ");
    expect(await e.actions.reconcile({ actionId: a2.id })).toEqual({
      status: "not_found",
    });
    expect(await get(a2.id)).toMatchObject({
      state: "send_unknown",
      providerMessageIds: [],
      reconcileResult: "ambiguous",
    });
    expect(await get(a1.id)).toMatchObject({
      state: "confirmed",
      providerMessageIds: ["m-shared"],
    });
  });

  it("đúng một tin khớp và chưa gắn action nào vẫn được xác nhận như trước", async () => {
    const a = await unknown("Dạ còn ạ");
    listReturns(out("Dạ còn ạ", 5_000, "m-only"));
    expect(await e.actions.reconcile({ actionId: a.id })).toEqual({
      status: "confirmed",
    });
  });
});
